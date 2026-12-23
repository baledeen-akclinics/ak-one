// AK Dialer Pro — schema upgrades (safe to run on every start) and crash/restart recovery.
'use strict';
const { db, getSetting, setSetting, audit } = require('./db');
require('./gsm');   // creates gsm_ports
const add = (t, c) => { try { db.exec(`ALTER TABLE ${t} ADD COLUMN ${c}`); } catch (e) { /* exists */ } };
add('campaigns', 'preview_sec INTEGER DEFAULT 0');      // preview: auto-dial after N seconds (0 = agent clicks Call)
add('campaigns', 'daily_reset INTEGER DEFAULT 0');      // reset attempts every morning (daily dump)
add('users', 'is_tl INTEGER DEFAULT 0');                 // Team Leader: may call international numbers
add('leads', 'is_intl INTEGER DEFAULT 0');               // international number (stored with country code, never auto-dialled)
add('gsm_ports', 'intl INTEGER DEFAULT 0');              // SIM with international calling
add('campaigns', "priority_agents TEXT DEFAULT ''");      // inbound: up to 10 agents who get the calls first, in order
add('campaigns', 'ivr_enabled INTEGER DEFAULT 0');        // inbound: play a menu ("press 1 for …") before queueing
add('campaigns', "ivr_greeting TEXT DEFAULT 'akd-ivr-welcome'");
add('campaigns', "ivr_options TEXT DEFAULT '{}'");         // {"1": campaignId, "2": campaignId, …}
add('campaigns', 'ivr_timeout INTEGER DEFAULT 6');
const defs = { intl_dial_prefix: '00', intl_reserve: '1', intl_daily_cap: '30' };
// recordings are kept 6 months (180 days) and then deleted automatically; move older installs off the old 365-day default once
if (!getSetting('upg_retention_180')) { if (String(getSetting('recording_retention_days') || '365') === '365') setSetting('recording_retention_days', '180'); setSetting('upg_retention_180', '1'); }
for (const [k, v] of Object.entries(defs)) if (getSetting(k) == null) setSetting(k, v);

// ---- recovery after a crash, power cut or restart: nothing may stay "in progress" ----
function recover() {
  const t = Date.now(); const last = +getSetting('heartbeat') || t;
  const open = db.prepare('SELECT id, connect, start FROM calls WHERE end IS NULL').all();
  const upd = db.prepare("UPDATE calls SET end=?, result=CASE WHEN connect IS NOT NULL THEN 'interrupted' ELSE 'dropped' END, talk_sec=CASE WHEN connect IS NOT NULL THEN MAX(0, (? - connect)/1000) ELSE talk_sec END WHERE id=?");
  for (const c of open) upd.run(Math.max(c.start, Math.min(last, t)), Math.min(last, t), c.id);
  const leads = db.prepare("UPDATE leads SET status='retry', next_attempt_at=? WHERE status IN ('dialing','preview')").run(t).changes;
  const ev = db.prepare('UPDATE agent_events SET end=MAX(start, ?) WHERE end IS NULL').run(Math.min(last, t)).changes;
  if (open.length || leads || ev) { audit(null, 'startup-recovery', { calls: open.length, leads, events: ev }); console.log(`  Recovery: closed ${open.length} unfinished calls, released ${leads} leads, closed ${ev} open agent states`); }
}
recover();
setInterval(() => setSetting('heartbeat', Date.now()), 30000).unref();
setSetting('heartbeat', Date.now());

