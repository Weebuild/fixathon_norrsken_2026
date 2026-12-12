// Ledningssystem, statusnivåer och sensorer. Flyttat ordagrant från dashboard/index.html.
const SYS = {
  fv:    { label: 'Fjärrvärme / värme', issue: 'korrosion och läckage i skarvar under mark, skadad isolering, tryckfall' },
  kyla:  { label: 'Fjärrkyla / komfortkyla', issue: 'kondens, läckande ventiler och kopplingar, korrosion' },
  kv:    { label: 'Kallvatten (dricksvatten)', issue: 'rörbrott, frysskador, läckande kopplingar, tryckslag' },
  vv:    { label: 'Tappvarmvatten VV / VVC', issue: 'korrosion och läckage i VVC, fuktskador i schakt och bjälklag' },
  sp:    { label: 'Sprinkler / brandvatten', issue: 'läckande sprinklerhuvuden, korrosion i stillastående vatten, frysrisk' },
  spill: { label: 'Spillvatten (avlopp)', issue: 'rotinträngning, sättningar, stopp, läckage i bottenledningar' },
  dag:   { label: 'Dagvatten / dränering', issue: 'stopp i takbrunnar, översvämning vid skyfall, felkopplingar, pumpfel' },
  geo:   { label: 'Geoenergi (köldbärare)', issue: 'köldbärarläckage i borrhål, tryckfall i kollektorkretsen' },
};
const KIND = {
  fvs:   { sys: 'fv',    color: '#e76624', label: 'Fjärrvärme fram' },
  fvr:   { sys: 'fv',    color: '#338ced', label: 'Fjärrvärme retur' },
  fks:   { sys: 'kyla',  color: '#00a888', label: 'Kyla fram' },
  fkr:   { sys: 'kyla',  color: '#0f6e5e', label: 'Kyla retur' },
  kv:    { sys: 'kv',    color: '#d28e05', label: 'Kallvatten' },
  vv:    { sys: 'vv',    color: '#e24d8b', label: 'Tappvarmvatten' },
  vvc:   { sys: 'vv',    color: '#9887ef', label: 'VV-cirkulation' },
  sp:    { sys: 'sp',    color: '#c8ccd2', label: 'Sprinkler' },
  spill: { sys: 'spill', color: '#8b6b4a', label: 'Spillvatten' },
  dag:   { sys: 'dag',   color: '#5f7a8a', label: 'Dagvatten' },
  geo:   { sys: 'geo',   color: '#9bb53a', label: 'Köldbärare' },
};
const SYS_KINDS = Object.fromEntries(Object.keys(SYS).map(k => [k, Object.keys(KIND).filter(x => KIND[x].sys === k)]));
const SYS_COLOR = k => KIND[SYS_KINDS[k][0]].color;
const MODE_SYS = { campus: ['fv', 'kyla', 'kv', 'sp', 'spill', 'dag', 'geo'], building: ['fv', 'kyla', 'kv', 'vv', 'sp', 'spill', 'dag'] };

const ALARM_COLOR = '#dc3c3d';
const STATUS = [
  { key: 'good', label: 'Normal', icon: '✓', color: '#0aac23', min: 0 },
  { key: 'warning', label: 'Bevaka', icon: '!', color: '#fbb315', min: 30 },
  { key: 'serious', label: 'Misstänkt läcka', icon: '▲', color: '#f18a59', min: 60 },
  { key: 'critical', label: 'Läcka', icon: '✖', color: '#dc3c3d', min: 80 },
];
const statusOf = r => [...STATUS].reverse().find(s => r >= s.min);
const WATER_SYS = new Set(['fv', 'kyla', 'kv', 'vv', 'sp']);   // räknas som förlorat vatten
const VALVE_SYS = new Set(['fv', 'kyla', 'kv', 'vv', 'geo']);  // har avstängningsventil som får stängas automatiskt
const TRUE_FLOW = 0.16; // l/s vid full simulerad läcka
let autoShut = true, lastIncidentId = null;
const BASE_TEMP = { fv: 80, kyla: 9, kv: 10, vv: 57, sp: 12, spill: 19, dag: 9, geo: 5 };

