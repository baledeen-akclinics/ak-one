// New-CRM (intelli_akcrm_laravel) connector: writes every call outcome back, imports follow-up lists.
// Modes (Settings → CRM): off | dry_run (statements logged, nothing written) | live (executed in one transaction).
'use strict';
const { db, getSetting } = require('./db');
const { localDateTime } = require('./engine');

let pool = null, poolKey = '';
async function getPool() {
  let mysql; try { mysql = require('mysql2/promise'); } catch (e) { throw new Error('mysql2 module missing — run "npm install" in the app folder'); }
  const key = ['crm_host', 'crm_port', 'crm_user', 'crm_pass', 'crm_db'].map(getSetting).join('|');
  if (!pool || key !== poolKey) { if (pool) pool.end().catch(() => {}); pool = mysql.createPool({ host: getSetting('crm_host'), port: +getSetting('crm_port') || 3306, user: getSetting('crm_user'), password: getSetting('crm_pass'), database: getSetting('crm_db'), connectionLimit: 4, timezone: '+05:30' }); poolKey = key; }
  return pool;
}
const lit = v => v == null || v === '' ? 'NULL' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
const show = (sql, p) => { let i = 0; return sql.replace(/\?/g, () => lit(p[i++])); };
const tdur = s => { s = Math.max(0, Math.round(s || 0)); return [Math.floor(s / 3600), Math.floor(s % 3600 / 60), s % 60].map(n => String(n).padStart(2, '0')).join(':'); };

function statements({ call, lead, res, crmUserId }) {
  const out = []; const ex = res || {};
  const connected = !!call.connect;
  const callDate = localDateTime(call.connect || call.start);
  const dur = tdur((call.talk_sec != null ? call.talk_sec : 0) + (call.hold_sec || 0));
  out.push({ sql: `INSERT INTO lead_call_logs (lead_id, called_by, call_date, call_duration, call_status, lead_status_id, procedure_category_id, potentials, cost_given_to_lead, tentative_procedure_date, expected_patient_budget, is_kd_consult, followup_date, description, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,NOW(),NOW())`,
    params: [lead.crm_lead_id, crmUserId || null, callDate, dur, connected ? 'connected' : 'not_connected', ex.statusId || null, ex.pc || null, ex.pot || null, ex.cost || null, ex.tpd || null, ex.budget || null, ex.kd || null, ex.followup || null, ex.comment || null] });
  const sets = ['followup_date = ?'], p = [ex.followup || null];
  if (ex.statusId) { sets.push('lead_status_id = ?'); p.push(ex.statusId); }
  if (ex.pc) { sets.push('procedure_category_id = ?'); p.push(ex.pc); }
  if (ex.pot) { sets.push('potentials = ?'); p.push(ex.pot); }
  if (ex.cost) { sets.push('cost_given_to_lead = ?'); p.push(ex.cost); }
  if (ex.kd) { sets.push('is_kd_consult = ?'); p.push(ex.kd); }
  if (crmUserId) { sets.push('updated_by = ?'); p.push(crmUserId); }
  sets.push('updated_at = NOW()'); p.push(lead.crm_lead_id);
  out.push({ sql: `UPDATE leads SET ${sets.join(', ')} WHERE id = ?`, params: p });
  if (ex.statusId && lead.grade && +ex.statusId !== +lead.grade)
    out.push({ sql: `INSERT INTO lead_status_logs (lead_id, old_status_id, new_status_id, changed_by, source, created_at, updated_at) VALUES (?,?,?,?,'dialer',NOW(),NOW())`, params: [lead.crm_lead_id, lead.grade, ex.statusId, crmUserId || 0] });
  return out;
}
async function run(callId, stmts) {
  const mode = getSetting('crm_mode');
  const text = stmts.map(s => show(s.sql, s.params) + ';').join('\n');
  if (mode === 'off') return;
  if (mode !== 'live') { db.prepare('INSERT INTO crm_log(call_id,ts,mode,statements,status) VALUES(?,?,?,?,?)').run(callId, Date.now(), 'dry_run', text, 'logged'); db.prepare('UPDATE calls SET crm_state=? WHERE id=?').run('dry_run', callId); return; }
  let conn;
  try {
    conn = await (await getPool()).getConnection(); await conn.beginTransaction();
    for (const s of stmts) await conn.query(s.sql, s.params);
    await conn.commit();
    db.prepare('INSERT INTO crm_log(call_id,ts,mode,statements,status) VALUES(?,?,?,?,?)').run(callId, Date.now(), 'live', text, 'written');
    db.prepare('UPDATE calls SET crm_state=? WHERE id=?').run('written', callId);
  } catch (e) {
    if (conn) await conn.rollback().catch(() => {});
    db.prepare('INSERT INTO crm_log(call_id,ts,mode,statements,status,error) VALUES(?,?,?,?,?,?)').run(callId, Date.now(), 'live', text, 'failed', e.message);
    db.prepare('UPDATE calls SET crm_state=? WHERE id=?').run('failed', callId);
  } finally { if (conn) conn.release(); }
}
function crmUserFor(userId) { const u = userId ? db.prepare('SELECT crm_user_id FROM users WHERE id=?').get(userId) : null; return u ? u.crm_user_id : null; }
function campaignSyncs(campaignId) { const c = campaignId ? db.prepare('SELECT crm_sync FROM campaigns WHERE id=?').get(campaignId) : null; return !c || c.crm_sync; }

