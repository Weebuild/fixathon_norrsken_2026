// 3D-vyerna (campus och Studiecentrum). Geometrin är flyttad ordagrant från dashboard/index.html.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { KIND, CY, ALARM_COLOR, sensors } from './model.js';
function makeScene() {
  const sc = new THREE.Scene();
  sc.background = new THREE.Color('#0b0c0e');
  sc.add(new THREE.HemisphereLight('#dfe6f5', '#15171b', 0.45));
  const sun = new THREE.DirectionalLight('#fff6ea', 1.1); sun.position.set(60, 120, 40); sc.add(sun);
  const rim = new THREE.DirectionalLight('#9db8ff', 0.35); rim.position.set(-80, 40, -60); sc.add(rim);
  return sc;
}
function offsetPath(pts, d) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let n1 = null, n2 = null;
    if (i > 0) { const dx = p[0] - a[0], dz = p[1] - a[1], l = Math.hypot(dx, dz); n1 = [-dz / l, dx / l]; }
    if (i < pts.length - 1) { const dx = b[0] - p[0], dz = b[1] - p[1], l = Math.hypot(dx, dz); n2 = [-dz / l, dx / l]; }
    let n = n1 && n2 ? [n1[0] + n2[0], n1[1] + n2[1]] : (n1 || n2);
    const l = Math.hypot(n[0], n[1]); n = [n[0] / l, n[1] / l];
    const cos = n1 && n2 ? n[0] * n1[0] + n[1] * n1[1] : 1;
    return [p[0] + n[0] * d / cos, p[1] + n[1] * d / cos];
  });
}
function roundedCurve(pts3, r) {
  const v = pts3.map(p => new THREE.Vector3(...p));
  const path = new THREE.CurvePath();
  let start = v[0];
  for (let i = 1; i < v.length; i++) {
    if (i < v.length - 1) {
      const inDir = v[i].clone().sub(v[i - 1]).normalize(), outDir = v[i + 1].clone().sub(v[i]).normalize();
      const rr = Math.min(r, v[i].distanceTo(v[i - 1]) / 2, v[i + 1].distanceTo(v[i]) / 2);
      const p1 = v[i].clone().addScaledVector(inDir, -rr), p2 = v[i].clone().addScaledVector(outDir, rr);
      path.add(new THREE.LineCurve3(start, p1));
      path.add(new THREE.QuadraticBezierCurve3(p1, v[i], p2));
      start = p2;
    } else path.add(new THREE.LineCurve3(start, v[i]));
  }
  return path;
}

