# Live telephony with Asterisk (for your telecom engineer)

AK Dialer Pro runs in **Simulator** mode until this is done. The Asterisk driver is **beta**:
commission and test it on your own lines before switching the floor over.

1. `sudo bash install/install-ubuntu.sh --with-asterisk` installs Asterisk and writes
   `/etc/asterisk/pjsip.conf`, `extensions.conf`, `ari.conf`, `http.conf` from the dialer's users.
2. Edit the `[trunk-provider]` blocks in `pjsip.conf` with the SIP trunk details from your licensed
   operator. Promotional calls must use a 140-series CLI; service/transactional calls a 1600-series CLI.
   Set each campaign's Caller ID to match.
3. `systemctl restart asterisk`, then `asterisk -rx "pjsip show registrations"` must show *Registered*.
4. Install a softphone (e.g. MicroSIP on Windows) on each agent PC, register it with the agent's
   extension and the password from `softphone-accounts.csv`, and turn **auto-answer** on.
5. Record these prompts (8 kHz WAV) into `/var/lib/asterisk/sounds/en/`:
   `akd-recording-notice`, `akd-sorry-all-agents-busy`, `akd-use-dialer-panel`, and `akd-ivr-welcome` (default IVR menu,
   e.g. "Welcome to AK Clinics. For hair transplant press 1, for skin and laser press 2…"). Easier: upload the greeting as
   WAV/MP3 in the dialer (Campaigns → inbound campaign → Upload greeting) — it is converted and stored in `/var/lib/asterisk/sounds/akd/`.
6. After adding users with extensions, or adding / removing GSM gateways: `sudo bash /opt/akdialer/install/asterisk/update-asterisk.sh`
   (keeps every existing password and your SIP trunk settings; reloads without dropping calls).
7. In the dialer: **Settings → Telephony → Driver = Asterisk ARI**. The status line must say *connected*.
7. Test: one agent Ready on a test campaign containing only your own mobile numbers. Check ring,
   connect, hold, transfer, hang-up, recording playback, abandon message and AMD before go-live.

Recordings land in `/var/spool/asterisk/recording/<call-id>.wav`, where the dialer's QA screens play them.
Give the `akdialer` user read access: `usermod -aG asterisk akdialer`.
