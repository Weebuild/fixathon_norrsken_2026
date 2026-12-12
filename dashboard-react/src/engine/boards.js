// Atech-kort via Web Serial (ett eller två kort på samma rörsystem). Samma protokoll som dashboard/index.html,
// se docs/integrationsguide.md: Atech-standardevents och lackdetektor-firmwarens egna rader (tube_sound m.fl.).
import { sensorById, gauss, fmtNum } from './model.js';
import { ui, logNote, resetSensor, emit } from './engine.js';

const LIVE_IDS = { A: { campus: 'S2', building: 'B2' }, B: { campus: 'S3', building: 'B3' } };
const LIVE_TYPES = new Set(['tube_sound', 'tap_detected', 'tap_ended', 'calibration', 'settings', 'button', 'peer_alert']);
const LED = { good: { r: 0, g: 60, b: 0 }, warning: { r: 120, g: 80, b: 0 }, serious: { r: 170, g: 50, b: 0 }, critical: { r: 255, g: 0, b: 0 } };
// Klämventilen (cad/): kammen ska vridas ett halvt varv. Kalibrera med `atech send valve_speed 150` + `atech send valve_stop`.
const VALVE_SPEED = 150, VALVE_MS = 1200;

function makeBoard(name, color) {
  return {
    name, color, port: null, writer: null, connected: false, fake: false,
    queue: [], busy: null, inst: { neopixel: 'neopixel', dc_motor: 'valve', speaker: 'spk' }, values: {},
    pts: [], win: 20000, last: null, detected: false, calibrating: false, flow: null, thr: null,
    taps: 0, events: 0, hum: null, temp: null, lastAt: 0, rate: 0, rateN: 0, rateT: 0, btnAt: 0,
    peerAt: 0, peerFrom: null, detAt: 0, detLevel: 0, flashAt: 0, peerOk: false,
    sim: { timer: null, flow: 300, factor: 3, margin: 40, burst: 0, calUntil: 0, count: 0, det: false, lastLoud: 0 },
    active() { return Date.now() - this.lastAt < 1500; },
    peer() { return Date.now() - this.peerAt < 1500; },
  };
}
export const BOARDS = [makeBoard('A', '#4cc3f0'), makeBoard('B', '#b694f5')];
export const boardsUi = { sens: 3, pipeInfo: null };
export const sensorIdFor = (b, m = ui.mode) => LIVE_IDS[b.name][m];
export const boardForSensor = id => BOARDS.find(b => sensorIdFor(b) === id);
export const isLive = b => !!b && (b.connected || b.fake);
export const liveConnected = () => BOARDS.some(b => b.connected);

export const rawLines = [];
function logRaw(line) { rawLines.push(line); if (rawLines.length > 60) rawLines.shift(); }

