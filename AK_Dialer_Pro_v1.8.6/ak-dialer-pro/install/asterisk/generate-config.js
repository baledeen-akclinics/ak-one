// Generates Asterisk configuration for AK Dialer Pro from the users in the dialer database.
//   node install/asterisk/generate-config.js [outputDir]     (default: install/asterisk/out)
// Creates: pjsip.conf (SIP trunk + one softphone per user), extensions.conf (AMD + inbound → dialer),
//          ari.conf, http.conf, and softphone-accounts.csv (extension / password list to hand out).
'use strict';
process.removeAllListeners('warning');
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { db, setSetting } = require('../../server/db');
require('../../server/gsm');   // seeds the 2 × 32 GSM port list on a fresh install
const out = process.argv[2] || path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });
const newPw = () => crypto.randomBytes(9).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
// Running this again (a new agent, a new gateway) must not change anything that already works:
// every existing softphone / SIM-port password, the ARI password and the SIP trunk + NAT lines you edited are kept.
const read = f => { try { return fs.readFileSync(path.join(out, f), 'utf8'); } catch (e) { return ''; } };
const oldPj = read('pjsip.conf'), oldAri = read('ari.conf');
const kept = {}; for (const m of oldPj.matchAll(/^\[([^\]\n]+)-auth\][^\[]*?^password=(\S+)/gm)) kept[m[1]] = m[2];
const reused = new Set(), created = [];
const pw = id => { if (kept[id]) { reused.add(id); return kept[id]; } created.push(id); return newPw(); };
const MARK_A = '[transport-udp]', MARK_B = '; ---------- agent / supervisor softphones';
const oldHead = oldPj.includes(MARK_A) && oldPj.includes(MARK_B) ? oldPj.slice(oldPj.indexOf(MARK_A), oldPj.indexOf(MARK_B)) : '';
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
for (const f of ['pjsip.conf', 'extensions.conf', 'ari.conf', 'http.conf', 'rtp.conf', 'softphone-accounts.csv', 'gsm-port-accounts.csv']) { if (read(f)) fs.copyFileSync(path.join(out, f), path.join(out, f + '.bak-' + stamp)); }
const users = db.prepare("SELECT username, name, role, extension FROM users WHERE active=1 AND extension IS NOT NULL AND extension<>'' ORDER BY extension").all();
const ariPass = (oldAri.match(/^password\s*=\s*(\S+)/m) || [])[1] || newPw();

