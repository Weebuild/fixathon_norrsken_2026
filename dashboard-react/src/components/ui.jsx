import { useState, useRef, useSyncExternalStore } from 'react';
import { store } from '../engine/engine.js';
import { HIST, fmtNum } from '../engine/model.js';

export const useEngine = () => useSyncExternalStore(store.subscribe, store.getVersion);

export function StatusBadge({ st, size = 'md' }) {
  return (
    <span className={`badge badge-${size}`} style={{ '--c': st.color }}>
      <i aria-hidden>{st.icon}</i>{st.label}
    </span>
  );
}

export function Seg({ value, onChange, options, size }) {
  return (
    <div className={`seg${size ? ' seg-' + size : ''}`} role="tablist">
      {options.map(o => (
        <button key={o.value} role="tab" aria-selected={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Section({ title, aside, children, className = '' }) {
  return (
    <section className={`section ${className}`}>
      {(title || aside) && <header className="section-head"><h3>{title}</h3>{aside}</header>}
      {children}
    </section>
  );
}

const W = 360, H = 88, P = { l: 30, r: 8, t: 8, b: 16 };

function useHover() {
  const [hx, setHx] = useState(null);
  const ref = useRef(null);
  const onMove = e => { const r = ref.current.getBoundingClientRect(); setHx((e.clientX - r.left) * (W / r.width)); };
  return { ref, hx, bind: { ref, onMouseMove: onMove, onMouseLeave: () => setHx(null) } };
}

// Linjediagram för de senaste 60 s (HIST punkter à 0,5 s), med hovring.
export function LineChart({ title, values, times, min, max, unit, digits = 1, color = 'var(--accent)', threshold }) {
  const { hx, bind } = useHover();
  if (values.length) {
    const lo = Math.min(min ?? Infinity, ...values), hi = Math.max(max ?? -Infinity, ...values);
    min = lo; max = hi === lo ? lo + 1 : hi;
  } else { min = min ?? 0; max = max ?? 1; }
  const x = i => P.l + (i / (HIST - 1)) * (W - P.l - P.r);
  const y = v => P.t + (1 - (v - min) / (max - min)) * (H - P.t - P.b);
  const off = HIST - values.length, li = values.length - 1;
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i + off).toFixed(1)},${y(v).toFixed(1)}`).join('');
  let hover = null;
  if (hx !== null && values.length) {
    const i = Math.max(0, Math.min(li, Math.round((hx - P.l) / (W - P.l - P.r) * (HIST - 1)) - off));
    hover = { i, cx: x(i + off), cy: y(values[i]), v: values[i], ago: Math.round((Date.now() - times[i]) / 1000) };
  }
  return (
    <figure className="chart">
      <figcaption><span>{title}</span><b>{values.length ? `${values[li].toFixed(digits)} ${unit}` : '–'}</b></figcaption>
      <div className="plot"><svg viewBox={`0 0 ${W} ${H}`} {...bind}>
        {[min, (min + max) / 2, max].map((v, k) => (
          <g key={k}><line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} className="grid" /><text x={P.l - 5} y={y(v) + 3} className="tick" textAnchor="end">{v.toFixed(0)}</text></g>
        ))}
        {threshold !== undefined && threshold > min && threshold < max && (
          <g><line x1={P.l} x2={W - P.r} y1={y(threshold)} y2={y(threshold)} className="thr" /><text x={W - P.r} y={y(threshold) - 4} className="tick" textAnchor="end">larmgräns</text></g>
        )}
        <text x={P.l} y={H - 3} className="tick">−60 s</text><text x={W - P.r} y={H - 3} className="tick" textAnchor="end">nu</text>
        {values.length > 1 && <path d={d} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
        {values.length > 0 && !hover && <circle cx={x(li + off)} cy={y(values[li])} r="3.5" fill={color} stroke="var(--panel)" strokeWidth="2" />}
        {hover && <g><line x1={hover.cx} x2={hover.cx} y1={P.t} y2={H - P.b} className="cross" /><circle cx={hover.cx} cy={hover.cy} r="4" fill={color} stroke="var(--panel)" strokeWidth="2" /></g>}
        <rect x={P.l} y="0" width={W - P.l - P.r} height={H} fill="transparent" />
      </svg>
      {hover && <div className="tip" style={{ left: `${hover.cx / W * 100}%`, top: `${hover.cy / H * 100}%` }}><b>{hover.v.toFixed(digits)} {unit}</b> · för {hover.ago} s sedan</div>}
      </div>
    </figure>
  );
}

// Dygnsflöde från vattenmätaren (48 halvtimmar), nattfönstret 02–04 markerat.
export function FlowChart({ title, pts, baseline }) {
  const { hx, bind } = useHover();
  const N = 48, vals = pts.map(p => p.v), max = Math.max(1e-3, ...vals, baseline ?? 0) * 1.1;
  const step = (W - P.l - P.r) / (N - 1), off = N - pts.length;
  const x = i => P.l + (i + off) * step, y = v => P.t + (1 - v / max) * (H - P.t - P.b);
  let hover = null;
  if (hx !== null && pts.length) {
    const i = Math.max(0, Math.min(pts.length - 1, Math.round((hx - P.l) / step) - off)), p = pts[i];
    hover = { cx: x(i), cy: y(p.v), p };
  }
  const hh = h => `${String(Math.floor(h)).padStart(2, '0')}:${h % 1 ? '30' : '00'}`;
  return (
    <figure className="chart">
      <figcaption><span>{title}</span><b>{pts.length ? `${fmtNum(pts[pts.length - 1].v, 2)} m³/h` : '–'}</b></figcaption>
      <div className="plot"><svg viewBox={`0 0 ${W} ${H}`} {...bind}>
        {pts.map((p, i) => p.h >= 2 && p.h < 4 && <rect key={'n' + i} x={x(i) - step / 2} y={P.t} width={step} height={H - P.t - P.b} className="night" />)}
        {[0, max / 2, max].map((v, k) => (
          <g key={k}><line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} className="grid" /><text x={P.l - 5} y={y(v) + 3} className="tick" textAnchor="end">{fmtNum(v, v < 2 && v > 0 ? 1 : 0)}</text></g>
        ))}
        {baseline != null && <g><line x1={P.l} x2={W - P.r} y1={y(baseline)} y2={y(baseline)} className="base" /><text x={W - P.r} y={y(baseline) - 4} className="tick" textAnchor="end">normalt nattflöde</text></g>}
        {pts.map((p, i) => p.h % 6 === 0 && <text key={'h' + i} x={x(i)} y={H - 3} className="tick" textAnchor="middle">{hh(p.h)}</text>)}
        {pts.length > 1 && <path d={pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('')} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />}
        {hover && <g><line x1={hover.cx} x2={hover.cx} y1={P.t} y2={H - P.b} className="cross" /><circle cx={hover.cx} cy={hover.cy} r="4" fill="var(--accent)" stroke="var(--panel)" strokeWidth="2" /></g>}
        <rect x={P.l} y="0" width={W - P.l - P.r} height={H} fill="transparent" />
      </svg>
      {hover && <div className="tip" style={{ left: `${hover.cx / W * 100}%`, top: `${hover.cy / H * 100}%` }}><b>{fmtNum(hover.p.v, 2)} m³/h</b> · kl {hh(hover.p.h)}</div>}
      </div>
    </figure>
  );
}
