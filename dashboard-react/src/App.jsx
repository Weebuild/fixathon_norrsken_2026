import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ui, alerts, METERS, modeSensors, selectedSensor, setMode, select, toggleSchematic, toggleSystem,
  startLeak, stopLeak, closeValve, openValve, valvePolicy, resetAll, emit, runDemo, stopDemo, goHome,
} from './engine/engine.js';
import { printReport } from './report.js';
import { SYS, KIND, SYS_KINDS, SYS_COLOR, MODE_SYS, ALARM_COLOR, statusOf, WATER_SYS, CALIB, sensorById, mean, fmtNum, fmtL } from './engine/model.js';
import { BOARDS, nextBoard, connectSerial, sensorIdFor, isLive, liveConnected, rawLines } from './engine/boards.js';
import { campusSchematic, buildingSchematic } from './engine/schematics.js';
import { createStage } from './engine/stage.js';
import { useEngine, StatusBadge, Seg, Section, LineChart, FlowChart } from './components/ui.jsx';
import { LivePanel } from './components/LivePanel.jsx';

const PLACE = {
  campus: { title: 'LTH-campus', sub: 'Fjärrvärme, fjärrkyla, VA, sprinkler och geoenergi · illustrativ layout', top: 'Ovanifrån', count: 'på campus' },
  building: { title: 'Studiecentrum', sub: 'Alla vattenförande system i huset · typisk uppbyggnad, illustrativ', top: 'Genomskärning', count: 'i Studiecentrum' },
};

/* =================== toppfält =================== */
function TopBar() {
  const sel = selectedSensor(), next = nextBoard(), on = BOARDS.filter(b => b.connected), place = PLACE[ui.mode];
  return (
    <header className="topbar">
      <div className="brand">
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden><path d="M12 2.5c3.6 4.6 6.5 8.4 6.5 11.7A6.5 6.5 0 0 1 5.5 14.2C5.5 10.9 8.4 7.1 12 2.5z" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M8.5 14.5h2l1.2-2.5 1.6 5 1.2-2.5h1" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <span>Läckagevakt</span>
      </div>
      <span className="divider" />
      <div className="place">
        <h1>{place.title}</h1>
        <p>{place.sub}</p>
      </div>
      <span className="spacer" />
      <Seg value={ui.mode} onChange={m => setMode(m)} options={[{ value: 'campus', label: 'Campus' }, { value: 'building', label: 'Studiecentrum' }]} />
      <a className="btn btn-ghost" href="villa.html">Villa</a>
      <span className="divider" />
      <span className={`pill${on.length ? ' pill-on' : ''}`}>
        <i />{on.length ? 'Live · ' + on.map(b => `${b.name} på ${sensorIdFor(b)}`).join(', ') : 'Inget kort anslutet'}
      </span>
      <button className="btn btn-primary" disabled={!next} onClick={() => connectSerial(next)}>{next ? `Anslut kort ${next.name}` : 'Båda korten anslutna'}</button>
      <button className={`btn${sel.leakTarget ? ' btn-danger-solid' : ' btn-danger'}`} onClick={() => (sel.leakTarget ? stopLeak(sel) : startLeak(sel))}>
        {sel.leakTarget ? `Stoppa läcka · ${sel.id}` : `Simulera läcka · ${sel.id}`}
      </button>
      <button className={`btn${ui.demo ? ' btn-primary' : ''}`} onClick={() => (ui.demo ? stopDemo() : runDemo())}>{ui.demo ? '■ Stoppa demo' : '▶ Spela upp demo'}</button>
      <button className="btn btn-ghost" onClick={() => { stopDemo(); resetAll(); }}>Återställ</button>
    </header>
  );
}

/* =================== scen + överlägg =================== */
function Stage() {
  const host = useRef(null), labels = useRef(null);
  useEffect(() => createStage(host.current, labels.current), []);
  return (
    <section className="stage">
      <div ref={host} className="three" />
      <div ref={labels} className="labels" />
      <Layers />
      <div className="stage-tools">
        <button className="btn btn-sm" onClick={goHome} title="Visa hela vyn">⟲ Hela vyn</button>
        <Seg size="sm" value={ui.schematic ? 'top' : '3d'} onChange={v => (v === 'top') !== ui.schematic && toggleSchematic()}
          options={[{ value: '3d', label: '3D' }, { value: 'top', label: PLACE[ui.mode].top }]} />
      </div>
      <Schematic />
      {ui.caption && <div className="caption" role="status"><span className="caption-dot" />{ui.caption}</div>}
      <p className="hint">Dra för att rotera · scrolla för att zooma · högerklick för att panorera · klicka på en sensor</p>
    </section>
  );
}

