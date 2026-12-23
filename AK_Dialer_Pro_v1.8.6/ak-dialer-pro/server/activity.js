// AK Dialer Pro — PC activity from ActivityWatch (free, open-source tracker installed on each agent PC).
// The agent's own browser reads today's window/AFK data from ActivityWatch on that PC (localhost:5600),
// sorts it into categories ON THE PC, and sends only category totals here. Window titles, screenshots and
// keystrokes never leave the PC, so patient names in window titles are never stored on the server.
'use strict';
const { db, getSetting, setSetting } = require('./db');

db.exec(`CREATE TABLE IF NOT EXISTS pc_activity(
  user_id INTEGER, day TEXT, whatsapp INTEGER DEFAULT 0, dialer INTEGER DEFAULT 0, crm INTEGER DEFAULT 0, work INTEGER DEFAULT 0,
  nonwork INTEGER DEFAULT 0, other INTEGER DEFAULT 0, afk INTEGER DEFAULT 0, active INTEGER DEFAULT 0, tracker TEXT, host TEXT, updated_at INTEGER,
  PRIMARY KEY(user_id, day))`);
// browser activity: total time in the browser and time per website (domain only — never full addresses or page titles)
for (const [c, t] of [['browser', 'INTEGER DEFAULT 0'], ['web', 'TEXT'], ['web_src', 'TEXT']]) { try { db.exec(`ALTER TABLE pc_activity ADD COLUMN ${c} ${t}`); } catch (e) {} }

const DEFAULT_RULES = [
  { cat: 'whatsapp', match: 'WhatsApp' },
  { cat: 'dialer', match: 'AK Dialer Pro' },
  { cat: 'crm', match: 'crm\\.akclinics|AK Clinics CRM|Intelli' },
  { cat: 'work', match: 'Gmail|Google Sheets|Excel|Outlook|Calculator|Zoiper|MicroSIP|WATI' },
  { cat: 'nonwork', match: 'YouTube|Facebook|Instagram|Netflix|Hotstar|JioCinema|Prime Video|Cricbuzz|Spotify|Snapchat|Telegram|Games?|Solitaire|Candy|Reels|ShareChat|Moj|Josh' },
];
if (getSetting('act_enabled') == null) setSetting('act_enabled', '0');
if (getSetting('act_rules') == null) setSetting('act_rules', JSON.stringify(DEFAULT_RULES));
if (getSetting('act_nonwork_alert_min') == null) setSetting('act_nonwork_alert_min', '20');

const CATS = ['whatsapp', 'dialer', 'crm', 'work', 'nonwork', 'other', 'afk'];
function config() { let rules = DEFAULT_RULES; try { rules = JSON.parse(getSetting('act_rules')); } catch (e) {} return { enabled: getSetting('act_enabled') === '1', rules, nonworkAlertMin: +getSetting('act_nonwork_alert_min') || 20 }; }
function save(userId, b) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(b.day || '') ? b.day : new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  const t = b.totals || {}; const v = k => Math.max(0, Math.min(86400, Math.round(+t[k] || 0)));
  const active = CATS.filter(k => k !== 'afk').reduce((s, k) => s + v(k), 0);
  db.prepare(`INSERT INTO pc_activity(user_id,day,whatsapp,dialer,crm,work,nonwork,other,afk,active,tracker,host,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id,day) DO UPDATE SET whatsapp=excluded.whatsapp, dialer=excluded.dialer, crm=excluded.crm, work=excluded.work, nonwork=excluded.nonwork, other=excluded.other, afk=excluded.afk, active=excluded.active, tracker=excluded.tracker, host=excluded.host, updated_at=excluded.updated_at`)
    .run(userId, day, v('whatsapp'), v('dialer'), v('crm'), v('work'), v('nonwork'), v('other'), v('afk'), active, String(b.tracker || 'ok').slice(0, 40), String(b.host || '').slice(0, 60), Date.now());
  const web = (Array.isArray(b.web) ? b.web : []).slice(0, 20).map(w => ({ d: String(w.d || '').toLowerCase().replace(/[^a-z0-9.\- ]/g, '').slice(0, 60), s: Math.max(0, Math.min(86400, Math.round(+w.s || 0))), c: ['whatsapp', 'dialer', 'crm', 'work', 'nonwork', 'other'].includes(w.c) ? w.c : 'other' })).filter(w => w.d && w.s >= 30);
  db.prepare('UPDATE pc_activity SET browser=?, web=?, web_src=? WHERE user_id=? AND day=?').run(Math.max(0, Math.min(86400, Math.round(+b.browser || 0))), JSON.stringify(web), b.webSrc === 'extension' ? 'extension' : 'titles', userId, day);
}
function missing(userId, reason) {
  const day = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  db.prepare(`INSERT INTO pc_activity(user_id,day,tracker,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id,day) DO UPDATE SET tracker=excluded.tracker, updated_at=excluded.updated_at`).run(userId, day, 'missing: ' + String(reason || '').slice(0, 60), Date.now());
}
// totals per user for a date range (days in IST)
function byUser(from, to) {
  const d = t => new Date(t + 19800000).toISOString().slice(0, 10);
  const rows = db.prepare(`SELECT user_id, SUM(whatsapp) whatsapp, SUM(dialer) dialer, SUM(crm) crm, SUM(work) work, SUM(nonwork) nonwork, SUM(other) other, SUM(afk) afk, SUM(active) active, MAX(updated_at) updated_at,
      (SELECT tracker FROM pc_activity p2 WHERE p2.user_id=p.user_id ORDER BY day DESC, updated_at DESC LIMIT 1) tracker FROM pc_activity p WHERE day>=? AND day<=? GROUP BY user_id`).all(d(from), d(to - 1));
  // websites: add up each domain over the days in the range, keep the top 12
  const web = {}; for (const r of db.prepare('SELECT user_id, browser, web, web_src FROM pc_activity WHERE day>=? AND day<=?').all(d(from), d(to - 1))) {
    const w = web[r.user_id] = web[r.user_id] || { browser: 0, src: r.web_src, sites: {} }; w.browser += r.browser || 0; if (r.web_src === 'extension') w.src = 'extension';
    try { for (const x of JSON.parse(r.web || '[]')) { const k = x.d; w.sites[k] = w.sites[k] || { d: k, s: 0, c: x.c }; w.sites[k].s += x.s; } } catch (e) {}
  }
  for (const r of rows) { const w = web[r.user_id]; r.browser = w ? w.browser : 0; r.web = w ? Object.values(w.sites).sort((a, b) => b.s - a.s).slice(0, 12) : []; r.web_src = w ? w.src : null; }
  return Object.fromEntries(rows.map(r => [r.user_id, r]));
}
module.exports = { config, save, missing, byUser, CATS };
