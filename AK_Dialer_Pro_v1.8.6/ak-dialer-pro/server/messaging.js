// AK Dialer Pro — SMS (GSM gateway SIMs or a DLT SMS provider) and WhatsApp (WATI Business API or click-to-chat)
// Every message is one row in `messages` with its full life: queued → sent → delivered → read → replied / failed.
// Agents send approved templates from the calling panel or My Data; replies come back into the agent's inbox.
'use strict';
const crypto = require('node:crypto');
const { db, getSetting, setSetting, audit } = require('./db');
const gsm = require('./gsm');

db.exec(`
CREATE TABLE IF NOT EXISTS msg_templates(
  id INTEGER PRIMARY KEY, channel TEXT NOT NULL, name TEXT NOT NULL, body TEXT NOT NULL, category TEXT DEFAULT 'service',
  wati_template TEXT, dlt_template_id TEXT, active INTEGER DEFAULT 1, created_by INTEGER, created_at INTEGER);
CREATE TABLE IF NOT EXISTS messages(
  id TEXT PRIMARY KEY, channel TEXT, direction TEXT, lead_id INTEGER, crm_lead_id INTEGER, phone TEXT, user_id INTEGER,
  campaign_id INTEGER, call_id TEXT, template_id INTEGER, body TEXT, provider TEXT, port TEXT, provider_msg_id TEXT,
  status TEXT, error TEXT, created_at INTEGER, sent_at INTEGER, delivered_at INTEGER, read_at INTEGER, replied_at INTEGER, seen INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS ix_msg_time ON messages(created_at);
CREATE INDEX IF NOT EXISTS ix_msg_user ON messages(user_id, created_at);
CREATE INDEX IF NOT EXISTS ix_msg_lead ON messages(lead_id, created_at);
CREATE INDEX IF NOT EXISTS ix_msg_phone ON messages(phone, created_at);
CREATE INDEX IF NOT EXISTS ix_msg_pid ON messages(provider_msg_id);
CREATE INDEX IF NOT EXISTS ix_msg_unseen ON messages(user_id, direction, seen);
CREATE TABLE IF NOT EXISTS msg_optout(phone TEXT, channel TEXT, at INTEGER, source TEXT, by_user INTEGER, PRIMARY KEY(phone, channel));
`);
try { db.exec('ALTER TABLE users ADD COLUMN wa_number TEXT'); } catch (e) { /* exists */ }

const DEF = {
  sms_mode: 'simulate', sms_route: 'gsm', gsm_sms_api: 'dinstar', gsm_api_user: 'admin', gsm_api_pass: '', gsm_sms_url: '',
  sms_http_url: '', sms_sender_id: 'AKCLNC', sms_port_daily_cap: '40', sms_port_hourly_cap: '10', sms_free_text: '0',
  wa_mode: 'off', wati_endpoint: 'https://live-server-XXXX.wati.io', wati_token: '', wa_free_text: '1', wa_click_allowed: '1', wa_click_target: 'docked',
  msg_hours: '09:00-21:00', msg_agent_daily_sms: '80', msg_agent_daily_wa: '150', msg_lead_daily_max: '3',
  msg_callback_number: '', sim_msgs: '1',
};
for (const [k, v] of Object.entries(DEF)) if (getSetting(k) == null) setSetting(k, v);
if (!getSetting('msg_webhook_token')) setSetting('msg_webhook_token', crypto.randomBytes(12).toString('hex'));
const S = k => { const v = getSetting(k); return v == null ? DEF[k] : v; };

if (!db.prepare('SELECT COUNT(*) n FROM msg_templates').get().n) {
  const ins = db.prepare('INSERT INTO msg_templates(channel,name,body,category,wati_template,dlt_template_id,created_at) VALUES(?,?,?,?,?,?,?)');
  const t = Date.now();
  ins.run('whatsapp', 'Photo request (HT)', 'Hi {{name}}, this is {{agent}} from AK Clinics. Please share clear photos of your scalp – front, top, crown and back – on this WhatsApp number so our doctor can assess the grafts you need.', 'service', 'ak_photo_request', null, t);
  ins.run('whatsapp', 'Consultation confirmed', 'Hi {{name}}, your consultation at AK Clinics {{clinic}} is confirmed for {{date}}. Location: {{link}}. Reply YES to confirm or call us to reschedule.', 'service', 'ak_appointment_confirm', null, t);
  ins.run('whatsapp', 'Tried calling you', 'Hi {{name}}, {{agent}} from AK Clinics tried to call you about your {{procedure}} enquiry. When is a good time to talk?', 'service', 'ak_missed_call', null, t);
  ins.run('whatsapp', 'Procedure information', 'Hi {{name}}, as discussed, here is the {{procedure}} information from AK Clinics: {{link}}. Feel free to reply here with any questions.', 'service', 'ak_procedure_info', null, t);
  ins.run('sms', 'Missed call – call back', 'Dear {{name}}, we tried to reach you about your enquiry with AK Clinics. Please call us back on {{callback}}. -AK Clinics', 'service', null, '1107XXXXXXXXXXXXXXX', t);
  ins.run('sms', 'Appointment reminder', 'Dear {{name}}, your appointment at AK Clinics {{clinic}} is on {{date}}. Location: {{link}} -AK Clinics', 'service', null, '1107XXXXXXXXXXXXXXX', t);
  ins.run('sms', 'Clinic location', 'AK Clinics {{clinic}} location: {{link}} For help call {{callback}}. -AK Clinics', 'service', null, '1107XXXXXXXXXXXXXXX', t);
}

