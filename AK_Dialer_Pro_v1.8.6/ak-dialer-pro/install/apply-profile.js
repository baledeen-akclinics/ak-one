// Applies a server capacity profile to the dialer settings.  node install/apply-profile.js t40 [storageDir]
'use strict';
process.removeAllListeners('warning');
const os = require('node:os'), path = require('node:path'), fs = require('node:fs');
const { setSetting, getSetting } = require('../server/db');
const profile = process.argv[2] || 't40'; const store = process.argv[3] || '';
const ramGB = os.totalmem() / 1e9, cores = os.cpus().length;
if (profile === 't40') {
  // Dell PowerEdge T40: Xeon E-2224G 4C/4T, 16 GB DDR4, SATA HDDs. Asterisk carries ~1 agent leg per connected call,
  // so 80 customer lines + up to 30 agent legs ≈ 110 channels — comfortable for 4 cores with no transcoding.
  const cap = ramGB >= 30 ? 90 : 80;
  setSetting('server_profile', 't40'); setSetting('max_lines_total', cap); setSetting('report_cache_sec', 30);
  setSetting('recording_compress', 1); setSetting('maintenance_hour', 2);
} else { setSetting('server_profile', 'standard'); setSetting('max_lines_total', Math.min(150, cores * 18)); setSetting('report_cache_sec', 10); }
if (store) {
  for (const d of ['recordings', 'backups']) fs.mkdirSync(path.join(store, d), { recursive: true });
  setSetting('backup_dir', path.join(store, 'backups')); setSetting('recordings_dir', path.join(store, 'recordings'));
}
console.log(`Profile "${profile}" applied: ${cores} cores, ${ramGB.toFixed(1)} GB RAM → line cap ${getSetting('max_lines_total')}, backups → ${getSetting('backup_dir') || 'data/backups'}, recordings → ${getSetting('recordings_dir')}`);
