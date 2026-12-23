// Simulated telephony — lets the whole system run end to end with no phone lines (demo, training, load testing).
'use strict';
const { getSetting } = require('../db');
class SimulatorDriver {
  constructor() { this.name = 'simulator'; this.timers = new Map(); this.nextInbound = Date.now() + 5000; this.map = new Map(); }
  attach(engine) { this.e = engine; }
  status() { return { driver: 'simulator', connected: true, note: 'No real calls are placed. Switch to Asterisk in Settings for live telephony.' }; }
  t(id, ms, fn) { const k = id + ':' + (this.seq = (this.seq || 0) + 1); const h = setTimeout(() => { this.timers.delete(k); fn(); }, ms); this.timers.set(k, h); }
  originate({ callId, timeout, endpoint }) {
    const ans = +getSetting('sim_answer_rate') || 0.38, mach = +getSetting('sim_machine_rate') || 0.06;
    // simulate one weak SIM per gateway (no signal / barred) so the auto-block can be seen working
    if (endpoint && /-p(07|19)$/.test(endpoint) && Math.random() < 0.6) { this.t(callId, 1500, () => this.e.onFailed(callId, 'congestion')); return; }
    this.t(callId, 800 + Math.random() * 1500, () => this.e.onRinging(callId));
    const r = Math.random();
    if (r < ans) { const ms = 4000 + Math.random() * 14000; this.t(callId, ms, () => this.e.onAnswered(callId, { machine: false })); }
    else if (r < ans + mach) this.t(callId, 6000 + Math.random() * 8000, () => this.e.onAnswered(callId, { machine: true }));
    else if (r < ans + mach + 0.14) this.t(callId, 3000 + Math.random() * 5000, () => this.e.onFailed(callId, 'busy'));
    else if (r < ans + mach + 0.2) this.t(callId, 1500 + Math.random() * 2000, () => this.e.onFailed(callId, 'invalid'));
    else this.t(callId, (timeout || 28) * 1000, () => this.e.onFailed(callId, 'no_answer'));
  }
  bridge(callId, agent, opts = {}) {
    // a real customer may hang up first; bots end their own calls, humans get a generous window
    if (!agent.bot) this.t(callId, (240 + Math.random() * 900) * 1000, () => this.e.onRemoteHangup(callId));
    else if (Math.random() < 0.08) this.t(callId, (20 + Math.random() * 60) * 1000, () => this.e.onRemoteHangup(callId));
  }
  hangup(callId) { for (const [k, h] of this.timers) if (k.startsWith(callId + ':')) { clearTimeout(h); this.timers.delete(k); } }
  hold() {}
  monitor(callId, supervisor, mode) { return { ok: true, simulated: true, mode }; }
  // IVR: the simulated caller presses a menu key after 3–8 s (1 in 6 presses nothing and goes to the menu's own queue)
  ivr(callId, o) { const d = o.digits || []; this.t(callId, (3 + Math.random() * 5) * 1000, () => this.e.onIvr(callId, d.length && Math.random() > 0.17 ? d[Math.floor(Math.random() * d.length)] : null)); }
  // GSM gateway registration: every port online, except gateways/ports listed in Settings → sim_gsm_offline (test hook)
  async endpointStates() {
    const off = String(require('../db').getSetting('sim_gsm_offline') || '').split(',').map(s => s.trim()).filter(Boolean);
    const out = {}; for (const r of require('../db').db.prepare('SELECT endpoint, gateway FROM gsm_ports').all()) out[r.endpoint] = off.includes(r.endpoint) || off.includes('gw' + r.gateway) ? 'offline' : 'online';
    return out;
  }
  mapInbound(simId, engineId) { this.map.set(simId, engineId); }
  tick() {
    const rate = +getSetting('sim_inbound_per_min') || 0;
    if (!rate || Date.now() < this.nextInbound) return;
    this.nextInbound = Date.now() + (-Math.log(1 - Math.random()) * 60000 / rate);
    const simId = 'S' + Math.random().toString(36).slice(2, 8);
    const phone = '9' + String(Math.floor(100000000 + Math.random() * 899999999));
    let did = '';
    const dids = String(getSetting('sim_inbound_dids') || '').split(',').map(x => x.trim()).filter(Boolean);   // test hook: simulated callers dial these numbers
    if (dids.length && Math.random() < 0.6) did = dids[Math.floor(Math.random() * dids.length)]; else
    try { const { busy } = require('../gsm'); const free = require('../db').db.prepare('SELECT endpoint FROM gsm_ports WHERE enabled=1 AND blocked=0').all().map(r => r.endpoint).filter(e => !busy.has(e)); if (free.length && Math.random() < 0.5) did = free[Math.floor(Math.random() * free.length)]; } catch (e) {}
    const id = this.e.onInbound({ callId: simId, phone, did });
    const patience = (20 + Math.random() * 100) * 1000;   // caller hangs up if still waiting in queue
    this.t(id, patience, () => { const c = this.e.calls.get(id); if (c && ['queued', 'agent_ring'].includes(c.state)) this.e.onRemoteHangup(id); });
  }
}
module.exports = { SimulatorDriver };
