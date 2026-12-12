// Simulering, AI-modell, ventilpolicy, nattflöde och larmlogg.
// Samma logik som dashboard/index.html, utan DOM: React läser state via store och rerenderar vid emit().
import {
  STATUS, statusOf, WATER_SYS, VALVE_SYS, TRUE_FLOW, CALIB, sensors, sensorById,
  gauss, push, mean, std, fmtNum,
} from './model.js';
import { VIEWS } from './views.js';
import { boardForSensor, isLive, boardStatus, moveValve, BOARDS, sensorIdFor } from './boards.js';

/* ---------- store ---------- */
let version = 0;
const subs = new Set();
export const store = {
  subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  getVersion: () => version,
};
export function emit() { version++; for (const fn of subs) fn(); }

/* ---------- UI-state som även 3D-scenen läser ---------- */
export const ui = {
  mode: 'campus',
  selected: { campus: 'S2', building: 'B2' },
  hidden: new Set(),
  schematic: false,      // ovanifrån/genomskärning i stället för 3D
  autoShut: true,
  assume: { B: 39, L: 2, F: 0.1, D: 30, H: 1 },
  lastIncidentId: null,
  cameraRequest: null,   // { spec, instant } plockas upp av scenen
  caption: null,         // textruta under demot
  demo: false,
};
export const modeSensors = () => sensors.filter(s => s.mode === ui.mode);
export const selectedSensor = () => sensorById[ui.selected[ui.mode]];

/* ---------- larmlogg ---------- */
export const alerts = [];
let alertSeq = 0;
function pushAlert(a) { alerts.unshift({ key: ++alertSeq, time: new Date(), ...a }); if (alerts.length > 80) alerts.pop(); }
export function logNote(s, text, color, icon) { pushAlert({ sid: sensorById[s.id] ? s.id : null, title: text, sub: `${s.id} · ${s.name}`, color, icon }); }
function logAlert(s, st) { pushAlert({ sid: s.id, title: st.label, sub: `${s.id} · ${s.name}`, color: st.color, icon: st.icon }); }

/* ---------- AI-modell ---------- */
function simulate(s) {
  s.leak += (s.leakTarget - s.leak) * 0.06;
  const L = s.leak;
  return {
    temp: s.base.temp - 7 * L + gauss() * 0.25,
    noise: s.base.noise + 34 * L + gauss() * 1.6 + (L > 0.2 ? Math.random() * 6 * L : 0),
    hum: s.base.hum + 32 * L + gauss() * 0.5,
    vib: s.base.vib + 0.25 * L + Math.abs(gauss()) * 0.008,
  };
}
function scoreRisk(s) {
  const h = s.hist;
  if (h.noise.length < CALIB + 3) return 0;
  const z = (key, sign = 1) => {
    const ref = h[key].slice(0, CALIB);
    const recent = mean(h[key].slice(-4));
    const sd = Math.max(std(ref), key === 'temp' ? 0.3 : key === 'vib' ? 0.01 : 1);
    return Math.max(0, sign * (recent - mean(ref)) / sd);
  };
  s.zN = z('noise'); s.zH = z('hum'); s.zT = z('temp', -1); s.zV = z('vib');
  const x = 0.55 * s.zN + 0.45 * s.zH + 0.35 * s.zT + 0.25 * s.zV - 5;
  return 100 / (1 + Math.exp(-x));
}
export function tick() {
  const now = Date.now();
  for (const s of sensors) {
    const lb = boardForSensor(s.id), useLive = isLive(lb) && now - s.lastLive < 3000;
    const r = useLive ? { ...simulate(s), ...lb.values } : simulate(s);
    s.cur = r;
    push(s.hist.t, now);
    for (const k of ['temp', 'noise', 'hum', 'vib']) push(s.hist[k], r[k]);
    s.risk = scoreRisk(s);
    push(s.hist.risk, s.risk);
    const st = statusOf(s.risk);
    if (st.key !== s.statusKey) {
      if (s.statusKey && STATUS.indexOf(st) > STATUS.findIndex(x => x.key === s.statusKey) && st.key !== 'good') logAlert(s, st);
      if (lb?.connected) boardStatus(lb, st.key);
      s.statusKey = st.key;
    }
    s.trueFlow = s.valveClosed ? 0 : s.leak * TRUE_FLOW;
    if (!s.leakStartAt && s.risk >= 30) { s.leakStartAt = now; ui.lastIncidentId = s.id; if (!s.loc) pickLoc(s); }
    if (s.leakStartAt && !s.closedAt) s.lostL += s.trueFlow * 0.5;
    const ref = s.hist.noise.slice(0, CALIB);
    s.estFlow = s.risk >= 30 && ref.length ? Math.max(0, (mean(s.hist.noise.slice(-4)) - mean(ref)) / 34 * TRUE_FLOW) : 0;
    s.estPeak = Math.max(s.estPeak, s.estFlow);
    if (s.leakStartAt && !s.detectedAt && s.risk >= 60) s.detectedAt = now;
    if (s.risk >= 80 && !s.critAt) s.critAt = now;
    const pol = valvePolicy(s);
    // I husen: stäng zonventilen automatiskt, men bara när två oberoende signaler (ljud och fukt) är överens.
    if (pol === 'auto' && ui.autoShut && s.critAt && !s.valveClosed && !s.closedAt && now - s.critAt > 2500 && s.zN > 3 && s.zH > 3) closeValve(s, 'auto');
    // I marknätet: föreslå avstängning, driften bekräftar.
    if (pol === 'confirm' && s.critAt && !s.proposedAt && !s.valveClosed) { s.proposedAt = now; logNote(s, 'Avstängning föreslagen, väntar på drift', '#f18a59', '?'); }
  }
  tickMeters();
  emit();
}