function Layers() {
  const [open, setOpen] = useState(true);
  return (
    <div className={`overlay layers${open ? '' : ' closed'}`}>
      <button className="overlay-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>Ledningssystem</span><span className="chev" aria-hidden>{open ? '−' : '+'}</span>
      </button>
      {open && <>
        <ul>
          {MODE_SYS[ui.mode].map(k => (
            <li key={k}>
              <label className={ui.hidden.has(k) ? 'off' : ''}>
                <input type="checkbox" checked={!ui.hidden.has(k)} onChange={() => toggleSystem(k)} />
                <span className="sws">{SYS_KINDS[k].map(kk => <i key={kk} style={{ background: KIND[kk].color }} />)}</span>
                {SYS[k].label}
              </label>
            </li>
          ))}
          <li className="alarm-row"><span className="sws"><i style={{ background: ALARM_COLOR, width: 22 }} /></span>Ledning med larm</li>
        </ul>
        <p className="fine">{ui.mode === 'building' ? 'Typisk svensk uppbyggnad, inte Studiecentrums verkliga ritning.' : 'Ledningarna ligger i gemensamma stråk på olika djup. Brunnar och brandposter når upp till markytan.'}</p>
      </>}
    </div>
  );
}

function Schematic() {
  const [open, setOpen] = useState(true);
  const ref = useRef(null);
  const html = useMemo(() => (ui.mode === 'campus' ? campusSchematic() : buildingSchematic()), [ui.mode]);
  useEffect(() => {
    const svg = ref.current?.querySelector('svg'); if (!svg) return;
    svg.querySelectorAll('.node[data-id]').forEach(g => {
      const c = g.querySelector('circle'), base = +(c.dataset.r ?? (c.dataset.r = c.getAttribute('r')));
      c.setAttribute('fill', statusOf(sensorById[g.dataset.id].risk).color);
      c.setAttribute('r', g.dataset.id === ui.selected[ui.mode] ? base + 2 : base);
    });
    svg.querySelectorAll('polyline').forEach(pl => pl.setAttribute('stroke', sensorById[pl.dataset.to].risk >= 60 ? ALARM_COLOR : KIND[pl.dataset.k].color));
    svg.querySelectorAll('[data-k]').forEach(el => { el.style.display = ui.hidden.has(KIND[el.dataset.k].sys) ? 'none' : ''; });
    svg.querySelectorAll('[data-sys]').forEach(el => { el.style.display = ui.hidden.has(el.dataset.sys) ? 'none' : ''; });
  });
  const onClick = e => {
    const g = e.target.closest('.node'); if (!g) return;
    g.dataset.enter ? setMode(g.dataset.enter) : select(g.dataset.id);
  };
  return (
    <div className={`overlay schematic${open ? '' : ' closed'}`}>
      <button className="overlay-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>{ui.mode === 'campus' ? 'Schema över ledningsstråken' : 'Principschema'}</span><span className="chev" aria-hidden>{open ? '−' : '+'}</span>
      </button>
      {open && <div ref={ref} onClick={onClick}
        dangerouslySetInnerHTML={{ __html: `<svg viewBox="${ui.mode === 'campus' ? '0 0 340 210' : '0 0 400 262'}" role="img" aria-label="Schema med sensorstatus">${html}</svg>` }} />}
    </div>
  );
}