const now = () => Date.now();
const today0 = () => { const tz = 5.5 * 3600000; const d = new Date(Date.now() + tz); d.setUTCHours(0, 0, 0, 0); return d.getTime() - tz; };
const last10 = p => String(p || '').replace(/\D/g, '').slice(-10);
const VARS = ['name', 'agent', 'procedure', 'city', 'clinic', 'date', 'link', 'callback'];
const varsOf = body => [...new Set([...String(body).matchAll(/\{\{(\w+)\}\}/g)].map(m => m[1]))];
function fill(body, v) { return String(body).replace(/\{\{(\w+)\}\}/g, (_, k) => v[k] != null && v[k] !== '' ? String(v[k]) : `{{${k}}}`); }
function inHours() {
  const [a, b] = String(S('msg_hours') || '09:00-21:00').split('-'); const tz = new Date(Date.now() + 5.5 * 3600000); const m = tz.getUTCHours() * 60 + tz.getUTCMinutes();
  const mm = s => { const [h, mi] = String(s).split(':'); return (+h) * 60 + (+mi || 0); }; return m >= mm(a) && m < mm(b);
}
const optedOut = (phone, ch) => !!db.prepare("SELECT 1 FROM msg_optout WHERE phone=? AND channel IN (?, 'all')").get(last10(phone), ch);
const onDnc = phone => !!db.prepare('SELECT 1 FROM dnc WHERE phone=?').get(last10(phone));

// ---------- SIM selection for SMS (separate limits from calls, never a SIM that is on a call) ----------
const qSimCnt = db.prepare("SELECT port, SUM(created_at>=?) day, SUM(created_at>=?) hour FROM messages WHERE channel='sms' AND direction='out' AND provider='gsm' AND created_at>=? AND status<>'failed' GROUP BY port");
function smsPortCounts() { const d0 = today0(), h0 = now() - 3600000; return Object.fromEntries(qSimCnt.all(d0, h0, Math.min(d0, h0)).map(r => [r.port, r])); }
function pickSmsPort() {
  const cnt = smsPortCounts(); const dcap = +S('sms_port_daily_cap') || 40, hcap = +S('sms_port_hourly_cap') || 10;
  const list = db.prepare('SELECT * FROM gsm_ports WHERE enabled=1 AND blocked=0 ORDER BY gateway,port').all()
    .filter(p => !gsm.busy.has(p.endpoint)).filter(p => ((cnt[p.endpoint] || {}).day || 0) < dcap && ((cnt[p.endpoint] || {}).hour || 0) < hcap);
  list.sort((a, b) => ((cnt[a.endpoint] || {}).day || 0) - ((cnt[b.endpoint] || {}).day || 0));
  return list[0] || null;
}

