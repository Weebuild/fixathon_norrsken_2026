// Händelserapport: ett utskriftsvänligt dokument (skriv ut eller spara som PDF).
import { SYS, WATER_SYS, fmtNum, fmtL } from './engine/model.js';
import { ui, valvePolicy } from './engine/engine.js';

const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function printReport(s) {
  const t = x => (x ? new Date(x).toLocaleString('sv-SE') : '–');
  const sec = x => (x && s.leakStartAt ? ` (${fmtNum((x - s.leakStartAt) / 1000, 0)} s efter start)` : '');
  const D = ui.assume.D, without = s.estPeak * D * 86400, pol = valvePolicy(s);
  const valve = s.closedAt ? `Stängd ${t(s.closedAt)}${sec(s.closedAt)}, ${s.closedBy === 'auto' ? 'automatiskt (ljud och fukt överens)' : s.closedBy === 'confirmed' ? 'bekräftad av drift' : 'manuellt'}`
    : pol === 'confirm' ? (s.proposedAt ? 'Avstängning föreslagen, inte bekräftad' : 'Öppen')
    : pol === 'auto' ? 'Öppen' : 'Ingen avstängning (larm till drift)';
  const rows = [
    ['Plats', `${s.id} · ${s.name}`],
    ['Anläggning', s.mode === 'campus' ? 'LTH-campus, ledningsnät i mark' : 'Studiecentrum, installationer i huset'],
    ['System', SYS[s.sys].label],
    ['Läckan började', t(s.leakStartAt)],
    ['Upptäckt', `${t(s.detectedAt)}${sec(s.detectedAt)}`],
    ['Ventil', valve],
    ['AI-uppskattat läckflöde', `${fmtNum(s.estPeak, 2)} l/s (${fmtNum(s.estPeak * 60, 1)} l/min)`],
    ...(WATER_SYS.has(s.sys) ? [
      ['Läckt vatten', `ca ${fmtL(s.lostL)} liter`],
      [`Utan sensorer (${D} dygn till upptäckt)`, `ca ${fmtL(without)} liter`],
      ['Sparat', `ca ${fmtL(Math.max(0, without - s.lostL))} liter`],
    ] : [['Påverkan', s.sys === 'geo' ? 'Köldbärare i mark' : 'Fukt- och miljöskada']]),
    ['Mätvärden vid rapporten', `ljud ${fmtNum(s.cur.noise ?? 0, 0)} dB · fukt ${fmtNum(s.cur.hum ?? 0, 0)} % · temperatur ${fmtNum(s.cur.temp ?? 0, 1)} °C`],
    ['Avvikelse från baslinjen', `ljud ${fmtNum(s.zN ?? 0, 1)}× · fukt ${fmtNum(s.zH ?? 0, 1)}× · temperaturfall ${fmtNum(s.zT ?? 0, 1)}× normalt brus`],
    ['Typiska orsaker', SYS[s.sys].issue],
  ];
  let el = document.getElementById('report');
  if (!el) { el = document.createElement('div'); el.id = 'report'; document.body.appendChild(el); }
  el.innerHTML = `
    <header><div><div class="r-brand">Läckagevakt</div><h1>Händelserapport: läcka</h1></div><div class="r-meta">Skapad ${esc(new Date().toLocaleString('sv-SE'))}<br>Rapport ${esc(s.id)}-${esc(new Date(s.leakStartAt ?? Date.now()).toISOString().slice(0, 16).replace(/[-:T]/g, ''))}</div></header>
    <table>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>
    <p class="r-note">Underlag till driften och försäkringsbolaget. Flöde, liter och avvikelser är uppskattningar från sensordata, inte uppmätta med flödesmätare. Ledningsdragningen i demot är illustrativ.</p>`;
  window.print();
}