/* =================== inspektör =================== */
function Summary({ onShow }) {
  const list = modeSensors(), n = Math.min(CALIB, list[0].hist.noise.length);
  const worst = list.reduce((a, s) => (s.risk > a.risk ? s : a), list[0]);
  const st = statusOf(worst.risk), alarms = list.filter(s => s.risk >= 60);
  if (n < CALIB) return (
    <div className="summary s-learn">
      <div className="eyebrow">Kalibrerar</div>
      <div className="summary-title">Sensorerna lär sig sina normalvärden</div>
      <div className="progress"><i style={{ width: `${n / CALIB * 100}%` }} /></div>
      <p className="muted small">{Math.round(n / 2)} av {CALIB / 2} s · varje sensor får en egen baslinje för ljud, fukt, temperatur och vibration</p>
    </div>
  );
  if (worst.risk < 30) return (
    <div className="summary s-ok">
      <div className="eyebrow">Status</div>
      <div className="summary-title">Alla system normala</div>
      <p className="muted small">{list.length} sensorer {PLACE[ui.mode].count} · {MODE_SYS[ui.mode].length} ledningssystem · inga larm</p>
    </div>
  );
  const pol = valvePolicy(worst);
  const valve = worst.valveClosed ? 'Ventilen är stängd' : pol === 'confirm' ? (worst.proposedAt ? 'Avstängning föreslagen, väntar på drift' : 'Ventilen är öppen')
    : pol === 'auto' ? 'Zonventilen stängs när ljud och fukt är överens' : 'Ingen avstängning, larm till drift';
  return (
    <div className={`summary s-${st.key}`} style={{ '--c': st.color }}>
      <div className="eyebrow">{worst.valveClosed ? 'Under kontroll' : alarms.length > 1 ? `${alarms.length} aktiva larm` : 'Larm'}</div>
      <div className="summary-title">{worst.valveClosed ? `Läckan stoppad · ${worst.id}` : `${st.label} · ${worst.id}`}</div>
      <p className="summary-sub">{worst.name}</p>
      <dl className="facts">
        <div><dt>Risk</dt><dd>{worst.risk.toFixed(0)} %</dd></div>
        <div><dt>Läckflöde</dt><dd>{fmtNum(worst.estPeak * 60, 1)} l/min</dd></div>
        <div><dt>Läckt</dt><dd>{fmtL(worst.lostL)} l</dd></div>
      </dl>
      <p className="small">{valve}</p>
      <div className="row gap-6 summary-acts">
          <button className="btn btn-sm" onClick={() => printReport(worst)}>Händelserapport</button>
          <button className="btn btn-sm" onClick={() => { select(worst.id); onShow(); }}>Visa sensor</button>
      </div>
    </div>
  );
}

function Kpis() {
  const list = modeSensors();
  const temp = ui.mode === 'campus'
    ? { k: 'Fjärrvärme fram, medel', v: mean(list.filter(s => s.sys === 'fv' && !(s.live && liveConnected())).map(s => s.cur.temp ?? 0)) }
    : { k: 'Primär framledning B1', v: sensorById.B1.cur.temp ?? 0 };
  return (
    <div className="kpis">
      <div className="kpi"><span>Sensorer online</span><b>{list.length}<small>/{list.length}</small></b></div>
      <div className="kpi"><span>Aktiva larm</span><b className={list.some(s => s.risk >= 60) ? 'bad' : ''}>{list.filter(s => s.risk >= 60).length}</b></div>
      <div className="kpi"><span>{temp.k}</span><b>{temp.v.toFixed(1)}<small>°C</small></b></div>
      <div className="kpi"><span>Högsta läckagerisk</span><b>{Math.max(...list.map(s => s.risk)).toFixed(0)}<small>%</small></b></div>
    </div>
  );
}