// ---------- providers ----------
async function http(url, opt = {}) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
  try { const r = await fetch(url, Object.assign({ signal: ctl.signal }, opt)); const txt = await r.text(); let j = null; try { j = JSON.parse(txt); } catch (e) {} return { ok: r.ok, status: r.status, txt, j }; } finally { clearTimeout(t); }
}
async function sendSmsLive(m, tpl, port) {
  const enc = encodeURIComponent;
  if (S('sms_route') === 'http') {   // DLT-registered SMS provider (recommended for compliance)
    const url = String(S('sms_http_url')).replace('{to}', '91' + m.phone).replace('{text}', enc(m.body)).replace('{template_id}', enc(tpl && tpl.dlt_template_id || '')).replace('{sender}', enc(S('sms_sender_id'))).replace('{id}', m.id);
    if (!/^https?:\/\//.test(url)) throw new Error('SMS provider URL is not set (Settings → SMS & WhatsApp)');
    const r = await http(url); if (!r.ok) throw new Error('Provider HTTP ' + r.status + ' ' + r.txt.slice(0, 120));
    return { pid: (r.j && (r.j.message_id || r.j.messageId || r.j.id || r.j.request_id)) || r.txt.trim().slice(0, 60) };
  }
  const gws = JSON.parse(getSetting('gsm_gateways') || '[]'); const gw = gws.find(g => g.id === port.gateway);
  if (!gw || !gw.ip) throw new Error('Gateway IP not set');
  const auth = 'Basic ' + Buffer.from(`${S('gsm_api_user')}:${getSetting('gsm_api_pass') || ''}`).toString('base64');
  if (S('gsm_sms_api') === 'url') {  // any gateway with an HTTP-GET SMS API (e.g. Yeastar TG, OpenVox): admin pastes its URL pattern
    const url = String(S('gsm_sms_url')).replace('{ip}', gw.ip).replace('{port}', port.port).replace('{port0}', port.port - 1).replace('{to}', m.phone).replace('{text}', enc(m.body)).replace('{id}', m.id);
    const r = await http(url, { headers: { Authorization: auth } }); if (!r.ok || /error/i.test(r.txt) && !/success/i.test(r.txt)) throw new Error('Gateway: ' + r.txt.slice(0, 120));
    return { pid: m.id };
  }
  // Dinstar UC2000 / DWG HTTP API (ports are 0-based)
  const r = await http(`http://${gw.ip}/api/send_sms`, { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ text: m.body, port: [port.port - 1], param: [{ number: m.phone, user_id: m.id }] }) });
  if (!r.ok || (r.j && r.j.error_code && r.j.error_code !== 202 && r.j.error_code !== 200)) throw new Error('Gateway: ' + r.txt.slice(0, 120));
  return { pid: m.id };
}
async function sendWaLive(m, tpl, vars, free) {
  const base = String(S('wati_endpoint')).replace(/\/+$/, ''); const tok = getSetting('wati_token') || '';
  if (!tok || /XXXX/.test(base)) throw new Error('WATI endpoint / token not set (Settings → SMS & WhatsApp)');
  const H = { Authorization: tok.startsWith('Bearer') ? tok : 'Bearer ' + tok, 'Content-Type': 'application/json' };
  let r;
  if (free) r = await http(`${base}/api/v1/sendSessionMessage/91${m.phone}?messageText=${encodeURIComponent(m.body)}`, { method: 'POST', headers: H });
  else r = await http(`${base}/api/v1/sendTemplateMessage?whatsappNumber=91${m.phone}`, { method: 'POST', headers: H, body: JSON.stringify({ template_name: tpl.wati_template, broadcast_name: 'akdialer_' + m.id, parameters: varsOf(tpl.body).map(k => ({ name: k, value: String(vars[k] ?? '') })) }) });
  if (!r.ok || (r.j && r.j.result === false)) throw new Error('WATI: ' + (r.j && (r.j.info || r.j.message) || r.txt).toString().slice(0, 140));
  const j = r.j || {}; return { pid: j.localMessageId || j.messageId || (j.message && (j.message.whatsappMessageId || j.message.id)) || j.id || m.id };
}

// ---------- simulator: realistic delivery / read / reply timings for demos and training ----------
const REPLIES = { whatsapp: ['Ok', 'Sending photos now', 'What is the total cost?', 'Call me after 6 pm', 'Is EMI available?', 'Yes, confirmed', 'Which branch is nearest?', 'Thanks', 'STOP'], sms: ['Ok', 'Call me tomorrow', 'Will call back', 'STOP'] };
function simulate(id) {
  const m = db.prepare('SELECT * FROM messages WHERE id=?').get(id); if (!m) return;
  const fail = Math.random() < (m.channel === 'sms' ? 0.06 : 0.04);
  setTimeout(() => {
    if (fail) return setStatus(id, 'failed', m.channel === 'sms' ? 'Not delivered (handset off / DND)' : 'Not a WhatsApp number');
    setStatus(id, 'delivered');
    if (m.channel === 'whatsapp' && Math.random() < 0.72) setTimeout(() => setStatus(id, 'read'), 4000 + Math.random() * 30000);
    if (Math.random() < (m.channel === 'whatsapp' ? 0.16 : 0.05)) setTimeout(() => {
      const r = REPLIES[m.channel]; const txt = Math.random() < 0.04 ? 'STOP' : r[Math.floor(Math.random() * (r.length - 1))];
      inbound({ channel: m.channel, phone: m.phone, text: txt, port: m.port, provider: m.provider });
    }, 15000 + Math.random() * 80000);
  }, 1500 + Math.random() * 5000);
}

