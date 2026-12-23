#!/usr/bin/env bash
# AK Dialer Pro — one-command installer for Ubuntu Server 24.04 LTS
#   sudo bash install-ubuntu.sh                 # dialer app only (simulator mode)
#   sudo bash install-ubuntu.sh --with-asterisk # app + Asterisk PBX for live calls
#   sudo bash install-ubuntu.sh --profile t40 --with-asterisk   # tuned for Dell PowerEdge T40 (4 cores, 16 GB, SATA disks)
set -euo pipefail
APP_DIR=/opt/akdialer
DATA_DIR=/var/lib/akdialer
PORT=${PORT:-8080}
SRC="$(cd "$(dirname "$0")/.." && pwd)"
[[ $EUID -eq 0 ]] || { echo "Run with sudo"; exit 1; }
WITH_AST=0; PROFILE=standard
while [[ $# -gt 0 ]]; do case "$1" in --with-asterisk) WITH_AST=1;; --profile) PROFILE="$2"; shift;; esac; shift; done
STORE=""; mountpoint -q /srv/akd-storage && STORE=/srv/akd-storage
echo "==> Installing system packages"
apt-get update -y
apt-get install -y curl ca-certificates ufw sqlite3 lame smartmontools sox libsox-fmt-mp3
if ! command -v node >/dev/null || [[ $(node -p 'process.versions.node.split(".")[0]') -lt 22 ]]; then
  echo "==> Installing Node.js 22 LTS"
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
echo "==> Copying app to $APP_DIR"
id akdialer >/dev/null 2>&1 || useradd --system --home "$DATA_DIR" --shell /usr/sbin/nologin akdialer
mkdir -p "$APP_DIR" "$DATA_DIR"
cp -r "$SRC"/server "$SRC"/public "$SRC"/install "$SRC"/package.json "$APP_DIR"/
cd "$APP_DIR" && npm install --omit=dev --no-audit --no-fund || echo "(mysql2 optional module not installed — New-CRM live mode needs it)"
chown -R akdialer:akdialer "$DATA_DIR" "$APP_DIR"
echo "==> Creating service"
cat > /etc/systemd/system/akdialer.service <<UNIT
[Unit]
Description=AK Dialer Pro
After=network-online.target
[Service]
User=akdialer
Environment=PORT=$PORT
Environment=AKD_DATA=$DATA_DIR
WorkingDirectory=$APP_DIR
ExecStart=/usr/bin/node server/index.js
Restart=always
RestartSec=3
LimitNOFILE=65536
[Install]
WantedBy=multi-user.target
UNIT
[[ -n "$STORE" ]] && { mkdir -p $STORE/recordings $STORE/backups; chown -R akdialer:akdialer $STORE; }
sudo -u akdialer AKD_DATA="$DATA_DIR" node "$APP_DIR/install/apply-profile.js" "$PROFILE" "$STORE"
if [[ "$PROFILE" == "t40" ]]; then
  echo "==> Applying T40 tuning (HDD, 4 cores, 16 GB)"
  cat > /etc/sysctl.d/90-akdialer.conf <<SYS
vm.swappiness=10
vm.dirty_background_ratio=5
vm.dirty_ratio=15
net.core.rmem_max=8388608
net.core.wmem_max=8388608
net.core.netdev_max_backlog=5000
SYS
  sysctl --system >/dev/null
  mkdir -p /etc/systemd/system/akdialer.service.d
  printf "[Service]\nNice=-2\nIOSchedulingClass=best-effort\nIOSchedulingPriority=2\n" > /etc/systemd/system/akdialer.service.d/t40.conf
  systemctl daemon-reload
fi
systemctl daemon-reload && systemctl enable --now akdialer
systemctl restart akdialer
ufw allow OpenSSH >/dev/null; ufw allow "$PORT"/tcp >/dev/null
if [[ $WITH_AST -eq 1 ]]; then
  echo "==> Installing Asterisk PBX"
  apt-get install -y asterisk asterisk-modules asterisk-core-sounds-en
  sleep 3
  AKD_DATA="$DATA_DIR" bash "$APP_DIR/install/asterisk/update-asterisk.sh" || echo "WARNING: phone config step failed - run: sudo bash $APP_DIR/install/asterisk/update-asterisk.sh"
  if [[ "$PROFILE" == "t40" ]]; then
    sed -i 's/^;\?maxcalls.*/maxcalls = 120/; s/^;\?maxload.*/maxload = 3.6/; s/^;\?highpriority.*/highpriority = yes/' /etc/asterisk/asterisk.conf
    grep -q '^maxcalls' /etc/asterisk/asterisk.conf || sed -i '/^\[options\]/a maxcalls = 120\nmaxload = 3.6\nhighpriority = yes' /etc/asterisk/asterisk.conf
  fi
  # recordings: Asterisk writes them; the dialer (group asterisk) plays, compresses and deletes them after the retention period (180 days)
  if [[ -n "$STORE" ]]; then rm -rf /var/spool/asterisk/recording; ln -s $STORE/recordings /var/spool/asterisk/recording; chown -h asterisk:asterisk /var/spool/asterisk/recording; chgrp asterisk $STORE/recordings; chmod 2775 $STORE/recordings
  else install -d -o asterisk -g asterisk -m 2775 /var/spool/asterisk/recording; fi
  usermod -aG asterisk akdialer
  systemctl restart akdialer   # pick up the asterisk group so recordings can be played and cleaned up
  systemctl restart asterisk
  ufw allow 5060/udp >/dev/null; ufw allow 10000:20000/udp >/dev/null
  echo "    Asterisk configured. Edit /etc/asterisk/pjsip.conf → [trunk-provider] with your SIP provider details, then: systemctl restart asterisk"
  echo "    In the dialer: Settings → Telephony → Driver = Asterisk ARI (password is in /etc/asterisk/ari.conf)"
fi
IP=$(hostname -I | awk '{print $1}')
echo
echo "  ✅ AK Dialer Pro is running:  http://$IP:$PORT"
echo "     First sign-in: admin / Admin@2026  — change every default password before go-live."
echo "     Logs: journalctl -u akdialer -f      Data & backups: $DATA_DIR"
