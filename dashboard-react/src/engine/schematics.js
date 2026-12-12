// Scheman som SVG-strängar. Flyttat ordagrant från dashboard/index.html.
import { KIND, sensors, sensorById } from './model.js';
import { offsetPath, CAMPUS_EDGES, CITY_EDGE, CAMPUS_SYSTEMS, CAMPUS_BUILDINGS, GEO_HOLES } from './views.js';
const svgLine = (to, kind, pts, w = 2) => `<polyline data-to="${to}" data-k="${kind}" points="${pts.map(p => p.map(n => +n.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${KIND[kind].color}" stroke-width="${w}" stroke-linejoin="round"/>`;
const svgTxt = (x, y, t, a = 'start', c = '#9c9c9c', s = 8) => `<text x="${x}" y="${y}" fill="${c}" font-size="${s}" text-anchor="${a}" pointer-events="none">${t}</text>`;
const svgNode = (id, x, y, left = false, r = 5.5, fs = 8.5) => `<g class="node" data-id="${id}" data-sys="${sensorById[id].sys}"><circle cx="${x}" cy="${y}" r="${r}" fill="#0aac23" stroke="#191919" stroke-width="2"/>${svgTxt(left ? x - r - 2 : x + r + 2, y - r, id + (sensorById[id].live ? ' · live' : ''), left ? 'end' : 'start', '#efefef', fs)}</g>`;

