#!/usr/bin/env bash
# AK Dialer Pro — refresh the Asterisk phone configuration after adding users, extensions or GSM gateways.
#   sudo bash /opt/akdialer/install/asterisk/update-asterisk.sh
# Keeps every existing softphone / SIM-port password, the ARI password and your SIP trunk + NAT lines.
# Old files are kept in /etc/asterisk as *.bak-<date>. Reloads Asterisk without dropping calls in progress.
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Run with sudo"; exit 1; }
APP_DIR=${APP_DIR:-/opt/akdialer}
DATA_DIR=${AKD_DATA:-/var/lib/akdialer}
ETC=/etc/asterisk
[[ -d "$ETC" ]] || { echo "Asterisk is not installed (no $ETC). Install it with: sudo bash install-ubuntu.sh --with-asterisk"; exit 1; }
STAGE=$(mktemp -d /tmp/akd-ast.XXXXXX)
trap 'rm -rf "$STAGE"' EXIT
for f in pjsip.conf ari.conf extensions.conf http.conf rtp.conf softphone-accounts.csv gsm-port-accounts.csv; do
  [[ -f "$ETC/$f" ]] && cp "$ETC/$f" "$STAGE/"
done
chown -R akdialer:akdialer "$STAGE"
sudo -u akdialer AKD_DATA="$DATA_DIR" node "$APP_DIR/install/asterisk/generate-config.js" "$STAGE"
for f in "$STAGE"/*; do
  b=$(basename "$f")
  [[ "$b" == *.bak-* ]] && { install -o root -g root -m 600 "$f" "$ETC/$b"; continue; }
  install -o asterisk -g asterisk -m 640 "$f" "$ETC/$b"
done
# IVR greetings uploaded in the dialer (Campaign → Inbound → Upload greeting) are converted with sox and stored here
command -v sox >/dev/null 2>&1 || apt-get install -y sox libsox-fmt-mp3 >/dev/null 2>&1 || echo "Note: install sox for IVR greeting uploads: sudo apt-get install -y sox libsox-fmt-mp3"
install -d -o asterisk -g asterisk -m 2775 /var/lib/asterisk/sounds/akd
id -nG akdialer 2>/dev/null | grep -qw asterisk || { usermod -aG asterisk akdialer && systemctl restart akdialer; }
chmod 600 "$ETC"/softphone-accounts.csv "$ETC"/gsm-port-accounts.csv 2>/dev/null || true
if systemctl is-active --quiet asterisk; then
  asterisk -rx "core reload" >/dev/null && echo "Asterisk reloaded (calls in progress were not dropped)."
else
  systemctl restart asterisk && echo "Asterisk started."
fi
echo "Softphone list: $ETC/softphone-accounts.csv    SIM-port list: $ETC/gsm-port-accounts.csv"
echo "Check: sudo asterisk -rx \"pjsip show contacts\""