function attach(engine) {
  engine.on('disposed', ({ call, res, agent }) => {
    const row = db.prepare('SELECT * FROM calls WHERE id=?').get(call.id); const lead = call.lead ? db.prepare('SELECT * FROM leads WHERE id=?').get(call.lead.id) : null;
    if (!res) { db.prepare('UPDATE calls SET crm_state=? WHERE id=?').run('missing', call.id); return; }
    if (!lead || !lead.crm_lead_id || !campaignSyncs(call.campaignId)) { db.prepare('UPDATE calls SET crm_state=? WHERE id=?').run('local', call.id); return; }
    lead.grade = call.lead.grade; // grade before this call
    run(call.id, statements({ call: row, lead, res, crmUserId: crmUserFor(agent.id) }));
  });
  engine.on('autolog', ({ call, result }) => {
    const lead = call.lead ? db.prepare('SELECT * FROM leads WHERE id=?').get(call.lead.id) : null;
    if (!lead || !lead.crm_lead_id || !campaignSyncs(call.campaignId)) return;
    const next = localDateTime(Date.now() + 2 * 3600000);
    const row = db.prepare('SELECT * FROM calls WHERE id=?').get(call.id) || { start: call.start };
    run(call.id, statements({ call: row, lead, res: { comment: `Not connected – ${result} (auto-logged by dialer)`, followup: lead.followup_at && lead.followup_at > next ? lead.followup_at : next }, crmUserId: crmUserFor(call.reservedFor || lead.assigned_user_id) }));
  });
}
// Pull a day's follow-up list from New-CRM into a campaign, assigning each lead to the agent mapped to its CRM owner.
async function importFollowups({ campaignId, date, statuses }) {
  const p = await getPool();
  const st = (statuses && statuses.length ? statuses : [3, 4, 5, 6, 7, 8, 9, 21]).map(Number).filter(Boolean);
  const [rows] = await p.query(`SELECT l.id, l.name, l.mobile, l.city, l.lead_status_id, l.lead_owner_id, l.followup_date, pc.name AS proc, ls.source AS src
    FROM leads l LEFT JOIN procedure_categories pc ON pc.id=l.procedure_category_id LEFT JOIN lead_sources ls ON ls.id=l.lead_source_id
    WHERE l.deleted_at IS NULL AND l.followup_date >= ? AND l.followup_date < DATE_ADD(?, INTERVAL 1 DAY) AND l.lead_status_id IN (${st.map(() => '?').join(',')})`, [date, date, ...st]);
  const owners = Object.fromEntries(db.prepare("SELECT id, crm_user_id FROM users WHERE crm_user_id IS NOT NULL AND role='agent'").all().map(u => [u.crm_user_id, u.id]));
  const ins = db.prepare("INSERT INTO leads(campaign_id,crm_lead_id,name,phone,city,procedure,source,grade,assigned_user_id,status,followup_at,priority,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)");
  const exists = db.prepare("SELECT id FROM leads WHERE campaign_id=? AND crm_lead_id=? AND status IN ('new','retry','callback')");
  let added = 0, skipped = 0;
  db.exec('BEGIN');
  for (const r of rows) {
    const phone = String(r.mobile || '').replace(/\D/g, '').slice(-10); if (phone.length !== 10 || exists.get(campaignId, r.id)) { skipped++; continue; }
    ins.run(campaignId, r.id, r.name, phone, r.city, r.proc, r.src, r.lead_status_id, owners[r.lead_owner_id] || null, 'new', r.followup_date ? localDateTime(new Date(r.followup_date).getTime()) : null, r.lead_status_id >= 8 ? 1 : 3, Date.now()); added++;
  }
  db.exec('COMMIT');
  return { found: rows.length, added, skipped };
}
// ---- Billing CRM (Old-CRM, intellig_emr_db) — optional, READ-ONLY: revenue for the conversion report ----
let bpool = null, bkey = '';
async function billPool() {
  if (!getSetting('bill_host')) return null;
  const mysql = require('mysql2/promise'); const key = ['bill_host', 'bill_port', 'bill_user', 'bill_pass', 'bill_db'].map(getSetting).join('|');
  if (!bpool || key !== bkey) { if (bpool) bpool.end().catch(() => {}); bpool = mysql.createPool({ host: getSetting('bill_host'), port: +getSetting('bill_port') || 3306, user: getSetting('bill_user'), password: getSetting('bill_pass'), database: getSetting('bill_db') || 'intellig_emr_db', connectionLimit: 2, timezone: '+05:30' }); bkey = key; }
  return bpool;
}
const chunks = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };
// Campaign conversion: leads connected → appointments → walk-ins (New-CRM appointments attended) → revenue (Old-CRM bills).
// Each patient counts once, for the campaign of their LAST connected call in the period. Walk-ins and bills up to 30 days after the period count.
let _conv = { k: '', t: 0, v: null };
async function conversion({ from, to }) {
  const k = from + '-' + to; if (_conv.k === k && Date.now() - _conv.t < 10 * 60000) return _conv.v;
  if (!getSetting('crm_host')) throw new Error('Connect New-CRM first (Settings → CRM) — walk-ins come from New-CRM appointments');
  const calls = db.prepare(`SELECT c.phone, c.campaign_id, c.start, c.status_id FROM calls c WHERE c.start>=? AND c.start<? AND c.result='connected' ORDER BY c.start`).all(from, to);
  const last = {}; for (const c of calls) last[String(c.phone).slice(-10)] = c;   // latest connected call per patient
  const camps = Object.fromEntries(db.prepare('SELECT id, name FROM campaigns').all().map(c => [c.id, c.name]));
  const dialled = Object.fromEntries(db.prepare(`SELECT campaign_id, COUNT(DISTINCT lead_id) n FROM calls WHERE start>=? AND start<? GROUP BY campaign_id`).all(from, to).map(r => [r.campaign_id, r.n]));
  const phones = Object.keys(last).filter(p => /^\d{10}$/.test(p));
  const d0 = localDateTime(from).slice(0, 10), d1 = localDateTime(to + 30 * 86400000).slice(0, 10);
  const walk = new Set(), appt = new Set(), rev = {};
  const p = await getPool();
  for (const ch of chunks(phones, 400)) {
    const [rows] = await p.query(`SELECT RIGHT(mobile_number,10) ph, MAX(appointment_status=2) att FROM appointments WHERE appointment_date>=? AND appointment_date<? AND RIGHT(mobile_number,10) IN (${ch.map(() => '?').join(',')}) GROUP BY ph`, [d0, d1, ...ch]);
    for (const r of rows) { appt.add(r.ph); if (+r.att) walk.add(r.ph); }
  }
  const bp = await billPool(); let revenueSource = bp ? 'Old-CRM bills (total paid)' : 'not connected';
  if (bp) for (const ch of chunks(phones, 400)) {
    const [rows] = await bp.query(`SELECT RIGHT(cp.mobile,10) ph, SUM(pb.total_paid) paid FROM procedureBill pb JOIN clinic_patient cp ON cp.id=pb.patient_id
      WHERE (pb.cancelled IS NULL OR pb.cancelled=0) AND pb.is_dump=0 AND pb.patient_id<>0 AND pb.date>=? AND pb.date<? AND RIGHT(cp.mobile,10) IN (${ch.map(() => '?').join(',')}) GROUP BY ph`, [d0, d1, ...ch]);
    for (const r of rows) rev[r.ph] = +r.paid || 0;
  }
  const by = {};
  for (const ph of phones) { const c = last[ph]; const o = by[c.campaign_id] || (by[c.campaign_id] = { campaign: camps[c.campaign_id] || '(manual / no campaign)', leads_dialled: dialled[c.campaign_id] || 0, patients_connected: 0, appointments: 0, walk_ins: 0, paying_patients: 0, revenue: 0 });
    o.patients_connected++; if (appt.has(ph)) o.appointments++; if (walk.has(ph)) o.walk_ins++; if (rev[ph] > 0) { o.paying_patients++; o.revenue += rev[ph]; } }
  const rows = Object.values(by).map(o => Object.assign(o, { walkin_pct: o.patients_connected ? Math.round(1000 * o.walk_ins / o.patients_connected) / 10 : 0, revenue: Math.round(o.revenue), revenue_per_walkin: o.walk_ins ? Math.round(o.revenue / o.walk_ins) : 0 })).sort((a, b) => b.revenue - a.revenue || b.walk_ins - a.walk_ins);
  const v = { from, to, rows, revenueSource, note: 'Walk-ins = New-CRM appointments marked attended; revenue = Old-CRM procedure bills paid, up to 30 days after the period. Each patient counted once, for the campaign of their last connected call.' };
  _conv = { k, t: Date.now(), v }; return v;
}
async function test() { const p = await getPool(); const [r] = await p.query('SELECT COUNT(*) n FROM leads'); return { ok: true, leads: r[0].n }; }
async function testBilling() { const p = await billPool(); if (!p) throw new Error('Enter the Old-CRM server first'); const [r] = await p.query('SELECT COUNT(*) n FROM procedureBill'); return { ok: true, bills: r[0].n }; }
module.exports = { testBilling, attach, importFollowups, test, statements, conversion };