const VIEWS = {};
const newView = (home, top) => ({ scene: makeScene(), pipes: [], flows: [], pickables: [], sensorObjs: {}, labels: [], sysObjs: [], home, top });
function addLabel(view, text, cls, pos, sys) {
  const el = document.createElement('div'); el.className = 'lbl ' + cls; el.innerHTML = text;
  const o = new CSS2DObject(el); o.position.set(...pos); view.scene.add(o); view.labels.push(el);
  if (sys) view.sysObjs.push({ sys, obj: o });
  return el;
}
function addPipe(view, { to, kind, pts, radius, corner, spacing, speed, reverse = false }) {
  const curve = roundedCurve(pts, corner);
  const len = curve.getLength();
  const col = new THREE.Color(KIND[kind].color);
  // lackerat rör: klarlack ger en ren högdager längs röret, ingen genomskinlighet som ger sorteringsfel
  const mat = new THREE.MeshPhysicalMaterial({ color: col, emissive: col, emissiveIntensity: 0.06, roughness: 0.38, metalness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.18, transparent: false, opacity: 1 });
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(12, Math.round(len * 4)), radius, 18, false), mat);
  // ändlock så att röret inte ser ihåligt ut
  const capGeo = new THREE.SphereGeometry(radius, 18, 12);
  for (const u of [0, 1]) { const c = new THREE.Mesh(capGeo, mat); c.position.copy(curve.getPointAt(u)); mesh.add(c); }
  view.scene.add(mesh);
  const pipe = { to, kind, sys: KIND[kind].sys, mesh, curve, len, radius };
  view.pipes.push(pipe);
  // flödet: korta ljusstreck längs röret i stället för kulor
  const n = Math.max(2, Math.round(len / (spacing * 1.5)));
  const pmat = new THREE.MeshBasicMaterial({ color: col.clone().lerp(new THREE.Color('#ffffff'), 0.65), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const inst = new THREE.InstancedMesh(new THREE.CapsuleGeometry(radius * 0.42, radius * 2.6, 4, 10), pmat, n);
  view.scene.add(inst);
  view.flows.push({ pipe, inst, n, phase: Math.random(), speed, reverse });
  view.sysObjs.push({ sys: pipe.sys, obj: mesh }, { sys: pipe.sys, obj: inst });
}
function addSensor(view, s, sc, groundRing) {
  const pos = s.pos3, scn = view.scene;
  // sensornod: grafitgrå puck med en statusring som lyser, tunn stav och en liten statuslampa
  const mk = geo => new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#0aac23', emissive: '#0aac23', emissiveIntensity: 1.1, roughness: 0.4 }));
  const g = new THREE.Group(); scn.add(g);
  const housing = new THREE.Mesh(new THREE.CylinderGeometry(1.25 * sc, 1.35 * sc, 1.0 * sc, 40),
    new THREE.MeshPhysicalMaterial({ color: '#23272e', metalness: 0.55, roughness: 0.32, clearcoat: 0.6 }));
  housing.position.set(...pos); housing.userData.id = s.id; g.add(housing);
  const body = mk(new THREE.TorusGeometry(1.32 * sc, 0.16 * sc, 12, 56)); body.rotation.x = Math.PI / 2;
  body.position.set(pos[0], pos[1] + 0.05 * sc, pos[2]); body.userData.id = s.id; g.add(body);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * sc, 0.07 * sc, 6.2 * sc, 8), new THREE.MeshStandardMaterial({ color: '#4a4f58', metalness: 0.6, roughness: 0.4 }));
  stem.position.set(pos[0], pos[1] + 3.6 * sc, pos[2]); g.add(stem);
  const beacon = mk(new THREE.SphereGeometry(0.55 * sc, 24, 16)); beacon.position.set(pos[0], pos[1] + 7.0 * sc, pos[2]); beacon.userData.id = s.id; g.add(beacon);
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.2 * sc, 2.6 * sc, 40), new THREE.MeshBasicMaterial({ color: ALARM_COLOR, transparent: true, opacity: 0, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(pos[0], groundRing ? 0.1 : pos[1], pos[2]); g.add(ring);
  const hit = new THREE.Mesh(new THREE.SphereGeometry(3 * sc, 8, 8), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.set(pos[0], pos[1] + 3.5 * sc, pos[2]); hit.userData.id = s.id; g.add(hit);
  view.pickables.push(housing, body, beacon, hit);
  const label = addLabel(view, '', (sc < 0.9 && !groundRing ? 'small ' : '') + (s.live ? 'live' : ''), [pos[0], pos[1] + 10.5 * sc, pos[2]], s.sys);
  view.sysObjs.push({ sys: s.sys, obj: g });
  view.sensorObjs[s.id] = { body, beacon, ring, label };
}
function box(view, size, pos, { color = '#3a3d44', opacity = 0.5, edges = '#8a93a6', edgeOpacity = 0.6, metal = 0.1, sys } = {}) {
  const g = new THREE.BoxGeometry(...size);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, transparent: opacity < 1, opacity, roughness: 0.6, metalness: metal, depthWrite: opacity >= 1 }));
  m.position.set(...pos); view.scene.add(m);
  if (sys) view.sysObjs.push({ sys, obj: m });
  if (edges) {
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: edges, transparent: true, opacity: edgeOpacity }));
    e.position.set(...pos); view.scene.add(e); if (sys) view.sysObjs.push({ sys, obj: e });
  }
  return m;
}
function cyl(view, r, h, pos, color, axis = 'y', sys) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 20), new THREE.MeshStandardMaterial({ color, metalness: 0.5, roughness: 0.35 }));
  m.position.set(...pos);
  if (axis === 'x') m.rotation.z = Math.PI / 2; if (axis === 'z') m.rotation.x = Math.PI / 2;
  view.scene.add(m); if (sys) view.sysObjs.push({ sys, obj: m }); return m;
}

