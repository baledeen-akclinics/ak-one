// Sends the day's totals to the AK Dialer server once a minute (and keeps the last report to retry if the server was unreachable).
let pending = null, ver = '';
chrome.runtime.onMessage.addListener(m => { if (m && m.t === 'report' && m.row && m.row.key) { pending = m.row; ver = m.ver; send(); } });
chrome.alarms.create('akd', { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener(send);
async function send() {
  const st = await chrome.storage.local.get(['akdServer', 'akdUnsent', 'akdPrev']);
  const row = pending || st.akdUnsent; if (!row || !st.akdServer) return;
  const days = [row]; if (st.akdPrev && st.akdPrev.key === row.key && st.akdPrev.day !== row.day && !st.akdPrev.sentFinal) days.push({ key: row.key, day: st.akdPrev.day, sent: st.akdPrev.sent, received: st.akdPrev.received, chats: st.akdPrev.chats.length, calls_out: st.akdPrev.calls_out, calls_in: st.akdPrev.calls_in, calls_missed: st.akdPrev.calls_missed, call_sec: st.akdPrev.call_sec });
  try {
    const r = await fetch(st.akdServer.replace(/\/$/, '') + '/api/wa-counter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: row.key, ver, days }) });
    if (r.ok) { pending = null; await chrome.storage.local.remove('akdUnsent'); if (days.length > 1) { st.akdPrev.sentFinal = true; await chrome.storage.local.set({ akdPrev: st.akdPrev }); } }
    else await chrome.storage.local.set({ akdUnsent: row });
  } catch (e) { await chrome.storage.local.set({ akdUnsent: row }); }
}