function Savings() {
  const a = ui.assume, saved = Math.max(0, a.B * a.L * a.F * (a.D * 86400 - a.H * 3600));
  const set = k => e => { a[k] = +e.target.value || 0; emit(); };
  const s = sensorById[ui.lastIncidentId];
  const fields = [
    ['B', 'Byggnader (Akademiska Hus listar 39 på LTH)', 1], ['L', 'Dolda läckor per byggnad och år', 0.5], ['F', 'Snittflöde per läcka (l/s)', 0.01],
    ['D', 'Dygn till upptäckt utan sensorer', 1], ['H', 'Timmar till avstängning med systemet', 0.5],
  ];
  return (
    <Section title="Vattenbesparing" aside={<span className="muted small">prognos per år, LTH-campus</span>}>
      <div className="hero-num">≈ {fmtL(saved)}<span> liter per år</span></div>
      <p className="muted small">{a.B} byggnader × {fmtNum(a.L, 1)} läckor × {fmtNum(a.F, 2)} l/s × ({a.D} dygn − {fmtNum(a.H, 1)} h). Antaganden, inte uppmätt.</p>
      <p className="source">I Sverige försvinner 17–19 % av dricksvattnet mellan vattenverk och mätare: 19,4 % 2023 och 17,1 % 2024. <a href="https://www.svensktvatten.se/globalassets/dokument/va-statistik-och-rapporter/resultatrapporter/drift/r2025-04-resultatrapport-for-vass-drift-2024.pdf" target="_blank" rel="noreferrer">Svenskt Vatten, VASS Drift 2024</a></p>
      <details className="assume">
        <summary>Ändra antaganden</summary>
        <div className="assume-grid">
          {fields.map(([k, label, step]) => (
            <label key={k}><span>{label}</span><input type="number" min="0" step={step} value={a[k]} onChange={set(k)} /></label>
          ))}
        </div>
      </details>
      {s?.leakStartAt ? <Incident s={s} /> : <p className="empty">Ingen läcka än. Välj en sensor och tryck på Simulera läcka.</p>}
    </Section>
  );
}

function Incident({ s }) {
  const D = ui.assume.D, pol = valvePolicy(s);
  const sec = t => (t ? `${fmtNum((t - s.leakStartAt) / 1000, 0)} s` : 'analyserar…');
  const valve = s.closedAt ? `stängd efter ${sec(s.closedAt)}${s.closedBy === 'auto' ? ', automatiskt' : ', av drift'}`
    : pol === 'confirm' ? (s.proposedAt ? 'föreslagen, väntar på drift' : 'öppen')
    : pol === 'auto' ? (s.critAt && !(s.zN > 3 && s.zH > 3) ? 'öppen, väntar på andra signalen' : 'öppen')
    : 'ingen avstängning, larm till drift';
  const without = s.estPeak * D * 86400;
  return (
    <div className="incident">
      <div className="row between"><div className="incident-title">{s.id} · {s.name}</div><button className="btn btn-sm" onClick={() => printReport(s)}>Rapport</button></div>
      <dl className="rows">
        <dt>AI-uppskattat läckflöde</dt><dd>{fmtNum(s.estPeak, 2)} l/s</dd>
        <dt>Upptäckt efter</dt><dd>{sec(s.detectedAt)}</dd>
        <dt>Ventil</dt><dd>{valve}</dd>
        {WATER_SYS.has(s.sys) ? <>
          <dt>Förlorat vatten</dt><dd>{fmtL(s.lostL)} liter</dd>
          <dt>Utan sensorer ({D} dygn)</dt><dd>≈ {fmtL(without)} liter</dd>
          <dt className="good">{s.closedAt ? 'Sparat' : 'Sparas om den stängs nu'}</dt><dd className="good big">≈ {fmtL(Math.max(0, without - s.lostL))} liter</dd>
        </> : <><dt>Påverkan</dt><dd>{s.sys === 'geo' ? 'köldbärare i mark' : 'fukt- och miljöskada'}</dd></>}
      </dl>
    </div>
  );
}