/* =================== Vy 1: campus =================== */
const CAMPUS_EDGES = [
  { to: 'S1', path: [[-72, 0], [-40, 0]] },
  { to: 'S2', path: [[-40, 0], [0, 0]] },
  { to: 'S3', path: [[0, 0], [45, 0]] },
  { to: 'S4', path: [[-40, 0], [-40, -14], [-20, -14], [-20, -28]] },
  { to: 'S5', path: [[0, 0], [0, -14], [25, -14], [25, -28]] },
  { to: 'S6', path: [[0, 0], [0, 14], [20, 14], [20, 30]] },
  { to: 'S7', path: [[-40, 0], [-40, 14], [-25, 14], [-25, 30]] },
  { to: 'S8', path: [[45, 0], [60, 0], [60, 25]] },
  { to: 'S4', path: [[-20, -28], [-20, -34]], service: true },
  { to: 'S5', path: [[25, -28], [25, -34]], service: true },
  { to: 'S6', path: [[20, 30], [20, 36]], service: true },
  { to: 'S7', path: [[-25, 30], [-25, 37]], service: true },
  { to: 'S8', path: [[60, 25], [66, 25]], service: true },
];
const CITY_EDGE = { to: 'S1', path: [[-108, 0], [-72, 0]] }; // anslutning till kommunens VA-nät
const GROUP = { S1: 'w', S4: 'w', S7: 'w', S2: 'c', S5: 'c', S6: 'c', S3: 'e', S8: 'e' };
const CAMPUS_SYSTEMS = [
  { kind: 'fvs', off: 1.1, r: 0.45, sensor: e => e.to },
  { kind: 'fvr', off: -1.1, r: 0.45, reverse: true, sensor: e => e.to },
  { kind: 'fks', off: 3.0, r: 0.35, sensor: e => ({ w: 'K1', c: 'K2', e: 'K3' })[GROUP[e.to]] },
  { kind: 'fkr', off: 4.0, r: 0.35, reverse: true, sensor: e => ({ w: 'K1', c: 'K2', e: 'K3' })[GROUP[e.to]] },
  { kind: 'kv', off: -3.0, r: 0.35, city: true, sensor: e => ({ w: 'V1', c: 'V2', e: 'V3' })[GROUP[e.to]] },
  { kind: 'sp', off: -4.1, r: 0.35, city: true, speed: 1.5, sensor: () => 'BR1' },
  { kind: 'spill', off: -5.4, r: 0.55, city: true, reverse: true, sensor: e => GROUP[e.to] === 'w' ? 'A1' : 'A2' },
  { kind: 'dag', off: 5.4, r: 0.6, city: true, reverse: true, sensor: () => 'D1' },
];
const CAMPUS_BUILDINGS = [
  { name: 'Energicentral (fjärrvärme/fjärrkyla)', c: [-81, 0], s: [12, 12], h: 9, chimney: true },
  { name: 'E-huset', c: [-20, -44], s: [26, 20], h: 12 },
  { name: 'M-huset', c: [25, -44], s: [24, 20], h: 15 },
  { name: 'Kemicentrum', c: [20, 46], s: [28, 20], h: 17 },
  { name: 'Studiecentrum', c: [-25, 45], s: [20, 16], h: 10, enter: true },
  { name: 'V-huset', c: [76, 25], s: [20, 26], h: 13 },
];
const GEO_HOLES = [];
for (const bx of [39, 43, 47, 51]) for (const bz of [41, 46, 51]) GEO_HOLES.push([bx, bz]);
{
  const v = VIEWS.campus = newView({ pos: [100, 95, 125], target: [-5, -2, 0] }, { pos: [-5, 210, 0.01], target: [-5, 0, 0] });
  v.scene.fog = new THREE.Fog('#0b0c0e', 260, 480);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 170),
    new THREE.MeshStandardMaterial({ color: '#161a1f', transparent: true, opacity: 0.38, roughness: 1, depthWrite: false }));
  ground.rotation.x = -Math.PI / 2; v.scene.add(ground);
  const grid = new THREE.GridHelper(240, 48, '#20252c', '#1a1e24'); grid.position.y = 0.02; v.scene.add(grid);
  for (const [w, d, x, z] of [[170, 7, -23, 0], [7, 40, -40, 0], [7, 40, 0, 0]]) {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color: '#22262c', transparent: true, opacity: 0.45, roughness: 0.9 }));
    road.rotation.x = -Math.PI / 2; road.position.set(x, 0.05, z); v.scene.add(road);
  }
  for (const b of CAMPUS_BUILDINGS) {
    const m = box(v, [b.s[0], b.h, b.s[1]], [b.c[0], b.h / 2, b.c[1]], b.enter ? { color: '#33465e', opacity: 0.6, edges: '#9cc3f0', edgeOpacity: 0.9 } : {});
    if (b.chimney) cyl(v, 1.5, 22, [b.c[0] - 3, 11, b.c[1] - 3], '#555a63');
    if (b.enter) { m.userData.enter = 'building'; v.pickables.push(m); }
    addLabel(v, b.enter ? `${b.name} · klicka för att gå in` : b.name, 'bld', [b.c[0], b.h + 3, b.c[1]]);
  }
  addLabel(v, 'VA-anslutning (kommunen): KV, brandvatten, spill, dag', 'comp', [-100, 3, 12]);

  // ledningar i gemensamma ledningsstråk, olika djup
  for (const sysDef of CAMPUS_SYSTEMS) {
    const sys = KIND[sysDef.kind].sys, y = CY[sys];
    const edges = sysDef.city ? [CITY_EDGE, ...CAMPUS_EDGES] : CAMPUS_EDGES;
    for (const e of edges) {
      const pts = offsetPath(e.path, sysDef.off).map(p => [p[0], y, p[1]]);
      addPipe(v, { to: sysDef.sensor(e), kind: sysDef.kind, pts, radius: sysDef.r, corner: 2.2, spacing: 5, speed: sysDef.speed ?? 6, reverse: !!sysDef.reverse });
    }
  }
  // brunnar för spill- och dagvatten i varje hörn och ändpunkt
  for (const sysDef of CAMPUS_SYSTEMS.filter(s => s.kind === 'spill' || s.kind === 'dag')) {
    const seen = new Set();
    for (const e of [CITY_EDGE, ...CAMPUS_EDGES]) for (const p of offsetPath(e.path, sysDef.off)) {
      const k = p.map(Math.round).join(','); if (seen.has(k)) continue; seen.add(k);
      const y = CY[sysDef.kind];
      cyl(v, 0.85, -y, [p[0], y / 2, p[1]], '#3b3d40', 'y', sysDef.kind);
      cyl(v, 0.95, 0.12, [p[0], 0.08, p[1]], sysDef.kind === 'spill' ? '#6d5a46' : '#4c5f6b', 'y', sysDef.kind);
    }
  }
  // brandposter
  for (const x of [-90, -55, -12, 30, 56]) {
    const z = -4.1;
    cyl(v, 0.18, -CY.sp + 1.3, [x, (CY.sp + 1.3) / 2, z], '#9aa0a8', 'y', 'sp');
    cyl(v, 0.45, 0.5, [x, 1.4, z], '#b3362f', 'y', 'sp');
  }
  addLabel(v, 'Brandpost', 'comp', [-55, 3, -4.1], 'sp');
  // geoenergi: borrhålsfält vid Kemicentrum
  addPipe(v, { to: 'G1', kind: 'geo', pts: [[52, CY.geo, 46], [34, CY.geo, 46]], radius: 0.35, corner: 1, spacing: 3, speed: 4 });
  for (const [bx, bz] of GEO_HOLES) {
    const pts = bz === 46 ? [[bx, -32, bz], [bx, CY.geo, bz]] : [[bx, -32, bz], [bx, CY.geo, bz], [bx, CY.geo, 46]];
    addPipe(v, { to: 'G1', kind: 'geo', pts, radius: 0.2, corner: 1, spacing: 4, speed: 4 });
  }
  addLabel(v, 'Borrhålslager (geoenergi)', 'comp', [45, 2.5, 56], 'geo');

  for (const s of sensors.filter(s => s.mode === 'campus')) addSensor(v, s, s.sys === 'fv' ? 1 : 0.75, true);
}

