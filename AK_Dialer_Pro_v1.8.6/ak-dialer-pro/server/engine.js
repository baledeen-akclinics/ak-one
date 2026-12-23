// AK Dialer Pro — dialer engine: agent state machine, predictive pacer, ACD, call lifecycle
'use strict';
const EventEmitter = require('node:events');
const crypto = require('node:crypto');
const { db, getSetting, setSetting, audit } = require('./db');
const gsm = require('./gsm');

const now = () => Date.now();
const S = { OFF: 'OFF', IDLE: 'IDLE', RING: 'RING', TALK: 'TALK', HOLD: 'HOLD', ACW: 'ACW', BREAK: 'BREAK' };
const LOST = [13, 14, 15, 16, 17, 20];
const q = {
  evClose: db.prepare('UPDATE agent_events SET end=? WHERE id=?'),
  evOpen: db.prepare('INSERT INTO agent_events(user_id,state,start,reason,call_id,campaign_id) VALUES(?,?,?,?,?,?)'),
  callIns: db.prepare('INSERT INTO calls(id,campaign_id,lead_id,user_id,direction,phone,start,result,extra) VALUES(?,?,?,?,?,?,?,?,?)'),
  leadById: db.prepare('SELECT * FROM leads WHERE id=?'),
  leadByPhone: db.prepare("SELECT * FROM leads WHERE substr(phone,-10)=substr(?,-10) ORDER BY id DESC LIMIT 1"),
  dncHas: db.prepare('SELECT 1 FROM dnc WHERE phone=substr(?,-10)'),
  campAgents: db.prepare('SELECT user_id FROM campaign_agents WHERE campaign_id=?'),
  agentCamps: db.prepare("SELECT c.* FROM campaigns c JOIN campaign_agents ca ON ca.campaign_id=c.id WHERE ca.user_id=? ORDER BY CASE c.type WHEN 'inbound' THEN 9 ELSE 0 END, c.id"),
};