// ---- defaults for new and upgraded installs (only add what is missing) ----
const hasCamp = n => db.prepare('SELECT id FROM campaigns WHERE name=?').get(n);
if (!hasCamp('Daily Dump – My Own Leads') && db.prepare("SELECT COUNT(*) n FROM users WHERE role='agent'").get().n) {
  const id = Number(db.prepare(`INSERT INTO campaigns(name,type,status,ownership,max_ratio,target_abandon,ring_timeout,max_attempts,retry_minutes,start_time,end_time,caller_id,wrapup_sec,script,route,preview_sec,daily_reset,created_at)
    VALUES('Daily Dump – My Own Leads','predictive','active','strict',2.5,3,28,5,120,'10:00','19:30','',90,?, 'trunk', 10, 1, ?)`).run('Your own daily data, dialled for you: the dialer rings 2–3 of YOUR leads at once and gives you the first patient who answers. Not connected? It comes back after 2 hours (up to 5 times a day).', Date.now()).lastInsertRowid);
  const ins = db.prepare('INSERT OR IGNORE INTO campaign_agents(campaign_id,user_id) VALUES(?,?)');
  db.prepare("SELECT id FROM users WHERE role='agent'").all().forEach(u => ins.run(id, u.id));
  if (getSetting('telephony_driver') !== 'asterisk') {   // demo data only on simulator installs: 8 own leads per agent
    const FN = ['Aman', 'Rajat', 'Sonia', 'Karan', 'Meena', 'Tarun', 'Isha', 'Gaurav', 'Ritu', 'Yash'], LN = ['Malhotra', 'Kapoor', 'Chawla', 'Saini', 'Dhillon', 'Khanna'];
    const il = db.prepare("INSERT INTO leads(campaign_id,name,phone,city,procedure,source,grade,assigned_user_id,status,priority,created_at,followup_at) VALUES(?,?,?,?,?,?,?,?,'new',5,?,?)");
    let k = 0; db.prepare("SELECT id FROM users WHERE role='agent'").all().forEach(u => { for (let j = 0; j < 8; j++, k++) il.run(id, FN[k % 10] + ' ' + LN[k % 6], '9' + String(800000000 + k * 7919).slice(-9), 'Ludhiana', 'Hair Transplant', 'Daily dump', [4, 5, 6, 8][k % 4], u.id, Date.now(), null); });
  }
}
// fresh leads are worked in preview mode
if (!getSetting('upg_fresh_preview')) { db.prepare("UPDATE campaigns SET type='preview', preview_sec=15 WHERE name LIKE 'Fresh Leads%' AND type='predictive'").run(); setSetting('upg_fresh_preview', '1'); }
// Team Leader accounts (one per team) if none exist yet
if (!db.prepare('SELECT COUNT(*) n FROM users WHERE is_tl=1').get().n) {
  const { hashPassword, TEAMS } = require('./db');
  const ins = db.prepare("INSERT OR IGNORE INTO users(username,name,role,team,extension,pass_hash,must_change,active,created_at,is_tl) VALUES(?,?,?,?,?,?,1,1,?,1)");
  (TEAMS || []).forEach((team, i) => { const tl = String(team).split(' ').slice(1).join(' ') || 'TL ' + (i + 1); ins.run('tl.' + tl.toLowerCase().replace(/[^a-z0-9]/g, ''), tl + ' (TL)', 'agent', team, String(2101 + i), hashPassword('Leader@2026'), Date.now()); });
  const camps = db.prepare("SELECT id FROM campaigns WHERE type<>'inbound'").all(); const ca = db.prepare('INSERT OR IGNORE INTO campaign_agents(campaign_id,user_id) VALUES(?,?)');
  db.prepare('SELECT id FROM users WHERE is_tl=1').all().forEach(u => camps.forEach(c => ca.run(c.id, u.id)));
}
// ---- daily dump: import each agent's follow-ups for today from New-CRM every morning (needs CRM read access) ----
if (getSetting('crm_auto_import_time') == null) setSetting('crm_auto_import_time', '09:45');
function autoImport(crm) {
  setInterval(async () => {
    const at = getSetting('crm_auto_import_time'); if (!at || getSetting('crm_mode') === 'off' || !getSetting('crm_host')) return;
    const d = new Date(Date.now() + 19800000); const hm = d.toISOString().slice(11, 16), day = d.toISOString().slice(0, 10);
    if (hm < at || getSetting('crm_auto_import_day') === day) return;
    setSetting('crm_auto_import_day', day);
    const camp = db.prepare("SELECT id FROM campaigns WHERE name LIKE 'Daily Dump%' ORDER BY id LIMIT 1").get(); if (!camp) return;
    try { const r = await crm.importFollowups({ campaignId: camp.id, date: day }); audit(null, 'crm-auto-import', r); }
    catch (e) { audit(null, 'crm-auto-import-failed', e.message); console.error('[crm auto-import]', e.message); }
  }, 60000).unref();
}
module.exports = { recover, autoImport };

// the daily dump is dialled predictively on each agent's own leads (owner only); switch older installs once
if (!getSetting('upg_dump_predictive')) { db.prepare("UPDATE campaigns SET type='predictive', max_ratio=MAX(max_ratio,2.5) WHERE name LIKE 'Daily Dump%' AND type='preview' AND ownership='strict'").run(); setSetting('upg_dump_predictive', '1'); }

// a third supervisor (3 supervisors in all); must set their own password at first sign-in
if (!db.prepare("SELECT id FROM users WHERE username='sup3'").get()) { try { db.prepare("INSERT INTO users(username,name,role,team,extension,pass_hash,must_change,active,created_at) VALUES('sup3','Supervisor 3','supervisor','Floor',?,?,1,1,?)").run(db.prepare("SELECT id FROM users WHERE extension='1005'").get() ? null : '1005', require('./db').hashPassword('Super@2026'), Date.now()); } catch (e) { console.error('[upgrade] sup3:', e.message); } }
