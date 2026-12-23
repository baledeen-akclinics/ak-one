// AK Dialer Pro — HTTP server (no external dependencies: Node.js 22+ only)
'use strict';
process.removeAllListeners('warning'); process.on('warning', w => { if (w.name !== 'ExperimentalWarning') console.warn(w); });
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { db, DATA_DIR, DB_FILE, hashPassword, checkPassword, getSetting, setSetting, audit, TEAMS } = require('./db');
const upgrade = require('./upgrade');   // schema upgrades + recovery after crash/restart (before the engine starts)
const { Engine, S, LOST } = require('./engine');
const reports = require('./reports');
const crm = require('./crm');
const maint = require('./maintenance');
const gsm = require('./gsm');
const msg = require('./messaging');
const activity = require('./activity');
const wa = require('./waactivity');
const { SimulatorDriver } = require('./telephony/simulator');
const { AsteriskDriver } = require('./telephony/asterisk');

const PORT = +process.env.PORT || +getSetting('port') || 8080;
const PUB = path.join(__dirname, '..', 'public');
const VERSION = require('../package.json').version;

const engine = new Engine();
engine.setDriver(getSetting('telephony_driver') === 'asterisk' ? new AsteriskDriver() : new SimulatorDriver());
crm.attach(engine);
msg.attach(engine);
upgrade.autoImport(crm);
gsm.monitor(engine);
setInterval(() => { try { engine.tick(); } catch (e) { console.error('[tick]', e); } }, 1000);
// nightly-style housekeeping: sessions older than 14 days, automatic backup every 6 hours
setInterval(() => { db.prepare('DELETE FROM sessions WHERE last_seen<?').run(Date.now() - 14 * 86400000); }, 3600000);
setInterval(backup, 6 * 3600000);
maint.schedule(engine);
function backup() { return maint.backup(); }
function _oldBackup() { const f = path.join(DATA_DIR, 'backups', 'akdialer-' + new Date().toISOString().slice(0, 13).replace(/[:T]/g, '-') + '.db'); try { db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`); const all = fs.readdirSync(path.join(DATA_DIR, 'backups')).sort(); while (all.length > 28) fs.unlinkSync(path.join(DATA_DIR, 'backups', all.shift())); } catch (e) { console.error('[backup]', e.message); } return f; }

// ---------------- helpers ----------------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
function send(res, code, body, type = 'application/json; charset=utf-8', extra = {}) { res.writeHead(code, Object.assign({ 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, extra)); res.end(type.startsWith('application/json') ? JSON.stringify(body) : body); }
const ok = (res, b = { ok: true }) => send(res, 200, b);
const fail = (res, code, msg) => send(res, code, { error: msg });
function body(req) { return new Promise((resolve, reject) => { let d = ''; req.on('data', c => { d += c; if (d.length > 25e6) { reject(new Error('Payload too large')); req.destroy(); } }); req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch (e) { reject(new Error('Invalid JSON')); } }); }); }
function cookies(req) { return Object.fromEntries(String(req.headers.cookie || '').split(';').map(s => s.trim().split('=')).filter(x => x[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))])); }
function sessionUser(req) {
  const tok = cookies(req).akd; if (!tok) return null;
  const s = db.prepare('SELECT * FROM sessions WHERE token=?').get(tok); if (!s) return null;
  const u = db.prepare('SELECT id,username,name,role,team,extension,crm_user_id,must_change,active,is_tl FROM users WHERE id=?').get(s.user_id);
  if (!u || !u.active) return null;
  if (Date.now() - s.last_seen > 60000) db.prepare('UPDATE sessions SET last_seen=? WHERE token=?').run(Date.now(), tok);
  return u;
}
const maskOn = u => u.role !== 'admin' && getSetting('mask_numbers') === '1';
const mask = (p, u) => !p ? p : maskOn(u) ? 'xxxxxx' + String(p).slice(-4) : String(p);
const ROLE = { admin: 4, supervisor: 3, qa: 2, agent: 1 };
const need = (u, ...roles) => u && roles.includes(u.role);
const loginAttempts = new Map();

// ---------------- live stream (Server-Sent Events) ----------------
const clients = new Set();
function snapshotFor(u) {
  const snap = engine.snapshot();
  const m = c => c ? Object.assign({}, c, { phone: mask(c.phone, u) }) : c;
  if (u.role === 'agent') {
    const a = engine.agents.get(u.id); const call = a && a.callId ? engine.calls.get(a.callId) : null;
    let lead = null; if (call && call.lead) { lead = db.prepare('SELECT * FROM leads WHERE id=?').get(call.lead.id); if (lead) lead.phone = mask(lead.phone, u); }
    const camp = a && a.campaignId ? engine.camp.get(a.campaignId) : null;
    return { t: snap.t, agents: u.is_tl ? snap.agents.filter(x => x.team && x.team === u.team).map(x => ({ id: x.id, name: x.name, team: x.team, state: x.state, since: x.since, reason: x.reason, bot: x.bot, call: x.call ? { mode: x.call.mode } : null })) : undefined, me: a ? { state: a.state, since: a.since, reason: a.reason, campaignId: a.campaignId, pauseAfterCall: a.pauseAfterCall, bot: a.bot, lastCallEnd: a.lastCallEnd } : null,
      call: call ? { id: call.id, dir: call.dir, state: call.state, phone: mask(call.phone, u), start: call.start, connect: call.connect, end: call.end, mode: call.mode, queueWait: call.queuedAt && call.agentRingAt ? Math.round((call.agentRingAt - call.queuedAt) / 1000) : null } : null,
      lead, script: camp ? camp.c.script : '', campaignName: camp ? camp.c.name : '', wrapup: camp ? camp.c.wrapup_sec : 90,
      notes: db.prepare('SELECT * FROM notes WHERE to_user=? AND read=0 ORDER BY ts DESC LIMIT 5').all(u.id),
      peers: snap.agents.filter(x => x.state === 'IDLE' && x.id !== u.id).map(x => ({ id: x.id, name: x.name })).slice(0, 40),
      queue: snap.calls.filter(c => c.state === 'queued').length, msgUnread: msg.unread(u.id),
      preview: a && a.preview ? (() => { const l = db.prepare('SELECT * FROM leads WHERE id=?').get(a.preview.leadId); if (!l) return null; l.phone = mask(l.phone, u); const cp = engine.camp.get(a.preview.campaignId); return { lead: l, at: a.preview.at, autoSec: a.preview.autoSec, left: a.preview.autoSec ? Math.max(0, Math.ceil(a.preview.autoSec - engine.previewAge(a))) : null, held: a.preview.holdWhy || null, campaign: cp ? cp.c.name : '', script: cp ? cp.c.script : '' }; })() : null };
  }
  snap.agents.forEach(a => { if (a.call) a.call.phone = mask(a.call.phone, u); });
  snap.calls = snap.calls.map(m); snap.msg = msg.summary();
  return snap;
}
setInterval(() => { for (const c of clients) { try { c.res.write(`data: ${JSON.stringify(snapshotFor(c.u))}\n\n`); } catch (e) {} } }, 1000);
function stream(req, res, u) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write('retry: 3000\n\n');
  const c = { u, res }; clients.add(c);
  const a = engine.agents.get(u.id);
  if (a && u.role === 'agent') { a.online++; if (a.bot) { a.bot = false; if (!a.callId && a.state !== S.OFF) engine.setState(a, S.OFF); } clearTimeout(a.offTimer); }
  req.on('close', () => {
    clients.delete(c);
    if (a && u.role === 'agent') { a.online = Math.max(0, a.online - 1); if (!a.online) a.offTimer = setTimeout(() => { if (!a.online && a.state !== S.OFF && !a.bot) { engine.autoLogout(a); if (a.state === S.OFF) audit(u.id, 'auto-logout', 'browser disconnected 2 min'); } }, 120000); }
  });
}
// ---------------- API ----------------
async function api(req, res, url) {
  const p = url.pathname; const M = req.method; const Q = Object.fromEntries(url.searchParams);
  if (p === '/api/health') return ok(res, { ok: true, version: VERSION, driver: engine.driver.status(), uptime: process.uptime() });
  if (p === '/api/login' && M === 'POST') {
    const b = await body(req); const key = (req.socket.remoteAddress || '') + ':' + b.username;
    const la = loginAttempts.get(key) || { n: 0, t: 0 }; if (la.n >= 5 && Date.now() - la.t < 300000) return fail(res, 429, 'Too many attempts — wait 5 minutes');
    const u = db.prepare('SELECT * FROM users WHERE username=? AND active=1').get(String(b.username || '').trim().toLowerCase());
    if (!u || !checkPassword(String(b.password || ''), u.pass_hash)) { loginAttempts.set(key, { n: la.n + 1, t: Date.now() }); audit(u && u.id, 'login-failed', b.username); return fail(res, 401, 'Wrong username or password'); }
    loginAttempts.delete(key);
    const tok = crypto.randomBytes(24).toString('hex'); db.prepare('INSERT INTO sessions(token,user_id,created_at,last_seen) VALUES(?,?,?,?)').run(tok, u.id, Date.now(), Date.now());
    audit(u.id, 'signin', req.socket.remoteAddress);
    return send(res, 200, { ok: true, user: { id: u.id, username: u.username, name: u.name, role: u.role, team: u.team, must_change: u.must_change } }, undefined, { 'Set-Cookie': `akd=${tok}; HttpOnly; SameSite=Strict; Path=/; Max-Age=1209600` });
  }
  if (p === '/api/wa-counter') {   // "AK WhatsApp Counter" extension on agent PCs — key-protected, numbers only
    if (M === 'OPTIONS') return send(res, 204, '', 'text/plain', { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST' });
    if (M !== 'POST') return fail(res, 405, 'Use POST');
    let raw = ''; await new Promise(r => { req.on('data', c => { raw += c; if (raw.length > 20000) req.destroy(); }); req.on('end', r); });
    let b = {}; try { b = JSON.parse(raw || '{}'); } catch (e) { return fail(res, 400, 'Bad JSON'); }
    const r = wa.fromExtension(b); return send(res, r.error ? 403 : 200, r.error ? { error: r.error } : r, undefined, { 'Access-Control-Allow-Origin': '*' });
  }
  if (p.startsWith('/api/hooks/')) {   // SMS gateway / DLT provider / WATI callbacks — token-protected, no session
    let b = {}; const raw = M === 'POST' ? await new Promise(r => { let d = ''; req.on('data', c => { d += c; if (d.length > 1e6) req.destroy(); }); req.on('end', () => r(d)); }) : '';
    try { b = raw ? JSON.parse(raw) : {}; } catch (e) { b = Object.fromEntries(new URLSearchParams(raw)); }
    if (M === 'GET') b = Object.assign({}, Q, b);
    try { return ok(res, msg.hook(p.slice(11), b, Q)); } catch (e) { return fail(res, e.code || 400, e.message); }
  }
  const u = sessionUser(req);
  if (!u) return fail(res, 401, 'Please sign in');
  if (p === '/api/me') return ok(res, { waKey: u.role === 'agent' ? wa.keyFor(u.id) : undefined, waCfg: wa.config(), isTl: !!u.is_tl, intl: u.is_tl ? gsm.intlFree() : undefined, activity: activity.config(), waNumber: (db.prepare('SELECT wa_number FROM users WHERE id=?').get(u.id) || {}).wa_number || null, waTarget: msg.S('wa_click_target'), user: u, company: getSetting('company'), version: VERSION, teams: TEAMS, breaks: JSON.parse(getSetting('breaks')), qaForm: JSON.parse(getSetting('qa_form')), driver: engine.driver.status().driver, recordingNotice: getSetting('recording_notice'), campaigns: u.role === 'agent' ? engine.agentCampaigns(engine.agents.get(u.id)).map(c => ({ id: c.id, name: c.name, type: c.type, status: c.status })) : undefined });
  if (p === '/api/signout' && M === 'POST') { db.prepare('DELETE FROM sessions WHERE token=?').run(cookies(req).akd); return send(res, 200, { ok: true }, undefined, { 'Set-Cookie': 'akd=; Path=/; Max-Age=0' }); }
  if (p === '/api/password' && M === 'POST') {
    const b = await body(req); const row = db.prepare('SELECT pass_hash FROM users WHERE id=?').get(u.id);
    if (!checkPassword(String(b.old || ''), row.pass_hash)) return fail(res, 400, 'Current password is wrong');
    if (!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(b.new || '')) return fail(res, 400, 'Use at least 8 characters with letters and numbers');
    db.prepare('UPDATE users SET pass_hash=?, must_change=0 WHERE id=?').run(hashPassword(b.new), u.id); audit(u.id, 'password-changed', ''); return ok(res);
  }
  if (p === '/api/stream') return stream(req, res, u);

  // ---- agent actions ----
  if (p.startsWith('/api/agent/')) {
    const act = p.slice(11);
    if (M !== 'POST' && !['calls', 'stats', 'leads', 'history', 'intl-status', 'qa'].includes(act)) return fail(res, 405, 'Use POST');
    const b = M === 'POST' ? await body(req) : {};
    const uid = u.id;
    switch (act) {
      case 'login': engine.login(uid, { campaignId: b.campaignId }); return ok(res);
      case 'logout': engine.logout(uid); return ok(res);
      case 'ready': engine.ready(uid); return ok(res);
      case 'pause': engine.pause(uid, b.reason); return ok(res);
      case 'campaign': engine.switchCampaign(uid, b.campaignId); return ok(res);
      case 'dial': { const c = engine.manualDial(uid, b); return ok(res, { callId: c && c.id }); }
      case 'answer': engine.answerInbound(uid); return ok(res);
      case 'hold': engine.hold(uid); return ok(res);
      case 'hangup': engine.hangup(uid); return ok(res);
      case 'transfer': engine.transfer(uid, b.toUserId); return ok(res);
      case 'dispose': engine.dispose(uid, b); return ok(res);
      case 'wa-call': {
        const lead = db.prepare('SELECT * FROM leads WHERE id=?').get(+b.leadId); if (!lead) return fail(res, 404, 'Lead not found');
        if (lead.assigned_user_id !== uid && lead.callback_user_id !== uid) return fail(res, 403, 'You can WhatsApp-call only your own leads');
        if (msg.optedOut(lead.phone, 'whatsapp')) return fail(res, 400, 'Customer has opted out of WhatsApp');
        const c = engine.whatsappCall(uid, lead.id); return ok(res, { callId: c.id, url: msg.waLink(lead.phone) });
      }
      case 'activity': {
        if (b.missing) { activity.missing(uid, b.missing); const a = engine.agents.get(uid); if (a && a.state !== 'OFF') engine.alert('trk-' + uid, a, 'warn', `${a.name}: PC activity tracker not running (${String(b.missing).slice(0, 40)})`); return ok(res); }
        activity.save(uid, b); if (b.waDesk) wa.fromDesktop(uid, Object.assign({ day: b.day }, b.waDesk)); const cfg = activity.config(); const a = engine.agents.get(uid);
        if (a && (+(b.totals || {}).nonwork || 0) > cfg.nonworkAlertMin * 60) engine.alert('nw-' + uid + '-' + Math.floor(((b.totals || {}).nonwork || 0) / 600), a, 'warn', `${a.name}: ${Math.round(b.totals.nonwork / 60)} min on non-work apps/sites today`);
        return ok(res);
      }
      case 'auto-answer': { const a = engine.agents.get(uid); if (a) a.autoAnswer = !!b.on; return ok(res, { on: !!(a && a.autoAnswer) }); }
      case 'preview-call': { const c = engine.previewCall(uid); return ok(res, { callId: c.id }); }
      case 'preview-skip': engine.previewSkip(uid, b.reason); return ok(res);
      case 'preview-hold': engine.previewHold(uid, !!b.hold, String(b.why || '').slice(0, 20)); return ok(res);
      case 'intl-dial': { const c = engine.intlDial(uid, b); return ok(res, { callId: c.id }); }
      case 'intl-status': return ok(res, gsm.intlFree());
      case 'wa-answered': engine.whatsappAnswered(uid); return ok(res);
      case 'wa-noanswer': engine.whatsappNoAnswer(uid, b.result); return ok(res);
      case 'screen': { const a = engine.agents.get(uid); if (a) a.screenReport = b.screen === 'hidden' ? 'non-work' : 'crm'; return ok(res); }
      case 'note-read': db.prepare('UPDATE notes SET read=1 WHERE to_user=?').run(uid); return ok(res);
      case 'leads': {
        const f = Q.filter || 'due'; const now = Date.now(); let w = 'l.assigned_user_id=? OR l.callback_user_id=?'; const pa = [uid, uid];
        let extra = " AND l.status IN ('new','retry','callback')";
        let intlW = ' AND COALESCE(l.is_intl,0)=0'; if (f === 'intl') { if (!u.is_tl) return fail(res, 403, 'Team Leaders only'); intlW = ' AND l.is_intl=1'; }
        if (f === 'due') { extra += ' AND l.next_attempt_at<=?'; pa.push(now); } else if (f === 'callbacks') extra = " AND l.status='callback'"; else if (f === 'closed') extra = " AND l.status NOT IN ('new','retry','callback')"; else if (f === 'all') extra = '';
        let sql = `SELECT l.*, c.name campaign FROM leads l LEFT JOIN campaigns c ON c.id=l.campaign_id WHERE (${w})${extra}${intlW}`;
        if (Q.q) { sql += ' AND (l.name LIKE ? OR l.phone LIKE ? OR l.city LIKE ? OR l.crm_lead_id = ?)'; pa.push('%' + Q.q + '%', '%' + Q.q + '%', '%' + Q.q + '%', +Q.q || -1); }
        const rows = db.prepare(sql + ' ORDER BY (l.status=\'callback\') DESC, l.next_attempt_at, l.priority, l.id LIMIT 300').all(...pa);
        const counts = db.prepare(`SELECT SUM(status IN ('new','retry','callback') AND next_attempt_at<=?) due, SUM(status='callback') callbacks, SUM(status IN ('new','retry','callback')) open, COUNT(*) total FROM leads WHERE assigned_user_id=? OR callback_user_id=?`).get(now, uid, uid);
        return ok(res, { rows: rows.map(r => Object.assign(r, { phone: mask(r.phone, u) })), counts });
      }
      case 'history': { const rows = db.prepare('SELECT c.*, u.name agent FROM calls c LEFT JOIN users u ON u.id=c.user_id WHERE lead_id=? ORDER BY start DESC LIMIT 30').all(+Q.leadId); return ok(res, rows.map(r => Object.assign(r, { phone: mask(r.phone, u) }))); }
      case 'calls': { const rows = db.prepare("SELECT c.*, l.name lead_name, l.crm_lead_id FROM calls c LEFT JOIN leads l ON l.id=c.lead_id WHERE c.user_id=? AND c.start>=? ORDER BY c.start DESC LIMIT 60").all(uid, reports.range({}).from); return ok(res, rows.map(r => Object.assign(r, { phone: mask(r.phone, u) }))); }
      case 'stats': return ok(res, reports.agentMetrics(u, reports.range({}).from, Date.now()));
      case 'qa': return ok(res, db.prepare('SELECT r.*, u.name reviewer, c.start call_start, c.talk_sec FROM qa_reviews r LEFT JOIN users u ON u.id=r.reviewer_id LEFT JOIN calls c ON c.id=r.call_id WHERE r.agent_id=? ORDER BY r.created_at DESC LIMIT 50').all(uid));
      case 'qa-ack': db.prepare('UPDATE qa_reviews SET agent_ack=1 WHERE id=? AND agent_id=?').run(+b.id, uid); return ok(res);
    }
    return fail(res, 404, 'Unknown agent action');
  }
  // ---- supervisor / admin floor control ----
  if (p.startsWith('/api/sup/')) {
    if (!need(u, 'supervisor', 'admin')) return fail(res, 403, 'Supervisors only');
    if (M !== 'POST') return fail(res, 405, 'Use POST');
    const b = await body(req); const a = engine.agents.get(+b.userId);
    if (p === '/api/sup/monitor') { if (!['listen', 'whisper', 'barge'].includes(b.mode)) return fail(res, 400, 'Choose Listen, Whisper or Barge'); if (!engine.calls.has(b.callId) && !engine.calls.has(+b.callId)) return fail(res, 404, 'That call has ended'); }
    else if (!a) return fail(res, 404, 'Agent not found');
    switch (p.slice(9)) {
      case 'ready': engine.ready(a.id); audit(u.id, 'force-ready', a.name); return ok(res);
      case 'pause': engine.pause(a.id, b.reason || 'Meeting with TL'); audit(u.id, 'force-pause', a.name); return ok(res);
      case 'logout': engine.logout(a.id, u.id); return ok(res);
      case 'note': db.prepare('INSERT INTO notes(to_user,from_user,text,ts) VALUES(?,?,?,?)').run(a.id, u.id, String(b.text || '').slice(0, 500), Date.now()); return ok(res);
      case 'monitor': { const r = await engine.driver.monitor(b.callId, db.prepare('SELECT * FROM users WHERE id=?').get(u.id), b.mode); audit(u.id, 'monitor-' + b.mode, b.callId); return ok(res, r); }
    }
    return fail(res, 404, 'Unknown action');
  }
  // ---- campaigns ----
  if (p === '/api/campaigns' && M === 'GET') {
    if (u.role === 'agent') return fail(res, 403, 'Not allowed');
    const rows = db.prepare('SELECT * FROM campaigns ORDER BY id').all().map(c => Object.assign(c, { agents: db.prepare('SELECT user_id FROM campaign_agents WHERE campaign_id=?').all(c.id).map(r => r.user_id), leads: db.prepare("SELECT COUNT(*) total, SUM(status IN ('new','retry','callback')) open FROM leads WHERE campaign_id=?").get(c.id) }));
    return ok(res, rows);
  }
  let m;
  if ((m = p.match(/^\/api\/campaigns\/(\d+)\/(status|pacing)$/)) && M === 'POST') {
    if (!need(u, 'supervisor', 'admin')) return fail(res, 403, 'Supervisors only');
    const b = await body(req); const id = +m[1];
    if (m[2] === 'status') db.prepare('UPDATE campaigns SET status=? WHERE id=?').run(b.status === 'active' ? 'active' : 'paused', id);
    else db.prepare('UPDATE campaigns SET max_ratio=?, target_abandon=? WHERE id=?').run(Math.min(5, Math.max(1, +b.max_ratio || 2)), Math.min(10, Math.max(1, +b.target_abandon || 3)), id);
    engine.loadCampaigns(); audit(u.id, 'campaign-' + m[2], { id, ...b }); return ok(res);
  }
  if (p.startsWith('/api/campaigns') && !need(u, 'admin')) return fail(res, 403, 'Admin only');
  if (p === '/api/campaigns' && M === 'POST') {
    const b = await body(req); const f = ['name', 'type', 'status', 'ownership', 'max_ratio', 'target_abandon', 'ring_timeout', 'max_attempts', 'retry_minutes', 'start_time', 'end_time', 'caller_id', 'wrapup_sec', 'amd', 'recording', 'script', 'inbound_did', 'crm_sync', 'route', 'preview_sec', 'daily_reset', 'priority_agents', 'ivr_enabled', 'ivr_greeting', 'ivr_options', 'ivr_timeout'];
    if (!b.name) return fail(res, 400, 'Campaign name is required');
    if (!b.route) b.route = 'trunk';
    // inbound: up to 10 priority agents (in order) and an optional IVR menu (key 0–9 → inbound campaign)
    b.priority_agents = (Array.isArray(b.priority_agents) ? b.priority_agents : String(b.priority_agents || '').split(',')).map(Number).filter((x, i, a) => x > 0 && a.indexOf(x) === i).slice(0, 10).join(',');
    let io = {}; try { io = typeof b.ivr_options === 'object' && b.ivr_options ? b.ivr_options : JSON.parse(b.ivr_options || '{}'); } catch (e) { return fail(res, 400, 'IVR options are not valid'); }
    io = Object.fromEntries(Object.entries(io).filter(([k, v]) => /^[0-9]$/.test(k) && +v > 0).map(([k, v]) => [k, +v]));
    for (const v of Object.values(io)) { const t = db.prepare('SELECT type FROM campaigns WHERE id=?').get(v); if (!t || t.type !== 'inbound') return fail(res, 400, 'Each IVR key must lead to an inbound campaign'); }
    b.ivr_options = JSON.stringify(io); b.ivr_enabled = b.type === 'inbound' && +b.ivr_enabled && Object.keys(io).length ? 1 : 0;
    b.ivr_timeout = Math.min(20, Math.max(2, +b.ivr_timeout || 6)); b.ivr_greeting = String(b.ivr_greeting || 'akd-ivr-welcome').replace(/[^\w\-\/.]/g, '').slice(0, 120) || 'akd-ivr-welcome';
    if (b.priority_agents) { const bad = b.priority_agents.split(',').filter(id => !db.prepare("SELECT 1 FROM users WHERE id=? AND role='agent' AND active=1").get(+id)); if (bad.length) return fail(res, 400, 'Priority list contains a user who is not an active agent'); }
    if (b.inbound_did) { const mine = String(b.inbound_did).split(/[,\s]+/).filter(Boolean); for (const o of db.prepare("SELECT id, name, inbound_did FROM campaigns WHERE type='inbound' AND id<>? AND COALESCE(inbound_did,'')<>''").all(+b.id || 0)) { const dup = String(o.inbound_did).split(/[,\s]+/).find(x => mine.includes(x)); if (dup) return fail(res, 400, `Number ${dup} is already used by inbound campaign "${o.name}"`); } b.inbound_did = mine.join(', '); }
    if (b.type === 'predictive' && b.route !== 'trunk' && !getSetting('gsm_predictive_ack')) return fail(res, 400, 'Predictive dialing over GSM SIMs needs the one-time confirmation on the GSM Gateways page first');
    if (b.id) db.prepare(`UPDATE campaigns SET ${f.map(k => k + '=?').join(',')} WHERE id=?`).run(...f.map(k => b[k] ?? null), +b.id);
    else b.id = Number(db.prepare(`INSERT INTO campaigns(${f.join(',')},created_at) VALUES(${f.map(() => '?').join(',')},?)`).run(...f.map(k => b[k] ?? null), Date.now()).lastInsertRowid);
    if (Array.isArray(b.agents) && b.priority_agents) b.priority_agents.split(',').forEach(id => { if (!b.agents.map(Number).includes(+id)) b.agents.push(+id); });
    if (Array.isArray(b.agents)) { db.prepare('DELETE FROM campaign_agents WHERE campaign_id=?').run(b.id); const ins = db.prepare('INSERT OR IGNORE INTO campaign_agents(campaign_id,user_id) VALUES(?,?)'); b.agents.forEach(id => ins.run(b.id, +id)); }
    engine.loadCampaigns(); audit(u.id, 'campaign-save', { id: b.id, name: b.name }); return ok(res, { id: b.id });
  }
  if (p === '/api/campaigns/ivr-greeting' && M === 'POST') {
    const b = await body(req); const name = 'ivr-' + (+b.campaignId || 0) + '-' + Date.now().toString(36);
    const buf = Buffer.from(String(b.data || '').replace(/^data:[^,]*,/, ''), 'base64'); if (buf.length < 2000 || buf.length > 8e6) return fail(res, 400, 'Choose a WAV or MP3 file (max 8 MB)');
    const dir = getSetting('ivr_sound_dir') || '/var/lib/asterisk/sounds/akd'; const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { return fail(res, 500, 'Cannot write to ' + dir + ' — run update-asterisk.sh once'); }
    const src = path.join(dir, name + '.upload'); fs.writeFileSync(src, buf);
    const conv = spawnSync('sox', [src, '-r', '8000', '-c', '1', '-b', '16', path.join(dir, name + '.wav')], { timeout: 30000 });
    fs.unlinkSync(src);
    if (conv.status !== 0) return fail(res, 400, 'Could not convert the file (is it a WAV or MP3?)' + (conv.error ? ' — sox is not installed: run update-asterisk.sh' : ''));
    audit(u.id, 'ivr-greeting', name); return ok(res, { greeting: path.join(dir, name) });
  }
  if ((m = p.match(/^\/api\/campaigns\/(\d+)$/)) && M === 'DELETE') {
    const id = +m[1]; if (engine.snapshot().agents.some(a => a.campaignId === id && a.state !== 'OFF')) return fail(res, 400, 'Agents are logged into this campaign');
    db.prepare('DELETE FROM campaign_agents WHERE campaign_id=?').run(id); db.prepare("UPDATE leads SET status='archived' WHERE campaign_id=?").run(id); db.prepare('DELETE FROM campaigns WHERE id=?').run(id);
    engine.loadCampaigns(); audit(u.id, 'campaign-delete', id); return ok(res);
  }
  if ((m = p.match(/^\/api\/campaigns\/(\d+)\/leads$/)) && M === 'POST') {
    const b = await body(req); const cid = +m[1]; const r = importLeads(cid, b.csv || '', b.assign || 'round_robin'); audit(u.id, 'leads-upload', { campaign: cid, ...r }); return ok(res, r);
  }
  if ((m = p.match(/^\/api\/campaigns\/(\d+)\/redistribute$/)) && M === 'POST') {
    const b = await body(req); const cid = +m[1]; const ag = b.userIds && b.userIds.length ? b.userIds.map(Number) : db.prepare('SELECT user_id FROM campaign_agents WHERE campaign_id=?').all(cid).map(r => r.user_id);
    let sql = "SELECT id FROM leads WHERE campaign_id=? AND status IN ('new','retry')"; const pa = [cid]; if (b.fromUserId) { sql += ' AND assigned_user_id=?'; pa.push(+b.fromUserId); } else if (b.onlyUnassigned) sql += ' AND assigned_user_id IS NULL';
    const ids = db.prepare(sql).all(...pa).map(r => r.id); const up = db.prepare('UPDATE leads SET assigned_user_id=? WHERE id=?');
    db.exec('BEGIN'); ids.forEach((id, i) => up.run(b.pool ? null : ag[i % ag.length], id)); db.exec('COMMIT');
    audit(u.id, 'leads-redistribute', { campaign: cid, n: ids.length }); return ok(res, { moved: ids.length });
  }
  if ((m = p.match(/^\/api\/campaigns\/(\d+)\/recycle$/)) && M === 'POST') {
    const b = await body(req); const r = db.prepare(`UPDATE leads SET status='retry', attempts=0, next_attempt_at=0 WHERE campaign_id=? AND status IN (${(b.statuses || ['max_attempts']).map(() => '?').join(',')})`).run(+m[1], ...(b.statuses || ['max_attempts']));
    audit(u.id, 'leads-recycle', { campaign: +m[1], n: r.changes }); return ok(res, { recycled: r.changes });
  }
  if ((m = p.match(/^\/api\/campaigns\/(\d+)\/import-crm$/)) && M === 'POST') {
    const b = await body(req); try { const r = await crm.importFollowups({ campaignId: +m[1], date: b.date, statuses: b.statuses }); audit(u.id, 'crm-import', r); return ok(res, r); } catch (e) { return fail(res, 400, e.message); }
  }
  // ---- leads browse (admin / supervisor) ----
  if (p === '/api/leads' && M === 'GET') {
    if (!need(u, 'admin', 'supervisor')) return fail(res, 403, 'Not allowed');
    let sql = 'SELECT l.*, u.name owner FROM leads l LEFT JOIN users u ON u.id=l.assigned_user_id WHERE 1=1'; const pa = [];
    if (Q.campaignId) { sql += ' AND l.campaign_id=?'; pa.push(+Q.campaignId); } if (Q.status) { sql += ' AND l.status=?'; pa.push(Q.status); } if (Q.userId) { sql += ' AND l.assigned_user_id=?'; pa.push(+Q.userId); }
    if (Q.q) { sql += ' AND (l.name LIKE ? OR l.phone LIKE ?)'; pa.push('%' + Q.q + '%', '%' + Q.q + '%'); }
    const total = db.prepare(sql.replace('SELECT l.*, u.name owner', 'SELECT COUNT(*) n')).get(...pa).n;
    const rows = db.prepare(sql + ' ORDER BY l.id DESC LIMIT 200 OFFSET ?').all(...pa, (+Q.page || 0) * 200);
    const byStatus = Q.campaignId ? db.prepare('SELECT status, COUNT(*) n FROM leads WHERE campaign_id=? GROUP BY status').all(+Q.campaignId) : [];
    return ok(res, { total, rows: rows.map(r => Object.assign(r, { phone: mask(r.phone, u) })), byStatus });
  }
  // ---- users ----
  if (p === '/api/users' && M === 'GET') { if (!need(u, 'admin', 'supervisor', 'qa')) return fail(res, 403, 'Not allowed'); return ok(res, db.prepare('SELECT id,username,name,role,team,extension,crm_user_id,wa_number,is_tl,active,must_change,created_at FROM users ORDER BY CASE role WHEN \'admin\' THEN 0 WHEN \'supervisor\' THEN 1 WHEN \'qa\' THEN 2 ELSE 3 END, username').all()); }
  if (p.startsWith('/api/users') && !need(u, 'admin')) return fail(res, 403, 'Admin only');
  if (p === '/api/users' && M === 'POST') {
    const b = await body(req); const username = String(b.username || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) return fail(res, 400, 'Username: 3–30 letters/numbers');
    if (!['admin', 'supervisor', 'qa', 'agent'].includes(b.role)) return fail(res, 400, 'Invalid role');
    if (b.extension && db.prepare('SELECT id FROM users WHERE extension=? AND active=1 AND id<>?').get(String(b.extension), +b.id || 0)) return fail(res, 400, `Extension ${b.extension} is already used by another user`);
    try {
      if (b.id) { db.prepare('UPDATE users SET username=?, name=?, role=?, team=?, extension=?, crm_user_id=?, active=? WHERE id=?').run(username, b.name, b.role, b.team || null, b.extension || null, b.crm_user_id ? +b.crm_user_id : null, b.active ? 1 : 0, +b.id); }
      else { if (!b.password || b.password.length < 8) return fail(res, 400, 'Initial password: 8+ characters'); b.id = Number(db.prepare('INSERT INTO users(username,name,role,team,extension,crm_user_id,pass_hash,must_change,active,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(username, b.name, b.role, b.team || null, b.extension || null, b.crm_user_id ? +b.crm_user_id : null, hashPassword(b.password), 1, 1, Date.now()).lastInsertRowid); }
    } catch (e) { return fail(res, 400, /UNIQUE/.test(e.message) ? 'Username already exists' : e.message); }
    if (b.is_tl !== undefined) db.prepare('UPDATE users SET is_tl=? WHERE id=?').run(b.is_tl ? 1 : 0, +b.id);
    if (b.wa_number !== undefined) { const w = String(b.wa_number || '').replace(/\D/g, '').slice(-10); if (w && w.length !== 10) return fail(res, 400, 'WhatsApp number: 10 digits'); db.prepare('UPDATE users SET wa_number=? WHERE id=?').run(w || null, +b.id); }
    engine.loadAgents(); audit(u.id, 'user-save', { id: b.id, username }); return ok(res, { id: b.id });
  }
  if (p === '/api/users/import' && M === 'POST') {   // CSV: username,name,role,team,extension,crm_user_id,wa_number,team_leader,password
    if (!need(u, 'admin')) return fail(res, 403, 'Admin only');
    const b = await body(req); const lines = String(b.csv || '').replace(/\r/g, '').split('\n').filter(l => l.trim());
    if (lines.length < 2) return fail(res, 400, 'Paste a header row and at least one user');
    const head = lines[0].toLowerCase().split(',').map(h => h.trim()); const col = k => head.indexOf(k);
    if (col('username') < 0 || col('name') < 0) return fail(res, 400, 'The header row needs at least: username,name');
    const out = [], ins = db.prepare('INSERT INTO users(username,name,role,team,extension,crm_user_id,wa_number,is_tl,pass_hash,must_change,active,created_at) VALUES(?,?,?,?,?,?,?,?,?,1,1,?)');
    const exts = new Set(db.prepare('SELECT extension FROM users WHERE active=1 AND extension IS NOT NULL').all().map(r => String(r.extension)));
    for (const ln of lines.slice(1)) {
      const v = ln.split(',').map(x => x.trim()); const g = k => col(k) >= 0 ? (v[col(k)] || '') : '';
      const username = g('username').toLowerCase(), role = (g('role') || 'agent').toLowerCase(), ext = g('extension'), wa = g('wa_number').replace(/\D/g, '').slice(-10);
      const pw = g('password') || ('Ak' + crypto.randomBytes(4).toString('hex') + '@1');
      const err = !/^[a-z0-9._-]{3,30}$/.test(username) ? 'username: 3–30 letters/numbers' : !g('name') ? 'name missing' : !['admin', 'supervisor', 'qa', 'agent'].includes(role) ? 'role must be agent, supervisor, qa or admin'
        : ext && !/^\d{3,6}$/.test(ext) ? 'extension: 3–6 digits' : ext && exts.has(ext) ? `extension ${ext} already used` : wa && wa.length !== 10 ? 'wa_number: 10 digits' : pw.length < 8 ? 'password: 8+ characters' : null;
      if (err) { out.push({ username, ok: false, error: err }); continue; }
      try { ins.run(username, g('name'), role, g('team') || null, ext || null, g('crm_user_id') ? +g('crm_user_id') : null, wa || null, /^(1|y|yes|true)$/i.test(g('team_leader')) ? 1 : 0, hashPassword(pw), Date.now()); if (ext) exts.add(ext); out.push({ username, name: g('name'), ok: true, password: pw }); }
      catch (e) { out.push({ username, ok: false, error: /UNIQUE/.test(e.message) ? 'username already exists' : e.message }); }
    }
    engine.loadAgents(); audit(u.id, 'users-import', { added: out.filter(r => r.ok).length, failed: out.filter(r => !r.ok).length });
    return ok(res, { added: out.filter(r => r.ok).length, rows: out });
  }
  if ((m = p.match(/^\/api\/users\/(\d+)\/reset-password$/)) && M === 'POST') { const b = await body(req); if (!b.password || b.password.length < 8) return fail(res, 400, '8+ characters'); db.prepare('UPDATE users SET pass_hash=?, must_change=1 WHERE id=?').run(hashPassword(b.password), +m[1]); db.prepare('DELETE FROM sessions WHERE user_id=?').run(+m[1]); audit(u.id, 'password-reset', +m[1]); return ok(res); }
  // ---- DNC ----
  if (p === '/api/dnc') {
    if (!need(u, 'admin', 'supervisor')) return fail(res, 403, 'Not allowed');
    if (M === 'GET') return ok(res, db.prepare('SELECT d.*, u.name by_name FROM dnc d LEFT JOIN users u ON u.id=d.added_by ORDER BY added_at DESC LIMIT 1000').all().map(r => Object.assign(r, { phone: mask(r.phone, u) })));
    const b = await body(req); const nums = String(b.phones || '').split(/[\s,;]+/).map(x => x.replace(/\D/g, '').slice(-10)).filter(x => x.length === 10);
    if (M === 'POST') { const ins = db.prepare('INSERT OR IGNORE INTO dnc(phone,reason,added_by,added_at) VALUES(?,?,?,?)'); nums.forEach(n => ins.run(n, b.reason || 'Requested', u.id, Date.now())); db.prepare(`UPDATE leads SET status='dnc' WHERE substr(phone,-10) IN (${nums.map(() => '?').join(',') || "''"})`).run(...nums); audit(u.id, 'dnc-add', nums.length); return ok(res, { added: nums.length }); }
    if (M === 'DELETE' && need(u, 'admin')) { nums.forEach(n => db.prepare('DELETE FROM dnc WHERE phone=?').run(n)); audit(u.id, 'dnc-remove', nums.length); return ok(res); }
  }
  if (p === '/api/userwise') {   // one row per agent: time, calls by route, WhatsApp, SMS, CRM — for the User-wise view
    const tlTeam = u.role === 'agent' && u.is_tl ? u.team : null;   // a Team Leader sees their own team only
    if (!need(u, 'admin', 'supervisor', 'qa') && !tlTeam) return fail(res, 403, 'Not allowed');
    if (tlTeam) Q.team = tlTeam;
    const { from, to } = reports.range(Q); const qq = Object.assign({}, Q, { from, to });
    const prod = reports.productivity(qq).rows; const mr = Object.fromEntries(msg.report(qq).rows.map(r => [r.id, r]));
    const cr = Object.fromEntries(db.prepare(`SELECT user_id,
        SUM(port IS NOT NULL) gsm, SUM(port IS NOT NULL AND result='connected') gsm_conn,
        SUM(port IS NULL AND COALESCE(extra,'') NOT LIKE '%"mode":"whatsapp"%' AND direction='out') trunk, SUM(port IS NULL AND COALESCE(extra,'') NOT LIKE '%"mode":"whatsapp"%' AND direction='out' AND result='connected') trunk_conn,
        SUM(direction='in') inb, MAX(start) last_call FROM calls WHERE start>=? AND start<? GROUP BY user_id`).all(from, to).map(r => [r.user_id, r]));
    const wn = Object.fromEntries(db.prepare('SELECT id, wa_number FROM users').all().map(r => [r.id, r.wa_number])); const pa = activity.byUser(from, to); const wact = wa.byUser(from, to);
    const rows = prod.map(r => { const m = mr[r.id] || {}; const c = cr[r.id] || {};
      return Object.assign({}, r, { wa_number: wn[r.id] ? mask(wn[r.id], u) : null, gsm: c.gsm || 0, gsm_conn: c.gsm_conn || 0, trunk: c.trunk || 0, trunk_conn: c.trunk_conn || 0, inb: c.inb || 0, last_call: c.last_call || null,
        wa_calls: m.wa_calls || 0, wa_calls_connected: m.wa_calls_connected || 0, wa_call_talk: m.wa_call_talk || 0, pc: pa[r.id] || null, wact: wact[r.id] || null, own_wa: m.click_chats || 0, wa_api: m.wa || 0, wa_read: m.wa_read || 0, sms: m.sms || 0, sms_delivered: m.sms_delivered || 0, replies: m.replies || 0, unread: m.unread || 0, msg_appts: m.appointments_7d || 0 }); });
    rows.forEach(r => { const a = engine.agents.get(r.id); r.live = a ? { state: a.state, since: a.since, reason: a.reason, bot: !!a.bot } : null; });
    return ok(res, { from, to, rows, activityEnabled: activity.config().enabled, team: tlTeam });
  }
  // ---- SMS & WhatsApp ----
  if (p.startsWith('/api/msg/')) {
    const act = p.slice(9);
    if (M === 'GET' && ['send', 'seen', 'optout'].includes(act)) return fail(res, 405, 'Use POST');
    const b = M === 'POST' || M === 'PUT' ? await body(req) : {};
    const mrow = r => Object.assign(r, { phone: mask(r.phone, u) });
    if (act === 'config') return ok(res, { waTarget: msg.S('wa_click_target'), smsMode: msg.S('sms_mode'), waMode: msg.S('wa_mode'), smsRoute: msg.S('sms_route'), smsFree: msg.S('sms_free_text') === '1', waFree: msg.S('wa_free_text') === '1', click: msg.S('wa_click_allowed') === '1', hours: msg.S('msg_hours') });
    if (act === 'templates' && M === 'GET') { const rows = db.prepare(`SELECT * FROM msg_templates ${need(u, 'admin') && Q.all ? '' : 'WHERE active=1'} ORDER BY channel, name`).all(); rows.forEach(r => r.vars = msg.varsOf(r.body)); return ok(res, rows); }
    if (act === 'templates' && M === 'POST') {
      if (!need(u, 'admin')) return fail(res, 403, 'Admin only');
      const ch = b.channel === 'sms' ? 'sms' : 'whatsapp'; if (!String(b.name || '').trim() || !String(b.body || '').trim()) return fail(res, 400, 'Name and text are required');
      const bad = msg.varsOf(b.body).filter(v => !msg.VARS.includes(v)); if (bad.length) return fail(res, 400, 'Unknown placeholder: ' + bad.join(', ') + ' — use ' + msg.VARS.map(v => '{{' + v + '}}').join(' '));
      if (ch === 'whatsapp' && !String(b.wati_template || '').trim()) return fail(res, 400, 'WATI template name is required (exactly as approved in WATI)');
      const vals = [ch, String(b.name).trim(), String(b.body).trim(), b.category === 'promotional' ? 'promotional' : 'service', b.wati_template || null, b.dlt_template_id || null, b.active === undefined ? 1 : +b.active];
      if (b.id) db.prepare('UPDATE msg_templates SET channel=?,name=?,body=?,category=?,wati_template=?,dlt_template_id=?,active=? WHERE id=?').run(...vals, +b.id);
      else db.prepare('INSERT INTO msg_templates(channel,name,body,category,wati_template,dlt_template_id,active,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(...vals, u.id, Date.now());
      audit(u.id, 'msg-template-save', b.name); return ok(res);
    }
    if (act === 'send' && M === 'POST') { try { return ok(res, await msg.send(u, b)); } catch (e) { return fail(res, 400, e.message); } }
    if (act === 'lead') {
      const lead = db.prepare('SELECT * FROM leads WHERE id=?').get(+Q.leadId); if (!lead) return fail(res, 404, 'Lead not found');
      if (u.role === 'agent' && !(lead.assigned_user_id === u.id || lead.callback_user_id === u.id || (() => { const a = engine.agents.get(u.id); const c = a && a.callId && engine.calls.get(a.callId); return c && c.lead && c.lead.id === lead.id; })())) return fail(res, 403, 'Not your lead');
      const rows = db.prepare("SELECT m.*, us.name agent, t.name template FROM messages m LEFT JOIN users us ON us.id=m.user_id LEFT JOIN msg_templates t ON t.id=m.template_id WHERE m.phone=? ORDER BY m.created_at DESC LIMIT 100").all(msg.last10(lead.phone)).map(mrow);
      if (u.role === 'agent') db.prepare("UPDATE messages SET seen=1 WHERE phone=? AND direction='in' AND user_id=?").run(msg.last10(lead.phone), u.id);
      return ok(res, { lead: { id: lead.id, name: lead.name, phone: mask(lead.phone, u), procedure: lead.procedure, city: lead.city }, rows, optout: { sms: msg.optedOut(lead.phone, 'sms'), whatsapp: msg.optedOut(lead.phone, 'whatsapp') }, session: msg.sessionOpen(lead.phone) });
    }
    if (act === 'mine') {
      const f = Q.filter || 'all'; const from = Date.now() - (+Q.days || 7) * 86400000;
      let w = 'm.user_id=? AND m.created_at>=?'; if (f === 'replies') w += " AND m.direction='in'"; else if (f === 'unread') w += " AND m.direction='in' AND m.seen=0"; else if (f === 'failed') w += " AND m.status='failed'";
      const rows = db.prepare(`SELECT m.*, l.name lead_name, t.name template FROM messages m LEFT JOIN leads l ON l.id=m.lead_id LEFT JOIN msg_templates t ON t.id=m.template_id WHERE ${w} ORDER BY m.created_at DESC LIMIT 400`).all(u.id, from).map(mrow);
      const today = db.prepare("SELECT SUM(channel='sms' AND direction='out') sms, SUM(channel='whatsapp' AND direction='out') wa, SUM(direction='in') replies, SUM(direction='in' AND seen=0) unread, SUM(direction='out' AND status IN ('delivered','read','replied')) delivered, SUM(direction='out' AND read_at IS NOT NULL) read, SUM(direction='out' AND status='failed') failed FROM messages WHERE user_id=? AND created_at>=?").get(u.id, reports.range({}).from);
      return ok(res, { rows, today, caps: { sms: +msg.S('msg_agent_daily_sms'), wa: +msg.S('msg_agent_daily_wa') } });
    }
    if (act === 'seen' && M === 'POST') { db.prepare("UPDATE messages SET seen=1 WHERE user_id=? AND direction='in'" + (b.id ? ' AND id=?' : '')).run(...[u.id].concat(b.id ? [b.id] : [])); return ok(res); }
    if (act === 'optout' && M === 'POST') {
      const lead = b.leadId ? db.prepare('SELECT phone FROM leads WHERE id=?').get(+b.leadId) : null; const ph = msg.last10(lead ? lead.phone : b.phone); if (ph.length !== 10) return fail(res, 400, 'Number?');
      const ch = ['sms', 'whatsapp', 'all'].includes(b.channel) ? b.channel : 'all';
      if (b.remove) { if (!need(u, 'admin')) return fail(res, 403, 'Admin only'); db.prepare('DELETE FROM msg_optout WHERE phone=? AND channel=?').run(ph, ch); }
      else db.prepare('INSERT OR REPLACE INTO msg_optout(phone,channel,at,source,by_user) VALUES(?,?,?,?,?)').run(ph, ch, Date.now(), b.reason || 'Customer asked', u.id);
      audit(u.id, b.remove ? 'msg-optout-remove' : 'msg-optout', ch); return ok(res);
    }
    if (!need(u, 'admin', 'supervisor', 'qa')) return fail(res, 403, 'Not allowed');
    if (act === 'log') {
      const { from, to } = reports.range(Q); let w = 'm.created_at>=? AND m.created_at<?'; const pa = [from, to];
      if (Q.channel) { w += ' AND m.channel=?'; pa.push(Q.channel); } if (Q.userId) { w += ' AND m.user_id=?'; pa.push(+Q.userId); }
      if (Q.status) { if (Q.status === 'in') w += " AND m.direction='in'"; else { w += ' AND m.status=?'; pa.push(Q.status); } }
      if (Q.team) { w += ' AND us.team=?'; pa.push(Q.team); }
      const rows = db.prepare(`SELECT m.*, us.name agent, us.team, l.name lead_name, t.name template FROM messages m LEFT JOIN users us ON us.id=m.user_id LEFT JOIN leads l ON l.id=m.lead_id LEFT JOIN msg_templates t ON t.id=m.template_id WHERE ${w} ORDER BY m.created_at DESC LIMIT ${Q.format === 'csv' ? 50000 : 500}`).all(...pa).map(mrow);
      if (Q.format === 'csv') return send(res, 200, reports.toCSV([['id', 'Message'], ['created_at', 'Time', v => new Date(v).toISOString()], ['channel', 'Channel'], ['direction', 'Dir'], ['agent', 'Agent'], ['team', 'Team'], ['lead_name', 'Lead'], ['crm_lead_id', 'CRM lead'], ['phone', 'Number'], ['template', 'Template'], ['body', 'Text'], ['provider', 'Route'], ['port', 'SIM'], ['status', 'Status'], ['error', 'Error'], ['delivered_at', 'Delivered', v => v ? new Date(v).toISOString() : ''], ['read_at', 'Read', v => v ? new Date(v).toISOString() : ''], ['replied_at', 'Replied', v => v ? new Date(v).toISOString() : '']], rows), 'text/csv; charset=utf-8', { 'Content-Disposition': 'attachment; filename="messages.csv"' });
      return ok(res, rows);
    }
    if (act === 'optouts') return ok(res, db.prepare('SELECT o.*, us.name by_name FROM msg_optout o LEFT JOIN users us ON us.id=o.by_user ORDER BY at DESC LIMIT 500').all().map(r => Object.assign(r, { phone: mask(r.phone, u) })));
    if (act === 'sims') { const c = msg.smsPortCounts(); return ok(res, { counts: c, dailyCap: +msg.S('sms_port_daily_cap'), hourlyCap: +msg.S('sms_port_hourly_cap') }); }
    return fail(res, 404, 'Unknown');
  }
  // ---- settings / system ----
  if (p === '/api/settings') {
    if (!need(u, 'admin')) return fail(res, 403, 'Admin only');
    if (M === 'GET') { const rows = Object.fromEntries(db.prepare('SELECT key,value FROM settings').all().map(r => [r.key, /pass|secret/.test(r.key) && r.value ? '••••••' : r.value])); return ok(res, rows); }
    const b = await body(req); const before = getSetting('telephony_driver');
    for (const [k, v] of Object.entries(b)) { if (/pass|secret/.test(k) && v === '••••••') continue; if (k === 'wa_counter_secret') continue; setSetting(k, typeof v === 'object' ? JSON.stringify(v) : v); }
    if (getSetting('telephony_driver') !== before) { engine.setDriver(getSetting('telephony_driver') === 'asterisk' ? new AsteriskDriver() : new SimulatorDriver()); }
    audit(u.id, 'settings-save', Object.keys(b)); return ok(res);
  }
  if (p === '/api/settings/test-billing' && M === 'POST') { if (!need(u, 'admin')) return fail(res, 403, 'Admin only'); try { const r = await crm.testBilling(); return ok(res, r); } catch (e) { return fail(res, 400, e.message); } }
  if (p === '/api/settings/test-crm' && M === 'POST') { if (!need(u, 'admin')) return fail(res, 403, 'Admin only'); try { return ok(res, await crm.test()); } catch (e) { return fail(res, 400, e.message); } }
  if (p === '/api/telephony') return ok(res, engine.driver.status());
  if (p.startsWith('/api/gsm')) {
    if (!need(u, 'admin', 'supervisor')) return fail(res, 403, 'Not allowed');
    if (p === '/api/gsm' && M === 'GET') { const d = gsm.detail(); if (maskOn(u)) d.ports.forEach(x => { if (x.sim_number) x.sim_number = 'xxxxxx' + String(x.sim_number).slice(-4); }); return ok(res, d); }
    if (!need(u, 'admin')) return fail(res, 403, 'Admin only');
    if (M !== 'POST') return fail(res, 405, 'Use POST');
    const b = await body(req);
    const F = ['sim_number', 'operator', 'enabled', 'daily_cap', 'hourly_cap', 'min_gap_sec', 'note', 'intl', 'owner_user_id', 'inbound_campaign_id'];
    const upd = (id, o) => { const keys = F.filter(k => o[k] !== undefined && o[k] !== ''); if (!keys.length) return; db.prepare(`UPDATE gsm_ports SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`).run(...keys.map(k => ['owner_user_id', 'inbound_campaign_id'].includes(k) ? (+o[k] || null) : ['enabled', 'daily_cap', 'hourly_cap', 'min_gap_sec', 'intl'].includes(k) ? +o[k] : String(o[k])), id); };
    if (p === '/api/gsm/port') { upd(+b.id, b); audit(u.id, 'gsm-port-edit', b); return ok(res); }
    if (p === '/api/gsm/bulk') { const ids = b.ids && b.ids.length ? b.ids : db.prepare('SELECT id FROM gsm_ports').all().map(r => r.id); ids.forEach(id => upd(+id, b)); audit(u.id, 'gsm-bulk-edit', { n: ids.length, ...b }); return ok(res, { updated: ids.length }); }
    if (p === '/api/gsm/check') { const r = await gsm.checkHealth(engine); return ok(res, r || { note: 'Telephony driver cannot report registrations' }); }
    if (p === '/api/gsm/unblock') { db.prepare('UPDATE gsm_ports SET blocked=0, blocked_reason=NULL, fail_streak=0 WHERE id=?').run(+b.id); audit(u.id, 'gsm-port-unblock', b.id); return ok(res); }
    if (p === '/api/gsm/ack') { if (!b.name || !b.confirm) return fail(res, 400, 'Name and confirmation are required'); setSetting('gsm_predictive_ack', `${b.name} · ${new Date().toISOString().slice(0, 10)}`); audit(u.id, 'gsm-predictive-ack', b.name); return ok(res); }
    if (p === '/api/gsm/ack-revoke') { setSetting('gsm_predictive_ack', ''); db.prepare("UPDATE campaigns SET status='paused' WHERE type='predictive' AND route<>'trunk'").run(); engine.loadCampaigns(); audit(u.id, 'gsm-predictive-ack-revoked', ''); return ok(res); }
    if (p === '/api/gsm/gateways') { if (!Array.isArray(b.gateways) || !b.gateways.length || b.gateways.some(g => !/^\d{1,3}(\.\d{1,3}){3}$/.test(String(g.ip || '').trim()))) return fail(res, 400, 'Each gateway needs a LAN IP like 192.168.1.201'); b.gateways.forEach(g => { g.ip = String(g.ip).trim(); }); let nextId = Math.max(0, ...b.gateways.map(g => +g.id || 0), ...JSON.parse(getSetting('gsm_gateways') || '[]').map(g => +g.id || 0)); setSetting('gsm_gateways', JSON.stringify((b.gateways || []).map((g, i) => ({ id: +g.id || ++nextId, name: String(g.name || 'GSM Gateway ' + (i + 1)), ip: String(g.ip || ''), ports: Math.min(64, Math.max(1, +g.ports || 32)) })))); gsm.syncPorts(); audit(u.id, 'gsm-gateways', b.gateways); return ok(res); }
    return fail(res, 404, 'Unknown');
  }
  if (p === '/api/system') { if (!need(u, 'admin', 'supervisor')) return fail(res, 403, 'Not allowed'); return ok(res, maint.health(engine)); }
  if (p === '/api/system/maintenance' && M === 'POST') { if (!need(u, 'admin')) return fail(res, 403, 'Admin only'); return ok(res, await maint.nightly()); }
  if (p === '/api/timeline') {
    let uid = u.role === 'agent' ? u.id : +Q.userId; const { from, to } = reports.range(Q);
    if (u.role === 'agent' && u.is_tl && +Q.userId && +Q.userId !== u.id) { const t = db.prepare('SELECT team FROM users WHERE id=?').get(+Q.userId); if (t && t.team && t.team === u.team) uid = +Q.userId; else return fail(res, 403, 'Not in your team'); }
    return ok(res, db.prepare('SELECT state,start,COALESCE(end,?) end,reason FROM agent_events WHERE user_id=? AND start<? AND (end IS NULL OR end>?) ORDER BY start').all(Date.now(), uid, to, from));
  }
  if (p === '/api/audit') { if (!need(u, 'admin')) return fail(res, 403, 'Admin only'); return ok(res, db.prepare('SELECT a.*, u.name FROM audit a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 500').all()); }
  if (p === '/api/crm/log') { if (!need(u, 'admin', 'supervisor')) return fail(res, 403, 'Not allowed'); return ok(res, db.prepare('SELECT * FROM crm_log ORDER BY id DESC LIMIT 200').all()); }
  if (p === '/api/backup') { if (!need(u, 'admin')) return fail(res, 403, 'Admin only'); const f = backup(); audit(u.id, 'backup-download', path.basename(f)); res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${path.basename(f)}"` }); return fs.createReadStream(f).pipe(res); }
  // ---- calls & QA ----
  if (p === '/api/calls') {
    if (!need(u, 'admin', 'supervisor', 'qa')) return fail(res, 403, 'Not allowed');
    let sql = 'SELECT c.*, u.name agent, l.name lead_name, l.crm_lead_id, k.name campaign, (SELECT total FROM qa_reviews r WHERE r.call_id=c.id LIMIT 1) qa FROM calls c LEFT JOIN users u ON u.id=c.user_id LEFT JOIN leads l ON l.id=c.lead_id LEFT JOIN campaigns k ON k.id=c.campaign_id WHERE c.start>=? AND c.start<?'; const { from, to } = reports.range(Q); const pa = [from, to];
    if (Q.userId) { sql += ' AND c.user_id=?'; pa.push(+Q.userId); } if (Q.campaignId) { sql += ' AND c.campaign_id=?'; pa.push(+Q.campaignId); }
    if (Q.result) { sql += ' AND c.result=?'; pa.push(Q.result); } if (Q.connected) sql += " AND c.connect IS NOT NULL AND c.result='connected'";
    if (Q.unreviewed) sql += ' AND c.wrap_end IS NOT NULL AND NOT EXISTS (SELECT 1 FROM qa_reviews r WHERE r.call_id=c.id)';
    if (Q.minTalk) { sql += ' AND c.talk_sec>=?'; pa.push(+Q.minTalk); }    if (Q.recorded) sql += " AND (c.recording LIKE '%.wav' OR c.recording LIKE '%.mp3')";
    if (Q.q) { const digits = String(Q.q).replace(/\D/g, ''); sql += ' AND (l.name LIKE ? OR c.comment LIKE ? OR c.id LIKE ?' + (digits.length >= 4 ? ' OR c.phone LIKE ?' : '') + ')'; pa.push('%' + Q.q + '%', '%' + Q.q + '%', '%' + Q.q + '%'); if (digits.length >= 4) pa.push('%' + digits.slice(-10) + '%'); }
    const rows = db.prepare(sql + ' ORDER BY c.start DESC LIMIT ?').all(...pa, Math.min(+Q.limit || 300, 2000)).map(r => Object.assign(r, { phone: mask(r.phone, u) }));
    if (Q.format === 'csv') return send(res, 200, reports.toCSV([['id', 'Call'], ['start', 'Start', v => new Date(v).toISOString()], ['agent', 'Agent'], ['campaign', 'Campaign'], ['direction', 'Dir'], ['phone', 'Number'], ['result', 'Result'], ['ring_sec', 'Ring s'], ['talk_sec', 'Talk s'], ['hold_sec', 'Hold s'], ['acw_sec', 'ACW s'], ['status_id', 'Grade'], ['followup', 'Follow-up'], ['comment', 'Comment'], ['crm_state', 'CRM'], ['qa', 'QA']], rows), 'text/csv; charset=utf-8', { 'Content-Disposition': 'attachment; filename="calls.csv"' });
    return ok(res, rows);
  }
  if ((m = p.match(/^\/api\/recording\/([A-Z0-9-]+)$/))) {
    if (!need(u, 'admin', 'supervisor', 'qa')) return fail(res, 403, 'Not allowed');
    const dirs = [path.join(DATA_DIR, 'recordings'), getSetting('recordings_dir') || '/var/spool/asterisk/recording'];
    for (const d of dirs) for (const ext of ['.wav', '.mp3']) { const f = path.join(d, m[1] + ext); if (fs.existsSync(f)) { const dl = Q.download === '1'; audit(u.id, dl ? 'recording-download' : 'recording-play', m[1]); res.writeHead(200, Object.assign({ 'Content-Type': MIME[ext] }, dl ? { 'Content-Disposition': `attachment; filename="${m[1]}${ext}"` } : {})); return fs.createReadStream(f).pipe(res); } }
    return fail(res, 404, 'No recording file: recording off, not answered, simulator or WhatsApp call, or deleted after the retention period');
  }
  if (p === '/api/qa/review' && M === 'POST') {
    if (!need(u, 'qa', 'supervisor', 'admin')) return fail(res, 403, 'QA only');
    const b = await body(req); if (!Number.isInteger(+b.callId) || !b.callId) return fail(res, 400, 'Pick a call to review'); const call = db.prepare('SELECT * FROM calls WHERE id=?').get(+b.callId); if (!call) return fail(res, 404, 'Call not found');
    const form = JSON.parse(getSetting('qa_form')); let tot = 0, max = 0, fatal = 0;
    for (const f of form) { const v = Math.max(0, Math.min(f.w, +((b.scores || {})[f.k] ?? 0))); tot += v; max += f.w; if (f.fatal && b.fatal && b.fatal[f.k]) fatal = 1; }
    const total = fatal ? 0 : Math.round(tot / max * 1000) / 10;
    db.prepare('DELETE FROM qa_reviews WHERE call_id=? AND reviewer_id=?').run(b.callId, u.id);
    db.prepare('INSERT INTO qa_reviews(call_id,agent_id,reviewer_id,scores,total,fatal,comments,created_at) VALUES(?,?,?,?,?,?,?,?)').run(b.callId, call.user_id, u.id, JSON.stringify(b.scores || {}), total, fatal, String(b.comments || '').slice(0, 2000), Date.now());
    audit(u.id, 'qa-review', { call: b.callId, total }); return ok(res, { total });
  }
  if (p === '/api/qa/reviews') { if (!need(u, 'qa', 'supervisor', 'admin')) return fail(res, 403, 'Not allowed'); return ok(res, db.prepare('SELECT r.*, a.name agent, v.name reviewer FROM qa_reviews r LEFT JOIN users a ON a.id=r.agent_id LEFT JOIN users v ON v.id=r.reviewer_id ORDER BY r.created_at DESC LIMIT 300').all()); }
  // ---- reports ----
  if ((m = p.match(/^\/api\/reports\/(\w+)$/))) {
    if (m[1] === 'conversion') { if (!need(u, 'admin', 'supervisor')) return fail(res, 403, 'Not allowed'); try { const r = await crm.conversion(reports.range(Q)); if (Q.format === 'csv') return send(res, 200, reports.toCSV(Object.keys(r.rows[0] || {}).map(k => [k, k]), r.rows), 'text/csv; charset=utf-8', { 'Content-Disposition': 'attachment; filename="conversion.csv"' }); return ok(res, r); } catch (e) { return fail(res, 400, e.message); } }
    const tlTeam = u.role === 'agent' && u.is_tl && ['productivity', 'hourly', 'gaps', 'messages', 'whatsapp'].includes(m[1]) ? u.team : null;   // Team Leader: own team's reports
    if (!need(u, 'admin', 'supervisor', 'qa') && !tlTeam) return fail(res, 403, 'Not allowed');
    if (tlTeam) { Q.team = tlTeam; delete Q.campaignId; }
    const fn = { sims: q => { const { from, to } = reports.range(q); return { from, to, rows: gsm.simReport(from, to) }; }, whatsapp: q => { const { from, to } = reports.range(q); const w = wa.byUser(from, to); const us = db.prepare("SELECT id, name, team FROM users WHERE role='agent' AND active=1" + (q.team ? ' AND team=?' : '') + ' ORDER BY name').all(...(q.team ? [q.team] : [])); return { from, to, rows: us.map(x => { const r = w[x.id] || {}; return { agent: x.name, team: x.team, msgs_sent: r.sent || 0, msgs_received: r.received || 0, chats: r.chats || 0, wa_calls: r.calls || 0, calls_out: r.calls_out || 0, calls_in: r.calls_in || 0, calls_missed: r.calls_missed || 0, desktop_calls: r.desk_calls || 0, call_time_sec: r.talk || 0, counter: r.ext_at ? 'on' : 'not reporting' }; }) }; }, productivity: reports.productivity, hourly: reports.hourly, gaps: reports.gaps, campaigns: reports.campaigns, dispositions: reports.dispositions, qa: reports.qaSummary, messages: q => msg.report(q) }[m[1]];
    if (!fn) return fail(res, 404, 'Unknown report');
    const r = fn(Q);
    if (Q.format === 'csv' && r.rows) { const keys = Object.keys(r.rows[0] || {}).filter(k => !r.rows.some(x => x[k] != null && typeof x[k] === 'object')); return send(res, 200, reports.toCSV(keys.map(k => [k, k]), r.rows), 'text/csv; charset=utf-8', { 'Content-Disposition': `attachment; filename="${m[1]}.csv"` }); }
    return ok(res, r);
  }
  return fail(res, 404, 'Not found');
}
// CSV lead import: columns name, phone, city, procedure, source, grade, crm_lead_id, agent (username) — header row required
function importLeads(cid, csv, assign) {
  const lines = String(csv).replace(/\r/g, '').split('\n').filter(l => l.trim());
  if (lines.length < 2) return { added: 0, error: 'No rows' };
  const split = l => { const out = []; let cur = '', qq = false; for (const ch of l) { if (ch === '"') qq = !qq; else if (ch === ',' && !qq) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(s => s.trim()); };
  const hdr = split(lines[0]).map(h => h.toLowerCase().replace(/[^a-z_]/g, ''));
  const col = n => hdr.findIndex(h => h === n || (n === 'phone' && ['mobile', 'number', 'phoneno', 'contact'].includes(h)) || (n === 'agent' && ['username', 'owner', 'assigned_to'].includes(h)));
  const ci = { name: col('name'), phone: col('phone'), city: col('city'), procedure: col('procedure'), source: col('source'), grade: col('grade'), crm: col('crm_lead_id'), agent: col('agent'), fu: col('followup') };
  if (ci.phone < 0) return { added: 0, error: 'A "phone" column is required' };
  const agents = db.prepare('SELECT user_id FROM campaign_agents WHERE campaign_id=? ORDER BY user_id').all(cid).map(r => r.user_id);
  const byName = Object.fromEntries(db.prepare("SELECT id, username FROM users WHERE role='agent'").all().map(r => [r.username, r.id]));
  const dnc = new Set(db.prepare('SELECT phone FROM dnc').all().map(r => r.phone));
  const dupe = db.prepare("SELECT 1 FROM leads WHERE campaign_id=? AND substr(phone,-10)=? AND status IN ('new','retry','callback')");
  const ins = db.prepare('INSERT INTO leads(campaign_id,crm_lead_id,name,phone,city,procedure,source,grade,assigned_user_id,status,followup_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)');
  let added = 0, bad = 0, dup = 0, onDnc = 0, i = 0, intl = 0;
  db.exec('BEGIN');
  for (const l of lines.slice(1)) {
    const v = split(l); const raw = String(v[ci.phone] || '').trim(); const digits = raw.replace(/\D/g, '').replace(/^00/, '');
    if ((raw.startsWith('+') || raw.startsWith('00')) && !digits.startsWith('91') && digits.length >= 8 && digits.length <= 15) {   // international number → Team Leaders only
      const tls = db.prepare('SELECT u.id FROM users u JOIN campaign_agents ca ON ca.user_id=u.id AND ca.campaign_id=? WHERE u.is_tl=1 ORDER BY u.id').all(cid).map(r => r.id);
      db.prepare('INSERT INTO leads(campaign_id,name,phone,city,procedure,source,assigned_user_id,status,created_at,is_intl) VALUES(?,?,?,?,?,?,?,?,?,1)').run(cid, ci.name >= 0 ? v[ci.name] : '', digits, ci.city >= 0 ? v[ci.city] : null, ci.procedure >= 0 ? v[ci.procedure] : null, ci.source >= 0 ? v[ci.source] : null, tls.length ? tls[(i++) % tls.length] : null, 'new', Date.now());
      intl++; added++; continue;
    }
    const ph = digits.slice(-10);
    if (ph.length !== 10) { bad++; continue; } if (dnc.has(ph)) { onDnc++; continue; } if (dupe.get(cid, ph)) { dup++; continue; }
    let owner = null;
    if (assign === 'column' && ci.agent >= 0) owner = byName[String(v[ci.agent] || '').toLowerCase()] || null;
    else if (assign === 'round_robin' && agents.length) owner = agents[i++ % agents.length];
    ins.run(cid, ci.crm >= 0 ? (+v[ci.crm] || null) : null, ci.name >= 0 ? v[ci.name] : '', ph, ci.city >= 0 ? v[ci.city] : null, ci.procedure >= 0 ? v[ci.procedure] : null, ci.source >= 0 ? v[ci.source] : null, ci.grade >= 0 ? (+v[ci.grade] || null) : null, owner, 'new', ci.fu >= 0 ? v[ci.fu] || null : null, Date.now());
    added++;
  }
  db.exec('COMMIT');
  return { added, invalid: bad, duplicates: dup, dnc: onDnc, international: intl };
}
// ---------------- static ----------------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    let f = path.normalize(path.join(PUB, url.pathname === '/' ? 'index.html' : url.pathname));
    if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(PUB, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': f.endsWith('.html') ? 'no-store' : 'max-age=300' });
    fs.createReadStream(f).pipe(res);
  } catch (e) {
    // a plain Error is a refused action ("You must be Ready"): one line; anything else is a fault: full detail
    if (e && e.constructor === Error) console.warn(`[${new Date().toISOString()}] refused ${req.method} ${url.pathname}: ${e.message}`); else console.error(e);
    if (!res.headersSent) fail(res, 400, e && e.constructor === Error ? e.message : 'Something went wrong. Please try again.');
  }
});
server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  AK Dialer Pro v${VERSION} running`);
  console.log(`  Open:      http://localhost:${PORT}   (other PCs: http://<this-computer-IP>:${PORT})`);
  console.log(`  Telephony: ${engine.driver.status().driver}   CRM: ${getSetting('crm_mode')}   Data: ${DB_FILE}\n`);
});
process.on('SIGINT', () => { console.log('Saving and stopping…'); for (const a of engine.agents.values()) if (a.evId) db.prepare('UPDATE agent_events SET end=? WHERE id=?').run(Date.now(), a.evId); process.exit(0); });
process.on('SIGTERM', () => process.emit('SIGINT'));