function campusSchematic() {
  const SX = x => (x + 112) * 340 / 204, SY = z => (z + 58) * 210 / 116;
  let h = '';
  for (const b of CAMPUS_BUILDINGS) h += `<rect x="${SX(b.c[0] - b.s[0] / 2)}" y="${SY(b.c[1] - b.s[1] / 2)}" width="${b.s[0] * 340 / 204}" height="${b.s[1] * 210 / 116}" rx="2" fill="${b.enter ? '#2b3a4d' : '#2a2c31'}" stroke="${b.enter ? '#9cc3f0' : '#4a4e57'}" ${b.enter ? 'class="node" data-enter="building"' : ''}/>
    ${svgTxt(SX(b.c[0]), SY(b.c[1]) + 3, b.name.split(' ')[0], 'middle', '#9c9c9c', 7.5)}`;
  for (const sd of CAMPUS_SYSTEMS) for (const e of (sd.city ? [CITY_EDGE, ...CAMPUS_EDGES] : CAMPUS_EDGES))
    h += svgLine(sd.sensor(e), sd.kind, offsetPath(e.path, sd.off).map(p => [SX(p[0]), SY(p[1])]), 1.2);
  h += svgLine('G1', 'geo', [[SX(52), SY(46)], [SX(34), SY(46)]], 1.2);
  for (const [bx, bz] of GEO_HOLES) h += `<circle data-sys="geo" cx="${SX(bx)}" cy="${SY(bz)}" r="1.6" fill="${KIND.geo.color}"/>`;
  for (const s of sensors.filter(s => s.mode === 'campus'))
    h += svgNode(s.id, SX(s.pos3[0]), SY(s.pos3[2]), false, s.sys === 'fv' ? 4.5 : 3.5, 7);
  return h;
}
function buildingSchematic() {
  let h = '';
  h += svgTxt(6, 10, 'Fjärrkyla') + svgTxt(6, 30, 'Fjärrvärme');
  h += svgLine('B7', 'fks', [[6, 14], [306, 14], [306, 72]]) + svgLine('B7', 'fkr', [[318, 72], [318, 22], [6, 22]]);
  h += svgLine('B1', 'fvs', [[6, 36], [244, 36]]) + svgLine('B1', 'fvr', [[256, 50], [6, 50]]);
  h += `<rect x="36" y="29" width="18" height="28" rx="2" fill="#2d6cb3" stroke="#9cc3f0"/>` + svgTxt(45, 66, 'EM', 'middle');
  const units = [
    [96, 'VVX1', 'B3', 'fvs', 'fvr', 'Radiatorer', 'plan 1–3', 'B2'],
    [156, 'VVX2', 'B5', 'fvs', 'fvr', 'Värmebatteri', 'LB01', 'B2'],
    [216, 'VVX3', 'B6', 'vv', 'vvc', 'Tappställen', 'VV / VVC', 'B2'],
    [296, 'VVX4', 'B7', 'fks', 'fkr', 'Kylbafflar', 'plan 1–3', null],
  ];
  for (const [x, name, to, k1, k2, c1, c2, prim] of units) {
    if (prim) h += svgLine(prim, 'fvs', [[x + 5, 36], [x + 5, 72]]) + svgLine(prim, 'fvr', [[x + 17, 72], [x + 17, 50]]);
    h += `<rect x="${x}" y="72" width="22" height="32" rx="2" fill="#3a3f46" stroke="#d8dde3"/>`;
    for (let i = 1; i < 6; i++) h += `<line x1="${x + 2}" x2="${x + 20}" y1="${72 + i * 5.3}" y2="${72 + i * 5.3}" stroke="#6f7780"/>`;
    h += svgTxt(x + 24, 80, name, 'start', '#9c9c9c', 7);
    h += svgLine(to, k1, [[x + 5, 104], [x + 5, 150]]) + svgLine(to, k2, [[x + 17, 150], [x + 17, 104]]);
    h += `<circle cx="${x + 5}" cy="126" r="4.5" fill="#191919" stroke="#3c7d4f" stroke-width="1.5"/><path d="M${x + 3} 123.5 L${x + 7.5} 126 L${x + 3} 128.5 Z" fill="#3c7d4f"/>`;
    h += `<rect x="${x - 14}" y="150" width="50" height="22" rx="2" fill="#2a2c31" stroke="#4a4e57"/>` + svgTxt(x + 11, 159, c1, 'middle', '#efefef') + svgTxt(x + 11, 168, c2, 'middle');
  }
  h += svgLine('B2', 'kv', [[394, 136], [262, 136], [262, 98], [238, 98]]) + svgTxt(394, 131, 'KV in', 'end');
  h += svgLine('B6', 'kv', [[262, 136], [262, 150]]);
  h += `<rect x="20" y="84" width="10" height="22" rx="4" fill="#a33b3b"/>` + svgTxt(25, 115, 'Exp.', 'middle');
  // sprinkler, spill, dag
  h += svgTxt(6, 191, 'Brandvatten in') + svgLine('B8', 'sp', [[6, 196], [120, 196]]);
  h += `<rect x="56" y="189" width="16" height="14" rx="2" fill="#a33b3b"/>` + svgTxt(64, 212, 'Larmventil', 'middle', '#9c9c9c', 7);
  h += `<rect x="120" y="186" width="72" height="20" rx="2" fill="#2a2c31" stroke="#4a4e57"/>` + svgTxt(156, 199, 'Sprinkler plan 1–3', 'middle', '#efefef');
  h += `<rect x="120" y="212" width="72" height="20" rx="2" fill="#2a2c31" stroke="#4a4e57"/>` + svgTxt(156, 225, 'WC, golvbrunnar', 'middle', '#efefef');
  h += svgLine('B9', 'spill', [[192, 222], [394, 222]]) + svgTxt(394, 233, 'Spillvatten ut', 'end');
  h += `<rect x="120" y="238" width="72" height="20" rx="2" fill="#2a2c31" stroke="#4a4e57"/>` + svgTxt(156, 251, 'Tak, dränering', 'middle', '#efefef');
  h += svgLine('B10', 'dag', [[192, 248], [394, 248]]) + svgTxt(394, 259, 'Dagvatten ut', 'end');
  h += svgNode('B1', 74, 43) + svgNode('B2', 80, 122, true) + svgNode('B3', 92, 140, true) + svgNode('B4', 78, 161, true)
     + svgNode('B5', 184, 126) + svgNode('B6', 244, 126) + svgNode('B7', 324, 126) + svgNode('B8', 96, 196)
     + svgNode('B9', 290, 222) + svgNode('B10', 250, 248) + svgNode('B11', 330, 248);
  h += svgTxt(394, 8, 'Principschema, typisk uppbyggnad (illustrativ)', 'end', '#6f7378', 7.5);
  return h;
}
export { campusSchematic, buildingSchematic };
