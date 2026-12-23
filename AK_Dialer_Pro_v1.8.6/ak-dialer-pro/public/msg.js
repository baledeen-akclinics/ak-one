/* AK Dialer Pro — SMS & WhatsApp: compose from the calling panel / My Data, agent inbox, supervisor tracking, templates, settings */
'use strict';
let MTPL = null, MCFG = null;
const CHN = { whatsapp: 'WhatsApp', sms: 'SMS' };
const MST = { queued: ['Queued', ''], opened: ['Sent from own WhatsApp', 'infop'], sent: ['✓ Sent', ''], delivered: ['✓✓ Delivered', 'ok'], read: ['✓✓ Read', 'brandp'], replied: ['↩ Replied', 'infop'], failed: ['✕ Failed', 'badp'], received: ['Reply', 'warnp'] };
const mPill = (s, err) => `<span class="pill ${(MST[s] || [, ''])[1]}" ${err ? `data-tip="${esc(err)}"` : ''}>${(MST[s] || [s])[0]}</span>`;
const chPill = (c, p) => `<span class="chn ${c}">${c === 'whatsapp' ? (p === 'click' ? 'Own WhatsApp' : 'WhatsApp') : 'SMS'}</span>`;
const mRoute = (m) => ({ gsm: 'SIM ' + (m.port || '').replace(/^gsm(\d+)-p0?(\d+)$/, 'G$1·P$2'), dlt: 'DLT provider', wati: 'WATI', click: 'Agent’s own WhatsApp', whatsapp: 'WATI', sms: 'SIM' }[m.provider] || m.provider || '');
async function msgBoot() { if (!MTPL) MTPL = await api('/api/msg/templates'); if (!MCFG) MCFG = await api('/api/msg/config'); }