function AlertLog() {
  return (
    <Section title="Larmlogg" aside={<span className="muted small">{alerts.length || ''}</span>}>
      {alerts.length === 0 ? <p className="empty">Inga larm.</p> : (
        <ol className="log">
          {alerts.slice(0, 40).map(a => (
            <li key={a.key} onClick={() => a.sid && select(a.sid)} className={a.sid ? 'link' : ''}>
              <i style={{ background: a.color }} aria-hidden>{a.icon}</i>
              <div><b>{a.title}</b><span>{a.sub}</span></div>
              <time>{a.time.toLocaleTimeString('sv-SE')}</time>
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}

function SensorDetail() {
  const s = selectedSensor(), st = statusOf(s.risk), h = s.hist, pol = valvePolicy(s);
  const sb = BOARDS.find(b => sensorIdFor(b) === s.id);
  const live = sb ? (isLive(sb) ? `Live-data från Atech-kort ${sb.name}.` : `Kopplad till Atech-kort ${sb.name}, simulerar tills kortet är anslutet.`) : 'Simulerad sensornod, samma hårdvara som live-noden.';
  const state = s.valveClosed ? 'stängd' : 'öppen';
  const valveText = pol === 'auto' ? `Motorstyrd zonventil · ${state}`
    : pol === 'confirm' ? `Sektioneringsventil i marknätet · ${state}${s.proposedAt && !s.valveClosed ? ' · avstängning föreslagen' : ''}`
    : s.sys === 'sp' ? 'Sprinkler stängs aldrig av systemet (brandskydd). Larm till drift.'
    : s.sys === 'geo' ? 'Köldbärarkrets. Larm till drift.' : 'Självfallsledning utan ventil. Larm till drift.';
  return (
    <>
      <Section>
        <div className="detail-head">
          <div>
            <div className="eyebrow"><span className="sws">{SYS_KINDS[s.sys].map(k => <i key={k} style={{ background: KIND[k].color }} />)}</span>{SYS[s.sys].label}</div>
            <h2>{s.id} · {s.name}</h2>
          </div>
          <StatusBadge st={st} />
        </div>
        <p className="muted small">{s.desc ? s.desc + ' ' : ''}Typiska problem: {SYS[s.sys].issue}. {live}</p>
        <div className="risk">
          <div><span className="muted small">AI-bedömd läckagerisk</span><b>{h.noise.length < CALIB ? 'kalibrerar…' : `${s.risk.toFixed(0)} %`}</b></div>
          <div className="risk-bar"><i style={{ width: `${s.risk}%`, background: st.color }} /></div>
        </div>
        <div className="valve">
          <span>{valveText}</span>
          <button className="btn btn-sm" disabled={pol === 'alarm'}
            onClick={() => (s.valveClosed ? openValve(s) : closeValve(s, pol === 'confirm' ? 'confirmed' : 'manual'))}>
            {s.valveClosed ? 'Öppna ventil' : pol === 'confirm' ? (s.proposedAt ? 'Bekräfta avstängning' : 'Stäng ventil (drift)') : 'Stäng ventil'}
          </button>
        </div>
        <label className="check">
          <input type="checkbox" checked={ui.autoShut} onChange={e => { ui.autoShut = e.target.checked; emit(); }} />
          <span>Stäng zonventilen automatiskt vid Läcka. Gäller bara inne i husen och kräver att ljud och fukt är överens. I marknätet föreslås avstängning och driften bekräftar. Sprinkler stängs aldrig.</span>
        </label>
      </Section>
      <Section title="Mätvärden senaste minuten">
        <LineChart title="Läckagerisk (%)" values={h.risk} times={h.t} min={0} max={100} unit="%" digits={0} threshold={60} />
        <LineChart title="Ljudnivå i röret (dB)" values={h.noise} times={h.t} unit="dB" />
        <LineChart title="Luftfuktighet vid sensorn (%)" values={h.hum} times={h.t} unit="%" />
        <LineChart title="Rörtemperatur (°C)" values={h.temp} times={h.t} unit="°C" />
      </Section>
    </>
  );
}

function NightFlow() {
  const mt = METERS[ui.mode], r = mt.last;
  return (
    <Section title="Nattflödesanalys">
      <p className="muted small">Inkommande vattenmätare. Mitt i natten ska flödet vara nära noll, så ett förhöjt nattminimum avslöjar dolda läckor. Simulerat dygn: en halvtimme per halv sekund.</p>
      <FlowChart title={`${mt.name} (m³/h)`} pts={mt.pts} baseline={mt.baseline} />
      <div className="result">
        {!r ? <span className="muted">Väntar på första natten (02–04)…</span>
          : r.learning ? <span>Första natten: lär sig normalt nattflöde, <b>{fmtNum(r.mnf, 2)} m³/h</b>.</span>
          : r.leak ? <span><StatusBadge st={{ color: '#f18a59', icon: '▲', label: 'Förhöjt nattflöde' }} size="sm" /> <b>{fmtNum(r.mnf, 2)} m³/h</b> mot normalt {fmtNum(r.base, 2)}. Överskottet motsvarar <b>≈ {fmtL(r.excess * 24000)} liter per dygn</b>.</span>
          : <span><StatusBadge st={{ color: '#0aac23', icon: '✓', label: 'Nattflöde normalt' }} size="sm" /> <b>{fmtNum(r.mnf, 2)} m³/h</b>, baslinje {fmtNum(r.base, 2)}.</span>}
      </div>
      <div className="valve">
        <span className="muted small">Dold läcka där ingen sensor sitter, till exempel ett rinnande WC på 0,1 l/s.</span>
        <button className="btn btn-sm" onClick={() => { mt.hidden = !mt.hidden; emit(); }}>{mt.hidden ? 'Laga dold läcka' : 'Simulera dold läcka'}</button>
      </div>
    </Section>
  );
}

function DataTab() {
  const list = modeSensors();
  return (
    <>
      <Section title={`Sensorer ${PLACE[ui.mode].count}`} aside={<span className="muted small">{list.length}</span>}>
        <div className="table-wrap">
          <table>
            <thead><tr><th>ID</th><th>Status</th><th className="num">°C</th><th className="num">dB</th><th className="num">Fukt</th><th className="num">Risk</th></tr></thead>
            <tbody>
              {list.map(s => (
                <tr key={s.id} className={s.id === ui.selected[ui.mode] ? 'sel' : ''} onClick={() => select(s.id)} title={`${SYS[s.sys].label}: ${s.name}`}>
                  <td><i className="sw" style={{ background: SYS_COLOR(s.sys) }} />{s.id}{s.live ? ' ●' : ''}</td>
                  <td><StatusBadge st={statusOf(s.risk)} size="sm" /></td>
                  <td className="num">{(s.cur.temp ?? 0).toFixed(1)}</td><td className="num">{(s.cur.noise ?? 0).toFixed(0)}</td>
                  <td className="num">{(s.cur.hum ?? 0).toFixed(0)}</td><td className="num">{s.risk.toFixed(0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <Section title="Rådata från Atech-korten">
        <p className="muted small">Web Serial (Chrome eller Edge), USB-datakabel, 115200 baud, en JSON-rad per event. Kort A driver S2 på campus och B2 i Studiecentrum, kort B driver S3 och B3.</p>
        <pre className="raw">{rawLines.length ? rawLines.join('\n') : 'Inga rader än.'}</pre>
      </Section>
      <Section title="Om modellen">
        <p className="muted small">Varje sensor kalibrerar sin egen baslinje (första cirka 15 s) och räknar avvikelser (z-värden) för ljud, fukt, temperaturfall och vibration. Avvikelserna vägs ihop till en läckagerisk med en logistisk funktion, och ljudavvikelsen ger ett uppskattat läckflöde i l/s. Nattflödesanalysen jämför mätarens nattminimum mot ett inlärt normalvärde. Lokaliseringen längs röret är simulerad i demon (i drift: korskorrelation av ljud mellan två sensorer). Ledningsdragningen på campus och installationerna i Studiecentrum är illustrativa, inte verkliga ritningar.</p>
      </Section>
    </>
  );
}

const TABS = [
  { value: 'overview', label: 'Översikt' }, { value: 'sensor', label: 'Sensor' }, { value: 'night', label: 'Nattflöde' },
  { value: 'live', label: 'Atech-kort' }, { value: 'data', label: 'Data' },
];

function Inspector() {
  const [tab, setTab] = useState('overview');
  const selId = ui.selected[ui.mode], prev = useRef(selId);
  useEffect(() => { if (prev.current !== selId) { prev.current = selId; setTab('sensor'); } }, [selId]);
  return (
    <aside className="inspector">
      <Summary onShow={() => setTab('sensor')} />
      <nav className="tabs"><Seg value={tab} onChange={setTab} options={TABS} size="tabs" /></nav>
      <div className="tab-body" key={tab}>
        {tab === 'overview' && <><Kpis /><Savings /><AlertLog /></>}
        {tab === 'sensor' && <SensorDetail />}
        {tab === 'night' && <NightFlow />}
        {tab === 'live' && <LivePanel />}
        {tab === 'data' && <DataTab />}
      </div>
    </aside>
  );
}

export default function App() {
  useEngine();
  return (
    <div className="app">
      <TopBar />
      <main className="workspace">
        <Stage />
        <Inspector />
      </main>
    </div>
  );
}