/* ---------- läcka, ventil, lokalisering ---------- */
export function startLeak(s) {
  Object.assign(s, { leakTarget: 1, valveClosed: false, lostL: 0, estPeak: 0, leakStartAt: Date.now(), detectedAt: null, critAt: null, closedAt: null, proposedAt: null, closedBy: null });
  ui.lastIncidentId = s.id; pickLoc(s); emit();
}
export function stopLeak(s) { s.leakTarget = 0; emit(); }
// auto: zonventil i ett hus. confirm: sektioneringsventil i marknätet (driften bekräftar). alarm: ingen avstängning.
export function valvePolicy(s) {
  if (!VALVE_SYS.has(s.sys)) return 'alarm';
  return s.mode === 'building' ? 'auto' : 'confirm';
}
export function closeValve(s, how) {
  s.valveClosed = true; s.closedAt = Date.now(); s.leakTarget = 0; s.closedBy = how;
  logNote(s, how === 'auto' ? 'Zonventil stängd automatiskt' : how === 'confirmed' ? 'Avstängning bekräftad av drift' : 'Ventil stängd manuellt', '#338ced', '■');
  moveValve(s, 1); emit();
}
export function openValve(s) {
  s.valveClosed = false; s.closedAt = null; s.critAt = null; s.proposedAt = null; s.closedBy = null;
  logNote(s, 'Ventil öppnad igen', '#9c9c9c', '○');
  moveValve(s, -1); emit();
}
function pickLoc(s) {
  const view = VIEWS[s.mode];
  const cands = view.pipes.filter(p => p.to === s.id && p.len > 3);
  if (!cands.length) return;
  const p = cands[Math.floor(Math.random() * cands.length)];
  s.loc = { pi: view.pipes.indexOf(p), u: 0.25 + Math.random() * 0.5, err: Math.random() < 0.5 ? -1 : 1 };
}
export function resetSensor(s) {
  for (const k in s.hist) s.hist[k] = [];
  Object.assign(s, { leak: 0, leakTarget: 0, risk: 0, statusKey: 'good', valveClosed: false, lostL: 0, trueFlow: 0, estFlow: 0, estPeak: 0, leakStartAt: null, detectedAt: null, critAt: null, closedAt: null, proposedAt: null, closedBy: null, loc: null });
}
export function resetAll() {
  sensors.forEach(resetSensor); ui.lastIncidentId = null;
  for (const mt of Object.values(METERS)) Object.assign(mt, { pts: [], baseline: null, last: null, hour: 12, hidden: false });
  alerts.length = 0;
  emit();
}

