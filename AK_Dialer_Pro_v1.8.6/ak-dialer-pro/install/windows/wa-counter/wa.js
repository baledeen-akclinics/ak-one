// Runs on WhatsApp Web. Counts, for TODAY only: messages sent / received, different chats, WhatsApp calls (out / in / missed) and call time.
// Nothing else is read or sent: no message text, no names, no phone numbers (chats are counted by a one-way hash).
(function () {
  const VER = '1.0.0';
  const pad = n => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const h = s => { let x = 5381; for (let i = 0; i < s.length; i++) x = ((x << 5) + x + s.charCodeAt(i)) | 0; return (x >>> 0).toString(36); };
  let S = null, SEEN = new Set(), dirty = false, chatSwitchAt = Date.now(), lastHeader = '';
  const blank = (day, key) => ({ day, key, sent: 0, received: 0, calls_out: 0, calls_in: 0, calls_missed: 0, call_sec: 0, chats: [], seen: [] });
  async function load() {
    const st = await chrome.storage.local.get(['akdKey', 'akdState']); const key = st.akdKey || '';
    const s = st.akdState; S = s && s.day === today() && s.key === key ? s : blank(today(), key);
    if (!key) console.info('[AK WhatsApp Counter] open the AK Dialer once on this PC and sign in, so counts go to the right agent');
  }
  // the date WhatsApp prints on each text message: "[10:42 am, 12/12/2026] Name: " — accept d/m/y, m/d/y or y-m-d for today
  function isToday(stamp) {
    const m = /\[[^,\]]*,\s*([^\]]+)\]/.exec(stamp || ''); if (!m) return null;
    const d = new Date(), D = d.getDate(), M = d.getMonth() + 1, Y = d.getFullYear(); const v = m[1].trim();
    const forms = [`${D}/${M}/${Y}`, `${pad(D)}/${pad(M)}/${Y}`, `${M}/${D}/${Y}`, `${pad(M)}/${pad(D)}/${Y}`, `${Y}-${pad(M)}-${pad(D)}`, `${D}.${M}.${Y}`, `${pad(D)}.${pad(M)}.${Y}`];
    return forms.includes(v) || forms.includes(v.replace(/\/(\d{2})$/, (x, yy) => '/20' + yy));
  }
  function seeRow(el) {
    const id = el.getAttribute('data-id') || ''; const m = /^(true|false)_(.+)_([A-Za-z0-9]+)$/.exec(id); if (!m || !S) return;
    if (SEEN.has(m[3])) return;
    const stampEl = el.querySelector('[data-pre-plain-text]'); const today_ = stampEl ? isToday(stampEl.getAttribute('data-pre-plain-text')) : null;
    if (today_ === false) return;                                         // an older message shown when a chat is opened
    if (today_ === null && Date.now() - chatSwitchAt < 3000) return;      // no date (photo, voice note): count only if it arrived while the chat was open
    S.seen.push(m[3]); SEEN.add(m[3]); if (S.seen.length > 20000) { S.seen.splice(0, 5000); SEEN = new Set(S.seen); }
    if (m[1] === 'true') S.sent++; else S.received++;
    const c = h(m[2]); if (!S.chats.includes(c)) S.chats.push(c);
    dirty = true;
  }
  function scan(root) { if (!root || root.nodeType !== 1) return; if (root.hasAttribute('data-id')) seeRow(root); root.querySelectorAll && root.querySelectorAll('[data-id]').forEach(seeRow); }
  // calls: WhatsApp Web shows an "End call" button during a call and "Accept / Decline" for an incoming call
  const ACTIVE = /^(end call|leave call|hang ?up|कॉल समाप्त करें)$/i, INCOMING = /^(accept|answer|accept call|decline|स्वीकार करें|अस्वीकार करें)$/i;
  let inCall = false, ringAt = 0, callStart = 0;
  function callTick() {
    if (!S) return;
    let active = false, ringing = false;
    for (const el of document.querySelectorAll('[aria-label],[data-icon]')) {
      const a = (el.getAttribute('aria-label') || '').trim(), ic = el.getAttribute('data-icon') || '';
      if (ACTIVE.test(a) || /end-call|call-end|hangup|call-decline-end/.test(ic)) active = true;
      else if (INCOMING.test(a) || /call-accept|accept-call|incoming-call/.test(ic)) ringing = true;
    }
    if (ringing && !inCall && !ringAt) ringAt = Date.now();
    if (active && !inCall) { inCall = true; callStart = Date.now(); if (ringAt && Date.now() - ringAt < 90000) S.calls_in++; else S.calls_out++; ringAt = 0; dirty = true; }
    if (!active && inCall) { inCall = false; S.call_sec += Math.round((Date.now() - callStart) / 1000); dirty = true; }
    if (!ringing && !active && ringAt && Date.now() - ringAt > 3000) { S.calls_missed++; ringAt = 0; dirty = true; }
    const hd = document.querySelector('#main header'); const t = hd ? hd.textContent : ''; if (t !== lastHeader) { lastHeader = t; chatSwitchAt = Date.now(); }
  }
  async function flush() {
    if (!S) return;
    if (S.day !== today()) { await chrome.storage.local.set({ akdPrev: S }); S = blank(today(), S.key); SEEN = new Set(); dirty = true; }
    const st = await chrome.storage.local.get(['akdKey']); if ((st.akdKey || '') !== S.key) { if (dirty) await chrome.storage.local.set({ akdState: S }); S = blank(today(), st.akdKey || ''); SEEN = new Set(); }
    const live = inCall ? Math.round((Date.now() - callStart) / 1000) : 0;
    await chrome.storage.local.set({ akdState: S }); dirty = false;
    chrome.runtime.sendMessage({ t: 'report', ver: VER, row: { key: S.key, day: S.day, sent: S.sent, received: S.received, chats: S.chats.length, calls_out: S.calls_out, calls_in: S.calls_in, calls_missed: S.calls_missed, call_sec: S.call_sec + live } }).catch(() => {});
  }
  load().then(() => {
    scan(document.body);
    new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) scan(n); }).observe(document.body, { childList: true, subtree: true });
    setInterval(callTick, 1000); setInterval(flush, 30000); setTimeout(flush, 5000);
    window.addEventListener('beforeunload', () => { if (inCall) { S.call_sec += Math.round((Date.now() - callStart) / 1000); inCall = false; } chrome.storage.local.set({ akdState: S }); });
  });
})();