// ---------- core ----------
let engine = null;
const ORDER = { queued: 0, opened: 1, sent: 1, delivered: 2, read: 3, replied: 4, failed: 9 };
function setStatus(id, st, err) {
  const m = db.prepare('SELECT status FROM messages WHERE id=?').get(id); if (!m) return;
  if (m.status === 'failed' || (st !== 'failed' && (ORDER[st] ?? 0) <= (ORDER[m.status] ?? 0) && st !== 'replied')) return;
  const col = { sent: 'sent_at', delivered: 'delivered_at', read: 'read_at', replied: 'replied_at' }[st];
  db.prepare(`UPDATE messages SET status=?, error=COALESCE(?,error)${col ? `, ${col}=COALESCE(${col},?)` : ''}${st === 'read' ? ', delivered_at=COALESCE(delivered_at,?)' : ''} WHERE id=?`)
    .run(...[st, err || null].concat(col ? [now()] : [], st === 'read' ? [now()] : [], [id]));
  if (st === 'failed' && engine) engine.emit('msg', { id, status: st });
}
function leadFor(phone) { return db.prepare('SELECT * FROM leads WHERE substr(phone,-10)=? ORDER BY (status IN (\'new\',\'retry\',\'callback\')) DESC, id DESC LIMIT 1').get(last10(phone)); }
function inbound({ channel, phone, text, port, provider, pid }) {
  const ph = last10(phone); if (ph.length !== 10) return null;
  const lastOut = db.prepare("SELECT * FROM messages WHERE phone=? AND direction='out' AND channel=? ORDER BY created_at DESC LIMIT 1").get(ph, channel);
  const lead = lastOut && lastOut.lead_id ? db.prepare('SELECT * FROM leads WHERE id=?').get(lastOut.lead_id) : leadFor(ph);
  const owner = (lastOut && lastOut.user_id) || (lead && (lead.callback_user_id || lead.assigned_user_id)) || null;
  const id = 'MI' + crypto.randomBytes(6).toString('hex').toUpperCase();
  db.prepare('INSERT INTO messages(id,channel,direction,lead_id,crm_lead_id,phone,user_id,campaign_id,body,provider,port,provider_msg_id,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(id, channel, 'in', lead ? lead.id : null, lead ? lead.crm_lead_id : null, ph, owner, lead ? lead.campaign_id : null, String(text || '').slice(0, 2000), provider || channel, port || null, pid || null, 'received', now());
  if (lastOut) setStatus(lastOut.id, 'replied');
  if (/^\s*(stop|unsubscribe|band karo|band|stop all|no more)\b/i.test(String(text || ''))) {
    db.prepare('INSERT OR REPLACE INTO msg_optout(phone,channel,at,source) VALUES(?,?,?,?)').run(ph, channel, now(), 'reply: ' + String(text).slice(0, 30));
    audit(null, 'msg-optout', `${channel} xxxxxx${ph.slice(-4)}`);
  }
  if (engine) engine.emit('msg', { id, direction: 'in', userId: owner });
  return id;
}

// Rules an agent hits before anything leaves the building
function check(u, lead, ch, own) {
  if (!own && S(ch === 'sms' ? 'sms_mode' : 'wa_mode') === 'off') throw new Error(`${ch === 'sms' ? 'SMS' : 'WhatsApp'} is switched off by the admin`);
  const simIgnore = getSetting('telephony_driver') !== 'asterisk' && getSetting('ignore_window_in_sim') === '1';
  if (!inHours() && !simIgnore) throw new Error(`Messages can only be sent between ${S('msg_hours')}`);
  if (onDnc(lead.phone)) throw new Error('This number is on the Do-Not-Call list');
  if (optedOut(lead.phone, ch)) throw new Error(`Customer has opted out of ${ch === 'sms' ? 'SMS' : 'WhatsApp'}`);
  if (own) return;   // agent's own WhatsApp: no dialer caps (WhatsApp's own spam rules still apply)
  const d0 = today0();
  const mine = db.prepare("SELECT COUNT(*) n FROM messages WHERE user_id=? AND channel=? AND direction='out' AND created_at>=?").get(u.id, ch, d0).n;
  const cap = +S(ch === 'sms' ? 'msg_agent_daily_sms' : 'msg_agent_daily_wa');
  if (u.role === 'agent' && cap && mine >= cap) throw new Error(`Daily ${ch === 'sms' ? 'SMS' : 'WhatsApp'} limit reached (${cap}) — ask your supervisor`);
  const toLead = db.prepare("SELECT COUNT(*) n FROM messages WHERE phone=? AND direction='out' AND created_at>=? AND status<>'failed'").get(last10(lead.phone), d0).n;
  if (toLead >= (+S('msg_lead_daily_max') || 3)) throw new Error(`This customer already got ${toLead} messages today`);
}
function canAccess(u, lead) {
  if (u.role === 'admin' || u.role === 'supervisor') return true;
  if (u.role !== 'agent') return false;
  if (lead.assigned_user_id === u.id || lead.callback_user_id === u.id) return true;
  const a = engine && engine.agents.get(u.id); const c = a && a.callId ? engine.calls.get(a.callId) : null;
  return !!(c && c.lead && c.lead.id === lead.id);
}
function waLink(phone, text) { const dg = String(phone || '').replace(/\D/g, ''); const ph = dg.length > 10 ? dg : '91' + last10(phone); const t = text ? encodeURIComponent(text) : ''; return S('wa_click_target') !== 'desktop' ? `https://web.whatsapp.com/send?phone=${ph}${t ? '&text=' + t : ''}` : `whatsapp://send?phone=${ph}${t ? '&text=' + t : ''}`; }
function sessionOpen(phone) { const r = db.prepare("SELECT MAX(created_at) t FROM messages WHERE phone=? AND channel='whatsapp' AND direction='in'").get(last10(phone)); return !!(r && r.t && now() - r.t < 24 * 3600000); }

async function send(u, b) {
  const ch = b.channel === 'sms' ? 'sms' : 'whatsapp';
  const lead = db.prepare('SELECT * FROM leads WHERE id=?').get(+b.leadId); if (!lead) throw new Error('Lead not found');
  if (!canAccess(u, lead)) throw new Error('You can message only your own leads or the customer on your call');
  const ph = lead.is_intl ? String(lead.phone).replace(/\D/g, '') : last10(lead.phone); if (!lead.is_intl && ph.length !== 10) throw new Error('Invalid mobile number');
  if (lead.is_intl && ch === 'sms') throw new Error('SMS to international numbers is not supported — use WhatsApp');
  const click = ch === 'whatsapp' && b.via === 'click';
  if (click && S('wa_click_allowed') !== '1') throw new Error('Click-to-chat is switched off');
  check(u, lead, ch, click);
  let tpl = null, body, free = false;
  const agentRow = db.prepare('SELECT name FROM users WHERE id=?').get(u.id) || {};
  const vars = Object.assign({ name: (lead.name || '').split(/\s+/)[0] || 'Sir/Madam', agent: agentRow.name || '', procedure: lead.procedure || 'treatment', city: lead.city || '', callback: S('msg_callback_number') }, b.vars || {});
  if (b.templateId) {
    tpl = db.prepare('SELECT * FROM msg_templates WHERE id=? AND active=1').get(+b.templateId); if (!tpl || tpl.channel !== ch) throw new Error('Template not found');
    body = fill(tpl.body, vars); const miss = varsOf(body); if (miss.length) throw new Error('Fill in: ' + miss.join(', '));
  } else {
    body = String(b.text || '').trim(); if (!body) throw new Error('Choose a template or type a message');
    if (body.length > 1000) throw new Error('Message too long');
    if (ch === 'sms' && S('sms_free_text') !== '1') throw new Error('SMS must use an approved (DLT) template');
    if (ch === 'whatsapp' && !click) { if (S('wa_free_text') !== '1') throw new Error('WhatsApp must use an approved template'); if (!sessionOpen(ph)) throw new Error('Free text is allowed only within 24 h of the customer’s last WhatsApp reply — use a template'); free = true; }
  }
  const a = engine && engine.agents.get(u.id); const call = a && a.callId ? engine.calls.get(a.callId) : null;
  const mode = S(ch === 'sms' ? 'sms_mode' : 'wa_mode');
  let port = null, provider = click ? 'click' : ch === 'sms' ? (S('sms_route') === 'http' ? 'dlt' : 'gsm') : 'wati';
  if (provider === 'gsm') { port = pickSmsPort(); if (!port) throw new Error('No SIM free for SMS right now (all at their SMS limit or on calls)'); }
  const id = 'M' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(3).toString('hex').toUpperCase();
  db.prepare('INSERT INTO messages(id,channel,direction,lead_id,crm_lead_id,phone,user_id,campaign_id,call_id,template_id,body,provider,port,status,created_at,seen) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)')
    .run(id, ch, 'out', lead.id, lead.crm_lead_id, ph, u.id, lead.campaign_id, call && call.lead && call.lead.id === lead.id ? call.id : null, tpl ? tpl.id : null, body, provider, port ? port.endpoint : null, click ? 'opened' : 'queued', now());
  audit(u.id, 'msg-send', `${ch} ${provider} lead ${lead.id}${tpl ? ' tpl ' + tpl.id : ''}`);
  if (click) return { id, status: 'opened', url: waLink(ph, body) };
  if (mode === 'simulate') { setStatus(id, 'sent'); simulate(id); return { id, status: 'sent', port: port && port.endpoint }; }
  try {
    const r = ch === 'sms' ? await sendSmsLive({ id, phone: ph, body }, tpl, port) : await sendWaLive({ id, phone: ph, body }, tpl, vars, free);
    db.prepare('UPDATE messages SET provider_msg_id=? WHERE id=?').run(String(r.pid || id), id); setStatus(id, 'sent');
    return { id, status: 'sent', port: port && port.endpoint };
  } catch (e) { setStatus(id, 'failed', e.message); throw new Error('Not sent: ' + e.message); }
}

// ---------- webhooks (gateway / provider → dialer) ----------
function hook(kind, b, q) {
  if (!q || q.token !== getSetting('msg_webhook_token')) { const e = new Error('Bad token'); e.code = 403; throw e; }
  const byPid = pid => pid && db.prepare('SELECT id FROM messages WHERE provider_msg_id=? OR id=? LIMIT 1').get(String(pid), String(pid));
  if (kind === 'wati') {
    const ev = String(b.eventType || b.event || '').toLowerCase();
    if (ev === 'message' && !b.owner) return { in: inbound({ channel: 'whatsapp', phone: b.waId || b.from, text: b.text || (b.type ? `[${b.type}]` : ''), provider: 'wati', pid: b.whatsappMessageId || b.id }) };
    const m = byPid(b.localMessageId) || byPid(b.whatsappMessageId) || byPid(b.id); if (!m) return { ignored: true };
    const st = /fail|error/.test(ev) ? 'failed' : /read/.test(ev) ? 'read' : /deliver/.test(ev) ? 'delivered' : /sent/.test(ev) ? 'sent' : null;
    if (st) setStatus(m.id, st, st === 'failed' ? (b.failedDetail || b.statusString || 'Failed') : null); return { ok: true };
  }
  if (kind === 'sms') {   // gateway or DLT provider: delivery reports and incoming SMS (JSON or form fields)
    const list = Array.isArray(b.sms) ? b.sms : Array.isArray(b.data) ? b.data : [b];
    let n = 0;
    for (const x of list) {
      const text = x.text ?? x.content ?? x.message; const from = x.number ?? x.from ?? x.sender ?? x.mobile;
      if (text != null && from && !(x.status || x.delivery_status)) { const p = x.port != null ? db.prepare('SELECT endpoint FROM gsm_ports WHERE port=? ORDER BY gateway LIMIT 1').get(+x.port + 1) : null; inbound({ channel: 'sms', phone: from, text, port: p && p.endpoint, provider: 'gsm' }); n++; continue; }
      const m = byPid(x.user_id ?? x.id ?? x.message_id ?? x.messageId ?? x.request_id); if (!m) continue;
      const s = String(x.status ?? x.delivery_status ?? x.result ?? '').toLowerCase();
      setStatus(m.id, /deliv|success|^0$|^delivrd/.test(s) ? 'delivered' : /fail|undeliv|reject|expired|error/.test(s) ? 'failed' : 'sent', /fail|undeliv|reject|expired|error/.test(s) ? s : null); n++;
    }
    return { ok: true, n };
  }
  throw new Error('Unknown hook');
}

// ---------- tracking & reports ----------
const pct = (a, b) => b ? Math.round(a * 1000 / b) / 10 : 0;
function agentRows(from, to, filter = {}) {
  let us = "SELECT id,name,team FROM users WHERE role IN ('agent','supervisor','admin') AND active=1"; const p = [];
  if (filter.team) { us += ' AND team=?'; p.push(filter.team); }
  const users = db.prepare(us).all(...p);
  const agg = Object.fromEntries(db.prepare(`SELECT user_id,
      SUM(channel='sms' AND direction='out') sms, SUM(channel='sms' AND direction='out' AND (status IN ('delivered','read','replied') OR delivered_at IS NOT NULL)) sms_del, SUM(channel='sms' AND direction='out' AND status='failed') sms_fail,
      SUM(channel='whatsapp' AND direction='out' AND provider<>'click') wa, SUM(channel='whatsapp' AND direction='out' AND provider<>'click' AND (status IN ('delivered','read','replied') OR delivered_at IS NOT NULL)) wa_del, SUM(channel='whatsapp' AND direction='out' AND provider<>'click' AND read_at IS NOT NULL) wa_read, SUM(channel='whatsapp' AND direction='out' AND status='failed') wa_fail,
      SUM(provider='click') click, SUM(direction='out' AND status='replied') replied, SUM(direction='in') inbound, SUM(direction='in' AND seen=0) unread, COUNT(DISTINCT CASE WHEN direction='out' THEN lead_id END) leads
    FROM messages WHERE created_at>=? AND created_at<? GROUP BY user_id`).all(from, to).map(r => [r.user_id, r]));
  const conv = Object.fromEntries(db.prepare(`SELECT m.user_id, COUNT(DISTINCT m.lead_id) n FROM messages m JOIN calls c ON c.lead_id=m.lead_id AND c.start>m.created_at AND c.start<m.created_at+7*86400000 AND c.status_id IN (6,7,8,9,10,21)
    WHERE m.direction='out' AND m.created_at>=? AND m.created_at<? GROUP BY m.user_id`).all(from, to).map(r => [r.user_id, r.n]));
  const wac = Object.fromEntries(db.prepare(`SELECT user_id, COUNT(*) n, SUM(result='connected') conn, SUM(COALESCE(talk_sec,0)) talk FROM calls WHERE start>=? AND start<? AND extra LIKE '%"mode":"whatsapp"%' GROUP BY user_id`).all(from, to).map(r => [r.user_id, r]));
  return users.map(u => { const a = agg[u.id] || {}; const out = (a.sms || 0) + (a.wa || 0); const w = wac[u.id] || {};
    return { id: u.id, name: u.name, team: u.team, sms: a.sms || 0, sms_delivered: a.sms_del || 0, sms_failed: a.sms_fail || 0, sms_delivery_pct: pct(a.sms_del || 0, a.sms || 0),
      wa: a.wa || 0, wa_delivered: a.wa_del || 0, wa_read: a.wa_read || 0, wa_failed: a.wa_fail || 0, wa_read_pct: pct(a.wa_read || 0, a.wa_del || 0), click_chats: a.click || 0,
      wa_calls: w.n || 0, wa_calls_connected: w.conn || 0, wa_call_talk: w.talk || 0, replies: a.inbound || 0, reply_pct: pct(a.replied || 0, out), unread: a.unread || 0, leads: a.leads || 0, appointments_7d: conv[u.id] || 0 }; })
    .filter(r => r.sms || r.wa || r.click_chats || r.replies || r.wa_calls || (filter.all && users.length));
}
function report(Q) {
  const from = +Q.from || today0(), to = +Q.to || now() + 1;
  const rows = agentRows(from, to, Q);
  const T = rows.reduce((t, r) => { for (const k of ['sms', 'sms_delivered', 'sms_failed', 'wa', 'wa_delivered', 'wa_read', 'wa_failed', 'click_chats', 'wa_calls', 'wa_calls_connected', 'wa_call_talk', 'replies', 'leads', 'appointments_7d']) t[k] = (t[k] || 0) + r[k]; return t; }, {});
  T.sms_delivery_pct = pct(T.sms_delivered || 0, T.sms || 0); T.wa_read_pct = pct(T.wa_read || 0, T.wa_delivered || 0);
  T.optouts = db.prepare('SELECT COUNT(*) n FROM msg_optout WHERE at>=? AND at<?').get(from, to).n;
  const templates = db.prepare(`SELECT t.id, t.channel, t.name, COUNT(m.id) sent, SUM(m.status IN ('delivered','read','replied')) delivered, SUM(m.read_at IS NOT NULL) read, SUM(m.status='replied') replied, SUM(m.status='failed') failed
    FROM msg_templates t LEFT JOIN messages m ON m.template_id=t.id AND m.created_at>=? AND m.created_at<? GROUP BY t.id ORDER BY sent DESC`).all(from, to)
    .map(r => Object.assign(r, { delivered: r.delivered || 0, read: r.read || 0, replied: r.replied || 0, failed: r.failed || 0, delivery_pct: pct(r.delivered || 0, r.sent), reply_pct: pct(r.replied || 0, r.sent) }));
  const sims = db.prepare(`SELECT port, COUNT(*) sent, SUM(status IN ('delivered','read','replied')) delivered, SUM(status='failed') failed FROM messages WHERE channel='sms' AND direction='out' AND provider='gsm' AND created_at>=? AND created_at<? GROUP BY port ORDER BY port`).all(from, to)
    .map(r => Object.assign(r, { delivered: r.delivered || 0, failed: r.failed || 0, delivery_pct: pct(r.delivered || 0, r.sent) }));
  const hourly = db.prepare(`SELECT CAST(((created_at+19800000)/3600000)%24 AS INT) h, SUM(channel='sms' AND direction='out') sms, SUM(channel='whatsapp' AND direction='out') wa, SUM(direction='in') replies FROM messages WHERE created_at>=? AND created_at<? GROUP BY h ORDER BY h`).all(from, to);
  return { rows, total: T, templates, sims, hourly };
}
let _sum = { t: 0, v: null };
function summary() {   // for the wallboard — cached 3 s
  if (now() - _sum.t < 3000 && _sum.v) return _sum.v;
  const d0 = today0();
  const r = db.prepare(`SELECT SUM(channel='sms' AND direction='out') sms, SUM(channel='whatsapp' AND direction='out') wa, SUM(direction='in') replies, SUM(direction='out' AND status='failed') failed, SUM(direction='out' AND status IN ('queued','sent')) pending FROM messages WHERE created_at>=?`).get(d0);
  _sum = { t: now(), v: { sms: r.sms || 0, wa: r.wa || 0, replies: r.replies || 0, failed: r.failed || 0, pending: r.pending || 0, smsMode: S('sms_mode'), waMode: S('wa_mode') } };
  return _sum.v;
}
const unread = uid => db.prepare("SELECT COUNT(*) n FROM messages WHERE user_id=? AND direction='in' AND seen=0").get(uid).n;

// demo traffic: simulated agents send the message a real agent would after each call outcome
function attach(e) {
  engine = e;
  e.on('disposed', ({ call, res, agent }) => {
    try {
      if (!agent || !agent.bot || S('sim_msgs') !== '1' || !res || !call.lead) return;
      if (S('wa_mode') !== 'simulate' && S('sms_mode') !== 'simulate') return;
      const st = res.statusId; const pickT = (ch, name) => db.prepare('SELECT id FROM msg_templates WHERE channel=? AND name=? AND active=1').get(ch, name);
      const u = { id: agent.id, role: 'agent' }; let job = null;
      if (st === 4 && Math.random() < 0.8) job = { channel: 'whatsapp', t: pickT('whatsapp', 'Photo request (HT)') };
      else if (st === 6) job = Math.random() < 0.6 ? { channel: 'whatsapp', t: pickT('whatsapp', 'Consultation confirmed') } : { channel: 'sms', t: pickT('sms', 'Appointment reminder') };
      else if ((st === 3 || st === 5) && Math.random() < 0.25) job = { channel: 'whatsapp', t: pickT('whatsapp', 'Procedure information') };
      if (!job || !job.t) return;
      const lead = db.prepare('SELECT * FROM leads WHERE id=?').get(call.lead.id); if (!lead || lead.assigned_user_id !== agent.id) db.prepare('UPDATE leads SET assigned_user_id=COALESCE(assigned_user_id,?) WHERE id=?').run(agent.id, call.lead.id);
      send(u, { leadId: call.lead.id, channel: job.channel, templateId: job.t.id, vars: { clinic: 'Sarabha Nagar', date: 'Sat 11:30 am', link: 'akclinics.org/l' } }).catch(() => {});
    } catch (err) { /* demo only */ }
  });
  e.on('autolog', ({ call }) => {   // not-connected call on a simulated agent's lead → "tried calling you" SMS sometimes
    try {
      const agent = call.lead && e.agents.get(call.lead.assigned_user_id);
      if (!agent || !agent.bot || S('sim_msgs') !== '1' || S('sms_mode') !== 'simulate' || !call.lead || Math.random() > 0.08) return;
      const t = db.prepare("SELECT id FROM msg_templates WHERE channel='sms' AND name='Missed call – call back'").get(); if (!t) return;
      send({ id: agent.id, role: 'agent' }, { leadId: call.lead.id, channel: 'sms', templateId: t.id, vars: { callback: S('msg_callback_number') || '1800 XXX XXXX' } }).catch(() => {});
    } catch (err) { /* demo only */ }
  });
}
module.exports = { waLink, attach, send, hook, report, summary, unread, inbound, optedOut, sessionOpen, varsOf, VARS, S, last10, smsPortCounts, setStatus };