/* =================== Vy 2: Studiecentrum =================== */
// Meter. Huset x -20..20, z -12..12. Källare y -4..0, plan 1–3 à 4 m, fläktrum på taket.
const BP = [];
const P = (to, kind, pts, radius = 0.16, extra = {}) => BP.push({ to, kind, pts, radius, ...extra });
const VVX_X = { vs1: -15, vs2: -10, vv: -5 };
const FLOORS = [0, 4, 8];
// Fjärrvärme primär
P('B1', 'fvs', [[-34, -0.8, -9], [-3, -0.8, -9]], 0.24);
P('B1', 'fvr', [[-3, -1.4, -8], [-34, -1.4, -8]], 0.24);
for (const x0 of Object.values(VVX_X)) {
  P('B2', 'fvs', [[x0 - 0.3, -0.8, -9], [x0 - 0.3, -0.8, -6.4], [x0 - 0.3, -1.9, -6.4]], 0.13);
  P('B2', 'fvr', [[x0 + 0.3, -1.9, -6.4], [x0 + 0.3, -1.4, -6.4], [x0 + 0.3, -1.4, -8]], 0.13);
}
// VS1 radiatorer
P('B3', 'fvs', [[-15.3, -2.4, -5.4], [-15.3, -2.4, -4], [-17, -2.4, -4], [-17, -2.4, -11], [-17, 8.6, -11]]);
P('B4', 'fvr', [[-16.4, 9.05, -11.4], [-16.4, -3, -11.4], [-16.4, -3, -4.6], [-14.7, -3, -4.6], [-14.7, -3, -5.4]]);
FLOORS.forEach((fl, i) => {
  const f = fl + 0.6, to = i === 0 ? 'B3' : 'B4';
  P(to, 'fvs', [[-17, f, -11], [18, f, -11]]);
  P(to, 'fvr', [[18, f + 0.45, -11.4], [-16.4, f + 0.45, -11.4]]);
});
// VS2 ventilation
P('B5', 'fvs', [[-10.3, -2.4, -5.4], [-10.3, -2.4, -3], [-10.3, 13.2, -3], [-10.3, 13.2, 3.4], [6, 13.2, 3.4]]);
P('B5', 'fvr', [[6, 12.7, 4.6], [-9.7, 12.7, 4.6], [-9.7, -3, 4.6], [-9.7, -3, -5.4]]);
// Tappvarmvatten + VVC
P('B6', 'vv', [[-5.3, -2.4, -5.4], [-5.3, -2.4, 6], [-5.3, 9.8, 6]]);
P('B6', 'vvc', [[-4.7, 9.8, 6.5], [-4.7, -3, 6.5], [-4.7, -3, -5.4]]);
for (const fl of FLOORS) {
  P('B6', 'vv', [[-5.3, fl + 2.2, 6], [3, fl + 2.2, 6]]);
  P('B6', 'vvc', [[3, fl + 1.8, 6.5], [-4.7, fl + 1.8, 6.5]]);
}
// Kallvatten: in till huset, till VVX3 och upp i schaktet till tappställena
P('B2', 'kv', [[-34, -3.5, -2], [-6.2, -3.5, -2], [-6.2, -3.5, -6], [-5.4, -3.5, -6]]);
P('B6', 'kv', [[-12, -3.5, -2], [-12, -3.5, 7.2], [-5.9, -3.5, 7.2], [-5.9, 10.6, 7.2]]);
for (const fl of FLOORS) P('B6', 'kv', [[-5.9, fl + 2.6, 7.2], [3, fl + 2.6, 7.2]]);
// Fjärrkyla primär + VVX4 + kylbafflar
P('B7', 'fks', [[-34, -0.3, -10], [-7.8, -0.3, -10], [-7.8, -1.9, -10]], 0.2);
P('B7', 'fkr', [[-7.2, -1.9, -10.4], [-7.2, -1.15, -10.4], [-34, -1.15, -10.4]], 0.2);
P('B7', 'fks', [[-7.8, -3.4, -9.4], [-7.8, -3.4, -8.6], [-7.8, 11.3, -8.6]], 0.14);
P('B7', 'fkr', [[-7.2, 11.0, -9.0], [-7.2, -3.4, -9.0], [-7.2, -3.4, -9.4]], 0.14);
for (const fl of FLOORS) {
  P('B7', 'fks', [[-7.8, fl + 3.3, -8.6], [16, fl + 3.3, -8.6]], 0.12);
  P('B7', 'fkr', [[16, fl + 3.0, -9.0], [-7.2, fl + 3.0, -9.0]], 0.12);
}
// Sprinkler
P('B8', 'sp', [[-34, -2.6, 10.5], [-1, -2.6, 10.5], [-1, 11.6, 10.5]], 0.2, { speed: 0.4 });
for (const fl of FLOORS) {
  const y = fl + 3.6;
  P('B8', 'sp', [[-18, y, 10.5], [18, y, 10.5]], 0.13, { speed: 0.4 });
  for (const x of [-14, -4, 6, 12]) P('B8', 'sp', [[x, y, 10.5], [x, y, -10]], 0.09, { speed: 0.4 });
}
// Spillvatten: stam från WC, bottenledning under källargolvet, golvbrunn i undercentralen
P('B9', 'spill', [[4.8, 12.8, 7.6], [4.8, -4.4, 7.6], [4.8, -4.4, 9.2], [-34, -4.8, 9.2]], 0.24);
for (const fl of FLOORS) P('B9', 'spill', [[3.8, fl + 0.5, 6.8], [3.8, fl + 0.3, 7.6], [4.8, fl + 0.3, 7.6]], 0.16);
P('B2', 'spill', [[-13, -3.95, -3], [-13, -4.4, -3], [-13, -4.4, 9.2]], 0.16);
// Dagvatten: takbrunnar, invändigt stuprör, kondensavlopp, dränering och pumpgrop
for (const z of [-8, 8]) P('B10', 'dag', [[16, 12.1, z], [16, 11.6, z], [18.6, 11.6, z], [18.6, 11.6, 0]], 0.18);
P('B10', 'dag', [[18.6, 11.6, 0], [18.6, -4.4, 0], [34, -4.8, 0]], 0.22);
P('B10', 'dag', [[9, 12.4, 5.6], [9, 12.4, 8], [15.5, 12.4, 8]], 0.08);
P('B11', 'dag', [[-21, -4.3, 13], [-21, -4.3, -13], [21, -4.3, -13], [21, -4.3, 0], [22.5, -4.3, 0]], 0.14);
P('B11', 'dag', [[-21, -4.3, 13], [21, -4.3, 13], [21, -4.3, 0]], 0.14);

