// GSM gateway trunk: 2 gateways × 32 SIM ports = 64 ports. Each port is a separate SIP account on Asterisk
// (the gateway registers every port), so the dialer knows exactly which SIM carries each call and can
// enforce per-SIM limits, spread load evenly and take a failing SIM out of service automatically.
'use strict';
const { db, getSetting, setSetting, audit } = require('./db');

db.exec(`CREATE TABLE IF NOT EXISTS gsm_ports(
  id INTEGER PRIMARY KEY, gateway INTEGER, port INTEGER, endpoint TEXT UNIQUE, sim_number TEXT, operator TEXT,
  enabled INTEGER DEFAULT 1, daily_cap INTEGER DEFAULT 150, hourly_cap INTEGER DEFAULT 25, min_gap_sec INTEGER DEFAULT 20,
  blocked INTEGER DEFAULT 0, blocked_reason TEXT, fail_streak INTEGER DEFAULT 0, last_call_at INTEGER DEFAULT 0, last_result TEXT, note TEXT)`);
try { db.exec('ALTER TABLE calls ADD COLUMN port TEXT'); } catch (e) { /* exists */ }
try { db.exec("ALTER TABLE campaigns ADD COLUMN route TEXT DEFAULT 'trunk'"); } catch (e) { /* exists */ }
db.exec('CREATE INDEX IF NOT EXISTS ix_calls_port ON calls(port,start)');
for (const c of ['owner_user_id INTEGER', 'inbound_campaign_id INTEGER', "reg_state TEXT DEFAULT 'unknown'", 'reg_changed_at INTEGER']) { try { db.exec('ALTER TABLE gsm_ports ADD COLUMN ' + c); } catch (e) { /* exists */ } }
if (!getSetting('gsm_gateways')) setSetting('gsm_gateways', JSON.stringify([{ id: 1, name: 'GSM Gateway 1', ip: '192.168.1.201', ports: 32 }, { id: 2, name: 'GSM Gateway 2', ip: '192.168.1.202', ports: 32 }]));
const busy = new Map();          // endpoint → callId
function syncPorts() {
  const gws = JSON.parse(getSetting('gsm_gateways') || '[]');
  const ins = db.prepare('INSERT OR IGNORE INTO gsm_ports(gateway,port,endpoint,enabled) VALUES(?,?,?,1)');
  const keep = new Set();
  for (const g of gws) for (let p = 1; p <= (+g.ports || 32); p++) { const ep = `gsm${g.id}-p${String(p).padStart(2, '0')}`; ins.run(g.id, p, ep); keep.add(ep); }
  // a gateway removed (or fewer ports) on the GSM page: drop its old ports so no call is sent through a port that no longer exists
  if (gws.length) for (const r of db.prepare('SELECT endpoint FROM gsm_ports').all()) if (!keep.has(r.endpoint) && !busy.has(r.endpoint)) db.prepare('DELETE FROM gsm_ports WHERE endpoint=?').run(r.endpoint);
}
syncPorts();