function tzMinutes() { // minutes since midnight in configured timezone
  const tz = getSetting('timezone') || 'Asia/Kolkata';
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
  return (+p.find(x => x.type === 'hour').value % 24) * 60 + (+p.find(x => x.type === 'minute').value);
}
const hm2min = s => { const [h, m] = String(s || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
function localDateTime(ms) { // 'YYYY-MM-DD HH:MM:SS' in configured TZ (CRM datetime format)
  const tz = getSetting('timezone') || 'Asia/Kolkata';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour === '24' ? '00' : p.hour}:${p.minute}:${p.second}`;
}

class Engine extends EventEmitter {
  constructor() {
    super();
    this.agents = new Map(); this.calls = new Map(); this.queue = []; this.camp = new Map(); this.alerts = []; this.driver = null;
    this.loadAgents(); this.loadCampaigns();
    // close any segments left open by a crash / restart
    db.prepare('UPDATE agent_events SET end=start WHERE end IS NULL').run();
    db.prepare("UPDATE leads SET status='retry' WHERE status='dialing'").run();
  }
  setDriver(d) { this.driver = d; d.attach(this); }
  drv(c) { return c && c.virtual ? NOOP : this.driver; }
  // record this call? follows the campaign's "Record calls" box (manual / international calls without a campaign are recorded)
  recOpts(c) { const k = c && c.campaignId && this.camp.get(+c.campaignId); return { record: !(k && k.c && +k.c.recording === 0) }; }
  // ---- preview mode: the next lead is shown to the agent before dialling ----
  releasePreview(a, toIdle) {
    if (!a || !a.preview) return; const p = a.preview; a.preview = null;
    db.prepare("UPDATE leads SET status=? WHERE id=? AND status='preview'").run(p.prev || 'retry', p.leadId);
    if (toIdle && a.state === S.RING && !a.callId) this.setState(a, S.IDLE);
  }
  offerPreview(a, c) {
    const l = this.pickLeads(c, 1, [a.id], c.ownership !== 'pool')[0] || (c.ownership === 'prefer' ? this.pickLeads(c, 1, [], false)[0] : null); if (!l) return false;
    if (!db.prepare("UPDATE leads SET status='preview' WHERE id=? AND status IN ('new','retry','callback')").run(l.id).changes) return false;
    a.preview = { leadId: l.id, campaignId: c.id, at: now(), prev: l.status, autoSec: +c.preview_sec || 0 };
    this.setState(a, S.RING, 'preview'); this.emit('change'); return true;
  }
  // countdown runs only while the agent is idle on the preview screen; it pauses while they read history,
  // type, or are away from the PC (so nobody is ever connected to an empty seat)
  previewAge(a, t = now()) { const p = a.preview; return (t - p.at - (p.heldMs || 0) - (p.holdStart ? t - p.holdStart : 0)) / 1000; }
  previewHold(userId, hold, why) {
    const a = this.agents.get(userId); if (!a || !a.preview) return; const p = a.preview, t = now();
    if (hold && !p.holdStart) { p.holdStart = t; p.holdWhy = why || 'busy'; }
    else if (hold) p.holdWhy = why || p.holdWhy;
    else if (!hold && p.holdStart) { p.heldMs = (p.heldMs || 0) + (t - p.holdStart); p.holdStart = null; p.holdWhy = null; }
  }
  previewCall(userId) {
    const a = this.agents.get(userId); if (!a || !a.preview) throw new Error('No lead in preview');
    const p = a.preview; a.preview = null; db.prepare("UPDATE leads SET status=? WHERE id=? AND status='preview'").run(p.prev || 'retry', p.leadId);
    const lead = q.leadById.get(p.leadId); if (!lead) { this.setState(a, S.IDLE); throw new Error('Lead not found'); }
    let c = null; try { c = this.dialLead(lead, p.campaignId, a.id, 'preview'); } catch (e) { this.setState(a, S.IDLE); throw e; }
    if (!c) { this.setState(a, S.IDLE); throw new Error('Number is on the Do-Not-Call list'); }
    return c;
  }
  // agent's browser closed for 2 minutes: close an unfinished wrap-up (marked CRM missing) and log out
  autoLogout(a) {
    if (a.preview) this.releasePreview(a, true);
    const c = a.callId ? this.calls.get(a.callId) : null;
    if (c && c.state === 'acw') {
      db.prepare('UPDATE calls SET wrap_end=?, acw_sec=?, result=? WHERE id=?').run(now(), Math.round((now() - c.end) / 1000), 'connected', c.id);
      this.emit('disposed', { call: c, res: null, agent: a }); a.callId = null; this.calls.delete(c.id);
    }
    if (!a.callId && a.state !== S.OFF) this.setState(a, S.OFF);
  }
  previewSkip(userId, reason) {
    const a = this.agents.get(userId); if (!a || !a.preview) throw new Error('No lead in preview');
    const p = a.preview; a.preview = null; const t = now();
    const map = { later: ["retry", t + 60 * 60000], wrong: ['invalid', 0], dnc: ['dnc', 0], handled: ['closed', 0] };
    const [st, next] = map[reason] || ['retry', t + 30 * 60000];
    db.prepare('UPDATE leads SET status=?, next_attempt_at=?, last_result=? WHERE id=?').run(st, next, 'skipped: ' + (reason || 'skip'), p.leadId);
    if (reason === 'dnc') { const l = q.leadById.get(p.leadId); if (l) db.prepare('INSERT OR IGNORE INTO dnc(phone,reason,added_by,added_at) VALUES(?,?,?,?)').run(String(l.phone).slice(-10), 'Skipped in preview – customer asked', userId, t); }
    audit(userId, 'preview-skip', { lead: p.leadId, reason });
    this.setState(a, S.IDLE);
  }
  // WhatsApp call from the agent's own WhatsApp (Desktop app on the PC): timed in the dialer like any call,
  // with screen pop, CRM form and write-back. The audio runs on WhatsApp, so there is no recording.
  whatsappCall(userId, leadId) {
    const a = this.agents.get(userId); if (a && a.preview) this.releasePreview(a, true);
    if (!a || ![S.IDLE, S.BREAK].includes(a.state)) throw new Error('Go Ready (or be on break) before starting a WhatsApp call');
    const lead = q.leadById.get(+leadId); if (!lead) throw new Error('Lead not found');
    if (q.dncHas.get(String(lead.phone).slice(-10))) throw new Error('Number is on the Do-Not-Call list');
    const c = this.newCall({ dir: 'out', campaignId: lead.campaign_id || a.campaignId, lead, phone: lead.phone, reservedFor: a.id, mode: 'whatsapp', virtual: true });
    db.prepare("UPDATE leads SET attempts=attempts+1 WHERE id=?").run(lead.id);
    a.callId = c.id; c.userId = a.id; c.state = 'ringing'; this.setState(a, S.RING, 'whatsapp', c.id);
    db.prepare('UPDATE calls SET user_id=?, result=? WHERE id=?').run(a.id, 'ringing', c.id);
    this.emit('change'); return c;
  }
  whatsappAnswered(userId) {
    const a = this.agents.get(userId); const c = a && this.calls.get(a.callId); if (!c || !c.virtual || c.state !== 'ringing') throw new Error('No WhatsApp call ringing');
    c.answer = now(); c.ringSec = Math.round((c.answer - c.start) / 1000); this.connect(c, a);
  }
  whatsappNoAnswer(userId, result) {
    const a = this.agents.get(userId); const c = a && this.calls.get(a.callId); if (!c || !c.virtual || !['ringing', 'dialing'].includes(c.state)) throw new Error('No WhatsApp call ringing');
    this.finishUnconnected(c, ['no_answer', 'busy', 'not_on_whatsapp'].includes(result) ? result : 'no_answer');
  }
  loadAgents() {
    for (const u of db.prepare("SELECT * FROM users WHERE active=1 AND role IN ('agent','supervisor','qa','admin')").all()) {
      const prev = this.agents.get(u.id);
      this.agents.set(u.id, Object.assign(prev || { state: S.OFF, since: now(), evId: null, callId: null, online: 0, bot: false, campaignId: null, lastCallEnd: null, pauseAfterCall: null, profile: botProfile(u.id) },
        { id: u.id, name: u.name, username: u.username, role: u.role, team: u.team, extension: u.extension, crmUserId: u.crm_user_id }));
    }
  }
  loadCampaigns() {
    for (const c of db.prepare('SELECT * FROM campaigns').all()) {
      const prev = this.camp.get(c.id) || { k: 0.8, attempts: [], answered: [], ahtSamples: [], dialedToday: 0 };
      prev.c = c; prev.agentIds = new Set(q.campAgents.all(c.id).map(r => r.user_id)); this.camp.set(c.id, prev);
    }
    for (const id of [...this.camp.keys()]) if (!db.prepare('SELECT 1 FROM campaigns WHERE id=?').get(id)) this.camp.delete(id);
  }
  // ---------------- agent state ----------------
  setState(a, st, reason, callId) {
    const t = now();
    if (st === S.IDLE) a.screen = (a.bot && Math.random() < (a.profile.nonwork || 0)) ? 'non-work' : (a.screenReport || 'crm');
    if (a.evId) q.evClose.run(t, a.evId);
    a.evId = st === S.OFF ? null : Number(q.evOpen.run(a.id, st, t, st === S.IDLE && a.screen === 'non-work' ? 'non-work' : (reason || null), callId || null, a.campaignId || null).lastInsertRowid);
    a.state = st; a.since = t; a.reason = reason || null;
    this.emit('change');
  }
  agentCampaigns(a) { return q.agentCamps.all(a.id); }
  login(userId, opts = {}) {
    const a = this.agents.get(userId); if (!a) throw new Error('unknown user');
    if (a.state !== S.OFF) return a;
    const camps = this.agentCampaigns(a).filter(c => c.status === 'active');
    a.campaignId = opts.campaignId || (camps.find(c => c.type !== 'inbound') || camps[0] || {}).id || null;
    this.setState(a, S.IDLE, null);
    audit(userId, 'login', { campaign: a.campaignId, bot: !!a.bot });
    return a;
  }
  logout(userId, by) {
    const a = this.agents.get(userId); if (!a || a.state === S.OFF) return;
    if (a.preview) this.releasePreview(a, true);
    if (a.callId) throw new Error('Finish the current call first');
    this.setState(a, S.OFF); audit(by || userId, 'logout', { user: userId });
  }
  ready(userId) {
    const a = this.agents.get(userId); if (!a) return;
    if ([S.BREAK].includes(a.state) || (a.state === S.ACW && !a.callId)) this.setState(a, S.IDLE);
    a.pauseAfterCall = null;
  }
  pause(userId, reason) {
    const a = this.agents.get(userId); if (!a || a.state === S.OFF) return;
    if (a.preview) this.releasePreview(a, true);
    if (a.state === S.IDLE) { this.setState(a, S.BREAK, reason || 'Break'); }
    else a.pauseAfterCall = reason || 'Break';
  }
  switchCampaign(userId, campaignId) {
    const a = this.agents.get(userId); if (!a) return;
    if (!this.camp.get(+campaignId) || !this.camp.get(+campaignId).agentIds.has(userId)) throw new Error('Not assigned to this campaign');
    if (a.preview) this.releasePreview(a, true);
    a.campaignId = +campaignId; if (a.evId && a.state === S.IDLE) this.setState(a, S.IDLE);
  }
  // ---------------- calls ----------------
  newCall(o) {
    const id = 'C' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString('hex').toUpperCase();
    const c = Object.assign({ id, state: 'dialing', start: now(), answer: null, connect: null, end: null, holdSec: 0, holdStart: null, ringSec: 0, userId: null, reservedFor: null, lead: null }, o);
    this.calls.set(id, c);
    q.callIns.run(id, c.campaignId || null, c.lead ? c.lead.id : null, c.reservedFor || null, c.dir, c.phone, c.start, 'dialing', JSON.stringify({ mode: c.mode }));
    return c;
  }
  originate(c) {
    const cmp = c.campaignId ? this.camp.get(c.campaignId).c : null;
    this.driver.originate({ intl: !!c.intl, callId: c.id, phone: c.phone, callerId: c.port ? '' : (cmp ? cmp.caller_id : ''), timeout: cmp ? cmp.ring_timeout : 30, amd: cmp ? !!cmp.amd : false, campaignId: c.campaignId, endpoint: c.port || null });
    if (cmp) this.camp.get(c.campaignId).dialedToday++;
  }
  dialLead(lead, campaignId, reservedFor, mode, ownerFor) {
    if (q.dncHas.get(lead.phone)) { db.prepare("UPDATE leads SET status='dnc' WHERE id=?").run(lead.id); return null; }
    // route: operator trunk, GSM gateway ports, or GSM first with the trunk as overflow
    const cmp = campaignId && this.camp.get(campaignId) ? this.camp.get(campaignId).c : null; const route = gsm.routeOf(cmp);
    let port = null;
    if (route === 'gsm' || route === 'gsm_then_trunk') { port = gsm.pickPort({ userId: reservedFor || ownerFor || lead.callback_user_id || lead.assigned_user_id || null }); if (!port && route === 'gsm') { if (mode === 'manual') throw new Error('All GSM ports are busy or at their limits — try again in a moment'); return null; } }
    db.prepare("UPDATE leads SET status='dialing', attempts=attempts+1 WHERE id=?").run(lead.id);
    const c = this.newCall({ dir: 'out', campaignId, lead, phone: lead.phone, reservedFor: reservedFor || null, mode, port: port ? port.endpoint : null, ownerFor: ownerFor || null });
    if (port) { gsm.take(port.endpoint, c.id); db.prepare('UPDATE calls SET port=? WHERE id=?').run(port.endpoint, c.id); }
    if (reservedFor) { const a = this.agents.get(reservedFor); a.callId = c.id; c.userId = a.id; this.setState(a, S.RING, mode, c.id); }
    this.originate(c);
    return c;
  }
  manualDial(userId, { leadId, phone }) {
    const a = this.agents.get(userId); if (a && a.preview) this.releasePreview(a, true);
    if (!a || a.state !== S.IDLE) throw new Error('You must be Ready (idle) to dial');
    let lead = leadId ? q.leadById.get(+leadId) : null;
    if (!lead && phone) {
      const p = String(phone).replace(/\D/g, '').slice(-10); if (p.length !== 10) throw new Error('Enter a 10-digit number');
      if (q.dncHas.get(p)) throw new Error('Number is on the Do-Not-Call list');
      lead = q.leadByPhone.get(p);
      if (!lead) { const r = db.prepare("INSERT INTO leads(campaign_id,name,phone,source,grade,assigned_user_id,status,created_at) VALUES(?,?,?,?,?,?,?,?)").run(a.campaignId, 'New contact', p, 'Manual dial', 1, a.id, 'new', now()); lead = q.leadById.get(Number(r.lastInsertRowid)); }
    }
    if (!lead) throw new Error('Lead not found');
    if (q.dncHas.get(lead.phone)) throw new Error('Number is on the Do-Not-Call list');
    return this.dialLead(lead, lead.campaign_id || a.campaignId, a.id, 'manual');
  }
  // ---- international call: Team Leaders only, only through SIMs marked "international" ----
  intlDial(userId, { number, leadId }) {
    const a = this.agents.get(userId); if (a && a.preview) this.releasePreview(a, true);
    const u = db.prepare('SELECT is_tl, team FROM users WHERE id=?').get(userId);
    if (!u || !u.is_tl) throw new Error('International calling is only for Team Leaders');
    if (!a || a.state !== S.IDLE) throw new Error('Be Ready (idle) to dial');
    let lead = leadId ? q.leadById.get(+leadId) : null; let num = lead ? String(lead.phone) : String(number || '');
    num = num.replace(/[^\d+]/g, '').replace(/^\+/, '').replace(/^00/, '');
    if (!/^\d{8,15}$/.test(num)) throw new Error('Enter the full number with country code, e.g. +971 50 123 4567');
    if (num.startsWith('91') && num.length === 12) throw new Error('This is an Indian number — use the normal Dial box');
    if (q.dncHas.get(num.slice(-10))) throw new Error('Number is on the Do-Not-Call list');
    const cap = +getSetting('intl_daily_cap') || 30; const t0 = (() => { const tz = 5.5 * 3600000; const d = new Date(now() + tz); d.setUTCHours(0, 0, 0, 0); return d.getTime() - tz; })();
    const used = db.prepare("SELECT COUNT(*) n FROM calls WHERE user_id=? AND start>=? AND extra LIKE '%\"mode\":\"intl\"%'").get(userId, t0).n;
    if (used >= cap) throw new Error(`Daily international limit reached (${cap}) — ask the admin`);
    const port = gsm.pickPort({ intl: true }); if (!port) throw new Error('No international SIM free right now (both busy, at their limit, or not set up on the GSM page)');
    if (!lead) { lead = db.prepare('SELECT * FROM leads WHERE phone=? AND is_intl=1 ORDER BY id DESC LIMIT 1').get(num); }
    if (!lead) { const r = db.prepare("INSERT INTO leads(campaign_id,name,phone,source,grade,assigned_user_id,status,created_at,is_intl) VALUES(?,?,?,?,?,?,?,?,1)").run(a.campaignId, 'International contact', num, 'International (TL dial)', 1, a.id, 'new', now()); lead = q.leadById.get(Number(r.lastInsertRowid)); }
    db.prepare("UPDATE leads SET status='dialing', attempts=attempts+1 WHERE id=?").run(lead.id);
    const c = this.newCall({ dir: 'out', campaignId: lead.campaign_id || a.campaignId, lead, phone: num, reservedFor: a.id, mode: 'intl', port: port.endpoint, intl: true });
    gsm.take(port.endpoint, c.id); db.prepare('UPDATE calls SET port=? WHERE id=?').run(port.endpoint, c.id);
    a.callId = c.id; c.userId = a.id; this.setState(a, S.RING, 'international', c.id);
    audit(userId, 'intl-dial', { lead: lead.id, port: port.endpoint });
    this.originate(c); return c;
  }
  // ---- driver callbacks ----
  onRinging(id) { const c = this.calls.get(id); if (c && c.state === 'dialing') { c.state = 'ringing'; this.emit('change'); } }
  onAnswered(id, info = {}) {
    const c = this.calls.get(id); if (!c || c.end) return;
    const t = now(); c.answer = t; c.ringSec = Math.round((t - c.start) / 1000);
    const cs = c.campaignId ? this.camp.get(c.campaignId) : null;
    if (cs && c.dir === 'out') { cs.attempts.push(info.machine ? 0 : 1); if (cs.attempts.length > 300) cs.attempts.shift(); }
    if (info.machine) { this.finishUnconnected(c, 'machine'); this.driver.hangup(id, 'machine'); return; }
    if (c.reservedFor) { this.connect(c, this.agents.get(c.reservedFor)); return; }
    const a = this.pickAgentFor(c);
    if (a) this.connect(c, a); else { c.state = 'queued'; c.queuedAt = t; this.queue.push(c.id); this.emit('change'); }
  }
  onFailed(id, reason) {
    const c = this.calls.get(id); if (!c || c.end) return;
    if (c.dir === 'out' && c.campaignId) { const cs = this.camp.get(c.campaignId); cs.attempts.push(0); if (cs.attempts.length > 300) cs.attempts.shift(); }
    this.finishUnconnected(c, reason || 'no_answer');
  }
  onRemoteHangup(id) {
    const c = this.calls.get(id); if (!c || c.end) return;
    if (c.state === 'queued' || c.state === 'ivr') { this.abandon(c, 'abandoned'); return; }
    if (c.state === 'agent_ring') { this.queueRemove(c); const a = this.agents.get(c.userId); if (a) { a.callId = null; this.setState(a, S.IDLE); } this.abandon(c, c.dir === 'in' ? 'abandoned' : 'abandoned'); return; }
    if (['talk', 'hold'].includes(c.state)) { c.hangupBy = 'customer'; this.endTalk(c); return; }
    if (['dialing', 'ringing'].includes(c.state)) this.finishUnconnected(c, 'no_answer');
  }
  // which inbound campaign (source) a call belongs to: 1) the SIM it arrived on (GSM page → "Inbound source"),
  // 2) the number dialled (campaign "Inbound numbers", several allowed, comma-separated), 3) any GSM inbound campaign, 4) the first one
  inboundCampaign(did) {
    const camps = [...this.camp.values()].filter(x => x.c.type === 'inbound' && x.c.status === 'active');
    if (did && /^gsm\d+-p\d+$/.test(did)) { const p = db.prepare('SELECT inbound_campaign_id cid FROM gsm_ports WHERE endpoint=?').get(did); const m = p && p.cid ? camps.find(x => x.c.id === p.cid) : null; if (m) return m; }
    const norm = v => String(v || '').replace(/[^\dA-Za-z-]/g, ''); const same = (a, b) => a === b || (/^\d{10,}$/.test(a) && /^\d{10,}$/.test(b) && a.slice(-10) === b.slice(-10));   // +91 / 0 prefixes ignored
    if (did) { const d = norm(did); const m = camps.find(x => String(x.c.inbound_did || '').split(/[,\s]+/).map(norm).filter(Boolean).some(n => same(n, d))); if (m) return m; }
    return (did && /^gsm/.test(did) ? camps.find(x => gsm.routeOf(x.c) !== 'trunk') : null) || camps[0];
  }
  onInbound({ callId, phone, did }) {
    const cs = this.inboundCampaign(did);
    let lead = q.leadByPhone.get(phone);
    if (!lead) { const r = db.prepare("INSERT INTO leads(campaign_id,name,phone,source,grade,status,created_at) VALUES(?,?,?,?,?,?,?)").run(cs ? cs.c.id : null, 'Inbound caller', String(phone).slice(-10), cs ? cs.c.name : 'Inbound Call', 1, 'inbound', now()); lead = q.leadById.get(Number(r.lastInsertRowid)); }
    const viaPort = did && /^gsm\d+-p\d+$/.test(did) ? did : null;
    const c = this.newCall({ dir: 'in', campaignId: cs ? cs.c.id : null, lead, phone, state: 'queued', mode: 'inbound', port: viaPort });
    if (viaPort) { gsm.take(viaPort, c.id); db.prepare('UPDATE calls SET port=? WHERE id=?').run(viaPort, c.id); }
    c.answer = now(); if (this.driver.mapInbound) this.driver.mapInbound(callId, c.id);
    // IVR: the caller hears the menu first ("Press 1 for hair transplant…") and is queued in the campaign of the key pressed
    const ivr = cs && cs.c.ivr_enabled ? ivrOptions(cs.c) : null;
    if (ivr && Object.keys(ivr).length && this.driver.ivr) {
      c.state = 'ivr'; c.ivrAt = now();
      this.driver.ivr(c.id, { greeting: cs.c.ivr_greeting || 'akd-ivr-welcome', digits: Object.keys(ivr), timeout: +cs.c.ivr_timeout || 6 });
      this.emit('change'); return c.id;
    }
    c.queuedAt = now(); this.queue.push(c.id);
    this.emit('change'); return c.id;
  }
  // a key pressed in the IVR menu (digit null = no key before the timeout → the menu's own campaign)
  onIvr(id, digit) {
    const c = this.calls.get(id); if (!c || c.state !== 'ivr') return;
    const cs = this.camp.get(c.campaignId); const opts = cs ? ivrOptions(cs.c) : {};
    const to = digit != null && opts[String(digit)] ? this.camp.get(+opts[String(digit)]) : null;
    if (to && to.c.status === 'active') { c.campaignId = to.c.id; db.prepare('UPDATE calls SET campaign_id=? WHERE id=?').run(to.c.id, c.id); }
    c.ivrDigit = digit == null ? '' : String(digit); c.ivrSec = Math.round((now() - c.ivrAt) / 1000);
    try { const x = JSON.parse(db.prepare('SELECT extra FROM calls WHERE id=?').get(c.id).extra || '{}'); x.ivr = c.ivrDigit || 'none'; db.prepare('UPDATE calls SET extra=? WHERE id=?').run(JSON.stringify(x), c.id); } catch (e) { /* extra column optional */ }
    c.state = 'queued'; c.queuedAt = now(); this.queue.push(c.id); this.emit('change');
  }
  pickAgentFor(c) {
    const cs = c.campaignId ? this.camp.get(c.campaignId) : null; if (!cs) return null;
    const prio = c.dir === 'in' ? String(cs.c.priority_agents || '').split(',').map(Number).filter(Boolean) : [];
    const idle = [...this.agents.values()].filter(a => a.state === S.IDLE && !a.callId && (a.bot || a.online > 0) && (cs.agentIds.has(a.id) || prio.includes(a.id)) && (c.dir === 'in' || a.campaignId === c.campaignId));
    if (!idle.length) return null;
    // inbound (advertising) calls: the campaign's priority list first, in the admin's order; then whoever has waited longest
    for (const id of prio) { const a = idle.find(x => x.id === id); if (a) return a; }
    const ownerId = c.ownerFor || (c.lead && (c.lead.callback_user_id || c.lead.assigned_user_id));
    const owner = ownerId ? idle.find(a => a.id === ownerId) : null;
    if (owner) return owner;
    if (cs.c.ownership === 'strict' && c.dir === 'out') return null;
    return idle.sort((x, y) => x.since - y.since)[0];
  }
  connect(c, a) {
    this.queueRemove(c);
    if (c.ownerFor) for (const x of [...this.calls.values()]) if (x !== c && x.ownerFor === c.ownerFor && ['dialing', 'ringing'].includes(x.state)) this.cancelDial(x);
    const t = now(); c.userId = a.id; a.callId = c.id;
    if (c.dir === 'in' && !c.reservedFor) { // inbound rings the agent first
      c.state = 'agent_ring'; c.agentRingAt = t; this.setState(a, S.RING, 'inbound', c.id);
      if (a.bot || a.autoAnswer) setTimeout(() => this.answerInbound(a.id, c.id), (a.bot ? 1500 + Math.random() * 4000 : 300));
      this.emit('change'); return;
    }
    c.state = 'talk'; c.connect = t; c.queueSec = c.queuedAt ? Math.round((t - c.queuedAt) / 1000) : 0;
    this.setState(a, S.TALK, c.dir === 'in' ? 'inbound' : (c.mode || 'predictive'), c.id);
    this.drv(c).bridge(c.id, a, this.recOpts(c));
    db.prepare('UPDATE calls SET user_id=?, answer=?, connect=?, ring_sec=?, queue_sec=?, result=? WHERE id=?').run(a.id, c.answer, t, c.ringSec, c.queueSec || 0, 'connected', c.id);
    if (a.bot) this.botTalk(a, c);
    this.emit('screenpop', { userId: a.id, callId: c.id });
  }
  answerInbound(userId, callId) {
    const a = this.agents.get(userId); const c = this.calls.get(callId || a.callId);
    if (!a || !c || c.state !== 'agent_ring' || c.userId !== userId) return;
    c.state = 'talk'; c.connect = now(); c.queueSec = Math.round((c.agentRingAt - c.queuedAt) / 1000);
    this.setState(a, S.TALK, 'inbound', c.id); this.driver.bridge(c.id, a, this.recOpts(c));
    db.prepare('UPDATE calls SET user_id=?, answer=?, connect=?, queue_sec=?, result=? WHERE id=?').run(a.id, c.answer, c.connect, c.queueSec, 'connected', c.id);
    if (a.bot) this.botTalk(a, c);
    this.emit('change');
  }
  rejectOrMissInbound(c) {
    const a = this.agents.get(c.userId); if (a) { a.callId = null; a.missed = (a.missed || 0) + 1; this.setState(a, S.IDLE); }
    db.prepare("INSERT INTO calls(id,campaign_id,lead_id,user_id,direction,phone,start,end,result) VALUES(?,?,?,?,?,?,?,?,?)").run(c.id + '-M' + (a ? a.missed : 0) + Math.floor(Math.random() * 99), c.campaignId, c.lead ? c.lead.id : null, a ? a.id : null, 'in', c.phone, c.agentRingAt, now(), 'missed');
    c.userId = null; c.state = 'queued'; c.tries = (c.tries || 0) + 1; this.queue.unshift(c.id); this.emit('change');
  }
  queueRemove(c) { const i = this.queue.indexOf(c.id); if (i >= 0) this.queue.splice(i, 1); }
  abandon(c, result) {
    this.queueRemove(c); c.end = now(); c.state = 'done'; if (c.port) gsm.release(c.port, 'abandoned', this);
    const cs = c.campaignId ? this.camp.get(c.campaignId) : null;
    if (cs && c.dir === 'out') { cs.answered.push(1); if (cs.answered.length > 300) cs.answered.shift(); }
    db.prepare('UPDATE calls SET end=?, result=?, ring_sec=?, queue_sec=? WHERE id=?').run(c.end, result, c.ringSec || 0, c.queuedAt ? Math.round((c.end - c.queuedAt) / 1000) : 0, c.id);
    if (c.lead && c.dir === 'out') db.prepare("UPDATE leads SET status='retry', next_attempt_at=?, priority=1, last_result=? WHERE id=?").run(now() + 15 * 60000, 'abandoned', c.lead.id);
    this.calls.delete(c.id); this.emit('change');
  }
  // own-dump predictive: a line still ringing when the agent's other line was answered is stopped before anyone picks up
  // (no silent call for the patient); the lead goes straight back to the queue and the try is not counted
  cancelDial(x) {
    try { this.driver.hangup(x.id, 'cancel'); } catch (e) {}
    x.end = now(); x.state = 'done'; x.result = 'cancelled'; if (x.port) gsm.release(x.port, 'cancelled', this);
    db.prepare('UPDATE calls SET end=?, result=?, ring_sec=? WHERE id=?').run(x.end, 'cancelled', Math.round((x.end - x.start) / 1000), x.id);
    if (x.lead) db.prepare("UPDATE leads SET status='retry', attempts=MAX(0,attempts-1), next_attempt_at=? WHERE id=? AND status='dialing'").run(now() + 5 * 60000, x.lead.id);
    this.calls.delete(x.id);
  }
  finishUnconnected(c, result) {
    c.end = now(); c.state = 'done'; c.result = result; if (c.port) gsm.release(c.port, result, this);
    db.prepare('UPDATE calls SET end=?, result=?, ring_sec=? WHERE id=?').run(c.end, result, Math.round((c.end - c.start) / 1000), c.id);
    if (c.lead) this.scheduleRetry(c.lead, c.campaignId, result);
    const a = c.reservedFor ? this.agents.get(c.reservedFor) : null;
    if (a && a.callId === c.id) { // progressive / manual: agent waited on ringing — short auto wrap
      a.callId = null; a.lastCallEnd = c.end;
      this.emit('autolog', { call: c, result });
      this.afterCall(a);
    } else this.emit('autolog', { call: c, result });
    this.calls.delete(c.id); this.emit('change');
  }
  scheduleRetry(lead, campaignId, result) {
    const cs = campaignId ? this.camp.get(campaignId) : null; const cmp = cs ? cs.c : { max_attempts: 3, retry_minutes: 120 };
    const l = q.leadById.get(lead.id); if (!l) return;
    if (result === 'invalid') { db.prepare("UPDATE leads SET status='invalid', last_result=? WHERE id=?").run(result, l.id); return; }
    if (l.attempts >= cmp.max_attempts) { db.prepare("UPDATE leads SET status='max_attempts', last_result=? WHERE id=?").run(result, l.id); return; }
    const mins = result === 'busy' ? 20 : result === 'machine' ? 90 : cmp.retry_minutes;
    db.prepare("UPDATE leads SET status='retry', next_attempt_at=?, last_result=? WHERE id=?").run(now() + mins * 60000, result, l.id);
  }
  hold(userId) {
    const a = this.agents.get(userId); const c = a && this.calls.get(a.callId); if (!c) return;
    if (c.state === 'talk') { c.state = 'hold'; c.holdStart = now(); this.drv(c).hold(c.id, true); this.setState(a, S.HOLD, null, c.id); }
    else if (c.state === 'hold') { c.holdSec += Math.round((now() - c.holdStart) / 1000); c.state = 'talk'; this.drv(c).hold(c.id, false); this.setState(a, S.TALK, null, c.id); }
  }
  hangup(userId) {
    const a = this.agents.get(userId); const c = a && this.calls.get(a.callId); if (!c) return;
    if (c.state === 'agent_ring') { this.rejectOrMissInbound(c); return; }
    if (['dialing', 'ringing'].includes(c.state)) { this.drv(c).hangup(c.id, 'cancel'); this.finishUnconnected(c, c.virtual ? 'no_answer' : 'cancelled'); return; }
    c.hangupBy = 'agent'; this.drv(c).hangup(c.id, 'normal'); this.endTalk(c);
  }
  transfer(userId, toUserId) {
    const a = this.agents.get(userId); const b = this.agents.get(+toUserId); const c = a && this.calls.get(a.callId);
    if (!c || !b) throw new Error('Nothing to transfer'); if (c.virtual) throw new Error('A WhatsApp call cannot be transferred'); if (b.state !== S.IDLE) throw new Error(b.name + ' is not ready');
    if (c.state === 'hold') this.hold(userId);
    const talk = Math.round((now() - c.connect) / 1000);
    db.prepare("INSERT INTO calls(id,campaign_id,lead_id,user_id,direction,phone,start,answer,connect,end,talk_sec,result) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run(c.id + '-T', c.campaignId, c.lead ? c.lead.id : null, a.id, c.dir, c.phone, c.start, c.answer, c.connect, now(), talk, 'transferred');
    a.callId = null; a.lastCallEnd = now(); this.afterCall(a);
    c.userId = b.id; c.connect = now(); c.holdSec = 0; b.callId = c.id; c.transferredFrom = a.id;
    this.setState(b, S.TALK, 'transfer', c.id); this.driver.bridge(c.id, b, this.recOpts(c));
    audit(userId, 'transfer', { call: c.id, to: b.id }); this.emit('screenpop', { userId: b.id, callId: c.id });
  }
  endTalk(c) {
    const t = now(); if (c.state === 'hold') c.holdSec += Math.round((t - c.holdStart) / 1000);
    if (c.port) { gsm.release(c.port, 'connected', this); }
    c.end = t; c.state = 'acw';
    const talk = Math.max(0, Math.round((t - c.connect) / 1000) - c.holdSec);
    db.prepare('UPDATE calls SET end=?, talk_sec=?, hold_sec=?, hangup_by=? WHERE id=?').run(t, talk, c.holdSec, c.hangupBy || null, c.id);
    const cs = c.campaignId ? this.camp.get(c.campaignId) : null;
    if (cs) { if (c.dir === 'out') { cs.answered.push(0); if (cs.answered.length > 300) cs.answered.shift(); } cs.ahtSamples.push(talk + c.holdSec); if (cs.ahtSamples.length > 100) cs.ahtSamples.shift(); }
    const a = this.agents.get(c.userId);
    if (a) { a.lastCallEnd = t; this.setState(a, S.ACW, null, c.id); if (a.bot) this.botWrap(a, c); }
  }
  // disposition from the agent (CRM fields). res = {statusId, comment, followup, callbackPersonal, pc, pot, cost, tpd, budget, kd}
  dispose(userId, res) {
    const a = this.agents.get(userId); const c = a && this.calls.get(a.callId);
    if (!c) throw new Error('No call to dispose'); if (!['acw', 'talk', 'hold'].includes(c.state)) throw new Error('Call not finished');
    if (['talk', 'hold'].includes(c.state)) { c.hangupBy = 'agent'; this.drv(c).hangup(c.id, 'normal'); this.endTalk(c); }
    if (c.mode === 'whatsapp' && res.comment && !/^WhatsApp call/i.test(res.comment)) res = Object.assign({}, res, { comment: 'WhatsApp call: ' + String(res.comment).trim() });
    const st = res.statusId ? +res.statusId : null;
    if (!st) throw new Error('Select the lead status (grade)');
    if (!res.comment || String(res.comment).trim().length < 5) throw new Error('Write a comment (5+ characters)');
    if (!LOST.includes(st) && !res.followup) throw new Error('Set a follow-up date and time');
    const t = now(); const acw = Math.round((t - c.end) / 1000);
    const csA = c.campaignId ? this.camp.get(c.campaignId) : null; if (csA) { (csA.acwSamples = csA.acwSamples || []).push(acw); if (csA.acwSamples.length > 100) csA.acwSamples.shift(); }
    db.prepare('UPDATE calls SET wrap_end=?, acw_sec=?, status_id=?, comment=?, followup=?, result=?, extra=? WHERE id=?')
      .run(t, acw, st, String(res.comment).trim(), res.followup || null, 'connected', JSON.stringify({ pc: res.pc || null, pot: res.pot || null, cost: res.cost || null, tpd: res.tpd || null, budget: res.budget || null, kd: res.kd || null, mode: c.mode }), c.id);
    if (c.lead) {
      const fuMs = res.followup ? Date.parse(res.followup.replace(' ', 'T') + '+05:30') : 0;
      const status = LOST.includes(st) ? 'closed' : (res.callbackPersonal ? 'callback' : (fuMs ? 'retry' : 'closed'));
      db.prepare('UPDATE leads SET status=?, grade=?, last_result=?, last_comment=?, followup_at=?, next_attempt_at=?, callback_user_id=?, attempts=CASE WHEN ? THEN 0 ELSE attempts END WHERE id=?')
        .run(status, st, 'connected', String(res.comment).trim(), res.followup || null, fuMs || 0, res.callbackPersonal ? a.id : null, fuMs ? 1 : 0, c.lead.id);
    }
    if (st && LOST.includes(st) && res.dnc) { db.prepare('INSERT OR IGNORE INTO dnc(phone,reason,added_by,added_at) VALUES(?,?,?,?)').run(String(c.phone).slice(-10), 'Requested by customer', a.id, t); }
    this.emit('disposed', { call: c, res: Object.assign({}, res, { statusId: st }), agent: a });
    a.callId = null; this.calls.delete(c.id); this.afterCall(a);
  }
  afterCall(a) {
    if (a.pauseAfterCall) { const r = a.pauseAfterCall; a.pauseAfterCall = null; this.setState(a, S.BREAK, r); }
    else this.setState(a, S.IDLE);
  }
  // ---------------- predictive pacer (runs every second) ----------------
  tick() {
    const t = now(); const simIgnore = getSetting('telephony_driver') === 'simulator' && getSetting('ignore_window_in_sim') === '1';
    const mins = tzMinutes();
    // queued calls: inbound routing + predictive safe-harbour abandon
    const harbour = (+getSetting('safe_harbor_sec') || 2) * 1000;
    for (const id of [...this.queue]) {
      const c = this.calls.get(id); if (!c) { this.queueRemove({ id }); continue; }
      const a = this.pickAgentFor(c);
      if (a) { this.connect(c, a); continue; }
      if (c.dir === 'out' && t - c.queuedAt > harbour) { this.driver.hangup(c.id, 'abandon'); this.abandon(c, 'abandoned'); }
    }
    // IVR safety net: a menu that never reported a key press goes to its own campaign's queue
    for (const c of [...this.calls.values()]) if (c.state === 'ivr' && t - c.ivrAt > 45000) this.onIvr(c.id, null);
    // inbound ringing at agent too long → missed
    for (const c of this.calls.values()) if (c.state === 'agent_ring' && t - c.agentRingAt > 20000) this.rejectOrMissInbound(c);
    for (const cs of this.camp.values()) {
      const c = cs.c; if (c.status !== 'active' || c.type === 'inbound') continue;
      if (c.daily_reset) this.dailyReset(c, mins);
      const inWin = simIgnore || (mins >= hm2min(c.start_time) && mins < hm2min(c.end_time));
      const members = [...this.agents.values()].filter(a => a.campaignId === c.id && a.state !== S.OFF && (a.bot || a.online > 0 || a.callId));   // never send calls to an agent whose browser is closed
      if (c.type === 'preview') {
        for (const a of members) if (a.preview && (!inWin || a.preview.campaignId !== c.id)) this.releasePreview(a, true);
        if (!inWin) continue;
        for (const a of members) {
          if (a.preview) { const age = this.previewAge(a, t); if ((a.preview.autoSec > 0 && !a.preview.holdStart && age >= a.preview.autoSec) || (a.bot && age >= 3 + (a.id % 5))) { try { this.previewCall(a.id); } catch (e) { /* lead gone: next tick offers another */ } } continue; }
          if (a.state === S.IDLE && !a.callId) this.offerPreview(a, c);
        }
        continue;
      }
      if (!inWin) continue;
      const ready = members.filter(a => a.state === S.IDLE && !a.callId);
      if (c.type === 'progressive') { for (const a of ready) { const l = this.pickLeads(c, 1, [a.id], true)[0]; if (l && !this.dialLead(l, c.id, a.id, 'progressive') && gsm.routeOf(c) === 'gsm') break; } continue; }
      // predictive
      const aht = avg(cs.ahtSamples) || 150;
      const acwAvg = avg(cs.acwSamples || []) || 45;
      const soon = members.filter(a => (a.state === S.TALK && (t - a.since) / 1000 > aht) || (a.state === S.ACW && (t - a.since) / 1000 > Math.max(25, acwAvg * 0.8))).length;
      const inflight = [...this.calls.values()].filter(x => x.campaignId === c.id && x.dir === 'out' && ['dialing', 'ringing', 'queued'].includes(x.state) && !x.reservedFor).length;
      const cr = Math.max(0.08, cs.attempts.length >= 20 ? avg(cs.attempts) : (+getSetting('sim_answer_rate') || 0.35));
      const recent = cs.answered.slice(-100); const ab = recent.length >= 20 ? avg(recent) * 100 : 0; cs.abandonPct = ab;
      if (recent.length >= 20 && cs.lastAdj !== cs.answered.length) { cs.lastAdj = cs.answered.length;   // adjust once per new answered call, not every second
        if (ab > c.target_abandon) cs.k = Math.max(0.3, cs.k - 0.04); else if (ab < c.target_abandon * 0.5 && ready.length > 0) cs.k = Math.min(1.25, cs.k + 0.01); }
      if (c.ownership === 'strict') { this.ownDumpDial(c, cs, ready, cr, t); continue; }
      // agents about to free up count only 30%, and never more than the ready agents + 2 (prevents over-dialling when everyone is on long calls)
      const base = ready.length + Math.min(soon, ready.length + 2) * 0.3;
      const maxR = cs.answered.length < 50 ? Math.min(c.max_ratio, 1.6) : c.max_ratio;   // learning phase: stay gentle until 50 answered calls
      let target = Math.min(base / cr * cs.k, base * maxR);
      if (recent.length >= 20 && ab > c.target_abandon * 2) target = Math.min(target, ready.length);   // brake: abandons far over the cap → 1 line per ready agent until it recovers
      cs.ratio = base > 0 ? target / base : 0; cs.connectRate = cr;
      let toDial = Math.floor(target) - inflight; if (base > 0 && inflight === 0 && toDial < 1) toDial = 1;
      // server capacity guard: never exceed the total phone lines this server is set to carry
      const cap = +getSetting('max_lines_total') || 80;
      const busyLines = [...this.calls.values()].filter(x => !x.virtual && !['acw', 'done'].includes(x.state)).length;
      this.lineUse = busyLines; this.lineCap = cap;
      toDial = Math.min(toDial, cap - busyLines);
      if (gsm.routeOf(c) === 'gsm') toDial = Math.min(toDial, gsm.available());
      if (toDial <= 0) continue;
      const prefer = c.ownership === 'pool' ? [] : ready.map(a => a.id).concat(members.map(a => a.id));
      for (const l of this.pickLeads(c, Math.min(toDial, 25), prefer, c.ownership === 'strict')) this.dialLead(l, c.id, null, 'predictive');
    }
    if (t - (this.lastSweep || 0) > 60000) this.sweep(t);
    if (this.driver.tick) this.driver.tick();
    this.botsTick();
    this.alertsTick();
  }
  // predictive on each agent's OWN dump: every ready agent gets 1–3 lines dialled from their own leads only; the first answer
  // is theirs, the others still ringing are stopped. Lines per agent follow the answer rate and the abandon cap.
  ownDumpDial(c, cs, ready, cr, t) {
    const learning = cs.answered.length < 50;
    const per = Math.max(1, Math.min(Math.floor(c.max_ratio) || 2, learning ? 2 : 3, Math.round(cs.k / cr)));
    cs.ratio = ready.length ? per : 0; cs.connectRate = cr;
    const cap = +getSetting('max_lines_total') || 80;
    let budget = cap - [...this.calls.values()].filter(x => !x.virtual && !['acw', 'done'].includes(x.state)).length;
    if (gsm.routeOf(c) === 'gsm') budget = Math.min(budget, gsm.available());
    // lines of agents who are no longer free (break, another call, logged out) stop ringing
    for (const x of [...this.calls.values()]) if (x.ownerFor && x.campaignId === c.id && ['dialing', 'ringing'].includes(x.state)) { const a = this.agents.get(x.ownerFor); if (!a || a.state !== S.IDLE || a.callId) this.cancelDial(x); }
    for (const a of ready) {
      if (budget <= 0) break;
      const mine = [...this.calls.values()].filter(x => x.ownerFor === a.id && ['dialing', 'ringing', 'queued'].includes(x.state)).length;
      const need = Math.min(per - mine, budget); if (need <= 0) continue;
      for (const l of this.pickLeads(c, need, [a.id], true)) { const x = this.dialLead(l, c.id, null, 'predictive', a.id); if (x) budget--; else if (gsm.routeOf(c) === 'gsm') return; }
    }
  }
  // safety net every minute: a lead marked 'dialing' or 'preview' with no live call / preview behind it goes back to the queue
  sweep(t) {
    this.lastSweep = t;
    const live = new Set([...this.calls.values()].filter(c => c.lead).map(c => c.lead.id));
    for (const a of this.agents.values()) if (a.preview) live.add(a.preview.leadId);
    const stuck = db.prepare("SELECT id FROM leads WHERE status IN ('dialing','preview')").all().filter(r => !live.has(r.id));
    if (stuck.length) { const u = db.prepare("UPDATE leads SET status='retry', next_attempt_at=?, last_result=COALESCE(last_result,'interrupted') WHERE id=? AND status IN ('dialing','preview')"); stuck.forEach(r => u.run(t + 30 * 60000, r.id)); }
  }
  // daily dump: every morning at the campaign's start time, yesterday's unreached leads get a fresh set of attempts
  dailyReset(c, mins) {
    const day = localDateTime(now()).slice(0, 10); const key = 'reset_' + c.id;
    if (mins < hm2min(c.start_time) || getSetting(key) === day) return;
    const r = db.prepare("UPDATE leads SET attempts=0, status='retry', next_attempt_at=0 WHERE campaign_id=? AND status IN ('max_attempts','retry')").run(c.id);
    setSetting(key, day); audit(null, 'daily-reset', { campaign: c.id, leads: r.changes });
  }
  pickLeads(c, n, preferOwners, strict) {
    const t = now(); const out = [];
    const base = "SELECT * FROM leads WHERE campaign_id=? AND status IN ('new','retry','callback') AND COALESCE(is_intl,0)=0 AND next_attempt_at<=? AND substr(phone,-10) NOT IN (SELECT phone FROM dnc)";
    if (preferOwners.length) {
      const ids = [...new Set(preferOwners)].join(',');
      out.push(...db.prepare(`${base} AND (callback_user_id IN (${ids}) OR assigned_user_id IN (${ids})) ORDER BY (status='callback') DESC, priority, attempts, id LIMIT ?`).all(c.id, t, n));
    }
    if (!strict && out.length < n) out.push(...db.prepare(`${base} AND callback_user_id IS NULL ${out.length ? 'AND id NOT IN (' + out.map(l => l.id).join(',') + ')' : ''} ORDER BY priority, attempts, id LIMIT ?`).all(c.id, t, n - out.length));
    return out;
  }
  // ---------------- simulated agents (demo / training / load test) ----------------
  botsTick() {
    const on = getSetting('sim_bots') === '1';
    for (const a of this.agents.values()) {
      if (a.role !== 'agent') continue;
      if (!on || a.online) { if (a.bot && a.state === S.OFF) a.bot = false; if (a.bot && !on && !a.callId) { this.setState(a, S.OFF); a.bot = false; } continue; }
      if (!a.bot && a.state === S.OFF) { a.bot = true; try { this.login(a.id); } catch (e) {} continue; }
      if (!a.bot) continue;
      const d = (now() - a.since) / 1000;
      if (a.state === S.IDLE && !a.callId && Math.random() < a.profile.breakRate / 60) this.pause(a.id, pick(['Tea break', 'Washroom break', 'Tea break', 'Meeting with TL', 'Away (unapproved)']));
      if (a.state === S.BREAK && d > a.profile.breakLen * (a.reason === 'Washroom break' ? 0.4 : 1)) this.ready(a.id);
    }
  }
  botTalk(a, c) { const ms = Math.max(15000, logn(a.profile.talk, 0.7) * 1000); c.botEnd = setTimeout(() => { if (a.bot && this.calls.get(c.id) && ['talk', 'hold'].includes(c.state) && c.userId === a.id) { c.hangupBy = 'agent'; this.driver.hangup(c.id, 'normal'); this.endTalk(c); } }, Math.min(ms, 900000)); }
  botWrap(a, c) {
    setTimeout(() => {
      if (!a.bot || !this.calls.get(c.id) || c.state !== 'acw' || a.callId !== c.id) return;
      if (Math.random() > a.profile.dispo) { // forgot to update CRM — auto-ready after limit
        db.prepare('UPDATE calls SET wrap_end=?, acw_sec=?, result=? WHERE id=?').run(now(), Math.round((now() - c.end) / 1000), 'connected', c.id);
        this.emit('disposed', { call: c, res: null, agent: a }); a.callId = null; this.calls.delete(c.id); this.afterCall(a); return;
      }
      try { this.dispose(a.id, botOutcome(c)); } catch (e) { a.callId = null; this.calls.delete(c.id); this.afterCall(a); }
    }, Math.max(5000, logn(a.profile.acw, 0.6) * 1000));
  }
  // ---------------- alerts ----------------
  alertsTick() {
    const t = now(), ia = +getSetting('idle_alert') * 1000, aa = +getSetting('acw_alert') * 1000, ga = +getSetting('gap_alert') * 1000;
    let breaks = {}; try { breaks = JSON.parse(getSetting('breaks')); } catch (e) {}
    for (const a of this.agents.values()) {
      if (a.state === S.OFF || a.role !== 'agent') continue; const d = t - a.since; const k = a.id + ':' + a.since;
      if (a.state === S.IDLE && d > ia) this.alert(k + ':idle', a, 'crit', `Idle ${Math.round(d / 1000)}s`);
      if (a.state === S.ACW && d > aa) this.alert(k + ':acw', a, 'warn', `ACW ${Math.round(d / 1000)}s — CRM update pending`);
      if (a.state === S.BREAK) { const al = (breaks[a.reason] ?? 0) * 60000; if (!al) this.alert(k + ':unap', a, 'crit', `Unapproved break: ${a.reason}`); else if (d > al) this.alert(k + ':over', a, 'crit', `${a.reason} overrun`); }
      if ([S.IDLE, S.ACW].includes(a.state) && a.lastCallEnd && t - a.lastCallEnd > ga) this.alert(a.id + ':' + a.lastCallEnd + ':gap', a, 'warn', `No call for ${Math.round((t - a.lastCallEnd) / 60000)} min`);
      if (a.state === S.IDLE && a.screen === 'non-work' && d > 60000) this.alert(k + ':scr', a, 'warn', 'Non-work app on screen while idle');
    }
    for (const cs of this.camp.values()) if (cs.c.status === 'active' && cs.abandonPct > cs.c.target_abandon) this.alert('camp' + cs.c.id + ':' + Math.floor(t / 600000), { id: 0, name: cs.c.name }, 'crit', `Abandon rate ${cs.abandonPct.toFixed(1)}% above ${cs.c.target_abandon}% cap — pacing reduced`);
  }
  alert(key, a, sev, msg) { if (this.alerts.find(x => x.key === key)) return; this.alerts.unshift({ key, userId: a.id, name: a.name, sev, msg, ts: now() }); if (this.alerts.length > 300) this.alerts.pop(); }
  // ---------------- snapshot for live screens ----------------
  snapshot() {
    const t = now();
    const agents = [...this.agents.values()].filter(a => a.role === 'agent').map(a => {
      const c = a.callId ? this.calls.get(a.callId) : null;
      return { id: a.id, name: a.name, team: a.team, state: a.state, since: a.since, reason: a.reason, campaignId: a.campaignId, bot: a.bot, online: a.online, screen: a.screen, lastCallEnd: a.lastCallEnd,
        call: c ? { id: c.id, mode: c.mode, dir: c.dir, phone: c.phone, state: c.state, start: c.start, connect: c.connect, leadName: c.lead ? c.lead.name : '', leadId: c.lead ? c.lead.id : null, crmLeadId: c.lead ? c.lead.crm_lead_id : null } : null };
    });
    const calls = [...this.calls.values()].map(c => ({ virtual: !!c.virtual, mode: c.mode, id: c.id, dir: c.dir, phone: c.phone, state: c.state, start: c.start, connect: c.connect, queuedAt: c.queuedAt, userId: c.userId, campaignId: c.campaignId, leadName: c.lead ? c.lead.name : '', tries: c.tries || 0 }));
    const campaigns = [...this.camp.values()].map(cs => ({ id: cs.c.id, name: cs.c.name, type: cs.c.type, status: cs.c.status, ratio: cs.ratio || 0, k: cs.k, abandonPct: cs.abandonPct || 0, connectRate: cs.connectRate || 0, target: cs.c.target_abandon, maxRatio: cs.c.max_ratio,
      inflight: calls.filter(c => c.campaignId === cs.c.id && ['dialing', 'ringing'].includes(c.state)).length, agents: agents.filter(a => a.campaignId === cs.c.id && a.state !== 'OFF').length, dialed: cs.dialedToday }));
    return { t, agents, calls, campaigns, alerts: this.alerts.slice(0, 80), lines: { inUse: calls.filter(c => !c.virtual && !['acw', 'done'].includes(c.state)).length, cap: +getSetting('max_lines_total') || 80 }, gsm: (() => { const s = gsm.summary(); return { busy: s.busy, enabled: s.enabled, blocked: s.blocked, available: s.available, ports: s.ports }; })() };
  }
}
// ---------------- helpers ----------------
const NOOP = { hangup() {}, hold() {}, bridge() {}, originate() {}, listen() {} };
const avg = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0;
const pick = a => a[Math.floor(Math.random() * a.length)];
function ivrOptions(c) { try { const o = JSON.parse(c.ivr_options || '{}'); return Object.fromEntries(Object.entries(o).filter(([k, v]) => /^[0-9]$/.test(k) && +v)); } catch (e) { return {}; } }
function logn(mean, sd) { const u = Math.random() || 1e-9, v = Math.random(); const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); return mean * Math.exp(sd * z - sd * sd / 2); }
function botProfile(id) {
  const kinds = [
    { talk: 170, acw: 25, dispo: 0.99, breakRate: 0.03, breakLen: 600, nonwork: 0.03 },
    { talk: 140, acw: 40, dispo: 0.95, breakRate: 0.05, breakLen: 700, nonwork: 0.08 },
    { talk: 120, acw: 65, dispo: 0.88, breakRate: 0.08, breakLen: 900, nonwork: 0.18 },
    { talk: 90, acw: 55, dispo: 0.75, breakRate: 0.12, breakLen: 1200, nonwork: 0.4 }];
  return kinds[[0, 1, 1, 2, 1, 3, 1, 0, 2, 1][id % 10]];
}
const COMMENTS = {
  3: ['Not planning now, call after salary', 'Will discuss with family, call next week'], 4: ['Asked for crown and frontal photos on WhatsApp', 'Will send photos tonight'],
  5: ['Photos received – Norwood 5, est. 3000 grafts', 'Explained BioFUE and EMI options'], 6: ['Consultation booked at Sarabha Nagar', 'Appointment confirmed for Saturday 12 pm'],
  8: ['Comparing cost with another clinic', 'Deciding after discussing with family'], 9: ['Agreed to pay token tomorrow via UPI'], 10: ['Token received via UPI'],
  16: ['Not interested in procedure any more'], 14: ['Budget below 50k'], 13: ['Wrong enquiry'], 17: ['Number does not belong to patient'] };
function botOutcome(c) {
  const r = Math.random(); let st;
  if (r < .015) st = 10; else if (r < .045) st = 9; else if (r < .14) st = 6; else if (r < .2) st = 8; else if (r < .29) st = 5; else if (r < .51) st = 4; else if (r < .74) st = 3; else if (r < .88) st = 16; else if (r < .93) st = 14; else if (r < .97) st = 13; else st = 17;
  const days = { 3: 4, 4: 1, 5: 1, 6: 2, 8: 2, 9: 1, 10: 3 }[st] || 1;
  return { statusId: st, comment: pick(COMMENTS[st]), followup: LOST.includes(st) ? null : localDateTime(Date.now() + days * 86400000).slice(0, 11) + pick(['11:00:00', '12:30:00', '15:00:00', '17:30:00']) };
}
module.exports = { Engine, S, LOST, localDateTime, tzMinutes };
