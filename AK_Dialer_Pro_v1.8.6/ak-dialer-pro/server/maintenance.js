// Server health + nightly maintenance (recording compression, retention, backups).
// Written for modest hardware such as the Dell PowerEdge T40 (4 cores, 16 GB, SATA disks).
'use strict';
const os = require('node:os'), fs = require('node:fs'), path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { db, DATA_DIR, DB_FILE, getSetting, audit } = require('./db');

// every folder a recording can be in: the dialer's own, the second disk, and Asterisk's default spool folder
const recDirs = () => [...new Set([path.join(DATA_DIR, 'recordings'), getSetting('recordings_dir'), '/var/spool/asterisk/recording'].filter(Boolean))].map(d => { try { return fs.statSync(d).isDirectory() ? fs.realpathSync(d) : null; } catch (e) { return null; } }).filter((d, i, a) => d && a.indexOf(d) === i);
const backupDir = () => { const d = getSetting('backup_dir') || path.join(DATA_DIR, 'backups'); fs.mkdirSync(d, { recursive: true }); return d; };
function diskInfo(p) { try { const s = fs.statfsSync(p); return { path: p, totalGB: +(s.blocks * s.bsize / 1e9).toFixed(1), freeGB: +(s.bavail * s.bsize / 1e9).toFixed(1), freePct: s.blocks ? +(s.bavail / s.blocks * 100).toFixed(1) : 0 }; } catch (e) { return { path: p, error: e.message }; } }
let cpuPrev = os.cpus().map(c => c.times), cpuPct = 0;
setInterval(() => { const cur = os.cpus().map(c => c.times); let idle = 0, tot = 0; cur.forEach((t, i) => { const p = cpuPrev[i]; const d = k => t[k] - p[k]; const all = d('user') + d('nice') + d('sys') + d('idle') + d('irq'); idle += d('idle'); tot += all; }); cpuPct = tot ? Math.round((1 - idle / tot) * 100) : 0; cpuPrev = cur; }, 5000).unref();
function health(engine) {
  const disks = {}; for (const p of [DATA_DIR, ...recDirs(), backupDir()]) { let dev; try { dev = fs.statSync(p).dev; } catch (e) { dev = p; } if (!disks[dev]) disks[dev] = diskInfo(p); else disks[dev].path += ' + ' + path.basename(p); }
  let dbMB = 0; try { dbMB = +((fs.statSync(DB_FILE).size + (fs.existsSync(DB_FILE + '-wal') ? fs.statSync(DB_FILE + '-wal').size : 0)) / 1e6).toFixed(1); } catch (e) {}
  const cpus = os.cpus();
  return { host: os.hostname(), cpuModel: cpus[0] ? cpus[0].model : '', cores: cpus.length, cpuPct, load: os.loadavg().map(v => +v.toFixed(2)), memTotalGB: +(os.totalmem() / 1e9).toFixed(1), memFreeGB: +(os.freemem() / 1e9).toFixed(1),
    uptimeH: +(os.uptime() / 3600).toFixed(1), appUptimeH: +(process.uptime() / 3600).toFixed(1), nodeMB: +(process.memoryUsage().rss / 1e6).toFixed(0), dbMB, disks: Object.values(disks),
    lines: { inUse: engine ? engine.lineUse || 0 : 0, cap: +getSetting('max_lines_total') || 80 }, profile: getSetting('server_profile'), lastMaintenance: lastRun, compressor: hasLame() ? 'lame' : null };
}
let _lame = null; function hasLame() { if (_lame === null) { try { _lame = spawnSync('lame', ['--version']).status === 0; } catch (e) { _lame = false; } } return _lame; }
// Nightly: WAV → 16 kbps MP3 (about 8× smaller), delete recordings past retention, prune backups. Runs at low CPU/disk priority.
let lastRun = null, running = false;
try { lastRun = JSON.parse(getSetting('maint_last_run') || 'null'); } catch (e) {}
async function nightly() {
  if (running) return; running = true; const started = Date.now(); const keepMs = Math.max(7, +getSetting('recording_retention_days') || 180) * 86400000; let compressed = 0, deleted = 0, freed = 0, errors = 0, firstError = '', kept = 0;
  try {
    for (const dir of recDirs()) {
      for (const f of fs.readdirSync(dir)) {
        const fp = path.join(dir, f); let st; try { st = fs.statSync(fp); } catch (e) { continue; } if (!st.isFile() || !/\.(wav|mp3)$/i.test(f)) continue;
        // one file we may not touch must not stop the clean-up of all the others
        if (Date.now() - st.mtimeMs > keepMs) { try { fs.unlinkSync(fp); freed += st.size; deleted++; } catch (e) { errors++; firstError = firstError || `${fp}: ${e.code || e.message}`; } continue; }
        kept++;
        if (getSetting('recording_compress') === '1' && /\.wav$/i.test(f) && Date.now() - st.mtimeMs > 3600000 && hasLame()) {
          const out = fp.replace(/\.wav$/i, '.mp3');
          const ok = await new Promise(res => { const cmd = process.platform === 'linux' ? 'nice' : 'lame'; const args = process.platform === 'linux' ? ['-n', '19', 'lame', '--quiet', '-b', '16', '-m', 'm', fp, out] : ['--quiet', '-b', '16', '-m', 'm', fp, out]; const p = spawn(cmd, args, { stdio: 'ignore' }); p.on('exit', c => res(c === 0)); p.on('error', () => res(false)); });
          if (ok && fs.existsSync(out) && fs.statSync(out).size > 0) { try { fs.utimesSync(out, st.atime, st.mtime); freed += st.size - fs.statSync(out).size; fs.unlinkSync(fp); compressed++; } catch (e) { errors++; firstError = firstError || `${fp}: ${e.code || e.message}`; } }   // the MP3 keeps the call's date, so the 6-month clock does not restart
        }
      }
    }
    db.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA optimize;');
  } catch (e) { console.error('[maintenance]', e.message); }
  if (errors) console.error(`[maintenance] ${errors} recording file(s) could not be changed, e.g. ${firstError} — see the Troubleshooting Guide, Recordings`);
  lastRun = { at: started, tookSec: Math.round((Date.now() - started) / 1000), compressed, deleted, kept, errors, firstError, retentionDays: Math.round(keepMs / 86400000), freedGB: +(freed / 1e9).toFixed(2) };
  try { require('./db').setSetting('maint_last_run', JSON.stringify(lastRun)); } catch (e) {}
  audit(null, 'maintenance', lastRun); running = false; return lastRun;
}
function backup() {
  const dir = backupDir(); const f = path.join(dir, 'akdialer-' + new Date().toISOString().slice(0, 13).replace(/[:T]/g, '-') + '.db');
  try { if (fs.existsSync(f)) fs.unlinkSync(f); db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`); const keep = +getSetting('backup_keep') || 28; const all = fs.readdirSync(dir).filter(x => /^akdialer-.*\.db$/.test(x)).sort(); while (all.length > keep) fs.unlinkSync(path.join(dir, all.shift())); } catch (e) { console.error('[backup]', e.message); }
  return f;
}
function schedule(engine) {
  let lastDay = '';
  setInterval(() => {
    const h = health(engine); const t = Date.now();
    for (const d of h.disks) if (d.freePct != null && d.freePct < 12) engine.alert('disk:' + d.path + ':' + Math.floor(t / 3600000), { id: 0, name: 'Server' }, 'crit', `Disk ${d.path} only ${d.freePct}% free (${d.freeGB} GB)`);
    if (h.load[1] > h.cores * 0.9) engine.alert('load:' + Math.floor(t / 600000), { id: 0, name: 'Server' }, 'warn', `Server busy: load ${h.load[1]} on ${h.cores} cores — consider lowering the line cap`);
    if (h.memFreeGB < 1) engine.alert('mem:' + Math.floor(t / 600000), { id: 0, name: 'Server' }, 'warn', `Low free memory: ${h.memFreeGB} GB`);
    const tz = getSetting('timezone') || 'Asia/Kolkata'; const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', day: '2-digit', month: '2-digit', hour12: false }).formatToParts(new Date()).map(x => [x.type, x.value]));
    // runs at the set hour; if the server was off then, it catches up the same day (low priority, so calls are not affected)
    if (+parts.hour >= (+getSetting('maintenance_hour') || 2) && parts.month + '-' + parts.day !== lastDay && getSetting('maint_last_day') !== parts.month + '-' + parts.day) { lastDay = parts.month + '-' + parts.day; require('./db').setSetting('maint_last_day', lastDay); nightly(); }
  }, 60000).unref();
}
module.exports = { health, nightly, backup, schedule };
