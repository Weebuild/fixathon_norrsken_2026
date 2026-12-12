import { useEffect, useRef, useState } from 'react';
import { BOARDS, boardsUi, sensorIdFor, connectSerial, calibrate, toggleFake, simTap, setSensitivity, resetCounters } from '../engine/boards.js';
import { fmtNum } from '../engine/model.js';
import { Section } from './ui.jsx';

// Uppdaterar kortpanelerna 10 gånger per sekund (tube_sound kommer var 100 ms).
function useFastTick(ms = 100) {
  const [, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set(n => n + 1), ms); return () => clearInterval(t); }, [ms]);
}

function boardState(b) {
  const on = b.active(), peer = b.peer() && !b.detected;
  if (!on) return { cls: 'off', txt: b.connected ? 'Väntar på data' : b.fake ? 'Startar demo' : 'Ej anslutet', on, peer };
  if (b.calibrating) return { cls: 'learn', txt: 'Lär sig flödet', on, peer };
  if (b.detected) return { cls: 'tap', txt: 'Knack / ljud', on, peer };
  if (peer) return { cls: 'peer', txt: `Larm från kort ${b.peerFrom}`, on, peer };
  return { cls: 'ok', txt: 'Flöde normalt', on, peer };
}

function drawChart(cv, b, now) {
  const W = cv.clientWidth, H = cv.clientHeight, dpr = devicePixelRatio || 1;
  if (!W) return;
  if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  const pts = b.pts;
  let hi = 100; for (const p of pts) hi = Math.max(hi, p.v, (p.thr ?? 0) * 1.15);
  b.hiS = b.hiS ? b.hiS + (hi - b.hiS) * 0.08 : hi;
  const top = b.hiS * 1.1;
  const x = t => W - (now - t) / b.win * W, y = v => H - 4 - (v / top) * (H - 10);
  c.strokeStyle = '#1f2226'; c.lineWidth = 1;
  for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(0, H * i / 4); c.lineTo(W, H * i / 4); c.stroke(); }
  for (let i = 1; i < pts.length; i++) {
    if (!pts[i].det && !pts[i].peer) continue;
    c.fillStyle = pts[i].det ? 'rgba(220,60,61,0.22)' : 'rgba(182,148,245,0.16)';
    c.fillRect(x(pts[i - 1].t), 0, Math.max(1, x(pts[i].t) - x(pts[i - 1].t)), H);
  }
  const line = (key, color, dash, w) => {
    c.beginPath(); c.setLineDash(dash); c.strokeStyle = color; c.lineWidth = w; let started = false;
    for (const p of pts) { if (p[key] == null) continue; const X = x(p.t), Y = y(p[key]); started ? c.lineTo(X, Y) : c.moveTo(X, Y); started = true; }
    c.stroke(); c.setLineDash([]);
  };
  line('flow', '#6b7079', [], 1.2);
  line('thr', '#e0a524', [4, 4], 1.5);
  line('v', b.color, [], 2);
  if (pts.length) { const p = pts[pts.length - 1]; c.fillStyle = p.det ? '#ef4444' : b.color; c.beginPath(); c.arc(x(p.t), y(p.v), 3.5, 0, 7); c.fill(); }
  else { c.fillStyle = '#6b7079'; c.font = '12px system-ui, sans-serif'; c.textAlign = 'center';
    c.fillText(b.connected ? 'Väntar på tube_sound från kortet…' : `Anslut kort ${b.name} eller starta demo`, W / 2, H / 2 + 4); }
}

// Spegel av kortets 80x160-skärm (drawScreen() i firmware).
function drawScreen(cv, b, on, peer) {
  const c = cv.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, 80, 160);
  if (!on) { c.fillStyle = '#444'; c.font = '9px monospace'; c.fillText('ingen data', 12, 82); return; }
  const col = b.calibrating ? '#ffff00' : b.detected ? '#ff0000' : peer ? '#ff00ff' : '#00ff00';
  c.fillStyle = col; c.fillRect(0, 0, 80, 26);
  c.fillStyle = '#000'; c.font = 'bold 13px monospace';
  c.fillText(b.calibrating ? 'LEARN..' : b.detected ? 'TAP!' : peer ? 'PIPE!' : 'FLOW OK', 4, 18);
  c.font = '8px monospace'; c.fillStyle = '#fff'; c.fillText(peer ? `FROM ${b.peerFrom}` : 'LEVEL', 4, 41);
  c.fillStyle = '#00ffff'; c.font = 'bold 14px monospace'; c.fillText(String(Math.round(+b.last?.level || 0)), 4, 60);
  const full = b.thr ? b.thr * 2 : 3000, bw = Math.max(0, Math.min(72, (+b.last?.level || 0) / full * 72));
  c.fillStyle = '#0000ff'; c.fillRect(4, 66, 72, 1);
  c.fillStyle = b.detected ? '#ff0000' : '#00ff00'; c.fillRect(4, 68, bw, 10);
  if (b.thr) { c.fillStyle = '#ffff00'; c.fillRect(40, 66, 2, 14); }
  c.fillStyle = '#fff'; c.font = '8px monospace';
  c.fillText('FLOW', 4, 95); c.fillText(b.flow == null ? '--' : String(Math.round(b.flow)), 4, 105);
  c.fillText('TAPS', 4, 119); c.fillText(String(b.taps), 4, 129);
  c.fillText('ALL EVENTS', 4, 143); c.fillText(String(b.events), 4, 153);
}