function handleEvent(b, msg) {
  if (msg.type === 'boot') { for (const m of msg.payload?.modules ?? []) if (m.module in b.inst) b.inst[m.module] = m.instance; return; }
  if (msg.type === 'ack') { ackNext(b); return; }
  if (LIVE_TYPES.has(msg.type)) { liveBoardMsg(b, msg); return; }
  if (msg.type && msg.type !== 'event') return;
  const ev = msg.payload ?? msg;
  liveStdEvent(b, ev);
  const s = sensorById[sensorIdFor(b)];
  const key = String(ev.key ?? ev.event_type ?? '').toLowerCase();
  const val = ev.value, V = b.values;
  const num = typeof val === 'number' ? val : parseFloat(val);
  if (val && typeof val === 'object') {
    if ('temperature' in val) V.temp = +val.temperature;
    if ('humidity' in val) V.hum = +val.humidity;
    const ax = val.x ?? val.ax, ay = val.y ?? val.ay, az = val.z ?? val.az;
    if (ax !== undefined) V.vib = Math.abs(Math.hypot(+ax, +ay || 0, +az || 0) - 1);
  } else if (!Number.isNaN(num)) {
    if (/tilt|orientation|shake/.test(key)) { /* lutning/läge är inte vibration */ }
    else if (/mic|level|sound|audio/.test(key)) V.noise = 20 * Math.log10(Math.max(num, 1));
    else if (/hum/.test(key)) V.hum = num;
    else if (/temp|aht/.test(key)) V.temp = num;
    else if (/accel|imu|icm|orient|gyro|vib|shake/.test(key)) V.vib = Math.abs(num);
  }
  if (s) s.lastLive = Date.now();
}
// Actions köas per kort: nästa skickas först när kortet svarat med en ack (eller efter 600 ms).
export function sendAction(b, key, value) {
  if (!b.connected) return;
  const v = value === undefined || value === null ? '' : (typeof value === 'string' ? value : JSON.stringify(value));
  b.queue.push(JSON.stringify({ action: key, value: v }));
  pumpActions(b);
}
function pumpActions(b) {
  if (b.busy || !b.queue.length) return;
  const line = b.queue.shift();
  logRaw(`${b.name} → ${line}`);
  if (!b.writer) return pumpActions(b);
  b.writer.write(line + '\n').catch(e => logRaw(`${b.name} fel vid sändning: ${e.message}`));
  b.busy = setTimeout(() => ackNext(b), 600);
}
function ackNext(b) { clearTimeout(b.busy); b.busy = null; pumpActions(b); }
export function boardStatus(b, key) {
  if (b.last) return;   // lackdetektor-firmwaren styr själv sina lampor; skriv inte över dem
  sendAction(b, `${b.inst.neopixel}_fill`, LED[key]);
  if (key === 'critical') sendAction(b, `${b.inst.speaker}_play_rtttl`, 'alarm:d=8,o=6,b=180:c,e,c,e,c,e,c,e');
}
export function moveValve(s, dir) {
  const b = boardForSensor(s.id);
  if (!b?.connected) return;
  sendAction(b, `${b.inst.dc_motor}_speed`, dir * VALVE_SPEED);
  setTimeout(() => sendAction(b, `${b.inst.dc_motor}_stop`), VALVE_MS);
}
export const nextBoard = () => BOARDS.find(b => !b.connected);
export async function connectSerial(b) {
  if (!('serial' in navigator)) { alert('Web Serial kräver Chrome eller Edge.'); return; }
  if (!b || b.connected) return;
  if (b.fake) toggleFake(b);
  try {
    const port = await navigator.serial.requestPort();
    if (BOARDS.some(o => o !== b && o.port === port)) { logRaw(`Den porten används redan av kort ${BOARDS.find(o => o.port === port).name}.`); return; }
    await port.open({ baudRate: 115200 });
    Object.assign(b, { port, connected: true, pts: [] });
    const enc = new TextEncoderStream(); enc.readable.pipeTo(port.writable).catch(() => {});
    b.writer = enc.writable.getWriter();
    resetSensor(sensorById[sensorIdFor(b)]);
    emit();
    sendAction(b, `${b.inst.speaker}_set_volume`, 0.4); boardStatus(b, 'good');
    const reader = port.readable.pipeThrough(new TextDecoderStream()).getReader();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line) continue;
        if (!line.includes('"tube_sound"')) logRaw(`${b.name}: ${line}`);
        try { handleEvent(b, JSON.parse(line)); } catch { /* inte JSON */ }
      }
    }
  } catch (e) { logRaw(`Kort ${b.name}: ${e.message}`); }
  try { await b.port?.close(); } catch { /* redan stängd */ }
  Object.assign(b, { connected: false, writer: null, port: null }); b.queue.length = 0; ackNext(b);
  emit();
}

/* ---------- lackdetektor-firmwarens egna rader ---------- */
function liveBoardMsg(b, msg) {
  const p = msg.payload ?? {}, now = Date.now();
  b.lastAt = now;
  const s = sensorById[sensorIdFor(b)];
  switch (msg.type) {
    case 'tube_sound': {
      b.last = p; b.detected = !!p.detected;
      if (p.flow_level != null) b.flow = +p.flow_level;
      if (p.threshold != null) b.thr = +p.threshold;
      b.pts.push({ t: now, v: +p.level || 0, thr: b.thr, flow: b.flow, det: b.detected, peer: b.peer() });
      while (b.pts.length && now - b.pts[0].t > b.win + 1000) b.pts.shift();
      b.rateN++;
      b.values.noise = 20 * Math.log10(Math.max(+p.chunk || +p.level || 1, 1));
      if (s) s.lastLive = now;
      break;
    }
    case 'tap_detected':
      b.detected = true; b.events = p.count ?? b.events + 1; if (p.kind === 'tap') b.taps++;
      b.detAt = now; b.detLevel = +p.level || 0; b.flashAt = now;
      if (s) logNote(s, `Kort ${b.name}: ${p.kind === 'tap' ? `knack i röret (skärpa ${(+p.sharpness || 0).toFixed(1)})` : 'ovanligt ljud i röret'}`, '#dc3c3d', '♪');
      relayToPeers(b);
      scheduleLocate(now);
      break;
    case 'tap_ended': b.detected = false; break;
    case 'calibration':
      b.calibrating = p.state === 'started';
      if (p.state === 'started') { b.btnAt = now; b.pts.length = 0; }
      if (p.state === 'done') { b.flow = +p.flow_level; b.thr = +p.threshold; if (s) logNote(s, `Kort ${b.name} har lärt sig flödet (${b.flow.toFixed(0)}), larmgräns ${b.thr.toFixed(0)}`, '#338ced', '✓'); }
      break;
    case 'settings': if (p.factor) boardsUi.sens = +p.factor; break;
    case 'button': b.btnAt = now; break;
    case 'peer_alert': b.peerAt = now; b.peerFrom = p.from ?? b.peerFrom; b.peerOk = true; break;
  }
}
// Ett kort hörde något: väck alla andra kort på samma rörsystem.
function relayToPeers(src) {
  for (const o of BOARDS) {
    if (o === src || !isLive(o) || Date.now() - o.detAt < 1000) continue;
    o.peerAt = Date.now(); o.peerFrom = src.name; o.flashAt = Date.now();
    if (!o.connected) continue;
    sendAction(o, 'peer_alert', src.name);
    // Äldre firmware utan peer_alert svarar inte: då tänds kortet via "calibrate" i stället.
    if (!o.peerOk) setTimeout(() => { if (!o.peerOk && o.connected) { logRaw(`${o.name}: inget svar på peer_alert, tänder via calibrate`); sendAction(o, 'calibrate', ''); } }, 700);
  }
}
// Hörde båda korten samma ljud? Jämför vem som hörde först och starkast.
let locateTimer = null;
function scheduleLocate(t0) {
  if (locateTimer) return;
  locateTimer = setTimeout(() => {
    locateTimer = null;
    const live = BOARDS.filter(isLive);
    const heard = live.filter(b => Math.abs(b.detAt - t0) < 600);
    if (live.length < 2) { boardsUi.pipeInfo = { text: 'Anslut ett andra kort för att jämföra var ljudet kom ifrån.' }; return; }
    if (heard.length === 1) {
      const h = heard[0], o = live.find(b => b !== h);
      boardsUi.pipeInfo = { lead: `Bara kort ${h.name} hörde ljudet.`, color: h.color, text: `Källan ligger nära ${h.name} (${sensorIdFor(h)}). Kort ${o.name} väcktes av dashboarden.` };
      return;
    }
    heard.sort((x, y) => x.detAt - y.detAt);
    const [f, s2] = heard, dt = s2.detAt - f.detAt;
    const loud = heard.reduce((x, y) => (y.detLevel > x.detLevel ? y : x));
    const ratio = Math.max(f.detLevel, s2.detLevel) / Math.max(1, Math.min(f.detLevel, s2.detLevel));
    boardsUi.pipeInfo = { lead: `Källan ligger närmast kort ${loud.name}.`, color: loud.color,
      text: `Båda korten hörde ljudet. Det var ${fmtNum(ratio, 1)}× starkare där${f === loud && dt > 0 ? ' och nådde det först' : ''}.` };
  }, 500);
}
function liveStdEvent(b, ev) {
  const key = String(ev.key ?? '').toLowerCase(), v = ev.value;
  if (/hum/.test(key)) b.hum = +v;
  else if (/temp/.test(key)) b.temp = +v;
  else if (/^button|_button$|btn/.test(key) && +v === 1) b.btnAt = Date.now();
  if (v && typeof v === 'object') { if ('humidity' in v) b.hum = +v.humidity; if ('temperature' in v) b.temp = +v.temperature; }
  if (key) b.lastAt = Date.now();
}

