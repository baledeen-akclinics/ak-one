/* AK Dialer Pro — PC activity: reads today's app/window time from ActivityWatch on THIS PC (http://localhost:5600),
   sorts it into categories here in the browser, and sends only the minute totals to the dialer server. */
'use strict';
const AW = 'http://localhost:5600/api/0';
let ACT_LAST = 0, ACT_MISS = 0;
function actDayStart() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }
function isoLocal(d) { const o = -d.getTimezoneOffset(), s = o >= 0 ? '+' : '-', p = n => String(Math.floor(Math.abs(n))).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${s}${p(o / 60)}:${p(o % 60)}`; }
async function actTick() {
  if (!CFG || !CFG.activity || !CFG.activity.enabled || ME.role !== 'agent') return;
  if (Date.now() - ACT_LAST < 60000) return; ACT_LAST = Date.now();
  try {
    const ctl = new AbortController(); setTimeout(() => ctl.abort(), 8000);
    const info = await fetch(AW + '/info', { signal: ctl.signal }).then(r => r.json());
    const start = actDayStart(), end = new Date(start.getTime() + 86400000);
    const q = ['afk = flood(query_bucket(find_bucket("aw-watcher-afk_")));', 'win = flood(query_bucket(find_bucket("aw-watcher-window_")));',
      'notafk = filter_keyvals(afk, "status", ["not-afk"]);', 'win = filter_period_intersect(win, notafk);', 'events = merge_events_by_keys(win, ["app", "title"]);',
      'away = filter_keyvals(afk, "status", ["afk"]);', 'RETURN = {"events": events, "afk": sum_durations(away)};'];
    const res = await fetch(AW + '/query/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ timeperiods: [isoLocal(start) + '/' + isoLocal(end)], query: q }), signal: ctl.signal }).then(r => r.json());
    const out = Array.isArray(res) ? res[0] : res; const rules = (CFG.activity.rules || []).map(r => { try { return { cat: r.cat, re: new RegExp(r.match, 'i') }; } catch (e) { return null; } }).filter(Boolean);
    const totals = { whatsapp: 0, dialer: 0, crm: 0, work: 0, nonwork: 0, other: 0, afk: Math.round(out.afk || 0) };
    for (const e of out.events || []) { const s = `${(e.data && e.data.title) || ''} ${(e.data && e.data.app) || ''}`; const hit = rules.find(r => r.re.test(s)); totals[hit ? hit.cat : 'other'] += e.duration || 0; }
    Object.keys(totals).forEach(k => totals[k] = Math.round(totals[k]));
    // browser activity: total time in a browser window, and time per website
    const BROWSER = /chrome|msedge|edge|firefox|brave|opera|vivaldi/i; let browser = 0; const sites = {};
    const catOf = txt => { const hit = rules.find(r => r.re.test(txt)); return hit ? hit.cat : 'other'; };
    for (const e of out.events || []) if (BROWSER.test((e.data && e.data.app) || '')) browser += e.duration || 0;
    let webSrc = 'titles';
    try {   // with the free ActivityWatch Web Watcher extension: exact time per domain (no full addresses leave this PC)
      const wq = ['afk = flood(query_bucket(find_bucket("aw-watcher-afk_")));', 'notafk = filter_keyvals(afk, "status", ["not-afk"]);',
        'web = flood(query_bucket(find_bucket("aw-watcher-web")));', 'web = filter_period_intersect(web, notafk);', 'web = split_url_events(web);', 'RETURN = merge_events_by_keys(web, ["$domain"]);'];
      const wr = await fetch(AW + '/query/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ timeperiods: [isoLocal(start) + '/' + isoLocal(end)], query: wq }), signal: ctl.signal }).then(r => r.ok ? r.json() : null);
      const evs = Array.isArray(wr) ? wr[0] : null;
      if (Array.isArray(evs)) { webSrc = 'extension'; for (const e of evs) { const d = String((e.data && e.data.$domain) || '').replace(/^www\./, ''); if (d) sites[d] = (sites[d] || 0) + (e.duration || 0); } }
    } catch (e) {}
    if (webSrc === 'titles') {   // no extension: only site names that match a known category are sent — anything else stays on the PC as "other sites"
      for (const e of out.events || []) { if (!BROWSER.test((e.data && e.data.app) || '')) continue;
        const t = String((e.data && e.data.title) || '').replace(/\s[-—]\s(Google Chrome|Microsoft.?Edge|Mozilla Firefox|Brave|Opera|Vivaldi).*$/i, '').replace(/ and \d+ more pages?.*$/i, '');
        const name = t.split(/\s[-|—–]\s/).pop().trim().slice(0, 40); const key = catOf(name) === 'other' ? 'other sites' : name; sites[key] = (sites[key] || 0) + (e.duration || 0); }
    }
    const web = Object.entries(sites).map(([d, sec]) => ({ d, s: Math.round(sec), c: d === 'other sites' ? 'other' : catOf(d) })).sort((a, b) => b.s - a.s).slice(0, 20);
    const p = n => String(n).padStart(2, '0'); const day = `${start.getFullYear()}-${p(start.getMonth() + 1)}-${p(start.getDate())}`;
    // WhatsApp Desktop app calls: each separate call window (title has "call" / "calling" / "ringing") = one call. Only the count and seconds are sent.
    let waDesk = null;
    try {
      const words = (CFG.waCfg && CFG.waCfg.callWords) || 'call|calling|ringing';
      const cq = ['afk = flood(query_bucket(find_bucket("aw-watcher-afk_")));', 'win = query_bucket(find_bucket("aw-watcher-window_"));', 'win = filter_keyvals_regex(win, "app", "(?i)whatsapp");', `win = filter_keyvals_regex(win, "title", ${JSON.stringify('(?i)(' + words + ')')});`, 'RETURN = sort_by_timestamp(win);'];
      const cr = await fetch(AW + '/query/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ timeperiods: [isoLocal(start) + '/' + isoLocal(end)], query: cq }), signal: ctl.signal }).then(r => r.ok ? r.json() : null);
      const evs = Array.isArray(cr) ? cr[0] : null;
      if (Array.isArray(evs)) { let calls = 0, sec = 0, lastEnd = 0; for (const e of evs) { const t0 = Date.parse(e.timestamp), d = e.duration || 0; if (d < 5) continue; if (t0 - lastEnd > 20000) calls++; sec += d; lastEnd = t0 + d * 1000; } waDesk = { calls, sec: Math.round(sec) }; }
    } catch (e) {}
    await api('/api/agent/activity', { body: { waDesk, day, totals, browser: Math.round(browser), web, webSrc, tracker: 'activitywatch ' + (info.version || '') + (webSrc === 'extension' ? ' + web' : ''), host: info.hostname || '' } });
    ACT_MISS = 0; actBadge(true);
  } catch (e) {
    actBadge(false);
    if (Date.now() - ACT_MISS > 300000) { ACT_MISS = Date.now(); api('/api/agent/activity', { body: { missing: e.name === 'AbortError' ? 'no response' : 'not reachable' } }).catch(() => {}); }
  }
}
function actBadge(ok) { const b = $('#actBadge'); if (b) { b.textContent = ok ? '● Activity tracker on' : '● Activity tracker off'; b.style.color = ok ? 'var(--good)' : 'var(--danger)'; } }
setInterval(actTick, 15000); setTimeout(actTick, 5000);

/* admin settings card */
const _actSettings = VIEWS.settings;
VIEWS.settings = async () => {
  await _actSettings(); const form = $('#sf'); if (!form) return; const s = await api('/api/settings');
  let rules = []; try { rules = JSON.parse(s.act_rules || '[]'); } catch (e) {}
  const lines = rules.map(r => `${r.cat}: ${r.match}`).join('\n');
  const card = document.createElement('div'); card.className = 'card'; card.style.marginBottom = '12px';
  card.innerHTML = `<h3>PC activity tracking <span class="sub">ActivityWatch on each agent PC — app time and website time (domain names only); no screenshots, no keystrokes, no page titles or full addresses leave the PC</span></h3>
   <div class="row"><label class="f">Tracking<select name="act_enabled">${opt({ 0: 'Off', 1: 'On — agents see a notice in the dialer footer' }, s.act_enabled)}</select></label><label class="f">Alert when non-work time passes (minutes / day)<input type="number" name="act_nonwork_alert_min" value="${esc(s.act_nonwork_alert_min || 20)}"></label></div>
   <label class="f" style="width:100%">Category rules — one per line, <code>category: words or pattern</code>, matched against the window title and app name, first match wins. Categories: whatsapp, dialer, crm, work, nonwork (anything unmatched = unclassified)
   <textarea id="actRules" rows="6" style="width:100%;font-family:var(--mono);font-size:12px">${esc(lines)}</textarea></label><input type="hidden" name="act_rules" id="actRulesJ" value="${esc(s.act_rules || '[]')}">
   <div class="muted" style="font-size:12px">Install on each PC with <code>install\\windows\\install-activitywatch.ps1</code> (sets ActivityWatch to start with Windows and lets the dialer read it).</div>`;
  const btns = [...form.children].filter(x => x.classList.contains('ctl')).pop(); form.insertBefore(card, btns || null);
  const sync = () => { const out = []; for (const ln of $('#actRules').value.split('\n')) { const m = ln.match(/^\s*(whatsapp|dialer|crm|work|nonwork)\s*:\s*(.+)$/i); if (m) { try { new RegExp(m[2].trim()); out.push({ cat: m[1].toLowerCase(), match: m[2].trim() }); } catch (e) {} } } $('#actRulesJ').value = JSON.stringify(out); };
  $('#actRules').oninput = sync; sync();
};

/* international calling + daily dump settings card */
const _intlSettings = VIEWS.settings;
VIEWS.settings = async () => {
  await _intlSettings(); const form = $('#sf'); if (!form) return; const s = await api('/api/settings');
  const card = document.createElement('div'); card.className = 'card'; card.style.marginBottom = '12px';
  card.innerHTML = `<h3>International calling & daily dump <span class="sub">international SIMs are marked on the GSM page; Team Leaders are marked under Users</span></h3>
   <div class="row"><label class="f">International dial prefix<input name="intl_dial_prefix" value="${esc(s.intl_dial_prefix ?? '00')}"></label><label class="f">International calls per Team Leader per day<input type="number" name="intl_daily_cap" value="${esc(s.intl_daily_cap || 30)}"></label>
   <label class="f">Keep international SIMs for international calls only<select name="intl_reserve">${opt({ 1: 'Yes (recommended)', 0: 'No — predictive may use them too' }, s.intl_reserve ?? '1')}</select></label>
   <label class="f">Import each agent’s daily dump from New-CRM at (HH:MM, empty = off)<input name="crm_auto_import_time" value="${esc(s.crm_auto_import_time || '')}" placeholder="09:45"></label></div>`;
  const btns = [...form.children].filter(x => x.classList.contains('ctl')).pop(); form.insertBefore(card, btns || null);
};

/* revenue source (Old-CRM, read-only) + own-WhatsApp counter settings card */
const _revSettings = VIEWS.settings;
VIEWS.settings = async () => {
  await _revSettings(); const form = $('#sf'); if (!form) return; const s = await api('/api/settings');
  const card = document.createElement('div'); card.className = 'card'; card.style.marginBottom = '12px';
  card.innerHTML = `<h3>Revenue for the “Walk-ins & revenue” report <span class="sub">Old-CRM billing database (intellig_emr_db) — READ-ONLY access is enough and recommended; leave empty to show walk-ins only</span></h3>
   <div class="row"><label class="f">Old-CRM server<input name="bill_host" value="${esc(s.bill_host || '')}" placeholder="10.0.0.5"></label><label class="f">Port<input name="bill_port" value="${esc(s.bill_port || '3306')}"></label><label class="f">Database<input name="bill_db" value="${esc(s.bill_db || 'intellig_emr_db')}"></label><label class="f">User (read-only)<input name="bill_user" value="${esc(s.bill_user || '')}"></label><label class="f">Password<input type="password" name="bill_pass" value="${esc(s.bill_pass || '')}"></label><button type="button" class="btn" id="tbB">Test connection</button><span id="tbR"></span></div>
   <h3 style="margin-top:12px">Own-WhatsApp counter <span class="sub">messages and calls on each agent’s WhatsApp — counted on the PC, numbers only</span></h3>
   <div class="row"><label class="f" style="flex:1">Words in a WhatsApp Desktop call window title (separated by |)<input name="wa_call_words" value="${esc(s.wa_call_words || 'call|calling|ringing')}"></label></div>
   <div class="muted" style="font-size:12px">Install the “AK WhatsApp Counter” on each PC with <code>install\\windows\\install-activitywatch.ps1</code> (Setup Guide, Part 6). Agents should use WhatsApp Web (the green “My WhatsApp” button) so every message and call is counted.</div>`;
  const btns = [...form.children].filter(x => x.classList.contains('ctl')).pop(); form.insertBefore(card, btns || null);
  $('#tbB').onclick = async () => { $('#tbR').textContent = 'Testing…'; try { const v = {}; ['bill_host', 'bill_port', 'bill_db', 'bill_user', 'bill_pass'].forEach(k => v[k] = form[k].value); await api('/api/settings', { body: v }); const r = await api('/api/settings/test-billing', { body: {} }); $('#tbR').innerHTML = `<span class="fl-good">Connected — ${r.bills} bills</span>`; } catch (e) { $('#tbR').innerHTML = `<span class="fl-bad">${esc(e.message)}</span>`; } };
};