function BoardCard({ b }) {
  const chart = useRef(null), screen = useRef(null);
  const now = Date.now();
  if (now - b.rateT >= 1000) { b.rate = b.rateT ? b.rateN * 1000 / (now - b.rateT) : 0; b.rateN = 0; b.rateT = now; }
  const st = boardState(b);
  useEffect(() => {
    let raf = 0, last = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const t = Date.now(), s2 = boardState(b);
      if (chart.current) drawChart(chart.current, b, t);
      if (screen.current && t - last > 100) { last = t; drawScreen(screen.current, b, s2.on, s2.peer); }
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [b]);
  const col = !st.on ? null : b.calibrating ? '#ffa000' : b.detected ? '#ff2020' : st.peer ? '#d040ff' : null;
  const flash = now - b.flashAt < 600;
  return (
    <div className={`board${flash ? ' flash' : ''}`} style={{ '--bc': b.color }}>
      <div className="board-head">
        <div><b>Kort {b.name}</b><span className="muted"> · sensor {sensorIdFor(b)}</span></div>
        <span className={`state state-${st.cls}`}>{st.txt}</span>
      </div>
      <canvas ref={chart} className="board-chart" onClick={() => simTap(b)} title={b.fake ? 'Klicka för att knacka på röret vid det här kortet' : undefined} />
      <div className="board-body">
        <canvas ref={screen} className="board-screen" width="80" height="160" aria-label="Kortets skärm" />
        <div className="board-info">
          <div className="hw">
            <div className="ledgrid">{Array.from({ length: 9 }, (_, i) => {
              const bg = !st.on ? '#1a1b1e' : col ?? (i === 4 ? '#00b030' : '#1a1b1e');
              return <i key={i} style={{ background: bg, boxShadow: bg === '#1a1b1e' ? 'none' : `0 0 6px ${bg}` }} />;
            })}</div>
            <span className="muted small">LED-grid och knapp, speglat från kortet</span>
          </div>
          <dl className="kv">
            <dt>Ljud</dt><dd>{b.last ? fmtNum(+b.last.level) : '–'}</dd>
            <dt>Knack / ljud</dt><dd>{st.on || b.events ? `${b.taps} / ${b.events}` : '–'}</dd>
            <dt>Fukt</dt><dd>{b.hum != null ? `${fmtNum(b.hum, 1)} %` : '–'}</dd>
            <dt>Datatakt</dt><dd>{st.on ? `${fmtNum(b.rate, 0)} rader/s` : '–'}</dd>
          </dl>
          <div className="row gap-6">
            <button className="btn btn-sm" disabled={b.connected} onClick={() => connectSerial(b)}>{b.connected ? 'Ansluten' : 'Anslut USB'}</button>
            <button className="btn btn-sm" onClick={() => calibrate(b)}>Kalibrera</button>
            <button className={`btn btn-sm${b.fake ? ' btn-primary' : ''}`} disabled={b.connected} onClick={() => toggleFake(b)}>{b.fake ? 'Stoppa demo' : 'Demo'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LivePanel() {
  useFastTick();
  const info = boardsUi.pipeInfo;
  const [sens, setSens] = useState(boardsUi.sens);
  return (
    <>
      <Section title="Live från Atech-korten" aside={<span className="muted small">samma rörsystem</span>}>
        <p className="lead">Varje kort lyssnar på röret och larmar själv. När ett kort hör ett knack larmar dashboarden det andra kortet också.</p>
        <ul className="legend-inline">
          <li><i style={{ background: BOARDS[0].color }} />Kort A</li>
          <li><i style={{ background: BOARDS[1].color }} />Kort B</li>
          <li><i className="dash" />Larmgräns</li>
          <li><i style={{ background: '#6b7079' }} />Inlärt flöde</li>
        </ul>
        {BOARDS.map(b => <BoardCard key={b.name} b={b} />)}
        <div className="callout">
          {info?.lead && <b style={{ color: info.color }}>{info.lead} </b>}
          {info?.text ?? 'När ett kort hör ett knack larmar det andra kortet också.'}
        </div>
      </Section>
      <Section title="Inställningar för båda korten">
        <label className="slider">
          <span>Känslighet</span>
          <input type="range" min="1.2" max="10" step="0.1" value={sens} onChange={e => setSens(+e.target.value)}
            onPointerUp={() => setSensitivity(sens)} onKeyUp={() => setSensitivity(sens)} />
          <b>{fmtNum(sens, 1)}</b>
        </label>
        <button className="btn btn-sm" onClick={resetCounters}>Nollställ räknare</button>
      </Section>
    </>
  );
}
