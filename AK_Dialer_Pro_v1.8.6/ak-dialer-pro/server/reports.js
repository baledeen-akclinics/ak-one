// AK Dialer Pro — reports computed from the raw event tables (nothing pre-aggregated)
'use strict';
const { db, getSetting } = require('./db');
const LOST = [13, 14, 15, 16, 17, 20];
const now = () => Date.now();

function users(filter = {}) {
  let sql = "SELECT id,username,name,team,role,crm_user_id FROM users WHERE role='agent' AND active=1"; const p = [];
  if (filter.team) { sql += ' AND team=?'; p.push(filter.team); }
  if (filter.userId) { sql += ' AND id=?'; p.push(+filter.userId); }
  if (filter.campaignId) { sql += ' AND id IN (SELECT user_id FROM campaign_agents WHERE campaign_id=?)'; p.push(+filter.campaignId); }
  return db.prepare(sql + ' ORDER BY username').all(...p);
}
function segs(userId, from, to) {
  return db.prepare('SELECT * FROM agent_events WHERE user_id=? AND start<? AND (end IS NULL OR end>?) ORDER BY start').all(userId, to, from)
    .map(s => ({ ...s, s: Math.max(s.start, from), e: Math.min(s.end == null ? now() : s.end, to) })).filter(s => s.e > s.s);
}
function agentMetrics(u, from, to) {
  let breaks = {}; try { breaks = JSON.parse(getSetting('breaks')); } catch (e) {}
  const m = { id: u.id, name: u.name, username: u.username, team: u.team, login: 0, idle: 0, ring: 0, talk: 0, hold: 0, acw: 0, brk: 0, brkA: 0, brkU: 0, nonwork: 0, first: null, last: null };
  for (const s of segs(u.id, from, to)) {
    const d = (s.e - s.s) / 1000; m.login += d; if (m.first == null) m.first = s.start; m.last = s.e;
    if (s.state === 'IDLE') { m.idle += d; if (s.reason === 'non-work') m.nonwork += d; }
    else if (s.state === 'RING') m.ring += d; else if (s.state === 'TALK') m.talk += d; else if (s.state === 'HOLD') m.hold += d; else if (s.state === 'ACW') m.acw += d;
    else if (s.state === 'BREAK') { m.brk += d; const allow = (breaks[s.reason] ?? 0) * 60000; const ap = Math.max(0, Math.min(s.e, s.start + allow) - s.s) / 1000; m.brkA += ap; m.brkU += d - ap; }
  }
  const c = db.prepare(`SELECT COUNT(*) handled, SUM(direction='out') outConn, SUM(direction='in') inAns, SUM(talk_sec) talk, SUM(hold_sec) hold, SUM(acw_sec) acw,
      SUM(status_id IS NOT NULL AND comment IS NOT NULL) crmDone, SUM(wrap_end IS NOT NULL) finished, SUM(status_id=6) appts, SUM(status_id IN (9,10)) tokens, SUM(status_id=10) tokRecv
      FROM calls WHERE user_id=? AND connect IS NOT NULL AND result='connected' AND start>=? AND start<?`).get(u.id, from, to);
  const att = db.prepare("SELECT COUNT(*) n FROM calls WHERE user_id=? AND direction='out' AND start>=? AND start<? AND result<>'transferred'").get(u.id, from, to).n;
  const missed = db.prepare("SELECT COUNT(*) n FROM calls WHERE user_id=? AND result='missed' AND start>=? AND start<?").get(u.id, from, to).n;
  const qa = db.prepare('SELECT AVG(total) avg, COUNT(*) n, SUM(fatal) fatal FROM qa_reviews WHERE agent_id=? AND created_at>=? AND created_at<?').get(u.id, from, to);
  Object.assign(m, { finished: c.finished || 0, handled: c.handled || 0, outConn: c.outConn || 0, inAns: c.inAns || 0, attempts: att, missed, crmDone: c.crmDone || 0, appts: c.appts || 0, tokens: c.tokRecv || 0, qaAvg: qa.avg, qaN: qa.n, qaFatal: qa.fatal || 0 });
  m.productive = m.ring + m.talk + m.hold + m.acw;
  m.occ = (m.productive + m.idle) ? m.productive / (m.productive + m.idle) : 0;
  m.prodPct = m.login ? m.productive / m.login : 0;
  m.att = m.handled ? (c.talk || 0) / m.handled : 0;
  m.aht = m.handled ? ((c.talk || 0) + (c.hold || 0) + (c.acw || 0)) / m.handled : 0;
  m.crmPct = m.finished ? m.crmDone / m.finished : 1;
  m.perHour = m.login > 600 ? m.handled / (m.login / 3600) : 0;
  return m;
}
function productivity(q) {
  const { from, to } = range(q); const rows = users(q).map(u => agentMetrics(u, from, to)).filter(m => m.login > 0 || m.handled > 0);
  return { from, to, rows, total: total(rows) };
}
function total(rows) {
  const t = { name: 'Total', team: '' }; const keys = ['login', 'idle', 'ring', 'talk', 'hold', 'acw', 'brk', 'brkA', 'brkU', 'nonwork', 'productive', 'handled', 'outConn', 'inAns', 'attempts', 'missed', 'crmDone', 'finished', 'appts', 'tokens'];
  keys.forEach(k => t[k] = rows.reduce((s, r) => s + (r[k] || 0), 0));
  t.occ = (t.productive + t.idle) ? t.productive / (t.productive + t.idle) : 0; t.prodPct = t.login ? t.productive / t.login : 0;
  t.att = t.handled ? rows.reduce((s, r) => s + r.att * r.handled, 0) / t.handled : 0; t.aht = t.handled ? rows.reduce((s, r) => s + r.aht * r.handled, 0) / t.handled : 0;
  t.crmPct = t.finished ? t.crmDone / t.finished : 1; return t;
}
function hourly(q) {
  const { from, to } = range(q); const out = [];
  const h0 = new Date(from); h0.setMinutes(0, 0, 0);
  const hours = []; for (let t = h0.getTime(); t < to; t += 3600000) hours.push(t);
  for (const u of users(q)) {
    const cells = hours.map(h => { const m = agentMetrics(u, Math.max(h, from), Math.min(h + 3600000, to)); return m.login > 0 ? { talk: m.talk, idle: m.idle, acw: m.acw, brk: m.brk, handled: m.handled, occ: m.occ, login: m.login } : null; });
    if (cells.some(Boolean)) out.push({ id: u.id, name: u.name, team: u.team, cells });
  }
  let a = hours.length, b = -1; out.forEach(r => r.cells.forEach((c, i) => { if (c) { a = Math.min(a, i); b = Math.max(b, i); } }));
  if (b < 0) return { from, to, hours: [], rows: [] };
  return { from, to, hours: hours.slice(a, b + 1), rows: out.map(r => Object.assign(r, { cells: r.cells.slice(a, b + 1) })) };
}
function gaps(q) {
  const { from, to } = range(q); const res = [];
  for (const u of users(q)) {
    const cs = db.prepare("SELECT id,start,connect,end,direction,result FROM calls WHERE user_id=? AND end IS NOT NULL AND start>=? AND start<? AND result<>'missed' ORDER BY COALESCE(connect,start)").all(u.id, from - 3600000, to);
    const sg = segs(u.id, from - 3600000, to); const list = [];
    for (let i = 1; i < cs.length; i++) {
      const p = cs[i - 1], c = cs[i]; const g0 = p.end, g1 = c.connect || c.start; if (g1 < from || g1 <= g0) continue;
      const b = { acw: 0, idle: 0, brk: 0, off: 0, nonwork: 0 };
      for (const s of sg) { const st = Math.max(s.s, g0), en = Math.min(s.e, g1); if (en <= st) continue; const d = (en - st) / 1000;
        if (s.state === 'ACW') b.acw += d; else if (s.state === 'IDLE') { b.idle += d; if (s.reason === 'non-work') b.nonwork += d; } else if (s.state === 'BREAK') b.brk += d; }
      const covered = b.acw + b.idle + b.brk; const gap = (g1 - g0) / 1000; if (gap - covered > 120 && covered < gap * 0.5) continue; // spans a logout
      list.push({ prev: p.id, next: c.id, from: g0, to: g1, gap, ...b });
    }
    if (!list.length) continue;
    const idl = list.map(g => g.idle).sort((a, b) => a - b); const qn = f => idl[Math.min(idl.length - 1, Math.floor(f * (idl.length - 1) + .5))];
    res.push({ id: u.id, name: u.name, team: u.team, n: list.length, avgGap: list.reduce((s, g) => s + g.gap, 0) / list.length, avgIdle: idl.reduce((s, v) => s + v, 0) / idl.length, med: qn(.5), p90: qn(.9), max: idl[idl.length - 1], o2: idl.filter(v => v > 120).length, o5: idl.filter(v => v > 300).length, idleTotal: idl.reduce((s, v) => s + v, 0), acwTotal: list.reduce((s, g) => s + g.acw, 0), nonwork: list.reduce((s, g) => s + g.nonwork, 0), gaps: q.userId ? list : undefined });
  }
  return { from, to, rows: res };
}
function campaigns(q) {
  const { from, to } = range(q);
  const rows = db.prepare('SELECT * FROM campaigns ORDER BY id').all().map(c => {
    const r = db.prepare(`SELECT COUNT(*) attempts, SUM(direction='out') outAtt, SUM(direction='in' AND result<>'missed') inOffered,
      SUM(result='connected' AND direction='out') outConn, SUM(result='connected' AND direction='in') inAns, SUM(result='abandoned' AND direction='out') abandoned, SUM(result='abandoned' AND direction='in') inAband,
      SUM(result='machine') machine, SUM(result='no_answer') noans, SUM(result='busy') busy, SUM(result IN ('invalid','congestion')) invalid,
      AVG(CASE WHEN result='connected' THEN talk_sec END) att, AVG(CASE WHEN result='connected' THEN talk_sec+hold_sec+acw_sec END) aht, AVG(CASE WHEN direction='in' AND connect IS NOT NULL THEN queue_sec END) asa,
      SUM(direction='in' AND connect IS NOT NULL AND queue_sec<=30) sl,
      SUM(status_id=6) appts, SUM(status_id=10) tokens FROM calls WHERE campaign_id=? AND start>=? AND start<?`).get(c.id, from, to);
    const l = db.prepare(`SELECT COUNT(*) total, SUM(status IN ('new','retry','callback')) open, SUM(status='new') fresh, SUM(status='callback') callbacks, SUM(status IN ('closed')) closed, SUM(status IN ('max_attempts','invalid','dnc')) exhausted FROM leads WHERE campaign_id=?`).get(c.id);
    const agents = db.prepare('SELECT COUNT(*) n FROM campaign_agents WHERE campaign_id=?').get(c.id).n;
    const answered = (r.outConn || 0) + (r.abandoned || 0);
    return { id: c.id, name: c.name, type: c.type, status: c.status, agents, ...r, ...Object.fromEntries(Object.entries(l).map(([k, v]) => ['lead_' + k, v || 0])),
      connectRate: r.outAtt ? ((r.outConn || 0) + (r.abandoned || 0)) / r.outAtt : 0, abandonPct: answered ? (r.abandoned || 0) / answered * 100 : 0,
      inAnswerPct: r.inOffered ? (r.inAns || 0) / r.inOffered : 0, slPct: r.inOffered ? (r.sl || 0) / r.inOffered : 0 };
  });
  return { from, to, rows };
}
function dispositions(q) {
  const { from, to } = range(q); const p = [from, to]; let w = ''; if (q.campaignId) { w = ' AND campaign_id=?'; p.push(+q.campaignId); }
  const grades = db.prepare(`SELECT status_id, COUNT(*) n FROM calls WHERE result='connected' AND connect IS NOT NULL AND start>=? AND start<?${w} GROUP BY status_id ORDER BY n DESC`).all(...p);
  const crm = db.prepare(`SELECT COALESCE(crm_state,'pending') state, COUNT(*) n FROM calls WHERE start>=? AND start<?${w} AND (result='connected' OR crm_state IS NOT NULL) GROUP BY crm_state`).all(...p);
  return { from, to, grades, crm };
}
function qaSummary(q) {
  const { from, to } = range(q);
  const rows = db.prepare(`SELECT u.id, u.name, u.team, COUNT(r.id) n, AVG(r.total) avg, MIN(r.total) min, SUM(r.fatal) fatal, SUM(r.agent_ack) acked FROM users u LEFT JOIN qa_reviews r ON r.agent_id=u.id AND r.created_at>=? AND r.created_at<? WHERE u.role='agent' GROUP BY u.id ORDER BY u.username`).all(from, to);
  const params = {}; let form = []; try { form = JSON.parse(getSetting('qa_form')); } catch (e) {}
  for (const r of db.prepare('SELECT scores FROM qa_reviews WHERE created_at>=? AND created_at<?').all(from, to)) { const s = JSON.parse(r.scores || '{}'); for (const f of form) { params[f.k] = params[f.k] || { n: 0, sum: 0, name: f.n, w: f.w }; if (s[f.k] != null) { params[f.k].n++; params[f.k].sum += s[f.k] / f.w; } } }
  return { from, to, rows, params: Object.values(params).map(p => ({ name: p.name, pct: p.n ? p.sum / p.n : null, n: p.n })) };
}
function range(q) {
  let from = +q.from || 0, to = +q.to || 0;
  if (!from) { const d = new Date(); const tz = 5.5 * 3600000; const local = new Date(d.getTime() + tz); local.setUTCHours(0, 0, 0, 0); from = local.getTime() - tz; }
  if (!to || to > now()) to = now();
  return { from, to };
}
function toCSV(cols, rows) {
  const e = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [cols.map(c => e(c[1])).join(','), ...rows.map(r => cols.map(c => e(typeof c[2] === 'function' ? c[2](r[c[0]], r) : r[c[0]])).join(','))].join('\n');
}
const _cache = new Map();
function cached(name, fn) { return q => { const ttl = (+getSetting('report_cache_sec') || 0) * 1000; if (!ttl) return fn(q); const k = name + JSON.stringify(q); const hit = _cache.get(k); if (hit && Date.now() - hit.t < ttl) return hit.v; const v = fn(q); _cache.set(k, { t: Date.now(), v }); if (_cache.size > 200) _cache.delete(_cache.keys().next().value); return v; }; }
module.exports = { productivity: cached('p', productivity), hourly: cached('h', hourly), gaps: cached('g', gaps), campaigns: cached('c', campaigns), dispositions: cached('d', dispositions), qaSummary: cached('q', qaSummary), toCSV, range, agentMetrics };