{
  const v = VIEWS.building = newView({ pos: [-46, 28, 52], target: [-4, 3, -1] }, { pos: [-3, 5, 72], target: [-3, 5, 0] });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 80), new THREE.MeshStandardMaterial({ color: '#14171b', transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; v.scene.add(ground);
  for (const y of [-4, 0, 4, 8, 12]) box(v, [40, 0.15, 24], [0, y, 0], { opacity: y === 0 ? 0.1 : 0.15, edges: '#596173', edgeOpacity: 0.7 });
  box(v, [40, 16, 24], [0, 4, 0], { opacity: 0.04, edges: '#8a93a6', edgeOpacity: 0.55 });
  box(v, [18, 4, 12], [-11, -2, -6], { opacity: 0.05, edges: '#c4a45a', edgeOpacity: 0.5 });
  box(v, [12, 3, 8], [8, 13.5, 4], { opacity: 0.07, edges: '#8a93a6' });
  addLabel(v, 'Studiecentrum (illustrativ installation)', 'bld', [0, 18, 0]);
  for (const [t, y] of [['Källare', -2], ['Plan 1', 2], ['Plan 2', 6], ['Plan 3', 10], ['Fläktrum', 14]]) addLabel(v, t, 'bld', [22.5, y, 12]);

  // undercentralen
  const vvx = (x0, z0, name, sys) => {
    box(v, [0.9, 2.0, 1.2], [x0, -2.9, z0], { color: '#9aa3ad', opacity: 1, edges: '#d8dde3', metal: 0.7, sys });
    for (let i = 0; i < 6; i++) box(v, [0.95, 0.05, 1.25], [x0, -3.7 + i * 0.32, z0], { color: '#6f7780', opacity: 1, edges: null, metal: 0.7, sys });
    addLabel(v, name, 'comp', [x0, -0.6, z0 + 1.4], sys);
  };
  vvx(-15, -6, 'VVX1 radiatorer', 'fv'); vvx(-10, -6, 'VVX2 ventilation', 'fv'); vvx(-5, -6, 'VVX3 tappvarmvatten', 'vv');
  vvx(-7.5, -10, 'VVX4 kyla', 'kyla');
  box(v, [0.8, 0.6, 0.5], [-24, -0.3, -9], { color: '#2d6cb3', opacity: 1, edges: '#9cc3f0', sys: 'fv' });
  addLabel(v, 'Energimätare', 'comp', [-24, 0.9, -9.6], 'fv');
  for (const x of [-30, -21]) { cyl(v, 0.3, 0.7, [x, -0.8, -9], '#b3362f', 'z', 'fv'); cyl(v, 0.3, 0.7, [x, -1.4, -8], '#b3362f', 'z', 'fv'); }
  addLabel(v, 'Fjärrvärme + fjärrkyla in', 'comp', [-34, 1.4, -9.5]);
  cyl(v, 0.32, 0.8, [-17, -2.4, -7.5], '#3c7d4f', 'z', 'fv'); addLabel(v, 'P1', 'comp', [-17, -1.6, -7.5], 'fv');
  cyl(v, 0.32, 0.8, [-10.3, -1.2, -3], '#3c7d4f', 'y', 'fv'); addLabel(v, 'P2', 'comp', [-10.3, -0.4, -2.4], 'fv');
  cyl(v, 0.28, 0.7, [-4.7, -3, 0], '#3c7d4f', 'z', 'vv');
  cyl(v, 0.6, 2.2, [-18.6, -2.9, -2], '#a33b3b', 'y', 'fv'); addLabel(v, 'Expansionskärl', 'comp', [-18.6, -1.4, -2], 'fv');
  addLabel(v, 'Kallvatten in', 'comp', [-31, -2.8, -2], 'kv');
  // radiatorer, kylbafflar, tappställen
  for (const fl of FLOORS) for (const x of [-10, -2, 6, 14])
    box(v, [2.6, 0.7, 0.14], [x, fl + 2.0, -11.75], { color: '#d9dde2', opacity: 0.9, edges: '#ffffff', edgeOpacity: 0.3, sys: 'fv' });
  addLabel(v, 'Radiatorer', 'comp', [14, 10.9, -11.7], 'fv');
  for (const fl of FLOORS) for (const x of [-2, 6, 14])
    box(v, [2.4, 0.25, 1.2], [x, fl + 2.75, -8.8], { color: '#6fd3c0', opacity: 0.55, edges: '#a8efe2', edgeOpacity: 0.5, sys: 'kyla' });
  addLabel(v, 'Kylbafflar', 'comp', [14, 11.2, -8.8], 'kyla');
  for (const fl of FLOORS) box(v, [1.4, 1, 1], [3.8, fl + 0.9, 6.3], { color: '#e6e8ea', opacity: 0.85, edges: '#ffffff', edgeOpacity: 0.3 });
  addLabel(v, 'WC / tappställen', 'comp', [3.8, 11.3, 5.6]);
  // sprinkler: central + huvuden
  box(v, [1.2, 1.6, 0.8], [-1, -3.0, 9.8], { color: '#a33b3b', opacity: 1, edges: '#e08a8a', sys: 'sp' });
  addLabel(v, 'Sprinklercentral', 'comp', [-1, -1.6, 9.2], 'sp');
  const headGeo = new THREE.ConeGeometry(0.18, 0.35, 8), headMat = new THREE.MeshStandardMaterial({ color: '#e0e3e7', metalness: 0.6 });
  for (const fl of FLOORS) for (const x of [-14, -4, 6, 12]) for (const z of [6, 1, -4, -9]) {
    const h = new THREE.Mesh(headGeo, headMat); h.position.set(x, fl + 3.35, z); h.rotation.x = Math.PI; v.scene.add(h); v.sysObjs.push({ sys: 'sp', obj: h });
  }
  addLabel(v, 'Sprinklerrör', 'comp', [-18, 11.9, 10.5], 'sp');
  // spillvatten, dagvatten
  addLabel(v, 'Spillvattenstam', 'comp', [4.8, 13.4, 7.6], 'spill');
  addLabel(v, 'Spillvatten ut', 'comp', [-31, -4.1, 9.6], 'spill');
  box(v, [0.6, 0.1, 0.6], [-13, -3.93, -3], { color: '#444', opacity: 1, edges: '#888', sys: 'spill' });
  addLabel(v, 'Golvbrunn', 'comp', [-13, -3.4, -3], 'spill');
  for (const z of [-8, 8]) cyl(v, 0.35, 0.15, [16, 12.15, z], '#5f7a8a', 'y', 'dag');
  addLabel(v, 'Takbrunnar', 'comp', [16, 12.9, -8], 'dag');
  addLabel(v, 'Dagvatten ut', 'comp', [31, -4.1, 0.6], 'dag');
  cyl(v, 0.9, 1.6, [22.5, -4.6, 0], '#3b4a55', 'y', 'dag'); addLabel(v, 'Pumpgrop', 'comp', [24.5, -3.2, 0], 'dag');
  addLabel(v, 'Dränering runt grunden', 'comp', [-21, -4.0, -13], 'dag');
  // ventilationsaggregat
  box(v, [1.2, 1.8, 2.6], [6.9, 13.2, 4], { color: '#b48a3c', opacity: 1, edges: '#e0c07a', metal: 0.6, sys: 'fv' });
  box(v, [5, 2.4, 3], [10.2, 13.4, 4], { color: '#5d646e', opacity: 0.7, edges: '#a9b0ba' });
  addLabel(v, 'Ventilationsaggregat LB01', 'comp', [10.2, 15.6, 4]);

  for (const p of BP) addPipe(v, { ...p, corner: 0.5, spacing: 1.3, speed: p.speed ?? 2.2 });
  for (const s of sensors.filter(s => s.mode === 'building')) addSensor(v, s, 0.22, false);
}

export { VIEWS, offsetPath, CAMPUS_EDGES, CITY_EDGE, CAMPUS_SYSTEMS, CAMPUS_BUILDINGS, GEO_HOLES };
