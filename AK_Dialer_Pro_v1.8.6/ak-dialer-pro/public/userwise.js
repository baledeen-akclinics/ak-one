/* AK Dialer Pro — User-wise view: one card per agent with live state, the day's time split, calls by route, WhatsApp and SMS */
'use strict';
let UW = { from: '', to: '', team: '', sort: 'name', q: '', view: 'cards', data: null, t: 0 };
const UW_SEG = [['talk', 'Talk', 'var(--s-talk)'], ['hold', 'Hold', 'var(--s-hold)'], ['ring', 'Ringing', 'var(--s-ring)'], ['acw', 'ACW', 'var(--s-acw)'], ['idle', 'Idle', 'var(--s-idle)'], ['brk', 'Break', 'var(--s-break)']];
const uwPct = v => Math.round((v || 0) * 100) + '%';
const uwYmd = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
function uwFlags(r) {
  const f = [];
  if (r.login > 1800 && r.occ < 0.6) f.push(['Low occupancy ' + uwPct(r.occ), 'bad']);
  if (r.login > 1800 && r.idle / r.login > 0.2) f.push(['Idle ' + uwPct(r.idle / r.login) + ' of login', 'warn']);
  if (r.brkU > 300) f.push(['Unapproved break ' + mss(r.brkU), 'bad']);
  if (r.finished && r.crmPct < 0.9) f.push(['CRM updated ' + uwPct(r.crmPct), 'warn']);
  if (r.unread > 5) f.push([r.unread + ' unread replies', 'warn']);
  if (r.pc && r.pc.whatsapp > 600 && !(r.wact && r.wact.ext_at) && !(r.live && r.live.bot)) f.push(['WhatsApp counter not running', 'bad']);
  if (UW.data && UW.data.activityEnabled && r.login > 600 && !(r.live && r.live.bot)) { if (!r.pc || String(r.pc.tracker || '').startsWith('missing')) f.push(['PC tracker off', 'bad']); else if (r.pc.nonwork > 1200) f.push(['Non-work apps ' + hms(r.pc.nonwork), 'bad']); }
  return f;
}
VIEWS.userwise = async () => {
  const d0 = UW.from || uwYmd(today0()), d1 = UW.to || uwYmd(now());
  $('#main').innerHTML = `<p class="lead">${ME.role === 'agent' ? 'Your team on one screen' : 'Every agent on one screen'} — live state, how the day was spent, calls by route (GSM SIM, operator line, WhatsApp) and messages (own WhatsApp, WATI, SMS). ${ME.role === 'agent' ? 'Click a card for that agent’s timeline of the day.' : 'Click a card for the full timeline and supervisor actions.'}</p>
   <div class="filters"><label class="f">From<input type="date" id="uwF" value="${d0}"></label><label class="f">To<input type="date" id="uwT" value="${d1}"></label>
   ${ME.role === 'agent' ? `<label class="f">Team<input id="uwTeam" value="${esc(ME.team || '')}" disabled></label>` : `<label class="f">Team<select id="uwTeam"><option value="">All teams</option>${CFG.teams.map(t => `<option ${t === UW.team ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`}
   <label class="f">Sort<select id="uwSort">${opt({ name: 'Name', state: 'Live state', talk: 'Talk time', occ: 'Occupancy', handled: 'Calls handled', wa: 'WhatsApp calls', msgs: 'Messages', appts: 'Appointments', pcwa: 'PC time in WhatsApp', pcnon: 'PC non-work time', flags: 'Needs attention' }, UW.sort)}</select></label>
   <label class="f">Search<input type="text" id="uwQ" value="${esc(UW.q)}" placeholder="Agent name"></label><button class="btn pri" id="uwGo">Apply</button>
   <span class="sp"></span><div class="sctabs" style="margin:0">${[['cards', '▦ Cards'], ['table', '☰ Table']].map(([k, n]) => `<button class="${UW.view === k ? 'on' : ''}" onclick="UW.view='${k}';uwRender()">${n}</button>`).join('')}</div></div>
   <div class="kpis" id="uwK"></div><div id="uwO">Loading…</div>`;
  $('#uwGo').onclick = () => { UW.from = $('#uwF').value; UW.to = $('#uwT').value; UW.team = $('#uwTeam').value; UW.sort = $('#uwSort').value; UW.q = $('#uwQ').value.trim(); UW.data = null; VIEWS.userwise(); };
  $('#uwSort').onchange = e => { UW.sort = e.target.value; uwRender(); }; $('#uwQ').oninput = e => { UW.q = e.target.value.trim(); uwRender(); };
  const from = new Date(d0 + 'T00:00:00').getTime(), to = new Date(d1 + 'T23:59:59').getTime() + 1000;
  UW.data = await api(`/api/userwise?${new URLSearchParams({ from, to, team: UW.team })}`); UW.t = now(); uwRender();
};
function uwRows() {
  const live = Object.fromEntries((SNAP && SNAP.agents || []).map(a => [a.id, a]));
  let rows = (UW.data ? UW.data.rows : []).map(r => Object.assign({}, r, { live: live[r.id] || r.live || null, flags: uwFlags(r) }));
  if (UW.q) rows = rows.filter(r => (r.name + ' ' + r.team).toLowerCase().includes(UW.q.toLowerCase()));
  const order = { TALK: 0, HOLD: 1, RING: 2, ACW: 3, IDLE: 4, BREAK: 5, OFF: 6 };
  const key = { pcnon: r => -((r.pc && r.pc.nonwork) || 0), pcwa: r => -((r.pc && r.pc.whatsapp) || 0), name: r => r.name, state: r => order[r.live ? r.live.state : 'OFF'], talk: r => -r.talk, occ: r => -r.occ, handled: r => -r.handled, wa: r => -(r.wa_calls + ((r.wact && r.wact.calls) || 0)), msgs: r => -(r.own_wa + r.wa_api + r.sms), appts: r => -r.appts, flags: r => -r.flags.length }[UW.sort] || (r => r.name);
  return rows.sort((a, b) => { const A = key(a), B = key(b); return typeof A === 'string' ? A.localeCompare(B) : A - B || a.name.localeCompare(b.name); });
}
window.uwRender = () => {
  const o = $('#uwO'); if (!o || !UW.data) return; const rows = uwRows();
  const sum = k => rows.reduce((s, r) => s + (r[k] || 0), 0); const live = rows.filter(r => r.live && r.live.state !== 'OFF').length;
  const k = (l, v, d, c) => `<div class="kpi"><div class="bar" style="background:${c || 'var(--bd2)'}"></div><div class="l">${l}</div><div class="v">${v}</div><div class="d">${d || ''}</div></div>`;
  $('#uwK').innerHTML = k('Agents shown', rows.length, `${live} logged in now`) + k('Talk time', hms(sum('talk')), `avg occupancy ${uwPct(rows.filter(r => r.login > 0).reduce((s, r) => s + r.occ, 0) / (rows.filter(r => r.login > 0).length || 1))}`, 'var(--s-talk)') +
    k('Calls handled', sum('handled'), `${sum('gsm_conn')} via SIM · ${sum('trunk_conn')} via line · ${sum('inb')} inbound`, 'var(--primary)') + k('WhatsApp calls', `${sum('wa_calls_connected')}/${sum('wa_calls')}`, `connected · ${hms(sum('wa_call_talk'))} talk`, '#25a35a') +
    k('Messages sent', sum('own_wa') + sum('wa_api') + sum('sms'), `${sum('own_wa')} own WA · ${sum('wa_api')} WATI · ${sum('sms')} SMS`, 'var(--info)') + k('Appointments', sum('appts'), `CRM updated ${uwPct(sum('crmDone') / (sum('finished') || 1))}`, 'var(--good)') + k('Need attention', rows.filter(r => r.flags.length).length, 'agents with a flag', rows.some(r => r.flags.length) ? 'var(--warn)' : '');
  if (UW.view === 'table') {
    o.innerHTML = `<div class="card"><h3>${rows.length} agents<span class="r">${csvBtn('uw')}</span></h3>${table('uw', [
      { k: 'name', n: 'Agent', l: 1, f: (v, r) => `<a href="javascript:openAgent(${r.id})" style="color:inherit"><b>${esc(v)}</b></a>` }, { k: 'team', n: 'Team', l: 1 }, { k: 'live', n: 'Now', l: 1, v: r => r.live ? r.live.state : 'OFF', f: v => `${sdot(v)} ${ST[v][0]}` },
      { k: 'login', n: 'Login', f: hms }, { k: 'talk', n: 'Talk', f: hms }, { k: 'acw', n: 'ACW', f: hms }, { k: 'idle', n: 'Idle', f: hms }, { k: 'brk', n: 'Break', f: hms }, { k: 'occ', n: 'Occ.', f: uwPct, flag: (v, r) => r.login > 1800 && v < 0.6 ? 'bad' : null },
      { k: 'handled', n: 'Calls' }, { k: 'gsm', n: 'SIM dials', h: 'Outbound attempts through the GSM gateway SIMs' }, { k: 'trunk', n: 'Line dials', h: 'Outbound attempts through the operator line' }, { k: 'inb', n: 'Inbound' },
      { k: 'wa_calls', n: 'WA calls' }, { k: 'wa_calls_connected', n: 'WA conn.' }, { k: 'wa_call_talk', n: 'WA talk', f: mss }, { k: 'own_wa', n: 'Own WA msgs' }, { k: 'wa_api', n: 'WATI msgs' }, { k: 'sms', n: 'SMS' }, { k: 'replies', n: 'Replies' }, { k: 'unread', n: 'Unread', flag: v => v > 5 ? 'warn' : null },
      ...(UW.data.activityEnabled ? [{ k: 'pcw', n: 'PC: WhatsApp', v: r => r.pc ? r.pc.whatsapp : null, f: v => v == null ? '–' : hms(v) }, { k: 'pcd', n: 'PC: Dialer', v: r => r.pc ? r.pc.dialer : null, f: v => v == null ? '–' : hms(v) }, { k: 'pcc', n: 'PC: CRM', v: r => r.pc ? r.pc.crm : null, f: v => v == null ? '–' : hms(v) }, { k: 'pcn', n: 'PC: Non-work', v: r => r.pc ? r.pc.nonwork : null, f: v => v == null ? '–' : hms(v), flag: v => v > 1200 ? 'bad' : null }, { k: 'pca', n: 'PC: Away', v: r => r.pc ? r.pc.afk : null, f: v => v == null ? '–' : hms(v) }] : []),
      { k: 'crmPct', n: 'CRM %', f: uwPct, flag: (v, r) => r.finished && v < 0.9 ? 'warn' : null }, { k: 'appts', n: 'Appts' }, { k: 'wa_number', n: 'Own WhatsApp', l: 1, f: v => esc(v || '—') }], rows)}</div>`;
    return;
  }
  o.innerHTML = `<div class="uwg">${rows.map(uwCard).join('') || '<div class="muted">No agents match.</div>'}</div>`;
};
function uwCard(r) {
  const st = r.live ? r.live.state : 'OFF'; const c = r.live && r.live.call; const ini = r.name.replace(/[^A-Za-z ]/g, '').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const tot = UW_SEG.reduce((s, [kk]) => s + (r[kk] || 0), 0) || 1;
  const bar = UW_SEG.map(([kk, n, col]) => r[kk] ? `<i style="width:${(r[kk] / tot * 100).toFixed(2)}%;background:${col}" data-tip="${n} ${hms(r[kk])}"></i>` : '').join('');
  const cell = (l, v, s, tip) => `<div class="uwc" ${tip ? `data-tip="${esc(tip)}"` : ''}><span>${l}</span><b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`;
  return `<div class="uwcard ${r.flags.some(f => f[1] === 'bad') ? 'bad' : r.flags.length ? 'warn' : ''}" onclick="openAgent(${r.id})">
   <div class="uwh"><div class="uwav">${esc(ini)}</div><div class="uwn"><b>${esc(r.name)}</b><small>${esc(r.team || '')}${r.wa_number ? ` · 🟢 ${esc(r.wa_number)}` : ''}</small></div>
    <div class="uwst" data-uw="${r.id}" style="--c:${ST[st][1]}">${uwStateHtml(r.live)}</div></div>
   <div class="uwbar">${bar || '<i style="width:100%;background:var(--bd)"></i>'}</div>
   <div class="uwtimes"><span>Login <b>${hms(r.login)}</b></span><span>Talk <b>${hms(r.talk)}</b></span><span>ACW <b>${hms(r.acw)}</b></span><span>Idle <b>${hms(r.idle)}</b></span><span>Break <b>${hms(r.brk)}</b></span></div>
   <div class="uwgrid">${cell('Occupancy', uwPct(r.occ))}${cell('Calls handled', r.handled, `${r.outConn || 0} out · ${r.inAns || 0} in`)}${cell('Appointments', r.appts)}${cell('CRM updated', r.finished ? uwPct(r.crmPct) : '–', `${r.crmDone || 0}/${r.finished || 0}`)}</div>
   <div class="uwch">
    ${cell('📶 SIM calls', `${r.gsm_conn}/${r.gsm}`, 'connected / dialled', 'Outbound through the GSM gateway SIMs')}${cell('☎ Line calls', `${r.trunk_conn}/${r.trunk}`, 'connected / dialled', 'Outbound through the operator line')}
    ${cell('🟢 WA calls', `${r.wa_calls_connected}/${r.wa_calls}`, mss(r.wa_call_talk) + ' talk', 'WhatsApp calls from the agent’s own WhatsApp')}${cell('💬 Own WA', r.own_wa, 'chats opened', 'Messages sent from the agent’s own WhatsApp')}
    ${cell('WATI', r.wa_api, `${r.wa_read} read`, 'WhatsApp Business API messages')}${cell('✉ SMS', r.sms, `${r.sms_delivered} delivered`)}${cell('↩ Replies', r.replies, r.unread ? `<span class="fl-warn">${r.unread} unread</span>` : 'all read')}${cell('Last call', r.last_call ? clk(r.last_call).slice(0, 5) : '–', r.first ? 'first login ' + clk(r.first).slice(0, 5) : '')}</div>
   ${UW.data.activityEnabled ? (r.live && r.live.bot && !r.pc ? '<div class="uwpc" style="color:var(--tx3)">🖥 PC activity: simulated agent (no PC)</div>' : uwPc(r.pc, r)) : ''}
   ${uwWa(r.wact, r)}
   ${r.flags.length ? `<div class="uwflags">${r.flags.map(([t, k]) => `<span class="pill ${k === 'bad' ? 'badp' : 'warnp'}">${esc(t)}</span>`).join('')}</div>` : ''}</div>`;
}
// own WhatsApp on the agent PC: messages and WhatsApp calls (extension on WhatsApp Web + ActivityWatch for the Desktop app)
function uwWa(w, r = {}) {
  if (!w) return r.live && r.live.bot ? '' : `<div class="uwpc off" data-tip="Install the AK WhatsApp Counter on this PC (Setup Guide, Part 6)">💬 Own WhatsApp: <b>no counts yet</b></div>`;
  return `<div class="uwpc" data-tip="Counted on the agent PC — numbers only, no message text or names">💬 Own WhatsApp: <b>${w.sent || 0}</b> sent · <b>${w.received || 0}</b> received · ${w.chats || 0} chats · 📞 <b>${w.calls || 0}</b> calls (${w.calls_out || 0} out · ${w.calls_in || 0} in${w.calls_missed ? ' · ' + w.calls_missed + ' missed' : ''}${w.desk_calls ? ' · ' + w.desk_calls + ' desktop' : ''}) · ${hms(w.talk || 0)} on calls${w.ext_at ? '' : ' <span class="fl-warn">· counter not reporting</span>'}</div>`;
}
const PC_SEG = [['whatsapp', 'WhatsApp', '#25a35a'], ['dialer', 'Dialer', 'var(--primary)'], ['crm', 'CRM', 'var(--info)'], ['work', 'Other work', '#7e8299'], ['nonwork', 'Non-work', 'var(--danger)'], ['other', 'Unclassified', '#d0d3dc'], ['afk', 'Away (no mouse/keys)', '#f1bc00']];
function uwPc(p, r = {}) {
  if (!p || !p.updated_at || String(p.tracker || '').startsWith('missing')) return `<div class="uwpc off">🖥 PC activity: <b>tracker not reporting</b>${p && p.tracker ? ' — ' + esc(String(p.tracker).replace('missing: ', '')) : ''}</div>`;
  const tot = PC_SEG.reduce((s, [k]) => s + (p[k] || 0), 0) || 1;
  return `<div class="uwpc"><div class="uwpch">🖥 PC activity <small>updated ${clk(p.updated_at).slice(0, 5)}</small></div><div class="uwbar">${PC_SEG.map(([k, n, c]) => p[k] ? `<i style="width:${(p[k] / tot * 100).toFixed(2)}%;background:${c}" data-tip="${n} ${hms(p[k])}"></i>` : '').join('')}</div>
   <div class="uwtimes">${PC_SEG.filter(([k]) => p[k]).map(([k, n, c]) => `<span><i class="sw" style="background:${c}"></i>${n} <b>${hms(p[k])}</b></span>`).join('')}</div>
   ${p.whatsapp ? `<div class="uwtimes"><span>🟢 WhatsApp on PC <b>${hms(p.whatsapp)}</b></span><span>of which messaging ≈ <b>${hms(Math.max(0, p.whatsapp - (r.wa_call_talk || 0)))}</b></span><span>WA calls <b>${r.wa_calls_connected || 0}/${r.wa_calls || 0}</b> · talk <b>${mss(r.wa_call_talk || 0)}</b></span></div>` : ''}
   ${p.browser ? `<div class="uwtimes uwweb"><span>🌐 Browser <b>${hms(p.browser)}</b></span>${(p.web || []).slice(0, 6).map(w => `<span ${w.c === 'nonwork' ? 'style="color:var(--danger)"' : ''}>${esc(w.d)} <b>${hms(w.s)}</b></span>`).join('')}${p.web_src !== 'extension' ? '<span class="muted">· exact websites need the Web Watcher extension</span>' : ''}</div>` : ''}</div>`;
}
function uwStateHtml(a) {
  if (!a) return `<span class="dot" style="background:${ST.OFF[1]}"></span>Logged out`;
  const c = a.call; const lbl = c && c.mode === 'whatsapp' ? 'WhatsApp ' + (a.state === 'RING' ? 'ringing' : a.state === 'ACW' ? 'wrap-up' : 'call') : (a.state === 'RING' && a.reason === 'preview' ? 'Preview' : ST[a.state][0]) + (a.state === 'BREAK' && a.reason ? ' – ' + a.reason : '');
  return `<span class="dot" style="background:${c && c.mode === 'whatsapp' ? '#25a35a' : ST[a.state][1]}"></span>${esc(lbl)}${a.state !== 'OFF' ? ` <em>${mss((now() - a.since) / 1000)}</em>` : ''}`;
}
LIVE.userwise = () => {
  if (!SNAP || !SNAP.agents || !UW.data) return;
  const by = Object.fromEntries(SNAP.agents.map(a => [a.id, a]));
  document.querySelectorAll('[data-uw]').forEach(el => { el.innerHTML = uwStateHtml(by[+el.dataset.uw]); });
  if (now() - UW.t > 60000 && ROUTE === 'userwise') { UW.t = now(); const d0 = UW.from || uwYmd(today0()), d1 = UW.to || uwYmd(now()); api(`/api/userwise?${new URLSearchParams({ from: new Date(d0 + 'T00:00:00').getTime(), to: new Date(d1 + 'T23:59:59').getTime() + 1000, team: UW.team })}`).then(d => { UW.data = d; uwRender(); }).catch(() => {}); }
};

/* Team Leader: clicking a team member shows that agent's day as a timeline (no supervisor actions) */
const _uwOpenAgent = window.openAgent;
window.openAgent = id => { if (ME.role !== 'agent') return _uwOpenAgent(id); uwTeamTimeline(id); };
async function uwTeamTimeline(id) {
  const r = (UW.data && UW.data.rows || []).find(x => x.id === id) || { name: '' };
  const d0 = UW.from || uwYmd(today0()), d1 = UW.to || uwYmd(now());
  const segs = await api(`/api/timeline?${new URLSearchParams({ userId: id, from: new Date(d0 + 'T00:00:00').getTime(), to: new Date(d1 + 'T23:59:59').getTime() + 1000 })}`);
  const NAME = { TALK: 'Talking', HOLD: 'On hold', RING: 'Ringing', ACW: 'Wrap-up (after call)', IDLE: 'Idle – waiting', BREAK: 'Break', OFF: 'Logged out' };
  modal(`<h2>${esc(r.name)} <span class="sub">${esc(d0 === d1 ? d0 : d0 + ' to ' + d1)}</span></h2>
   <div class="uwtimes"><span>Login <b>${hms(r.login || 0)}</b></span><span>Talk <b>${hms(r.talk || 0)}</b></span><span>Wrap-up <b>${hms(r.acw || 0)}</b></span><span>Idle <b>${hms(r.idle || 0)}</b></span><span>Break <b>${hms(r.brk || 0)}</b></span></div>
   <div style="max-height:60vh;overflow:auto;margin-top:10px">${table('tlt', [{ k: 'start', n: 'From', l: 1, f: v => clk(v) }, { k: 'end', n: 'To', l: 1, f: v => clk(v) }, { k: 'state', n: 'State', l: 1, f: v => `<span class="dot" style="background:${(ST[v] || ST.OFF)[1]}"></span> ${NAME[v] || v}` }, { k: 'reason', n: 'Reason', l: 1, f: v => esc(v || '') }, { k: 'dur', n: 'Time', f: v => mss(v) }], segs.map(x => Object.assign(x, { dur: (x.end - x.start) / 1000 })))}</div>
   <div class="ctl"><button class="btn" onclick="closeModal()">Close</button></div>`);
}
const _uwLive = LIVE.userwise;
LIVE.userwise = () => { if (ME.role === 'agent' && UW.data && SNAP && SNAP.agents && now() - UW.t > 20000) UW.t = now() - 61000; _uwLive(); };