/* ---------- nattflöde ---------- */
export const METERS = {
  campus: { hidden: false, name: 'Huvudmätare campus', peak: 18, night: 0.35, thr: 0.15, hour: 12, pts: [], baseline: null, last: null },
  building: { hidden: false, name: 'Vattenmätare Studiecentrum', peak: 1.4, night: 0.03, thr: 0.05, hour: 12, pts: [], baseline: null, last: null },
};
function tickMeters() {
  for (const [m, mt] of Object.entries(METERS)) {
    mt.hour = (mt.hour + 0.5) % 24;
    const h = mt.hour;
    const day = h > 6 && h < 20 ? Math.pow(Math.sin(Math.PI * (h - 6) / 14), 1.5) : 0;
    const use = (mt.night + (mt.peak - mt.night) * day) * (1 + 0.04 * gauss());
    const leak = sensors.filter(s => s.mode === m && WATER_SYS.has(s.sys)).reduce((a, s) => a + s.trueFlow * 3.6, 0) + (mt.hidden ? 0.1 * 3.6 : 0);
    mt.pts.push({ h, v: Math.max(0, use + leak) }); if (mt.pts.length > 48) mt.pts.shift();
    if (h === 4) { // nattfönstret 02–04 är slut: utvärdera
      const mnf = Math.min(...mt.pts.slice(-4).map(p => p.v));
      if (mt.baseline === null) mt.last = { learning: true, mnf };
      else {
        const excess = mnf - mt.baseline;
        mt.last = { mnf, excess, base: mt.baseline, leak: excess > mt.thr };
        if (mt.last.leak) logNote({ id: 'Mätare', name: mt.name, sys: 'kv' }, `Förhöjt nattflöde: +${fmtNum(excess, 2)} m³/h`, '#f18a59', '▲');
      }
      if (mt.baseline === null) mt.baseline = mnf;
      else if (!(mt.last && mt.last.leak)) mt.baseline = 0.7 * mt.baseline + 0.3 * mnf;
    }
  }
}

/* ---------- navigering ---------- */
export function requestCamera(spec, instant = false) { ui.cameraRequest = { spec, instant }; emit(); }
export function setMode(m, instant = false) {
  if (m === ui.mode && !instant) return;
  ui.mode = m; ui.schematic = false;
  for (const b of BOARDS) if (isLive(b)) resetSensor(sensorById[sensorIdFor(b, m)]);
  requestCamera(VIEWS[m].home, instant);
}
export function select(id, fly = true) {
  const s = sensorById[id]; if (!s) return;
  if (s.mode !== ui.mode) setMode(s.mode);
  ui.hidden.delete(s.sys);
  ui.selected[ui.mode] = id;
  if (fly) flyToSensor(s); else emit();
}
// Kameran flyger till sensorn, avståndet anpassat efter vyn.
export function flyToSensor(s) {
  const p = s.pos3, d = s.mode === 'campus' ? [-26, 24, 30] : [-9, 6, 11];
  requestCamera({ pos: [p[0] + d[0], p[1] + d[1], p[2] + d[2]], target: p });
}
export function goHome() { ui.schematic = false; requestCamera(VIEWS[ui.mode].home); }

/* ---------- demo: hela förloppet med textrutor ---------- */
let demoTimers = [];
export function stopDemo() { demoTimers.forEach(clearTimeout); demoTimers = []; ui.caption = null; ui.demo = false; emit(); }
export function runDemo() {
  stopDemo(); resetAll();
  ui.demo = true; setMode('building'); ui.selected.building = 'B6'; goHome();
  const s = sensorById.B6;
  const step = (t, text, fn) => demoTimers.push(setTimeout(() => { ui.caption = text; fn?.(); emit(); }, t));
  step(0, 'Studiecentrum. Varje sensor lär sig först hur just dess plats normalt låter och hur fuktig den är.');
  step(16000, 'En koppling i installationsschaktet på plan 2 börjar läcka.', () => { startLeak(s); select('B6'); });
  step(19500, 'Mikrofonen hör läckan i röret och fuktsensorn känner vattnet. AI:n larmar inom några sekunder.');
  step(24000, 'Två oberoende signaler är överens, så zonventilen stängs automatiskt. Resten av huset har kvar vattnet.');
  step(31000, 'Läckan är lokaliserad på röret och några liter rann ut i stället för en vattenskada.', () => goHome());
  step(38000, 'Händelserapporten är klar för driften och försäkringsbolaget.');
  step(46000, null, () => { ui.demo = false; });
}
export function toggleSchematic() {
  ui.schematic = !ui.schematic;
  requestCamera(ui.schematic ? VIEWS[ui.mode].top : VIEWS[ui.mode].home);
}
export function toggleSystem(sys) { ui.hidden.has(sys) ? ui.hidden.delete(sys) : ui.hidden.add(sys); emit(); }

/* ---------- start ---------- */
let started = false;
export function start() {
  if (started) return; started = true;
  const hv = location.hash.match(/view=(campus|building)/), hl = location.hash.match(/leak=([A-Z]+\d+)/);
  if (/hidden/.test(location.hash)) setTimeout(() => { METERS[ui.mode].hidden = true; }, 18000);
  setMode(hv ? hv[1] : (hl && sensorById[hl[1]]?.mode === 'building' ? 'building' : 'campus'), true);
  if (hl && sensorById[hl[1]]) setTimeout(() => { select(hl[1]); startLeak(sensorById[hl[1]]); }, 17000);
  if (/demo/.test(location.hash)) setTimeout(runDemo, 300);
  setInterval(tick, 500);
  tick();
}