/* ---------- kontroller ---------- */
export function calibrate(b) { b.btnAt = Date.now(); if (b.fake) simCalibrate(b); else sendAction(b, 'calibrate', ''); }
export function setSensitivity(v) { boardsUi.sens = v; for (const b of BOARDS) { if (b.fake) b.sim.factor = v; else sendAction(b, 'sensitivity', String(v)); } }
export function resetCounters() { for (const b of BOARDS) { b.taps = 0; b.events = 0; sendAction(b, 'reset_count', ''); } emit(); }

/* ---------- reservdemo: samma rader som firmwaren skulle skicka ---------- */
function simCalibrate(b) { b.sim.calUntil = Date.now() + 2000; liveBoardMsg(b, { type: 'calibration', payload: { state: 'started' } }); }
function simStep(b) {
  const f = b.sim, now = Date.now(), level = f.flow * (1 + 0.15 * gauss()) + f.burst, thr = f.flow * f.factor + f.margin;
  f.burst *= 0.55;
  if (f.calUntil) {
    if (now >= f.calUntil) { f.calUntil = 0; liveBoardMsg(b, { type: 'calibration', payload: { state: 'done', flow_level: f.flow, threshold: thr } }); }
  } else if (level > thr) {
    f.lastLoud = now;
    if (!f.det) { f.det = true; f.count++; liveBoardMsg(b, { type: 'tap_detected', payload: { kind: 'tap', level, sharpness: 2.4, count: f.count } }); }
  } else if (f.det && now - f.lastLoud > 400) { f.det = false; liveBoardMsg(b, { type: 'tap_ended', payload: {} }); }
  liveBoardMsg(b, { type: 'tube_sound', payload: { level, chunk: level * 0.6, sharpness: f.det ? 2.4 : 1.1, flow_level: f.calUntil ? null : f.flow, threshold: f.calUntil ? null : thr, detected: f.det } });
}
// Knack på röret vid kortet b. Det andra kortet hör det svagare och lite senare.
export function simTap(b) {
  if (!b.fake) return;
  const strength = 4 + Math.random() * 4;
  b.sim.burst = b.sim.flow * strength;
  for (const o of BOARDS) if (o !== b && o.fake) setTimeout(() => { o.sim.burst = o.sim.flow * strength * 0.45; }, 40);
}
export function toggleFake(b) {
  if (b.connected) return;
  b.fake = !b.fake;
  clearInterval(b.sim.timer);
  if (b.fake) { b.pts.length = 0; resetSensor(sensorById[sensorIdFor(b)]); simCalibrate(b); b.sim.timer = setInterval(() => simStep(b), 100); }
  emit();
}
