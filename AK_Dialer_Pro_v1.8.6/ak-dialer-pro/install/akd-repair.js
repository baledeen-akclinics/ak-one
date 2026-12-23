// AK Dialer Pro — repair tool for IT. Run on the dialer server.
//   Ubuntu:  sudo -u akdialer AKD_DATA=/var/lib/akdialer node /opt/akdialer/install/akd-repair.js <command>
//   Windows: cd C:\AKDialer  then  node install\akd-repair.js <command>
// Commands that change data take effect for signed-in users after:  sudo systemctl restart akdialer  (Windows: restart the AKDialerPro task).
'use strict';
process.removeAllListeners('warning');
const fs = require('node:fs'), path = require('node:path');
const [cmd, a1, a2] = process.argv.slice(2);
const HELP = `
AK Dialer Pro repair tool

  status                       version, data folder, phone mode, CRM mode, database check, last backup
  check-db                     full database integrity check
  backup                       make a backup now (safe while the dialer is running)
  restore <backup-file>        put a backup back (STOP the dialer first)
  reset-password <user> <new>  set a new password (8+ characters); the user must change it at next sign-in
  list-users                   all accounts with role, team and status
  enable-user <user>           switch an account back on
  signout-all                  sign every user out (they sign in again)
  simulator                    emergency: stop real calls, switch to Simulator mode
  asterisk                     switch back to live calls through Asterisk
  crm-dry-run                  stop writing to New-CRM (results kept in the dialer)
  crm-live                     write to New-CRM again
  gsm-status                   SIM ports: enabled, blocked, international
  gsm-unblock-all              unblock every SIM port the dialer blocked
  gateways                     each gateway online/offline and every SIM port not registered (as last checked by the dialer)
  sim-owners                   SIMs dedicated to an agent, and SIMs mapped to an inbound source
  inbound-routing              inbound campaigns: numbers, priority agents, IVR keys
  wa-counter                   WhatsApp Counter: which agents reported today, and their counts
  release-leads                put leads stuck in "dialing" back in the queue (STOP the dialer first)
  recordings                   recording folders, count, size, oldest file, files due for deletion, last clean-up
  clean-recordings             run the nightly clean-up now: compress to MP3, delete recordings past the retention period
  find-recording <call|phone>  where the recording file of a call is (give a call ID or a phone number)
`;
if (!cmd || cmd === 'help' || cmd === '--help') { console.log(HELP); process.exit(0); }
const { db, DATA_DIR, DB_FILE, hashPassword, getSetting, setSetting, audit } = require('../server/db');
const restartNote = () => console.log('Now restart the dialer:  sudo systemctl restart akdialer   (Windows: schtasks /End /TN AKDialerPro & schtasks /Run /TN AKDialerPro)');
const backupDir = () => getSetting('backup_dir') || path.join(DATA_DIR, 'backups');
const ist = ms => new Date(ms + 19800000).toISOString().slice(0, 16).replace('T', ' ') + ' IST';
const done = (msg) => { console.log(msg); process.exit(0); };
const stop = (msg) => { console.error('ERROR: ' + msg); process.exit(1); };
const user = (name) => db.prepare('SELECT * FROM users WHERE username=?').get(String(name || '').trim().toLowerCase()) || stop(`no user "${name}" — run: list-users`);

