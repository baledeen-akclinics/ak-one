// Asterisk ARI telephony driver — places real calls through your SIP trunk.
// Status: BETA. It must be commissioned by a telecom engineer on your Asterisk 20/22 server
// (see install/asterisk/README.md). Until then keep the Simulator driver selected in Settings.
'use strict';
const { getSetting, db } = require('../db');

const CAUSE = { 17: 'busy', 18: 'no_answer', 19: 'no_answer', 21: 'no_answer', 1: 'invalid', 3: 'invalid', 28: 'invalid', 34: 'congestion', 38: 'congestion', 127: 'congestion' };

class AsteriskDriver {
  constructor() { this.name = 'asterisk'; this.ch = new Map(); this.byChan = new Map(); this.connected = false; this.lastError = ''; }
  attach(engine) { this.e = engine; this.connect(); }
  cfg() { return { url: getSetting('ari_url').replace(/\/$/, ''), user: getSetting('ari_user'), pass: getSetting('ari_pass'), app: getSetting('ari_app') || 'akdialer', trunk: getSetting('sip_trunk'), prefix: getSetting('agent_endpoint_prefix') || 'PJSIP/' }; }
  status() { return { driver: 'asterisk', connected: this.connected, error: this.lastError, url: this.cfg().url }; }
  async api(method, path, body) {
    const c = this.cfg();
    const r = await fetch(c.url + '/ari' + path, { method, headers: { Authorization: 'Basic ' + Buffer.from(c.user + ':' + c.pass).toString('base64'), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok && r.status !== 404) { const t = await r.text(); throw new Error(`ARI ${method} ${path} → ${r.status} ${t}`); }
    return r.status === 204 ? null : r.json().catch(() => null);
  }
  connect() {
    const c = this.cfg();
    const wsUrl = c.url.replace(/^http/, 'ws') + `/ari/events?app=${encodeURIComponent(c.app)}&api_key=${encodeURIComponent(c.user + ':' + c.pass)}`;
    try { this.ws = new WebSocket(wsUrl); } catch (e) { this.lastError = e.message; return setTimeout(() => this.connect(), 5000); }
    this.ws.onopen = () => { this.connected = true; this.lastError = ''; console.log('[ari] connected'); };
    this.ws.onclose = () => { this.connected = false; setTimeout(() => this.connect(), 3000); };
    this.ws.onerror = (e) => { this.lastError = 'Cannot reach ARI at ' + c.url; };
    this.ws.onmessage = (m) => { try { this.onEvent(JSON.parse(m.data)); } catch (e) { console.error('[ari] event error', e.message); } };
  }
  rec(callId) { let r = this.ch.get(callId); if (!r) { r = { callId }; this.ch.set(callId, r); } return r; }
  async onEvent(ev) {
    const chan = ev.channel || {}; const args = ev.args || [];
    switch (ev.type) {
      case 'ChannelStateChange':
        if (chan.state === 'Ringing' && this.byChan.get(chan.id)) this.e.onRinging(this.byChan.get(chan.id));
        break;
      case 'StasisStart': {
        const kind = args[0];
        if (kind === 'out') {               // customer answered (after AMD in dialplan)
          const callId = args[1], amd = (args[2] || 'HUMAN').toUpperCase(); const r = this.rec(callId); r.cust = chan.id; this.byChan.set(chan.id, callId);
          this.e.onAnswered(callId, { machine: amd === 'MACHINE' });
          if (amd !== 'MACHINE') this.api('POST', `/channels/${chan.id}/moh`).catch(() => {});
        } else if (kind === 'in') {         // inbound from DID
          await this.api('POST', `/channels/${chan.id}/answer`);
          await this.api('POST', `/channels/${chan.id}/play?media=sound:akd-recording-notice`).catch(() => {});
          this.api('POST', `/channels/${chan.id}/moh`).catch(() => {});
          const id = this.e.onInbound({ callId: chan.id, phone: args[1] || (chan.caller || {}).number, did: args[2] || '' });
          const r = this.rec(id); r.cust = chan.id; this.byChan.set(chan.id, id);
        } else if (kind === 'agent') {      // agent's softphone answered
          const r = this.rec(args[1]); r.agentChan = chan.id; this.byChan.set(chan.id, args[1] + '#agent');
          if (r.bridge) await this.api('POST', `/bridges/${r.bridge}/addChannel?channel=${chan.id}`);
        } else if (kind === 'sup') {        // supervisor phone for listen / whisper / barge
          const r = this.rec(args[1]); const mode = args[2];
          if (mode === 'barge') await this.api('POST', `/bridges/${r.bridge}/addChannel?channel=${chan.id}`);
          else if (r.snoop) { const b = await this.api('POST', '/bridges?type=mixing'); r.supBridge = b.id; await this.api('POST', `/bridges/${b.id}/addChannel?channel=${r.snoop},${chan.id}`); }
          r.supChan = chan.id;
        } else if (kind === 'snoop') { const r = this.rec(args[1]); r.snoop = chan.id; }
        break;
      }
      case 'ChannelDtmfReceived': {      // a key pressed in the IVR menu
        const id = this.byChan.get(chan.id); const r = id ? this.ch.get(id) : null;
        if (r && r.ivr && !r.ivr.done && r.ivr.digits.includes(String(ev.digit))) this.ivrDone(id, String(ev.digit));
        break;
      }
      case 'PlaybackFinished': {          // menu finished playing: now wait a few seconds for the key
        const pb = ev.playback || {}; for (const [id, r] of this.ch) if (r.ivr && !r.ivr.done && r.ivr.pb === pb.id) { clearTimeout(r.ivr.t); r.ivr.t = setTimeout(() => this.ivrDone(id, null), r.ivr.timeout * 1000); }
        break;
      }
      case 'ChannelDestroyed': {
        const id = this.byChan.get(chan.id); if (!id) break; this.byChan.delete(chan.id);
        if (id.endsWith('#agent')) break;
        const c = this.e.calls.get(id);
        if (!c) break;
        if (!c.answer) this.e.onFailed(id, CAUSE[ev.cause] || 'no_answer');
        else this.e.onRemoteHangup(id);
        this.cleanup(id);
        break;
      }
    }
  }
  // IVR menu on an inbound call: stop the hold music, play the greeting, report the key pressed (or none) to the engine
  ivr(callId, o) {
    setImmediate(async () => {
      const r = this.rec(callId); if (!r.cust) return this.e.onIvr(callId, null);
      r.ivr = { digits: o.digits.map(String), timeout: Math.max(2, +o.timeout || 6), done: false, pb: 'ivr-' + callId };
      const media = String(o.greeting || 'akd-ivr-welcome').startsWith('/') ? 'sound:' + o.greeting : 'sound:' + o.greeting;
      await this.api('DELETE', `/channels/${r.cust}/moh`).catch(() => {});
      try { await this.api('POST', `/channels/${r.cust}/play/${r.ivr.pb}?media=${encodeURIComponent(media)}`); r.ivr.t = setTimeout(() => this.ivrDone(callId, null), 40000); }
      catch (e) { this.lastError = 'IVR greeting could not be played: ' + e.message; this.ivrDone(callId, null); }
    });
  }
  ivrDone(callId, digit) {
    const r = this.ch.get(callId); if (!r || !r.ivr || r.ivr.done) return; r.ivr.done = true; clearTimeout(r.ivr.t);
    this.api('DELETE', `/playbacks/${r.ivr.pb}`).catch(() => {});
    if (r.cust) this.api('POST', `/channels/${r.cust}/moh`).catch(() => {});
    this.e.onIvr(callId, digit);
  }
  // registration state of every SIP endpoint (GSM gateway ports register as gsm1-p01 …): online / offline / unknown
  async endpointStates() {
    const list = await this.api('GET', '/endpoints/PJSIP'); const out = {};
    for (const e of list || []) out[e.resource] = e.state || 'unknown';
    return out;
  }
  async originate({ callId, phone, callerId, timeout, amd, endpoint, intl }) {
    const c = this.cfg(); const digits = String(phone).replace(/\D/g, '');
    const num = intl ? (getSetting('intl_dial_prefix') ?? '00') + digits : digits.slice(-10);   // international: 00 + country code + number
    // GSM gateway port: each SIM is its own PJSIP endpoint registered by the gateway
    const target = endpoint ? `PJSIP/${intl ? '' : (getSetting('gsm_dial_prefix') || '')}${num}@${endpoint}` : `PJSIP/${getSetting('dial_prefix') ?? ''}${num}@${c.trunk}`;
    this.byChan.set(callId, callId); this.rec(callId).cust = callId;
    try {
      await this.api('POST', `/channels?channelId=${callId}&endpoint=${encodeURIComponent(target)}&timeout=${timeout || 28}` +
        (callerId ? `&callerId=${encodeURIComponent(callerId)}` : '') +
        (amd ? `&context=akdialer-out&extension=s&priority=1` : `&app=${c.app}&appArgs=${encodeURIComponent('out,' + callId + ',HUMAN')}`),
        { variables: { AKD_CALL: callId } });
    } catch (e) { this.lastError = e.message; setTimeout(() => this.e.onFailed(callId, 'congestion'), 10); }
  }
  async bridge(callId, agent, opts = {}) {
    const c = this.cfg(); const r = this.rec(callId);
    try {
      if (!r.bridge) { const b = await this.api('POST', '/bridges?type=mixing'); r.bridge = b.id; await this.api('POST', `/bridges/${b.id}/addChannel?channel=${r.cust}`); }
      if (r.cust) this.api('DELETE', `/channels/${r.cust}/moh`).catch(() => {});
      if (r.agentChan) { await this.api('DELETE', `/channels/${r.agentChan}`).catch(() => {}); r.agentChan = null; } // transfer: drop previous agent leg
      await this.api('POST', `/channels?endpoint=${encodeURIComponent(c.prefix + agent.extension)}&app=${c.app}&appArgs=${encodeURIComponent('agent,' + callId)}&timeout=15`,
        { variables: { 'PJSIP_HEADER(add,Call-Info)': '<sip:dialer>;answer-after=0', 'PJSIP_HEADER(add,Alert-Info)': 'auto-answer' } });
      // record once per call: a transfer keeps the same recording running, so the first part is never overwritten
      if (opts.record !== false && getSetting('recording_enabled') !== '0' && !r.recording) {
        r.recording = true;
        try { await this.api('POST', `/bridges/${r.bridge}/record?name=${callId}&format=wav&ifExists=append&beep=false`); db.prepare('UPDATE calls SET recording=? WHERE id=?').run(callId + '.wav', callId); }
        catch (e) { r.recording = false; this.lastError = 'Recording failed: ' + e.message; console.error('[ari] recording failed for', callId, '-', e.message); db.prepare('UPDATE calls SET recording=? WHERE id=?').run('failed', callId); if (this.e) this.e.alert('rec-fail:' + Math.floor(Date.now() / 600000), { id: 0, name: 'Server' }, 'warn', 'A call could not be recorded — see the Troubleshooting Guide, Recordings'); }
      } else if (opts.record === false) db.prepare("UPDATE calls SET recording=COALESCE(recording,'off') WHERE id=?").run(callId);
    } catch (e) { this.lastError = e.message; }
  }
  async hangup(callId, reason) {
    const r = this.ch.get(callId); if (!r) return;
    try {
      if (reason === 'abandon' && r.cust) { await this.api('POST', `/channels/${r.cust}/play?media=sound:akd-sorry-all-agents-busy`).catch(() => {}); setTimeout(() => this.api('DELETE', `/channels/${r.cust}`).catch(() => {}), 6000); }
      else if (r.cust) await this.api('DELETE', `/channels/${r.cust}?reason=normal`);
      if (r.agentChan) await this.api('DELETE', `/channels/${r.agentChan}`).catch(() => {});
    } catch (e) {}
    this.cleanup(callId);
  }
  async hold(callId, on) { const r = this.ch.get(callId); if (!r || !r.cust) return; await this.api(on ? 'POST' : 'DELETE', `/channels/${r.cust}/moh`).catch(() => {}); }
  async monitor(callId, supervisor, mode) {
    const c = this.cfg(); const r = this.ch.get(callId); if (!r) throw new Error('Call not found');
    if (mode !== 'barge') {
      const target = mode === 'whisper' ? r.agentChan : r.cust;
      await this.api('POST', `/channels/${target}/snoop?app=${c.app}&appArgs=${encodeURIComponent('snoop,' + callId)}&spy=both&whisper=${mode === 'whisper' ? 'out' : 'none'}`);
    }
    await this.api('POST', `/channels?endpoint=${encodeURIComponent(c.prefix + supervisor.extension)}&app=${c.app}&appArgs=${encodeURIComponent('sup,' + callId + ',' + mode)}&timeout=20`);
    return { ok: true, mode, note: 'Your phone (ext ' + supervisor.extension + ') will ring — answer to join.' };
  }
  cleanup(callId) { const r = this.ch.get(callId); if (!r) return; if (r.bridge) this.api('DELETE', `/bridges/${r.bridge}`).catch(() => {}); if (r.supBridge) this.api('DELETE', `/bridges/${r.supBridge}`).catch(() => {}); this.ch.delete(callId); }
}
module.exports = { AsteriskDriver };
