// Three.js-scenen: renderer, kamera, klick, animation och färger från modellens state.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { KIND, ALARM_COLOR, statusOf, sensorById, fmtNum } from './model.js';
import { VIEWS } from './views.js';
import { ui, store, select, setMode, modeSensors } from './engine.js';
import { BOARDS, sensorIdFor } from './boards.js';

export function createStage(host, labelsHost) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  host.appendChild(renderer.domElement);
  // mjuk studiomiljö som reflektioner i rör och noder
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  for (const v of Object.values(VIEWS)) { v.scene.environment = envMap; v.scene.environmentIntensity = 0.55; }
  const labelRenderer = new CSS2DRenderer({ element: labelsHost });
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 1200);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;

  let camTween = null, shownMode = null, raf = 0;
  function flyTo(spec, instant = false) {
    const to = new THREE.Vector3(...spec.pos), tTo = new THREE.Vector3(...spec.target);
    if (instant) { camera.position.copy(to); controls.target.copy(tTo); camTween = null; return; }
    camTween = { from: camera.position.clone(), to, tFrom: controls.target.clone(), tTo, t: 0 };
  }

  // klick: välj sensor eller gå in i Studiecentrum
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  let downAt = null;
  const onDown = e => { downAt = [e.clientX, e.clientY]; };
  const onUp = e => {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 4) return;
    const r = renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hit = ray.intersectObjects(VIEWS[ui.mode].pickables)
      .find(h => h.object.userData.enter || !ui.hidden.has(sensorById[h.object.userData.id].sys));
    if (!hit) return;
    if (hit.object.userData.enter) setMode(hit.object.userData.enter);
    else select(hit.object.userData.id);
  };
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointerup', onUp);

  const ro = new ResizeObserver(() => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h); labelRenderer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  });
  ro.observe(host);

  // ---------- state → scen ----------
  function sync() {
    const m = ui.mode, view = VIEWS[m];
    if (shownMode !== m) {
      for (const [k, v] of Object.entries(VIEWS)) if (k !== m) for (const el of v.labels) el.style.display = 'none';
      controls.maxDistance = m === 'campus' ? 360 : 150; controls.minDistance = m === 'campus' ? 15 : 3;
      if (shownMode && !ui.cameraRequest?.instant) camera.position.set(...(m === 'campus' ? [40, 60, 70] : [-70, 40, 70]));
      shownMode = m;
    }
    if (ui.cameraRequest) { flyTo(ui.cameraRequest.spec, ui.cameraRequest.instant); ui.cameraRequest = null; }
    for (const v of Object.values(VIEWS)) for (const { sys, obj } of v.sysObjs) obj.visible = !ui.hidden.has(sys);
    const focus = modeSensors().filter(s => s.risk >= 60 && !s.valveClosed);
    const dim = focus.length > 0, focusIds = new Set(focus.map(s => s.id));
    labelsHost.classList.toggle('dimmed', dim);
    for (const s of modeSensors()) {
      const st = statusOf(s.risk), o = view.sensorObjs[s.id];
      o.label.classList.toggle('focus', focusIds.has(s.id));
      for (const mat of [o.body.material, o.beacon.material]) { mat.color.set(st.color); mat.emissive.set(st.color); }
      const html = `<span class="st" style="background:${st.color}"></span>${s.id}${s.live ? ' · live' : ''}<span class="pct">${s.risk.toFixed(0)} %</span>`;
      if (o.label.innerHTML !== html) o.label.innerHTML = html;
      o.label.classList.toggle('sel', s.id === ui.selected[m]);
    }
    for (const p of view.pipes) {
      const alarm = sensorById[p.to].risk >= 60;
      const c = alarm ? ALARM_COLOR : KIND[p.kind].color;
      p.mesh.material.color.set(c); p.mesh.material.emissive.set(c);
      if (!alarm) p.mesh.material.emissiveIntensity = 0.06;
      const faded = dim && !alarm;
      if (p.mesh.material.transparent !== faded) { p.mesh.material.transparent = faded; p.mesh.material.depthWrite = !faded; p.mesh.material.needsUpdate = true; }
      p.mesh.material.opacity = faded ? 0.12 : 1;
    }
    for (const f of view.flows) {
      f.inst.material.opacity = dim && sensorById[f.pipe.to].risk < 60 ? 0.12 : 0.9;
    }
    updateLocMarkers();
  }

  function updateLocMarkers() {
    for (const [m, view] of Object.entries(VIEWS)) {
      view.locObjs ??= {};
      for (const s of Object.values(sensorById).filter(x => x.mode === m)) {
        let o = view.locObjs[s.id];
        const show = s.loc && (s.risk >= 30 || s.valveClosed) && !ui.hidden.has(s.sys);
        if (!show) { if (o) { o.sphere.visible = o.tube.visible = o.labelObj.visible = false; } continue; }
        const pipe = view.pipes[s.loc.pi];
        if (!o) {
          const sphere = new THREE.Mesh(new THREE.SphereGeometry(pipe.radius * 2.4, 20, 14), new THREE.MeshBasicMaterial({ color: ALARM_COLOR }));
          const tube = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: ALARM_COLOR, transparent: true, opacity: 0.35, depthWrite: false }));
          view.scene.add(sphere, tube);
          const el = document.createElement('div'); el.className = 'lbl loc';
          const labelObj = new CSS2DObject(el); view.scene.add(labelObj); view.labels.push(el);
          o = view.locObjs[s.id] = { sphere, tube, labelObj, el, pipe };
        }
        const conf = Math.min(1, Math.max(0, (s.risk - 30) / 55));
        const d = s.valveClosed ? 0.02 : 0.02 + 0.33 * (1 - conf);
        const uEst = Math.min(1, Math.max(0, s.loc.u + s.loc.err * d * 0.5));
        const pt = o.pipe.curve.getPointAt(uEst);
        o.sphere.position.copy(pt);
        const a = Math.max(0, uEst - d), b = Math.min(1, uEst + d);
        const pts = Array.from({ length: 16 }, (_, i) => o.pipe.curve.getPointAt(a + (b - a) * i / 15));
        o.tube.geometry.dispose();
        o.tube.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, o.pipe.radius * 1.9, 10, false);
        o.labelObj.position.set(pt.x, pt.y + o.pipe.radius * 6 + (m === 'campus' ? 2 : 0.4), pt.z);
        const dist = pt.distanceTo(new THREE.Vector3(...s.pos3));
        o.el.textContent = `Läcka här ±${fmtNum(d * o.pipe.len, 1)} m · ${fmtNum(dist, 0)} m från ${s.id}`;
        o.sphere.visible = o.tube.visible = o.labelObj.visible = true;
      }
    }
  }

  // ---------- animation ----------
  const clock = new THREE.Clock(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1);
  function animate() {
    raf = requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
    const view = VIEWS[ui.mode];
    if (camTween) {
      camTween.t = Math.min(1, camTween.t + dt / 1.2);
      const k = camTween.t < .5 ? 2 * camTween.t ** 2 : 1 - (-2 * camTween.t + 2) ** 2 / 2;
      camera.position.lerpVectors(camTween.from, camTween.to, k);
      controls.target.lerpVectors(camTween.tFrom, camTween.tTo, k);
      if (camTween.t >= 1) camTween = null;
    }
    for (const f of view.flows) {
      if (!f.inst.visible) continue;
      const s = sensorById[f.pipe.to];
      f.phase = (f.phase + dt * f.speed * (s?.valveClosed ? 0 : 1 - 0.5 * (s?.leak ?? 0)) / f.pipe.len) % 1;
      for (let i = 0; i < f.n; i++) {
        let u = (f.phase + i / f.n) % 1;
        if (f.reverse) u = 1 - u;
        q.setFromUnitVectors(UP, f.pipe.curve.getTangentAt(u));
        m4.compose(f.pipe.curve.getPointAt(u), q, ONE);
        f.inst.setMatrixAt(i, m4);
      }
      f.inst.instanceMatrix.needsUpdate = true;
    }
    for (const [id, o] of Object.entries(view.sensorObjs)) {
      const s = sensorById[id], st = statusOf(s.risk);
      const alarm = st.key === 'serious' || st.key === 'critical';
      o.body.scale.setScalar((alarm ? 1 + 0.12 * Math.sin(t * 8) : 1) * (id === ui.selected[ui.mode] ? 1.25 : 1));
      o.beacon.material.emissiveIntensity = alarm ? 1.2 + 0.8 * Math.sin(t * 8) : 1.1;
      o.ring.material.opacity = alarm ? 0.35 + 0.35 * Math.sin(t * 6) : 0;
      o.ring.scale.setScalar(alarm ? 1 + ((t * 0.8) % 1) * 2.5 : 1);
    }
    for (const p of view.pipes) if (sensorById[p.to].risk >= 60) p.mesh.material.emissiveIntensity = 0.35 + 0.25 * Math.sin(t * 6);
    for (const o of Object.values(view.locObjs ?? {})) o.sphere.scale.setScalar(1 + 0.3 * Math.sin(t * 7));
    for (const b of BOARDS) {
      const lo = view.sensorObjs[sensorIdFor(b)];
      if (lo && b.active() && (b.detected || b.peer())) lo.body.scale.setScalar((b.detected ? 1.6 : 1.3) + 0.4 * Math.sin(t * 20));
    }
    controls.update();
    renderer.render(view.scene, camera); labelRenderer.render(view.scene, camera);
  }

  const unsub = store.subscribe(sync);
  sync(); animate();
  return () => {
    unsub(); cancelAnimationFrame(raf); ro.disconnect(); controls.dispose();
    renderer.domElement.removeEventListener('pointerdown', onDown);
    renderer.domElement.removeEventListener('pointerup', onUp);
    renderer.dispose(); host.removeChild(renderer.domElement);
  };
}