switch (cmd) {
  case 'status': {
    const pkg = require('../package.json');
    const ok = db.prepare('PRAGMA quick_check').get();
    let last = '(none yet)'; try { const f = fs.readdirSync(backupDir()).filter(x => /^akdialer-.*\.db$/.test(x)).sort().pop(); if (f) last = path.join(backupDir(), f); } catch (e) {}
    const users = db.prepare("SELECT role, COUNT(*) n FROM users WHERE active=1 GROUP BY role").all().map(r => r.n + ' ' + r.role).join(', ');
    const gsm = db.prepare('SELECT COUNT(*) n, SUM(blocked) b, SUM(intl) i FROM gsm_ports WHERE enabled=1').get();
    console.log(`AK Dialer Pro ${pkg.version}
Data folder : ${DATA_DIR}
Database    : ${DB_FILE}  (${(fs.statSync(DB_FILE).size / 1e6).toFixed(1)} MB) — check: ${Object.values(ok)[0]}
Phone mode  : ${getSetting('telephony_driver')}${getSetting('telephony_driver') === 'asterisk' ? '  (ARI ' + getSetting('ari_url') + ')' : ''}
CRM mode    : ${getSetting('crm_mode')}
Users       : ${users}
SIM ports   : ${gsm.n} enabled, ${gsm.b || 0} blocked, ${gsm.i || 0} international
Last backup : ${last}`);
    break;
  }
  case 'check-db': { const r = db.prepare('PRAGMA integrity_check').all().map(x => Object.values(x)[0]); r.length === 1 && r[0] === 'ok' ? done('Database OK') : stop('Database damaged:\n' + r.slice(0, 20).join('\n') + '\nRestore the latest backup (see the Troubleshooting Guide).'); break; }
  case 'backup': {
    const dir = backupDir(); fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, 'akdialer-manual-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.db');
    db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`); audit(null, 'repair-backup', f); done('Backup written: ' + f);
    break;
  }
  case 'restore': {
    if (!a1 || !fs.existsSync(a1)) stop('give the backup file, e.g.  restore ' + path.join(backupDir(), 'akdialer-2026-12-05-02.db'));
    const { DatabaseSync } = require('node:sqlite'); const t = new DatabaseSync(a1, { readOnly: true });
    const ok = Object.values(t.prepare('PRAGMA integrity_check').get())[0]; t.close(); if (ok !== 'ok') stop('that backup is damaged too — pick an older one');
    db.close(); const safe = DB_FILE + '.before-restore-' + Date.now();
    fs.copyFileSync(DB_FILE, safe); for (const x of ['-wal', '-shm']) { try { fs.unlinkSync(DB_FILE + x); } catch (e) {} }
    fs.copyFileSync(a1, DB_FILE);
    console.log('Restored ' + a1 + '\nThe old database was kept as ' + safe + '\nIf the dialer runs as the akdialer user:  sudo chown akdialer:akdialer ' + DB_FILE);
    restartNote(); break;
  }
  case 'reset-password': {
    const u = user(a1); if (!a2 || a2.length < 8) stop('new password must have 8+ characters');
    db.prepare('UPDATE users SET pass_hash=?, must_change=1, active=1 WHERE id=?').run(hashPassword(a2), u.id); db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
    audit(null, 'repair-password-reset', u.username); console.log(`Password reset for ${u.username} (${u.name}). They set their own at next sign-in.`);
    console.log('If they were locked out after 5 wrong tries, a restart clears the lock.'); break;
  }
  case 'list-users': for (const u of db.prepare('SELECT username,name,role,team,extension,is_tl,active FROM users ORDER BY role, username').all()) console.log([u.username.padEnd(16), u.role.padEnd(11), (u.team || '').padEnd(16), (u.extension || '').padEnd(6), u.is_tl ? 'TL' : '  ', u.active ? 'active' : 'OFF', u.name].join(' ')); break;
  case 'enable-user': { const u = user(a1); db.prepare('UPDATE users SET active=1 WHERE id=?').run(u.id); audit(null, 'repair-enable-user', u.username); console.log('Enabled ' + u.username); restartNote(); break; }
  case 'signout-all': { const n = db.prepare('DELETE FROM sessions').run().changes; audit(null, 'repair-signout-all', n); done(n + ' sessions closed. Everyone signs in again.'); break; }
  case 'simulator': setSetting('telephony_driver', 'simulator'); audit(null, 'repair-driver', 'simulator'); console.log('Phone mode set to Simulator: no real calls will be placed.'); restartNote(); break;
  case 'asterisk': setSetting('telephony_driver', 'asterisk'); audit(null, 'repair-driver', 'asterisk'); console.log('Phone mode set to Asterisk (live calls).'); restartNote(); break;
  case 'crm-dry-run': setSetting('crm_mode', 'dry_run'); audit(null, 'repair-crm', 'dry_run'); console.log('New-CRM writes stopped; results are kept in the dialer.'); restartNote(); break;
  case 'crm-live': setSetting('crm_mode', 'live'); audit(null, 'repair-crm', 'live'); console.log('New-CRM writes switched on.'); restartNote(); break;
  case 'gsm-status': for (const p of db.prepare('SELECT endpoint,sim_number,enabled,blocked,blocked_reason,intl FROM gsm_ports ORDER BY gateway,port').all()) console.log([p.endpoint.padEnd(10), (p.sim_number || '-').padEnd(12), p.enabled ? 'on ' : 'OFF', p.blocked ? 'BLOCKED ' + (p.blocked_reason || '') : 'ok', p.intl ? 'INTL' : ''].join('  ')); break;
  case 'gateways': { require('../server/gsm');
    const gws = JSON.parse(getSetting('gsm_gateways') || '[]'); const ps = db.prepare('SELECT * FROM gsm_ports ORDER BY gateway,port').all();
    for (const g of gws) { const mine = ps.filter(p => p.gateway === g.id && p.enabled); const off = mine.filter(p => p.reg_state === 'offline');
      console.log(`${g.name} (${g.ip}): ${off.length === mine.length && mine.length ? 'OFFLINE — check power, LAN cable, then the gateway SIP settings' : 'online'}  ·  ${mine.length - off.length}/${mine.length} SIMs registered`);
      for (const p of off) console.log(`   not registered: ${p.endpoint}  slot ${p.port}  ${p.sim_number || ''}  since ${p.reg_changed_at ? ist(p.reg_changed_at) : '?'}`); }
    console.log('Live check from Asterisk:  sudo asterisk -rx "pjsip show contacts" | grep gsm'); break; }
  case 'sim-owners': { require('../server/gsm');
    const un = Object.fromEntries(db.prepare('SELECT id, name FROM users').all().map(u => [u.id, u.name])), cn = Object.fromEntries(db.prepare('SELECT id, name FROM campaigns').all().map(c => [c.id, c.name]));
    const rows = db.prepare('SELECT endpoint, sim_number, owner_user_id, inbound_campaign_id FROM gsm_ports WHERE owner_user_id IS NOT NULL OR inbound_campaign_id IS NOT NULL ORDER BY gateway,port').all();
    if (!rows.length) console.log('No SIM is dedicated to an agent or mapped to an inbound source (GSM page → click a port).');
    for (const p of rows) console.log([p.endpoint.padEnd(10), (p.sim_number || '-').padEnd(12), p.owner_user_id ? 'agent: ' + (un[p.owner_user_id] || '?') : '', p.inbound_campaign_id ? 'inbound → ' + (cn[p.inbound_campaign_id] || '?') : ''].join('  ')); break; }
  case 'inbound-routing': {
    const un = Object.fromEntries(db.prepare('SELECT id, name FROM users').all().map(u => [u.id, u.name])), cn = Object.fromEntries(db.prepare('SELECT id, name FROM campaigns').all().map(c => [c.id, c.name]));
    for (const c of db.prepare("SELECT * FROM campaigns WHERE type='inbound' ORDER BY id").all()) { let io = {}; try { io = JSON.parse(c.ivr_options || '{}'); } catch (e) {}
      console.log(`${c.name}  [${c.status}]  numbers: ${c.inbound_did || '-'}`);
      console.log(`   priority: ${String(c.priority_agents || '').split(',').filter(Boolean).map((id, i) => (i + 1) + '.' + (un[id] || '?')).join('  ') || '-'}`);
      console.log(`   IVR: ${c.ivr_enabled ? 'ON  greeting ' + c.ivr_greeting + '  ' + Object.entries(io).map(([k, v]) => k + '→' + (cn[v] || '?')).join('  ') : 'off'}`); } break; }
  case 'wa-counter': { require('../server/waactivity');
    const day = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
    const rows = db.prepare("SELECT u.name, w.* FROM users u LEFT JOIN wa_activity w ON w.user_id=u.id AND w.day=? WHERE u.role='agent' AND u.active=1 ORDER BY u.name").all(day);
    for (const r of rows) console.log([String(r.name).padEnd(22), r.ext_at ? 'counter OK ' + ist(r.ext_at).slice(11) : 'counter NOT reporting', 'sent ' + (r.sent || 0), 'recv ' + (r.received || 0), 'calls ' + ((r.calls_out || 0) + (r.calls_in || 0) + (r.desk_calls || 0))].join('  '));
    console.log('Not reporting: on that PC open chrome://extensions — "AK WhatsApp Counter" must be ON; sign in to the dialer once; open WhatsApp Web.'); break; }
  case 'gsm-unblock-all': { const n = db.prepare('UPDATE gsm_ports SET blocked=0, blocked_reason=NULL, fail_streak=0 WHERE blocked=1').run().changes; audit(null, 'repair-gsm-unblock-all', n); console.log(n + ' SIM ports unblocked. Find out why they were blocked (SIM balance, signal, operator block) before heavy use.'); restartNote(); break; }
  case 'release-leads': { const n = db.prepare("UPDATE leads SET status='retry', next_attempt_at=0 WHERE status IN ('dialing','preview')").run().changes; audit(null, 'repair-release-leads', n); console.log(n + ' leads put back in the queue.'); restartNote(); break; }
  case 'recordings': {
    const dirs = [...new Set([path.join(DATA_DIR, 'recordings'), getSetting('recordings_dir'), '/var/spool/asterisk/recording'].filter(Boolean))];
    const days = Math.max(7, +getSetting('recording_retention_days') || 180), cut = Date.now() - days * 86400000;
    console.log(`Keep recordings : ${days} days, then deleted automatically (nightly at ${getSetting('maintenance_hour') || 2}:00)`);
    console.log(`Compress to MP3 : ${getSetting('recording_compress') === '1' ? 'yes' : 'no'}`);
    const seen = new Set();
    for (const d of dirs) {
      let real; try { real = fs.realpathSync(d); } catch (e) { console.log(`Folder ${d} : not found`); continue; }
      if (seen.has(real)) continue; seen.add(real);
      let n = 0, size = 0, old = 0, oldest = null, newest = null, writable = true;
      try { fs.accessSync(real, fs.constants.R_OK | fs.constants.W_OK); } catch (e) { writable = false; }
      for (const f of fs.readdirSync(real)) { if (!/\.(wav|mp3)$/i.test(f)) continue; let st; try { st = fs.statSync(path.join(real, f)); } catch (e) { continue; } n++; size += st.size; if (st.mtimeMs < cut) old++; if (!oldest || st.mtimeMs < oldest) oldest = st.mtimeMs; if (!newest || st.mtimeMs > newest) newest = st.mtimeMs; }
      console.log(`Folder ${real}${real !== d ? ' (' + d + ')' : ''}\n  ${n} recordings, ${(size / 1e9).toFixed(2)} GB, oldest ${oldest ? new Date(oldest).toISOString().slice(0, 10) : '-'}, newest ${newest ? ist(newest) : '-'}\n  ${old} older than ${days} days (deleted at the next clean-up)${writable ? '' : '\n  WARNING: this user cannot delete files here — fix permissions (Troubleshooting Guide, Recordings)'}`);
    }
    let last = null; try { last = JSON.parse(getSetting('maint_last_run') || 'null'); } catch (e) {}
    console.log('Last clean-up   : ' + (last ? `${ist(last.at)} — ${last.deleted} deleted, ${last.compressed} compressed, ${last.errors || 0} errors${last.firstError ? ' (' + last.firstError + ')' : ''}` : 'not yet'));
    const today = db.prepare("SELECT COUNT(*) n, SUM(recording LIKE '%.wav' OR recording LIKE '%.mp3') rec, SUM(recording='failed') failed, SUM(recording='off') off FROM calls WHERE connect IS NOT NULL AND start > ?").get(Date.now() - 86400000);
    console.log(`Last 24 hours   : ${today.n} answered calls, ${today.rec || 0} recorded, ${today.failed || 0} recording failed, ${today.off || 0} recording off by campaign`);
    break;
  }
  case 'clean-recordings': { const m = require('../server/maintenance'); m.nightly().then(r => { console.log(`Done: ${r.deleted} deleted, ${r.compressed} compressed, ${r.freedGB} GB freed, ${r.errors} errors${r.firstError ? ' — ' + r.firstError : ''}`); process.exit(r.errors ? 1 : 0); }); break; }
  case 'find-recording': {
    if (!a1) stop('give a call ID (e.g. CMXAF12AB34CD) or a phone number');
    const digits = a1.replace(/\D/g, '');
    const rows = db.prepare("SELECT c.id, c.start, c.phone, c.talk_sec, c.recording, u.name agent FROM calls c LEFT JOIN users u ON u.id=c.user_id WHERE c.id=? OR (? <> '' AND c.phone LIKE ?) ORDER BY c.start DESC LIMIT 30").all(a1.toUpperCase(), digits.length >= 6 ? digits : '', '%' + digits.slice(-10));
    if (!rows.length) stop('no call found');
    const dirs = [path.join(DATA_DIR, 'recordings'), getSetting('recordings_dir') || '/var/spool/asterisk/recording'];
    for (const r of rows) { let file = null; for (const d of dirs) for (const ext of ['.wav', '.mp3']) { const f = path.join(d, r.id + ext); if (!file && fs.existsSync(f)) file = f; }
      console.log(`${ist(r.start)}  ${r.id}  ${r.phone}  ${r.agent || '-'}  talk ${r.talk_sec || 0}s  ${file || '(no file: ' + (r.recording || 'not answered / not recorded') + ')'}`); }
    break;
  }
  default: console.log('Unknown command "' + cmd + '"'); console.log(HELP); process.exit(1);
}