let pjsip = `; ===== AK Dialer Pro — generated ${new Date().toISOString()} =====
[global]
type=global
user_agent=AKDialerPro

[transport-udp]
type=transport
protocol=udp
bind=0.0.0.0:5060
; If the server is behind NAT, set these to your public / LAN addresses:
;external_media_address=YOUR.PUBLIC.IP
;external_signaling_address=YOUR.PUBLIC.IP
;local_net=192.168.0.0/16

; ---------- SIP TRUNK from your licensed telecom operator ----------
; Ask the operator for: SIP server, username, password, and the CLI (140xxx for promotional,
; 1600xx for service/transactional calls). Fill them in below, then: systemctl restart asterisk
[trunk-provider]
type=registration
outbound_auth=trunk-provider-auth
server_uri=sip:SIP.PROVIDER.EXAMPLE
client_uri=sip:YOUR_SIP_USERNAME@SIP.PROVIDER.EXAMPLE
retry_interval=30

[trunk-provider-auth]
type=auth
auth_type=userpass
username=YOUR_SIP_USERNAME
password=YOUR_SIP_PASSWORD

[trunk-provider]
type=aor
contact=sip:SIP.PROVIDER.EXAMPLE

[trunk-provider]
type=endpoint
transport=transport-udp
context=from-trunk
disallow=all
allow=alaw
outbound_auth=trunk-provider-auth
aors=trunk-provider
from_user=YOUR_SIP_USERNAME
direct_media=no

[trunk-provider]
type=identify
endpoint=trunk-provider
match=SIP.PROVIDER.EXAMPLE

; ---------- agent / supervisor softphones (MicroSIP, Zoiper or IP desk phones) ----------
`;
const csv = ['extension,username,name,role,sip_password'];
for (const u of users) {
  const p = pw(String(u.extension)); csv.push([u.extension, u.username, '"' + u.name + '"', u.role, p].join(','));
  pjsip += `
[${u.extension}]
type=endpoint
transport=transport-udp
context=agents
disallow=all
allow=alaw
auth=${u.extension}-auth
aors=${u.extension}
callerid="${u.name}" <${u.extension}>
direct_media=no
rtp_symmetric=yes
force_rport=yes
rewrite_contact=yes
[${u.extension}-auth]
type=auth
auth_type=userpass
username=${u.extension}
password=${p}
[${u.extension}]
type=aor
max_contacts=1
remove_existing=yes
qualify_frequency=30
`;
}
// ---------- GSM gateway ports: every SIM port registers to Asterisk with its own SIP account ----------
let gws = []; try { gws = JSON.parse(require('../../server/db').getSetting('gsm_gateways') || '[]'); } catch (e) {}
const gsmCsv = ['gateway,gateway_ip,port,sip_username,sip_password,register_to'];
if (gws.length) pjsip += `\n; ---------- GSM gateways (${gws.map(g => g.name + ' ' + g.ip).join(', ')}) ----------\n`;
for (const g of gws) for (let p = 1; p <= (+g.ports || 32); p++) {
  const ep = `gsm${g.id}-p${String(p).padStart(2, '0')}`; const pw2 = pw(ep);
  gsmCsv.push([g.name, g.ip, p, ep, pw2, 'THIS-SERVER-IP:5060'].join(','));
  pjsip += `
[${ep}]
type=endpoint
transport=transport-udp
context=from-gsm
disallow=all
allow=alaw
auth=${ep}-auth
aors=${ep}
direct_media=no
rtp_symmetric=yes
force_rport=yes
rewrite_contact=yes
[${ep}-auth]
type=auth
auth_type=userpass
username=${ep}
password=${pw2}
[${ep}]
type=aor
max_contacts=1
remove_existing=yes
qualify_frequency=30
`;
}
const ext = `; ===== AK Dialer Pro dialplan — generated =====
[general]
static=yes
writeprotect=no

; Outbound calls with answering-machine detection: the dialer originates into this context;
; the result (HUMAN / MACHINE / NOTSURE) is passed back to the dialer.
[akdialer-out]
exten => s,1,NoOp(AK Dialer outbound \${AKD_CALL})
 same => n,AMD()
 same => n,Stasis(akdialer,out,\${AKD_CALL},\${AMDSTATUS})
 same => n,Hangup()

; Inbound calls from the operator: every DID goes to the dialer's ACD queue.
[from-trunk]
exten => _X.,1,NoOp(Inbound to \${EXTEN} from \${CALLERID(num)})
 same => n,Stasis(akdialer,in,\${CALLERID(num)},\${EXTEN})
 same => n,Hangup()

; Calls arriving on a GSM gateway SIM: the port name tells the dialer which SIM was called.
[from-gsm]
exten => _X.,1,Stasis(akdialer,in,\${CALLERID(num)},\${CHANNEL(endpoint)})
 same => n,Hangup()
exten => s,1,Stasis(akdialer,in,\${CALLERID(num)},\${CHANNEL(endpoint)})
 same => n,Hangup()

; Softphones: agents do not dial directly — all calls go through the dialer for tracking.
[agents]
exten => _X.,1,Playback(akd-use-dialer-panel)
 same => n,Hangup()
`;
const ari = `[general]
enabled=yes
pretty=no
[akdialer]
type=user
read_only=no
password=${ariPass}
`;
const httpc = `[general]
enabled=yes
bindaddr=127.0.0.1
bindport=8088
`;
if (oldHead) { const a = pjsip.indexOf(MARK_A), b = pjsip.indexOf(MARK_B); pjsip = pjsip.slice(0, a) + oldHead + pjsip.slice(b); }
fs.writeFileSync(path.join(out, 'pjsip.conf'), pjsip);
fs.writeFileSync(path.join(out, 'extensions.conf'), ext);
fs.writeFileSync(path.join(out, 'ari.conf'), ari);
fs.writeFileSync(path.join(out, 'http.conf'), httpc);
// A-law only everywhere (Indian PSTN standard) so Asterisk never transcodes — keeps CPU low on 4-core servers like the T40
fs.writeFileSync(path.join(out, 'rtp.conf'), '[general]\nrtpstart=10000\nrtpend=20000\nstrictrtp=yes\n');
fs.writeFileSync(path.join(out, 'softphone-accounts.csv'), csv.join('\n'), { mode: 0o600 });
if (gws.length) fs.writeFileSync(path.join(out, 'gsm-port-accounts.csv'), gsmCsv.join('\n'), { mode: 0o600 });
setSetting('ari_user', 'akdialer'); setSetting('ari_pass', ariPass); setSetting('ari_url', 'http://127.0.0.1:8088');
console.log(`Wrote Asterisk config for ${users.length} softphones to ${out}`);
console.log('Softphone passwords: ' + path.join(out, 'softphone-accounts.csv') + ' (keep private)');
console.log('ARI credentials were saved into the dialer settings automatically.');
if (oldPj) console.log(`Kept ${reused.size} existing passwords and your SIP trunk / NAT settings; new accounts: ${created.length ? created.join(', ') : 'none'}. Old files saved as *.bak-${stamp}`);
if (gws.length) console.log(`GSM: ${gsmCsv.length - 1} port accounts → ${path.join(out, 'gsm-port-accounts.csv')} (enter these in each gateway's per-port SIP settings)`);