/* ---------- compose (modal with the customer's full thread) ---------- */
let MC = { leadId: null, ch: 'whatsapp' };
window.msgCompose = async (leadId, ch) => {
  await msgBoot(); MC = { leadId, ch: ch || MC.ch || 'whatsapp', tpl: '' };
  modal('<div class="muted">Loading…</div>', true); await msgDraw();
};
async function msgDraw() {
  const d = await api('/api/msg/lead?leadId=' + MC.leadId).catch(e => { toast('⚠ ' + e.message); closeModal(); });
  if (!d) return; MC.d = d;
  const mode = MC.ch === 'sms' ? MCFG.smsMode : MCFG.waMode; const own = MC.ch === 'whatsapp' && MCFG.click; const apiOff = mode === 'off'; const off = apiOff && !own; const opt = d.optout[MC.ch];
  const tpls = MTPL.filter(t => t.channel === MC.ch);
  const thread = d.rows.slice().reverse().map(m => `<div class="bub ${m.direction}"><div class="bh">${chPill(m.channel, m.provider)} ${m.direction === 'in' ? 'Customer' : esc(m.agent || '')}${m.template ? ' · ' + esc(m.template) : ''}<span>${dts(m.created_at)}</span></div><div class="bt">${esc(m.body)}</div>${m.direction === 'out' ? `<div class="bs">${mPill(m.status, m.error)} <span class="muted">${esc(mRoute(m))}${m.error ? ' · ' + esc(m.error) : ''}</span></div>` : ''}</div>`).join('') || '<div class="muted" style="padding:20px;text-align:center">No messages with this customer yet.</div>';
  $('#modal .box').innerHTML = `<h2>${esc(d.lead.name || 'Customer')} <span class="num muted" style="font-size:13px;font-weight:500">${esc(d.lead.phone)}</span></h2>
   <div class="mwrap"><div class="thread" id="mThread">${thread}</div>
   <div class="mform"><div class="sctabs" style="margin:0 0 10px">${['whatsapp', 'sms'].map(c => `<button class="${MC.ch === c ? 'on' : ''}" onclick="MC.ch='${c}';MC.tpl='';msgDraw()">${c === 'whatsapp' ? '🟢 WhatsApp' : '✉ SMS'}</button>`).join('')}</div>
   ${off ? `<div class="alert">${CHN[MC.ch]} is switched off by the admin.</div>` : opt ? `<div class="alert crit">Customer has opted out of ${CHN[MC.ch]}. Do not message.</div>` : `
   <label class="f">Template<select id="mTpl" onchange="MC.tpl=this.value;msgFields()"><option value="">${MC.ch === 'whatsapp' ? (own ? 'Free text (from my WhatsApp' + (MCFG.waFree && d.session && !apiOff ? ' or WATI' : '') + ')' : MCFG.waFree && d.session ? 'Free text (customer replied in last 24 h)' : '— choose an approved template —') : MCFG.smsFree ? 'Free text' : '— choose an approved template —'}</option>${tpls.map(t => `<option value="${t.id}" ${String(MC.tpl) === String(t.id) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
   <div id="mVars"></div><label class="f" style="width:100%">Message<textarea id="mText" rows="5" style="width:100%"></textarea></label><div class="muted" id="mHint" style="font-size:12px"></div>
   <div class="ctl">${MC.ch === 'whatsapp' ? `${own ? `<button class="btn wa" onclick="msgSend('click')" data-tip="Opens your own WhatsApp on this PC with the text ready — you press send there. No dialer limit; logged.">Send from my WhatsApp</button>` : ''}${apiOff ? '' : `<button class="btn ${own ? '' : 'wa'}" id="mSend" onclick="msgSend()">Send via WATI${mode === 'simulate' ? ' (simulated)' : ''}</button>`}${own && ME.role === 'agent' ? `<button class="btn" onclick="waCall(${MC.leadId})">📞 WhatsApp call</button>` : ''}` : `<button class="btn info" id="mSend" onclick="msgSend()">Send SMS${mode === 'simulate' ? ' (simulated)' : ''}</button>`}</div>`}
   <div class="ctl" style="margin-top:14px;border-top:1px solid var(--bd);padding-top:10px"><span class="muted" style="font-size:12px">Allowed ${esc(MCFG.hours)} · ${MC.ch === 'sms' ? (MCFG.smsRoute === 'http' ? 'via DLT SMS provider' : 'via GSM gateway SIM') : 'via WhatsApp Business (WATI)'}</span><span class="sp"></span>${opt ? '' : `<button class="btn sm bad" onclick="msgOptout()">Customer said stop</button>`}<button class="btn sm" onclick="closeModal()">Close</button></div></div></div>`;
  const th = $('#mThread'); if (th) th.scrollTop = th.scrollHeight;
  if (!off && !opt) msgFields();
}
window.msgFields = () => {
  const t = MTPL.find(x => String(x.id) === String(MC.tpl)); const ta = $('#mText'); if (!ta) return;
  const L = MC.d.lead; const auto = { name: (L.name || '').split(/\s+/)[0], agent: ME.name, procedure: L.procedure || 'treatment', city: L.city || '' };
  const ask = t ? t.vars.filter(v => !['name', 'agent', 'procedure', 'city', 'callback'].includes(v)) : [];
  const ph = { clinic: 'e.g. Sarabha Nagar', date: 'e.g. Sat 7 Dec, 11:30 am', link: 'Google Maps / brochure link' };
  $('#mVars').innerHTML = ask.length ? `<div class="row">${ask.map(v => `<label class="f">${v[0].toUpperCase() + v.slice(1)}<input type="text" data-mv="${v}" placeholder="${ph[v] || ''}" value="${esc((MC.vars || {})[v] || '')}"></label>`).join('')}</div>` : '';
  const render = () => { const vals = Object.assign({}, auto); document.querySelectorAll('[data-mv]').forEach(i => { vals[i.dataset.mv] = i.value; (MC.vars = MC.vars || {})[i.dataset.mv] = i.value; }); ta.value = t.body.replace(/\{\{(\w+)\}\}/g, (_, k) => vals[k] || (k === 'callback' ? '(clinic number)' : `{{${k}}}`)); };
  if (t) { ta.readOnly = true; render(); document.querySelectorAll('[data-mv]').forEach(i => i.oninput = render); $('#mHint').textContent = t.channel === 'whatsapp' ? `Approved WATI template “${t.wati_template}” — text cannot be edited.` : `DLT template ${t.dlt_template_id || ''} — text cannot be edited.`; }
  else { ta.readOnly = false; if (ta.dataset.free !== '1') ta.value = ''; ta.dataset.free = '1'; const free = MC.ch === 'whatsapp' ? (MCFG.click || (MCFG.waFree && MC.d.session)) : MCFG.smsFree; $('#mHint').textContent = free ? (MC.ch === 'whatsapp' && MCFG.click ? 'Free text goes from your own WhatsApp. Through WATI it is allowed only within 24 h of the customer’s reply.' : 'Free text — keep it short and professional.') : MC.ch === 'whatsapp' ? 'Free text opens only after the customer replies on WhatsApp (24-hour window). Pick a template.' : 'SMS needs a DLT-approved template.'; }
};
window.msgSend = async via => {
  const vars = {}; document.querySelectorAll('[data-mv]').forEach(i => vars[i.dataset.mv] = i.value.trim());
  const b = { leadId: MC.leadId, channel: MC.ch, templateId: MC.tpl ? +MC.tpl : undefined, vars, text: MC.tpl ? undefined : $('#mText').value, via };
  const btn = $('#mSend'); if (btn) btn.disabled = true;
  try {
    const r = await api('/api/msg/send', { body: b });
    if (r.url) window.open(r.url, '_blank', 'noopener');
    toast(r.url ? 'Opened in WhatsApp — logged' : `${CHN[MC.ch]} sent${r.port ? ' from ' + mRoute({ provider: 'gsm', port: r.port }) : ''}`); MC.vars = {}; MC.tpl = ''; await msgDraw();
  } catch (e) { toast('⚠ ' + e.message); if (btn) btn.disabled = false; }
};
window.msgOptout = () => { if (!confirm(`Record that this customer does not want ${CHN[MC.ch]} messages?`)) return; act('/api/msg/optout', { leadId: MC.leadId, channel: MC.ch, reason: 'Told agent' }).then(() => { toast('Opt-out recorded'); msgDraw(); }); };

/* ---------- agent: my messages ---------- */
let MYMF = 'all';
VIEWS.mymsgs = async () => {
  await msgBoot();
  $('#main').innerHTML = `<p class="lead">Every SMS and WhatsApp you send is tracked here — delivered, read, replied. Customer replies land in your inbox; open a row to reply.</p><div class="kpis" id="mmK"></div>
   <div class="filters"><div class="sctabs" style="margin:0">${[['all', 'All (7 days)'], ['unread', 'Unread replies'], ['replies', 'All replies'], ['failed', 'Failed']].map(([k, n]) => `<button class="${MYMF === k ? 'on' : ''}" onclick="MYMF='${k}';rerender()">${n}</button>`).join('')}</div><span class="sp"></span><button class="btn sm" onclick="act('/api/msg/seen').then(rerender)">Mark all replies read</button></div><div class="card" id="mmT">Loading…</div>`;
  const r = await api('/api/msg/mine?filter=' + MYMF); const t = r.today || {};
  const k = (l, v, d, c) => `<div class="kpi"><div class="bar" style="background:${c || 'var(--bd2)'}"></div><div class="l">${l}</div><div class="v">${v}</div><div class="d">${d || ''}</div></div>`;
  $('#mmK').innerHTML = k('WhatsApp sent today', t.wa || 0, `limit ${r.caps.wa}`, '#25a35a') + k('SMS sent today', t.sms || 0, `limit ${r.caps.sms}`, 'var(--primary)') + k('Delivered', t.delivered || 0, '', 'var(--good)') + k('Read (WhatsApp)', t.read || 0, '', 'var(--info)') + k('Replies', t.replies || 0, `${t.unread || 0} unread`, t.unread ? 'var(--warn)' : '') + k('Failed', t.failed || 0, '', t.failed ? 'var(--crit)' : '');
  $('#mmT').innerHTML = `<h3>${r.rows.length} messages<span class="r">${csvBtn('mym')}</span></h3>` + table('mym', [
    { k: 'created_at', n: 'Time', l: 1, f: v => dts(v) }, { k: 'channel', n: 'Channel', l: 1, f: (v, m) => chPill(v, m.provider) }, { k: 'direction', n: 'Dir', l: 1, f: (v, m) => v === 'in' ? `<b>← In</b>${m.seen ? '' : ' <span class="pill warnp">new</span>'}` : 'Out →' },
    { k: 'lead_name', n: 'Customer', l: 1 }, { k: 'phone', n: 'Mobile', l: 1 }, { k: 'template', n: 'Template', l: 1, f: v => esc(v || '—') }, { k: 'body', n: 'Text', l: 1, f: v => esc((v || '').slice(0, 70)), tip: v => v },
    { k: 'status', n: 'Status', l: 1, f: (v, m) => mPill(v, m.error) }, { k: 'lead_id', n: '', f: v => v ? `<button class="btn sm" onclick="msgCompose(${v})">Open</button>` : '' }], r.rows);
};

/* ---------- supervisor / admin / QA: tracking ---------- */
let MT = { tab: 'overview', channel: '', status: '', userId: '' };
VIEWS.messages = async () => {
  await msgBoot();
  const tabs = [['overview', 'Today by agent'], ['log', 'Message log'], ['inbox', 'Customer replies'], ['templates', 'Templates'], ['sims', 'SIM SMS usage'], ['optouts', 'Opt-outs']];
  $('#main').innerHTML = `<div class="sctabs">${tabs.map(([k, n]) => `<button class="${MT.tab === k ? 'on' : ''}" onclick="MT.tab='${k}';rerender()">${n}</button>`).join('')}</div><div id="mtO">Loading…</div>`;
  const o = $('#mtO'); const agentName = { k: 'name', n: 'Agent', l: 1 };
  if (MT.tab === 'overview') {
    const r = await api('/api/reports/messages'); const T = r.total;
    const k = (l, v, d, c) => `<div class="kpi"><div class="bar" style="background:${c || 'var(--bd2)'}"></div><div class="l">${l}</div><div class="v">${v}</div><div class="d">${d || ''}</div></div>`;
    o.innerHTML = `<div class="kpis">${k('WhatsApp sent', T.wa || 0, `${T.wa_delivered || 0} delivered · ${T.wa_read || 0} read`, '#25a35a') + k('WhatsApp read rate', (T.wa_read_pct || 0) + '%', 'of delivered', 'var(--info)') + k('SMS sent', T.sms || 0, `${T.sms_delivered || 0} delivered`, 'var(--primary)') + k('SMS delivery', (T.sms_delivery_pct || 0) + '%', `${T.sms_failed || 0} failed`, T.sms_failed ? 'var(--warn)' : 'var(--good)') + k('Customer replies', T.replies || 0, `${T.leads || 0} customers messaged`, 'var(--warn)') + k('Appointments after a message', T.appointments_7d || 0, 'G5+ within 7 days', 'var(--good)') + k('Opt-outs', T.optouts || 0, 'today', T.optouts ? 'var(--crit)' : '')}</div>
      <div class="banner info" style="margin-bottom:12px">Modes — SMS: <b>${esc(MCFG.smsMode)}</b> (${MCFG.smsRoute === 'http' ? 'DLT provider' : 'GSM SIMs'}) · WhatsApp: <b>${esc(MCFG.waMode)}</b> (WATI)${MCFG.click ? ' + click-to-chat' : ''} · allowed ${esc(MCFG.hours)}</div>
      <div class="card">${msgAgentTable(r, agentName)}</div>`;
  } else if (MT.tab === 'log' || MT.tab === 'inbox') {
    if (MT.tab === 'inbox') MT.status = 'in'; else if (MT.status === 'in') MT.status = '';
    const qs = new URLSearchParams({ channel: MT.channel, status: MT.status, userId: MT.userId, from: MT.from || '', to: MT.to || '' }).toString();
    const rows = await api('/api/msg/log?' + qs);
    const ag = (USERS || []).filter(x => x.role === 'agent');
    o.innerHTML = `<div class="filters"><label class="f">Channel<select onchange="MT.channel=this.value;rerender()">${opt({ whatsapp: 'WhatsApp', sms: 'SMS' }, MT.channel, 'All')}</select></label>${MT.tab === 'log' ? `<label class="f">Status<select onchange="MT.status=this.value;rerender()">${opt({ sent: 'Sent', delivered: 'Delivered', read: 'Read', replied: 'Replied', failed: 'Failed', opened: 'Click-to-chat', in: 'Customer replies' }, MT.status, 'All')}</select></label>` : ''}<label class="f">Agent<select onchange="MT.userId=this.value;rerender()">${opt(Object.fromEntries(ag.map(a => [a.id, a.name])), MT.userId, 'All')}</select></label><span class="sp"></span><a class="btn" href="/api/msg/log?${qs}&format=csv">⬇ Download CSV</a></div>
     <div class="card"><h3>${rows.length} ${MT.tab === 'inbox' ? 'replies' : 'messages'} <span class="sub">today · latest first · max 500 on screen, full range in CSV</span></h3>${table('mlog', [
      { k: 'created_at', n: 'Time', l: 1, f: v => dts(v) }, { k: 'channel', n: 'Channel', l: 1, f: (v, m) => chPill(v, m.provider) }, { k: 'direction', n: 'Dir', l: 1, f: v => v === 'in' ? '<b>← In</b>' : 'Out →' }, { k: 'agent', n: 'Agent', l: 1 }, { k: 'team', n: 'Team', l: 1 },
      { k: 'lead_name', n: 'Customer', l: 1 }, { k: 'phone', n: 'Mobile', l: 1 }, { k: 'template', n: 'Template', l: 1, f: v => esc(v || '—') }, { k: 'body', n: 'Text', l: 1, f: v => esc((v || '').slice(0, 60)), tip: v => v },
      { k: 'provider', n: 'Route', l: 1, f: (v, m) => esc(mRoute(m)) }, { k: 'status', n: 'Status', l: 1, f: (v, m) => mPill(v, m.error) },
      { k: 'delivered_at', n: 'Delivered', l: 1, f: v => v ? clk(v) : '' }, { k: 'read_at', n: 'Read', l: 1, f: v => v ? clk(v) : '' }, { k: 'lead_id', n: '', f: v => v && ME.role !== 'qa' ? `<button class="btn sm" onclick="msgCompose(${v})">Open</button>` : '' }], rows)}</div>`;
  } else if (MT.tab === 'templates') {
    const rows = await api('/api/msg/templates' + (ME.role === 'admin' ? '?all=1' : ''));
    o.innerHTML = `<div class="filters"><p class="lead" style="margin:0">Agents can send only these approved texts. WhatsApp templates must be approved in WATI first (same name); SMS templates must be registered on DLT. Placeholders: <code>{{name}} {{agent}} {{procedure}} {{city}} {{clinic}} {{date}} {{link}} {{callback}}</code></p><span class="sp"></span>${ME.role === 'admin' ? '<button class="btn pri" onclick="tplEdit()">＋ New template</button>' : ''}</div>
     <div class="card">${table('tpl', [{ k: 'channel', n: 'Channel', l: 1, f: v => chPill(v) }, { k: 'name', n: 'Name', l: 1 }, { k: 'body', n: 'Text', l: 1, f: v => `<span style="white-space:normal">${esc(v)}</span>` }, { k: 'wati_template', n: 'WATI name / DLT id', l: 1, f: (v, t) => esc(v || t.dlt_template_id || '') }, { k: 'category', n: 'Type', l: 1 }, { k: 'active', n: 'Active', l: 1, f: v => v ? '<span class="pill ok">active</span>' : '<span class="pill">off</span>' }, { k: 'id', n: '', f: v => ME.role === 'admin' ? `<button class="btn sm" onclick="tplEdit(${v})">Edit</button>` : '' }], rows)}</div>`;
    window._tpls = rows;
  } else if (MT.tab === 'sims') {
    const [r, g] = await Promise.all([api('/api/msg/sims'), api('/api/gsm').catch(() => ({ ports: [], gateways: [] }))]);
    o.innerHTML = `<p class="lead">SMS limits per SIM are separate from call limits: ${r.dailyCap}/day and ${r.hourlyCap}/hour. A SIM on a call is never used for SMS. Sending is spread so the least-used SIM goes first.</p>${(g.gateways || []).map(gw => `<div class="card" style="margin-bottom:12px"><h3>${esc(gw.name)} <span class="sub">${esc(gw.ip)}</span></h3><div class="ports">${g.ports.filter(p => p.gateway === gw.id).map(p => { const c = r.counts[p.endpoint] || { day: 0, hour: 0 }; const full = c.day >= r.dailyCap; return `<div class="port" style="border-color:${!p.enabled || p.blocked ? 'var(--s-off)' : full ? 'var(--warn)' : c.day ? 'var(--primary)' : 'var(--good)'}" data-tip="${esc(p.sim_number || 'no SIM number')} · ${c.day} SMS today · ${c.hour} this hour"><b>${p.port}</b><small>${c.day}/${r.dailyCap}</small></div>`; }).join('')}</div></div>`).join('')}`;
  } else if (MT.tab === 'optouts') {
    const rows = await api('/api/msg/optouts');
    o.innerHTML = `<p class="lead">Customers who replied STOP (or told an agent) are never messaged again on that channel. Admin can remove an entry if the customer asks to receive messages again.</p><div class="card">${table('opo', [{ k: 'at', n: 'When', l: 1, f: v => dts(v) }, { k: 'phone', n: 'Mobile', l: 1 }, { k: 'channel', n: 'Channel', l: 1 }, { k: 'source', n: 'How', l: 1 }, { k: 'by_name', n: 'Recorded by', l: 1, f: v => esc(v || 'Customer reply') }], rows)}</div>`;
  }
};
function msgAgentTable(r, name) {
  const pc = v => (v || 0) + '%';
  return `<h3>By agent <span class="sub">delivery and read rates, replies, and appointments booked within 7 days of a message</span><span class="r">${csvBtn('mag')}</span></h3>` + table('mag', [name, { k: 'team', n: 'Team', l: 1 },
    { k: 'wa', n: 'WA sent' }, { k: 'wa_delivered', n: 'WA delivered' }, { k: 'wa_read', n: 'WA read' }, { k: 'wa_read_pct', n: 'Read %', f: pc }, { k: 'wa_failed', n: 'WA failed', flag: v => v ? 'warn' : null },
    { k: 'sms', n: 'SMS sent' }, { k: 'sms_delivered', n: 'SMS delivered' }, { k: 'sms_delivery_pct', n: 'Delivery %', f: pc }, { k: 'sms_failed', n: 'SMS failed', flag: v => v ? 'warn' : null },
    { k: 'click_chats', n: 'Own-WA chats' }, { k: 'wa_calls', n: 'WA calls' }, { k: 'wa_calls_connected', n: 'WA connected' }, { k: 'wa_call_talk', n: 'WA talk', f: v => mss(v) }, { k: 'replies', n: 'Replies' }, { k: 'reply_pct', n: 'Reply %', f: pc }, { k: 'unread', n: 'Unread', flag: v => v > 5 ? 'bad' : null }, { k: 'leads', n: 'Customers' }, { k: 'appointments_7d', n: 'Appts ≤7d', h: 'Leads messaged by this agent that reached G5 or above within 7 days' }],
    r.rows, Object.assign({ name: 'Total', team: '' }, r.total, { reply_pct: '', unread: '' }));
}
window.msgReport = (out, r, name) => {
  const pc = v => (v || 0) + '%';
  out.innerHTML = msgAgentTable(r, name) + `<div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(420px,1fr));margin-top:14px"><div><h3>By template<span class="r">${csvBtn('mtp')}</span></h3>${table('mtp', [{ k: 'channel', n: 'Channel', l: 1, f: v => chPill(v) }, { k: 'name', n: 'Template', l: 1 }, { k: 'sent', n: 'Sent' }, { k: 'delivered', n: 'Delivered' }, { k: 'read', n: 'Read' }, { k: 'replied', n: 'Replied' }, { k: 'delivery_pct', n: 'Delivery %', f: pc }, { k: 'reply_pct', n: 'Reply %', f: pc }], r.templates)}</div>
   <div><h3>By hour</h3>${table('mhr', [{ k: 'h', n: 'Hour', l: 1, f: v => pad(v) + ':00' }, { k: 'wa', n: 'WhatsApp' }, { k: 'sms', n: 'SMS' }, { k: 'replies', n: 'Replies' }], r.hourly)}
   <h3 style="margin-top:14px">SMS by SIM</h3>${table('msim', [{ k: 'port', n: 'SIM port', l: 1, f: v => esc(mRoute({ provider: 'gsm', port: v })) }, { k: 'sent', n: 'Sent' }, { k: 'delivered', n: 'Delivered' }, { k: 'failed', n: 'Failed', flag: v => v ? 'warn' : null }, { k: 'delivery_pct', n: 'Delivery %', f: pc }], r.sims)}</div></div>`;
};
window.tplEdit = id => {
  const t = (window._tpls || []).find(x => x.id === id) || { channel: 'whatsapp', category: 'service', active: 1 };
  modal(`<h2>${id ? 'Edit' : 'New'} template</h2><form id="tf"><div class="row"><label class="f">Channel<select name="channel">${opt({ whatsapp: 'WhatsApp (WATI)', sms: 'SMS (DLT)' }, t.channel)}</select></label><label class="f">Name agents see<input name="name" value="${esc(t.name || '')}" required></label><label class="f">Type<select name="category">${opt({ service: 'Service / transactional', promotional: 'Promotional' }, t.category)}</select></label><label class="f">Active<select name="active">${opt({ 1: 'Yes', 0: 'No' }, t.active)}</select></label></div>
   <div class="row"><label class="f">WATI template name<input name="wati_template" value="${esc(t.wati_template || '')}" placeholder="exactly as approved in WATI"></label><label class="f">DLT template id (SMS)<input name="dlt_template_id" value="${esc(t.dlt_template_id || '')}"></label></div>
   <label class="f" style="width:100%">Text — must match the approved template word for word<textarea name="body" rows="5" style="width:100%" required>${esc(t.body || '')}</textarea></label>
   <div class="ctl"><button class="btn pri">Save</button><button type="button" class="btn" onclick="closeModal()">Cancel</button></div></form>`, true);
  $('#tf').onsubmit = async e => { e.preventDefault(); const b = Object.fromEntries(new FormData(e.target)); if (id) b.id = id; try { await api('/api/msg/templates', { body: b }); MTPL = null; closeModal(); toast('Template saved'); rerender(); } catch (er) { toast('⚠ ' + er.message); } };
};

/* ---------- settings card (admin) ---------- */
const _settings = VIEWS.settings;
VIEWS.settings = async () => {
  await _settings(); const s = await api('/api/settings'); const form = $('#sf'); if (!form) return;
  const F = (k, n, t = 'text', ex = '') => `<label class="f">${n}<input type="${t}" name="${k}" value="${esc(s[k] ?? '')}" ${ex}></label>`;
  const SEL = (k, n, o) => `<label class="f">${n}<select name="${k}">${opt(o, s[k])}</select></label>`;
  const host = location.origin; const tok = s.msg_webhook_token || '';
  const card = document.createElement('div'); card.className = 'card'; card.style.marginBottom = '12px';
  card.innerHTML = `<h3>SMS & WhatsApp <span class="sub">agents send approved templates; every message is tracked</span></h3>
   <div class="row">${SEL('sms_mode', 'SMS mode', { off: 'Off', simulate: 'Simulate (no real SMS)', live: 'Live' })}${SEL('sms_route', 'SMS route', { gsm: 'GSM gateway SIMs', http: 'DLT SMS provider (HTTP API)' })}${SEL('gsm_sms_api', 'Gateway SMS API', { dinstar: 'Dinstar (HTTP JSON)', url: 'Other — URL pattern' })}${F('gsm_api_user', 'Gateway API user')}${F('gsm_api_pass', 'Gateway API password', 'password')}${F('sms_port_daily_cap', 'SMS per SIM per day', 'number')}${F('sms_port_hourly_cap', 'SMS per SIM per hour', 'number')}${SEL('sms_free_text', 'Allow free-text SMS', { 0: 'No — DLT templates only', 1: 'Yes' })}</div>
   <div class="row">${F('gsm_sms_url', 'Gateway URL pattern ({ip} {port} {port0} {to} {text} {id})', 'text', 'style="min-width:420px"')}${F('sms_http_url', 'DLT provider URL ({to} {text} {template_id} {sender} {id})', 'text', 'style="min-width:420px"')}${F('sms_sender_id', 'DLT sender id (header)')}</div>
   <div class="row">${SEL('wa_mode', 'WhatsApp mode', { off: 'Off', simulate: 'Simulate', live: 'Live via WATI' })}${F('wati_endpoint', 'WATI API endpoint', 'text', 'style="min-width:300px"')}${F('wati_token', 'WATI access token', 'password')}${SEL('wa_free_text', 'Free text inside 24-h reply window', { 1: 'Allowed', 0: 'Templates only' })}${SEL('wa_click_allowed', 'Agents use their own WhatsApp (chat + call)', { 1: 'Allowed', 0: 'Off' })}${SEL('wa_click_target', 'Open own WhatsApp in', { docked: 'WhatsApp Web docked beside the dialer (chat + calls)', web: 'WhatsApp Web in a browser tab', desktop: 'WhatsApp Desktop app' })}</div>
   <div class="row">${F('msg_hours', 'Sending hours (HH:MM-HH:MM)')}${F('msg_agent_daily_wa', 'WhatsApp per agent per day', 'number')}${F('msg_agent_daily_sms', 'SMS per agent per day', 'number')}${F('msg_lead_daily_max', 'Max messages per customer per day', 'number')}${F('msg_callback_number', 'Clinic call-back number for {{callback}}')}${SEL('sim_msgs', 'Simulated agents send messages', { 1: 'On', 0: 'Off' })}</div>
   <div class="muted" style="font-size:12px;line-height:1.7">Set these callback URLs so delivery reports and customer replies come back:<br>WATI webhook: <code>${esc(host)}/api/hooks/wati?token=${esc(tok)}</code><br>Gateway / DLT delivery reports and incoming SMS: <code>${esc(host)}/api/hooks/sms?token=${esc(tok)}</code></div>`;
  const btns = [...form.children].filter(x => x.classList.contains('ctl')).pop(); form.insertBefore(card, btns || null);
};

/* ---------- agent's own WhatsApp: calls and chats from the agent's WhatsApp Desktop, timed and logged by the dialer ---------- */
let WA_LAST = null;
// Docked WhatsApp Web: one named window on the right of the screen, reused for every chat and call.
// The agent logs in once with the QR code; WhatsApp keeps the session in this browser.
function waFeatures() { const W = screen.availWidth || 1440, H = screen.availHeight || 900; const w = Math.max(420, Math.round(W * 0.36)); return `popup=yes,width=${w},height=${H},left=${(screen.availLeft || 0) + W - w},top=${screen.availTop || 0}`; }
let WA_WIN = null;
function openWa(url) {
  if (!url) return; WA_LAST = url;
  if (url.startsWith('whatsapp:')) { const f = document.createElement('iframe'); f.style.display = 'none'; f.src = url; document.body.appendChild(f); setTimeout(() => f.remove(), 3000); return; }
  const docked = (CFG.waTarget || 'docked') === 'docked';
  WA_WIN = window.open(url, 'akd_wa', docked ? waFeatures() : undefined);
  if (!WA_WIN) toast('⚠ Allow pop-ups for the dialer so WhatsApp can open beside it'); else try { WA_WIN.focus(); } catch (e) {}
  waDockState();
}
window.waDock = () => openWa('https://web.whatsapp.com/');
function waDockState() { const b = $('#waDockBtn'); if (b) b.classList.toggle('on', !!(WA_WIN && !WA_WIN.closed)); }
setInterval(waDockState, 3000);
window.waReopen = () => openWa(WA_LAST);
window.waCall = async leadId => {
  if (SNAP && SNAP.me && !['IDLE', 'BREAK'].includes(SNAP.me.state)) return toast('Finish the current call first');
  try { const r = await api('/api/agent/wa-call', { body: { leadId } }); closeModal(); openWa(r.url); if (ROUTE !== 'panel') location.hash = 'panel'; toast('WhatsApp opened — press the call button there'); }
  catch (e) { toast('⚠ ' + e.message); }
};
// "Send from my WhatsApp" uses the same opener (desktop app or WhatsApp Web, per Settings)
const _msgSend = window.msgSend;
window.msgSend = async via => {
  if (via !== 'click') return _msgSend(via);
  const vars = {}; document.querySelectorAll('[data-mv]').forEach(i => vars[i.dataset.mv] = i.value.trim());
  try { const r = await api('/api/msg/send', { body: { leadId: MC.leadId, channel: 'whatsapp', templateId: MC.tpl ? +MC.tpl : undefined, vars, text: MC.tpl ? undefined : $('#mText').value, via } }); openWa(r.url); toast('Opened in your WhatsApp — logged'); MC.vars = {}; MC.tpl = ''; await msgDraw(); }
  catch (e) { toast('⚠ ' + e.message); }
};
