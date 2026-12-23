// AK Dialer Pro — WhatsApp activity on each agent's OWN WhatsApp (free, no WhatsApp Business API needed).
// Two free sources, both counted on the agent PC and sent here as numbers only (never message text or contact names):
//  1) "AK WhatsApp Counter" browser extension on WhatsApp Web: messages sent / received, chats, WhatsApp calls
//     (out / in / missed) and call time. It reports every minute with a key that identifies the agent.
//  2) ActivityWatch (already installed for PC tracking): WhatsApp Desktop call windows → number of calls and call time.
'use strict';
const crypto = require('crypto');
const { db, getSetting, setSetting } = require('./db');

db.exec(`CREATE TABLE IF NOT EXISTS wa_activity(
  user_id INTEGER, day TEXT, sent INTEGER DEFAULT 0, received INTEGER DEFAULT 0, chats INTEGER DEFAULT 0,
  calls_out INTEGER DEFAULT 0, calls_in INTEGER DEFAULT 0, calls_missed INTEGER DEFAULT 0, call_sec INTEGER DEFAULT 0,
  desk_calls INTEGER DEFAULT 0, desk_call_sec INTEGER DEFAULT 0, ext_ver TEXT, ext_at INTEGER, desk_at INTEGER,
  PRIMARY KEY(user_id, day))`);
if (!getSetting('wa_counter_secret')) setSetting('wa_counter_secret', crypto.randomBytes(24).toString('hex'));
if (getSetting('wa_call_words') == null) setSetting('wa_call_words', 'call|calling|ringing|कॉल');

const sig = uid => crypto.createHmac('sha256', getSetting('wa_counter_secret')).update('wa:' + uid).digest('hex').slice(0, 24);
const keyFor = uid => `${uid}.${sig(uid)}`;
function userOfKey(k) {
  const m = /^(\d+)\.([0-9a-f]{24})$/.exec(String(k || '')); if (!m) return null;
  const a = Buffer.from(m[2]), b = Buffer.from(sig(+m[1])); if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return db.prepare("SELECT id, name, active FROM users WHERE id=? AND active=1").get(+m[1]) || null;
}
const istDay = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const n = (v, max = 100000) => Math.max(0, Math.min(max, Math.round(+v || 0)));
const okDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && d <= istDay() && d >= new Date(Date.now() - 3 * 86400000 + 19800000).toISOString().slice(0, 10);

// extension report: running totals for the day (the extension keeps them; we store the latest — never added twice)
function fromExtension(b) {
  const u = userOfKey(b.key); if (!u) return { error: 'unknown key' };
  const rows = Array.isArray(b.days) ? b.days : [b];
  for (const r of rows.slice(0, 4)) {
    const day = okDay(r.day) ? r.day : null; if (!day) continue;
    db.prepare(`INSERT INTO wa_activity(user_id,day,sent,received,chats,calls_out,calls_in,calls_missed,call_sec,ext_ver,ext_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(user_id,day) DO UPDATE SET sent=MAX(sent,excluded.sent), received=MAX(received,excluded.received), chats=MAX(chats,excluded.chats), calls_out=MAX(calls_out,excluded.calls_out),
      calls_in=MAX(calls_in,excluded.calls_in), calls_missed=MAX(calls_missed,excluded.calls_missed), call_sec=MAX(call_sec,excluded.call_sec), ext_ver=COALESCE(NULLIF(excluded.ext_ver,''),ext_ver), ext_at=excluded.ext_at`)
      .run(u.id, day, n(r.sent), n(r.received), n(r.chats), n(r.calls_out), n(r.calls_in), n(r.calls_missed), n(r.call_sec, 86400), String(b.ver || '').slice(0, 20), Date.now());
  }
  return { ok: true, user: u.name };
}
// ActivityWatch report from the dialer page: WhatsApp Desktop call windows today
function fromDesktop(userId, b) {
  const day = okDay(b.day) ? b.day : istDay();
  db.prepare(`INSERT INTO wa_activity(user_id,day,desk_calls,desk_call_sec,desk_at) VALUES(?,?,?,?,?)
    ON CONFLICT(user_id,day) DO UPDATE SET desk_calls=excluded.desk_calls, desk_call_sec=excluded.desk_call_sec, desk_at=excluded.desk_at`).run(userId, day, n(b.calls, 2000), n(b.sec, 86400), Date.now());
}
// totals per agent for a date range (IST days)
function byUser(from, to) {
  const d = t => new Date(t + 19800000).toISOString().slice(0, 10);
  const rows = db.prepare(`SELECT user_id, SUM(sent) sent, SUM(received) received, SUM(chats) chats, SUM(calls_out) calls_out, SUM(calls_in) calls_in, SUM(calls_missed) calls_missed,
      SUM(call_sec) call_sec, SUM(desk_calls) desk_calls, SUM(desk_call_sec) desk_call_sec, MAX(ext_at) ext_at, MAX(desk_at) desk_at, MAX(ext_ver) ext_ver
    FROM wa_activity WHERE day>=? AND day<=? GROUP BY user_id`).all(d(from), d(to - 1));
  return Object.fromEntries(rows.map(r => {
    // a call made in WhatsApp Web is seen by the extension; one made in the WhatsApp Desktop app only by ActivityWatch
    r.calls = (r.calls_out || 0) + (r.calls_in || 0) + (r.desk_calls || 0); r.talk = (r.call_sec || 0) + (r.desk_call_sec || 0);
    return [r.user_id, r];
  }));
}
function config() { return { callWords: getSetting('wa_call_words') || 'call|calling|ringing' }; }
module.exports = { keyFor, userOfKey, fromExtension, fromDesktop, byUser, config };