/* =================== Sensorer =================== */
const CY = { fv: -1.6, kyla: -2.2, kv: -2.0, sp: -2.2, spill: -3.6, dag: -3.2, geo: -1.2 }; // djup under mark på campus
const CAMPUS_FV_NODES = [
  { id: 'S1', name: 'Ventilkammare Nord', pos: [-40, 0] },
  { id: 'S2', name: 'Korsning E/M', pos: [0, 0], live: true },
  { id: 'S3', name: 'Korsning Väst', pos: [45, 0], live: true },
  { id: 'S4', name: 'Grenpunkt E-huset', pos: [-20, -28] },
  { id: 'S5', name: 'Grenpunkt M-huset', pos: [25, -28] },
  { id: 'S6', name: 'Grenpunkt Kemicentrum', pos: [20, 30] },
  { id: 'S7', name: 'Grenpunkt Studiecentrum', pos: [-25, 30] },
  { id: 'S8', name: 'Grenpunkt V-huset', pos: [60, 25] },
];
const CAMPUS_SENSORS = [
  ...CAMPUS_FV_NODES.map(n => ({ ...n, sys: 'fv', pos3: [n.pos[0], CY.fv, n.pos[1]], temp: 82 - Math.hypot(n.pos[0] + 72, n.pos[1]) * 0.06 })),
  { id: 'K1', sys: 'kyla', name: 'Fjärrkyla, stråk väst', pos3: [-60, CY.kyla, 3.5] },
  { id: 'K2', sys: 'kyla', name: 'Fjärrkyla, stråk mitt', pos3: [-15, CY.kyla, 3.5] },
  { id: 'K3', sys: 'kyla', name: 'Fjärrkyla, stråk öst', pos3: [22, CY.kyla, 3.5] },
  { id: 'V1', sys: 'kv', name: 'Vattenledning, servisventil väst', pos3: [-100, CY.kv, -3] },
  { id: 'V2', sys: 'kv', name: 'Vattenledning, stråk mitt', pos3: [-8, CY.kv, -3] },
  { id: 'V3', sys: 'kv', name: 'Vattenledning, stråk öst', pos3: [31, CY.kv, -3] },
  { id: 'BR1', sys: 'sp', name: 'Brandvattenledning och brandposter', pos3: [-28, CY.sp, -4.1] },
  { id: 'A1', sys: 'spill', name: 'Spillvattenbrunn väst', pos3: [-88, CY.spill, -5.4] },
  { id: 'A2', sys: 'spill', name: 'Spillvattenbrunn öst', pos3: [12, CY.spill, -5.4] },
  { id: 'D1', sys: 'dag', name: 'Dagvattenbrunn, huvudstråk', pos3: [35, CY.dag, 5.4] },
  { id: 'G1', sys: 'geo', name: 'Borrhålslager Kemicentrum', pos3: [37, CY.geo, 46], desc: 'Kollektorkretsen från borrhålsfältet in till Kemicentrums värmepumpar.' },
];
const BUILDING_SENSORS = [
  { id: 'B1', sys: 'fv', name: 'Primärsida, inkommande fjärrvärme', pos3: [-28, 0.2, -8.5], temp: 85, desc: 'Vid energimätaren där fjärrvärmen kommer in i huset.' },
  { id: 'B2', sys: 'fv', name: 'Undercentral, golv vid värmeväxlare', pos3: [-10, -3.6, -3.6], temp: 26, hum: 38, live: true, desc: 'Golvsensor i undercentralen: fukt och ljud från värmeväxlare, pumpar och golvbrunn.' },
  { id: 'B3', sys: 'fv', live: true, name: 'Radiatorstam, plan 1', pos3: [-17, 0.6, -11], temp: 55, desc: 'Radiatorkretsen VS1 där stammen grenar ut på plan 1.' },
  { id: 'B4', sys: 'fv', name: 'Radiatorslinga, plan 3', pos3: [6, 8.6, -11], temp: 52, desc: 'Radiatorkretsen VS1 längs ytterväggen på plan 3.' },
  { id: 'B5', sys: 'fv', name: 'Fläktrum, värmebatteri LB01', pos3: [4.6, 13.2, 3.4], temp: 60, desc: 'Ventilationskretsen VS2 vid aggregatets värmebatteri på taket.' },
  { id: 'B6', sys: 'vv', name: 'Installationsschakt plan 2 (VV, VVC, KV)', pos3: [-4.7, 5.8, 6.5], temp: 56, desc: 'Schaktet där varmvatten, cirkulation och kallvatten går upp genom huset.' },
  { id: 'B7', sys: 'kyla', name: 'Kylbafflar, plan 2', pos3: [6, 7.3, -8.6], desc: 'Komfortkyla i undertaket: kondens och droppläckage syns först här.' },
  { id: 'B8', sys: 'sp', name: 'Sprinklercentral, larmventil', pos3: [-1, -2.0, 10.5], desc: 'Där brandvattnet kommer in och fördelas till sprinklerrören på varje plan.' },
  { id: 'B9', sys: 'spill', name: 'Bottenledning spillvatten', pos3: [-20, -4.6, 9.2], desc: 'Under källargolvet, där läckage och sättningar sällan upptäcks i tid.' },
  { id: 'B10', sys: 'dag', name: 'Takavvattning, invändigt stuprör', pos3: [18.6, 6, 0], desc: 'Stupröret från takbrunnarna och kondensavloppet ner genom huset.' },
  { id: 'B11', sys: 'dag', name: 'Dränering och pumpgrop', pos3: [22.5, -4.0, 0], desc: 'Dräneringen runt grunden samlas i en pumpgrop som pumpar till dagvattnet.' },
];

export const HIST = 120, CALIB = 30;
export const sensors = [
  ...CAMPUS_SENSORS.map((n, i) => ({ ...n, mode: 'campus', i })),
  ...BUILDING_SENSORS.map((n, i) => ({ ...n, mode: 'building', i })),
].map(s => ({
  ...s,
  base: { temp: s.temp ?? BASE_TEMP[s.sys], noise: 22 + (s.i % 3) * 2, hum: s.hum ?? 40 + (s.i % 4), vib: 0.02 },
  leak: 0, leakTarget: 0, hist: { temp: [], noise: [], hum: [], vib: [], risk: [], t: [] }, cur: {}, risk: 0, lastLive: 0,
  valveClosed: false, lostL: 0, trueFlow: 0, estFlow: 0, estPeak: 0, leakStartAt: null, detectedAt: null, critAt: null, closedAt: null, loc: null,
}));
export const sensorById = Object.fromEntries(sensors.map(s => [s.id, s]));
export const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
export const push = (arr, v) => { arr.push(v); if (arr.length > HIST) arr.shift(); };
export const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
export const std = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))) || 1e-6; };
export const fmtNum = (v, d = 0) => Number(v).toLocaleString('sv-SE', { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmtL = v => v >= 1e6 ? `${fmtNum(v / 1e6, 1)} miljoner` : fmtNum(v, v < 100 ? 1 : 0);
export { SYS, KIND, SYS_KINDS, SYS_COLOR, MODE_SYS, ALARM_COLOR, STATUS, statusOf, WATER_SYS, VALVE_SYS, TRUE_FLOW, BASE_TEMP, CY };