const today0 = () => { const tz = 5.5 * 3600000; const d = new Date(Date.now() + tz); d.setUTCHours(0, 0, 0, 0); return d.getTime() - tz; };
const qCounts = db.prepare("SELECT port, SUM(start>=?) day, SUM(start>=?) hour FROM calls WHERE port IS NOT NULL AND direction='out' AND start>=? GROUP BY port");
function counts(t) { const d0 = today0(), h0 = t - 3600000; return Object.fromEntries(qCounts.all(d0, h0, Math.min(d0, h0)).map(r => [r.port, r])); }
function ports() { return db.prepare('SELECT * FROM gsm_ports ORDER BY gateway, port').all(); }
function intlOk(p, intl) { if (intl) return !!p.intl; return !(p.intl && getSetting('intl_reserve') !== '0'); }
function usable(p, t, cnt, intl) {
  if (!p.enabled || p.blocked || p.reg_state === 'offline' || busy.has(p.endpoint) || !intlOk(p, intl)) return false;
  if (t - (p.last_call_at || 0) < (p.min_gap_sec || 0) * 1000) return false;
  const c = cnt[p.endpoint] || { day: 0, hour: 0 };
  return (c.hour || 0) < p.hourly_cap && (c.day || 0) < p.daily_cap;
}
// least-used free port first, so every SIM carries an even share of the day's calls.
// SIMs given to one agent (GSM page → "Dedicated to") carry only that agent's calls; that agent uses their own SIM first
// and falls back to the shared SIMs when it is busy or at its limit.
function pickPort(opts = {}) {
  const t = Date.now(); const cnt = counts(t); const uid = +opts.userId || 0;
  const list = ports().filter(p => usable(p, t, cnt, !!opts.intl) && (opts.intl || !p.owner_user_id || p.owner_user_id === uid));
  if (!list.length) return null;
  list.sort((a, b) => ((b.owner_user_id === uid && uid) ? 1 : 0) - ((a.owner_user_id === uid && uid) ? 1 : 0) || ((cnt[a.endpoint] || {}).day || 0) - ((cnt[b.endpoint] || {}).day || 0) || (a.last_call_at || 0) - (b.last_call_at || 0));
  return list[0];
}
let _av = { t: 0, n: 0 };
function available() { const t = Date.now(); if (t - _av.t < 1000) return _av.n; const cnt = counts(t); _av = { t, n: ports().filter(p => usable(p, t, cnt) && !p.owner_user_id).length }; return _av.n; }
function take(endpoint, callId) { busy.set(endpoint, callId); _av.t = 0; db.prepare('UPDATE gsm_ports SET last_call_at=? WHERE endpoint=?').run(Date.now(), endpoint); }
function release(endpoint, result, engine) {
  if (!endpoint) return; busy.delete(endpoint); _av.t = 0;
  const p = db.prepare('SELECT * FROM gsm_ports WHERE endpoint=?').get(endpoint); if (!p) return;
  const netFail = ['congestion', 'invalid', 'failed'].includes(result);
  const streak = netFail ? p.fail_streak + 1 : (['connected', 'abandoned', 'machine', 'answered'].includes(result) ? 0 : p.fail_streak);
  const limit = +getSetting('gsm_fail_limit') || 5;
  db.prepare('UPDATE gsm_ports SET fail_streak=?, last_result=? WHERE endpoint=?').run(streak, result, endpoint);
  if (streak >= limit && !p.blocked) {
    const why = `${streak} network failures in a row — SIM may be barred, out of balance or without signal`;
    db.prepare('UPDATE gsm_ports SET blocked=1, blocked_reason=? WHERE endpoint=?').run(why, endpoint);
    audit(null, 'gsm-port-blocked', { endpoint, why });
    if (engine) engine.alert('gsm:' + endpoint + ':' + Date.now(), { id: 0, name: 'GSM ' + endpoint }, 'crit', 'Port taken out of service: ' + why);
  }
}
let _sum = { t: 0, v: null };
function summary(fresh) {
  if (!fresh && Date.now() - _sum.t < 2000 && _sum.v) return Object.assign({}, _sum.v, { busy: busy.size });
  const all = ports(); const t0 = today0();
  const calls = db.prepare("SELECT port, COUNT(*) n, SUM(connect IS NOT NULL) ans, SUM(talk_sec) talk FROM calls WHERE port IS NOT NULL AND start>=? GROUP BY port").all(t0);
  const by = Object.fromEntries(calls.map(r => [r.port, r]));
  const res = { ports: all.length, enabled: all.filter(p => p.enabled).length, blocked: all.filter(p => p.blocked).length, busy: busy.size,
    available: available(), callsToday: calls.reduce((s, r) => s + r.n, 0), answeredToday: calls.reduce((s, r) => s + (r.ans || 0), 0), by };
  _sum = { t: Date.now(), v: res }; return res;
}
function detail() {
  const s = summary(true); const t = Date.now(); const cnt = counts(t);
  return { gateways: JSON.parse(getSetting('gsm_gateways') || '[]'), ack: getSetting('gsm_predictive_ack') || '', failLimit: +getSetting('gsm_fail_limit') || 5,
    summary: Object.assign({}, s, { by: undefined }),
    ports: ports().map(p => { const r = s.by[p.endpoint] || {}; return Object.assign(p, { busy: busy.has(p.endpoint) ? busy.get(p.endpoint) : null, callsToday: r.n || 0, answeredToday: r.ans || 0, talkToday: r.talk || 0, callsHour: (cnt[p.endpoint] || {}).hour || 0, ready: usable(p, t, cnt) }); }) };
}
// ---- gateway & SIM health: every minute ask Asterisk which port accounts are registered ----
// all ports of a gateway offline → the gateway is down (power, LAN cable, network) → red alert; one port offline → SIM/slot alert.
let _mon = { gw: {} };
async function checkHealth(engine) {
  if (!engine || !engine.driver || !engine.driver.endpointStates) return null;
  let st; try { st = await engine.driver.endpointStates(); } catch (e) { return null; }
  const all = ports(); const t = Date.now(); const upd = db.prepare('UPDATE gsm_ports SET reg_state=?, reg_changed_at=? WHERE endpoint=?');
  const gws = JSON.parse(getSetting('gsm_gateways') || '[]'); const res = { gateways: [] };
  for (const p of all) { const v = st[p.endpoint] || 'unknown'; const now = v === 'online' ? 'online' : v === 'offline' ? 'offline' : 'unknown'; if (now !== p.reg_state) { upd.run(now, t, p.endpoint); if (p.enabled && now === 'offline' && _mon.gw[p.gateway] !== 'down') { /* alert below, after the gateway check */ } } p.reg_state = now; }
  for (const g of gws) {
    const mine = all.filter(p => p.gateway === g.id && p.enabled); if (!mine.length) continue;
    const off = mine.filter(p => p.reg_state === 'offline'); const down = off.length === mine.length;
    const was = _mon.gw[g.id];
    if (down && was !== 'down') { engine.alert('gw:' + g.id + ':' + t, { id: 0, name: g.name }, 'crit', `${g.name} (${g.ip}) is OFFLINE — none of its ${mine.length} SIMs is registered. Check the gateway's power and LAN cable, then its SIP settings. Calls go through the other gateway meanwhile.`); audit(null, 'gsm-gateway-down', g.name); }
    if (!down && was === 'down') { engine.alert('gw:' + g.id + ':' + t, { id: 0, name: g.name }, 'info', `${g.name} (${g.ip}) is back online.`); audit(null, 'gsm-gateway-up', g.name); }
    if (!down) for (const p of off) if (!(_mon[p.endpoint])) { _mon[p.endpoint] = 1; engine.alert('port:' + p.endpoint + ':' + t, { id: 0, name: 'GSM ' + p.endpoint }, 'warn', `SIM port ${p.endpoint} (${p.sim_number || 'no number'}) is not registered — check the SIM in slot ${p.port} of ${g.name}. The dialer skips this port until it is back.`); }
    for (const p of mine) if (p.reg_state !== 'offline') delete _mon[p.endpoint];
    _mon.gw[g.id] = down ? 'down' : 'up';
    res.gateways.push({ id: g.id, name: g.name, ip: g.ip, ports: mine.length, offline: off.length, down });
  }
  _sum.t = 0; _av.t = 0; return res;
}
function monitor(engine) { const run = () => checkHealth(engine).catch(() => {}); setTimeout(run, 15000).unref(); setInterval(run, 60000).unref(); }
// SIM-wise report for any date range: outgoing and incoming calls, answered, talk time, per SIM
function simReport(from, to) {
  const rows = db.prepare(`SELECT port, direction, COUNT(*) n, SUM(connect IS NOT NULL) ans, SUM(COALESCE(talk_sec,0)) talk, COUNT(DISTINCT user_id) agents, COUNT(DISTINCT substr(datetime((start+19800000)/1000,'unixepoch'),1,10)) days
    FROM calls WHERE port IS NOT NULL AND start>=? AND start<? GROUP BY port, direction`).all(from, to);
  const by = {}; for (const r of rows) { const o = by[r.port] || (by[r.port] = {}); o[r.direction === 'in' ? 'in' : 'out'] = r; }
  const users = Object.fromEntries(db.prepare('SELECT id, name FROM users').all().map(u => [u.id, u.name]));
  const camps = Object.fromEntries(db.prepare('SELECT id, name FROM campaigns').all().map(c => [c.id, c.name]));
  const gws = Object.fromEntries(JSON.parse(getSetting('gsm_gateways') || '[]').map(g => [g.id, g.name]));
  return ports().map(p => { const o = (by[p.endpoint] || {}).out || {}, i = (by[p.endpoint] || {}).in || {}; const cap = p.daily_cap || 150; const days = Math.max(1, Math.round((to - from) / 86400000));
    return { endpoint: p.endpoint, gateway: gws[p.gateway] || ('Gateway ' + p.gateway), port: p.port, sim_number: p.sim_number, operator: p.operator, dedicated_to: p.owner_user_id ? users[p.owner_user_id] || '' : '', inbound_source: p.inbound_campaign_id ? camps[p.inbound_campaign_id] || '' : '', intl: p.intl ? 'Yes' : '',
      out_calls: o.n || 0, out_answered: o.ans || 0, out_talk_sec: o.talk || 0, in_calls: i.n || 0, in_answered: i.ans || 0, in_talk_sec: i.talk || 0,
      utilisation_pct: Math.round(100 * (o.n || 0) / (cap * days)), status: !p.enabled ? 'Disabled' : p.blocked ? 'Blocked' : p.reg_state === 'offline' ? 'Offline' : 'OK' }; });
}
function routeOf(campaign) { return (campaign && campaign.route) || 'trunk'; }
function intlFree() { const t = Date.now(); const cnt = counts(t); const all = ports().filter(p => p.intl); return { total: all.length, free: all.filter(p => usable(p, t, cnt, true)).length }; }
module.exports = { monitor, checkHealth, simReport, intlFree, pickPort, available, take, release, summary, detail, syncPorts, routeOf, busy };
