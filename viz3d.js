"use strict";
/* DroneForge 3D visualizer — a procedural Three.js model rebuilt from the
   solver's configuration on every render: motor count and layout (radial,
   or coaxial pairs past 8 motors), prop diameter and pitch, wheelbase,
   cell count, battery mass fraction, payload, FPV/GPS fit, and the
   verdict accent color. Drag to orbit, scroll to zoom, auto-rotates when
   idle. Three.js is self-hosted (three.min.js, no CDN); if WebGL is
   unavailable it falls back to the top-down SVG view and says so —
   nothing else on the page depends on it. */
window.DroneViz = (function(){
  const wrap = document.getElementById("drone3dWrap");
  const holder = document.getElementById("drone3d");
  const caption = document.getElementById("vizCaption");
  const svgEl = document.getElementById("droneSvg");

  /* If 3D can't run on this browser/device, don't leave a big empty box:
     hide the 3D wrap and its toggle, and show the top-down SVG instead. */
  function fallback(){
    if (wrap) wrap.style.display = "none";
    const b3 = document.getElementById("view3d");
    if (b3 && b3.parentElement) b3.parentElement.style.display = "none";
    if (svgEl){
      svgEl.style.display = "";
      if (!document.getElementById("vizFallbackNote")){
        const n = document.createElement("div");
        n.id = "vizFallbackNote"; n.className = "stlreport";
        n.textContent = "3D view isn't available in this browser — here's the top-down view instead.";
        svgEl.parentElement.insertBefore(n, svgEl);
      }
    }
    return { available: false, update(){}, clear(){}, setUserModel(){ return { error: "3D unavailable in this browser" }; }, clearUserModel(){} };
  }

  if (typeof THREE === "undefined" || !wrap || !holder) return fallback();

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch (e) {
    return fallback();
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  holder.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x1a2029, 0.95));
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(4, 7, 3); scene.add(key);
  const rim = new THREE.DirectionalLight(0x39d0ff, 0.7); rim.position.set(-5, 3, -4); scene.add(rim);

  const grid = new THREE.GridHelper(24, 24, 0x2a3444, 0x1c2534);
  grid.position.y = -0.55; grid.material.transparent = true; grid.material.opacity = 0.5;
  scene.add(grid);
  const pad = new THREE.Mesh(
    new THREE.CircleGeometry(1.9, 48),
    new THREE.MeshBasicMaterial({ color: 0x39d0ff, transparent: true, opacity: 0.05 })
  );
  pad.rotation.x = -Math.PI / 2; pad.position.y = -0.54; scene.add(pad);

  /* Three.js restores itself if the GPU drops the context; until then the
     canvas is blank, so say why. */
  renderer.domElement.addEventListener("webglcontextlost", () => {
    if (caption) caption.textContent = "The 3D view lost the graphics device. Switch to Top-down, or reload the page.";
  });
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  /* ---- orbit state ---- */
  let az = 0.7, el = 0.62, dist = 6.4, targetDist = 6.4, lastInteract = 0;
  let dragging = false, lastX = 0, lastY = 0;
  const orbit = (dAz, dEl) => {
    az += dAz;
    el = Math.max(0.12, Math.min(1.35, el + dEl));
    lastInteract = performance.now();
  };
  const zoom = delta => {
    targetDist = Math.max(2.4, Math.min(16, targetDist + delta));
    lastInteract = performance.now();
  };
  /* keyboard equivalents of drag and scroll */
  const KEYS = {
    ArrowLeft: () => orbit(0.12, 0), ArrowRight: () => orbit(-0.12, 0),
    ArrowUp: () => orbit(0, -0.08), ArrowDown: () => orbit(0, 0.08),
    "+": () => zoom(-0.6), "=": () => zoom(-0.6), "-": () => zoom(0.6),
  };
  holder.addEventListener("keydown", e => {
    if (!KEYS[e.key] || e.ctrlKey || e.metaKey || e.altKey) return; // leave browser zoom alone
    KEYS[e.key]();
    e.preventDefault();
  });
  holder.addEventListener("pointerdown", e => {
    dragging = true; lastX = e.clientX; lastY = e.clientY; lastInteract = performance.now();
    try { holder.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  });
  holder.addEventListener("pointermove", e => {
    if (!dragging) return;
    orbit(-(e.clientX - lastX) * 0.0055, (e.clientY - lastY) * 0.004);
    lastX = e.clientX; lastY = e.clientY;
  });
  const endDrag = () => { dragging = false; lastInteract = performance.now(); };
  holder.addEventListener("pointerup", endDrag);
  holder.addEventListener("pointercancel", endDrag);
  holder.addEventListener("wheel", e => {
    e.preventDefault();
    zoom(e.deltaY * 0.01);
  }, { passive: false });

  function resize(){
    const w = holder.clientWidth || 520, h = holder.clientHeight || 430;
    renderer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  resize();
  /* The holder starts out inside a hidden step panel (zero size) and only
     gets real dimensions when its step is shown — a synthetic window
     resize isn't guaranteed to reach us on every browser, so watch the
     holder's own box and resize the canvas whenever it changes. */
  if (typeof ResizeObserver !== "undefined")
    new ResizeObserver(() => resize()).observe(holder);

  /* ---- view toggle (3D default; SVG stays as the fallback) ---- */
  const b3 = document.getElementById("view3d"), b2 = document.getElementById("view2d");
  function setView(v3){
    wrap.style.display = v3 ? "" : "none";
    if (svgEl) svgEl.style.display = v3 ? "none" : "";
    if (b3){ b3.classList.toggle("active", v3); b3.setAttribute("aria-pressed", v3); }
    if (b2){ b2.classList.toggle("active", !v3); b2.setAttribute("aria-pressed", !v3); }
    if (v3) resize();
  }
  if (b3 && b2){
    b3.addEventListener("click", () => setView(true));
    b2.addEventListener("click", () => setView(false));
  }
  setView(true);

  /* ---- model construction ---- */
  const MAT = {
    carbon: new THREE.MeshStandardMaterial({ color: 0x232d3f, roughness: 0.55, metalness: 0.35 }),
    dark:   new THREE.MeshStandardMaterial({ color: 0x161c26, roughness: 0.5,  metalness: 0.4 }),
    pack:   new THREE.MeshStandardMaterial({ color: 0x39465e, roughness: 0.45, metalness: 0.3 }),
    blade:  new THREE.MeshStandardMaterial({ color: 0x11151c, roughness: 0.35, metalness: 0.2 }),
    gray:   new THREE.MeshStandardMaterial({ color: 0x8fa3bf, roughness: 0.6,  metalness: 0.2 }),
  };
  const accentMat = new THREE.MeshStandardMaterial({ color: 0x39d0ff, roughness: 0.4, metalness: 0.3, emissive: 0x39d0ff, emissiveIntensity: 0.25 });
  const discMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false });
  let root = null, spinners = [], spinSpeed = 14;

  function box(w, h, d, mat, x, y, z){
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x || 0, y || 0, z || 0); return m;
  }
  function cyl(rt, rb, h, mat, x, y, z){
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 20), mat);
    m.position.set(x || 0, y || 0, z || 0); return m;
  }

  function build(c, inp, d){
    if (root){
      if (userMesh && userMesh.parent === root) root.remove(userMesh);   // keep the user's model across rebuilds
      root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
      scene.remove(root);
    }
    spinners = [];
    root = new THREE.Group();
    const S = 1 / 100;                                   // scene units per mm
    const R = c.wb / 2 * S;                              // centre → motor
    const propR = c.dIn * 25.4 / 2 * S;
    const accentColor = d.level >= 3 ? "#ff5d5d" : d.level >= 1 ? "#ffb020" : "#39d0ff";
    accentMat.color.set(accentColor); accentMat.emissive.set(accentColor);
    const accent = accentMat;

    const stations = c.n > 8 ? c.n / 2 : c.n;            // 12/16 motors → coaxial pairs
    const layers = c.n > 8 ? 2 : 1;
    const bodyW = Math.max(0.55, R * 0.92), bodyD = bodyW * 0.78;
    const bodyH = 0.13 + Math.min(0.22, d.bat.auwKg * 0.012);

    /* airframe — shape follows the selected body style */
    const bodyStyle = inp.body || "open";
    let noseZ = bodyD / 2 + 0.02;
    if (bodyStyle === "bullet"){
      const rad = Math.max(0.13, bodyH * 0.95);
      const fusGeo = new THREE.CapsuleGeometry(rad, bodyD * 1.05, 6, 16);
      fusGeo.rotateX(Math.PI / 2);                                   // axis → Z (forward)
      const fus = new THREE.Mesh(fusGeo, MAT.carbon);
      fus.scale.set(1.12, 0.78, 1);                                  // widen, flatten
      fus.position.y = 0.02; root.add(fus);
      const canopy = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.62, 18, 12), MAT.dark);
      canopy.scale.set(0.9, 0.55, 1.5); canopy.position.set(0, rad * 0.62, -bodyD * 0.28); root.add(canopy);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rad * 0.92, 0.014, 8, 32), accent);
      ring.position.set(0, 0.02, bodyD * 0.42); root.add(ring);      // tail accent ring (torus axis is Z by default)
      noseZ = bodyD * 0.52 + rad + 0.01;                             // battery rides inside the shell
    } else {
      root.add(box(bodyW, bodyH, bodyD, MAT.carbon, 0, 0, 0));
      root.add(box(bodyW * 0.6, bodyH * 0.55, bodyD * 0.7, MAT.dark, 0, bodyH * 0.75, 0));   // canopy
      root.add(box(bodyW * 1.0, 0.022, bodyD * 0.2, accent, 0, -bodyH * 0.2, 0));            // accent stripe
      /* battery — height grows with cell count, footprint with pack size */
      const packH = 0.05 + c.cells * 0.011;
      root.add(box(bodyW * 0.8, packH, bodyD * 0.52, MAT.pack, 0, bodyH / 2 + packH / 2 + bodyH * 0.28, bodyD * 0.05));
    }
    /* landing legs */
    if (d.bat.auwKg < 12){
      for (const sx of [-1, 1]) for (const sz of [-1, 1])
        root.add(cyl(0.022, 0.03, 0.3, MAT.dark, sx * bodyW * 0.36, -bodyH / 2 - 0.13, sz * bodyD * 0.34));
    }
    /* FPV camera (front = −Z) and GPS puck */
    if (inp.fpv){
      const cam = box(0.13, 0.11, 0.06, MAT.dark, 0, 0.03, -noseZ);
      cam.rotation.x = -0.35; root.add(cam);
      root.add(cyl(0.028, 0.028, 0.02, accent, 0, 0.045, -noseZ - 0.035));
    }
    if (inp.gps){
      root.add(cyl(0.016, 0.016, 0.12, MAT.gray, bodyW * 0.22, bodyH / 2 + 0.1, bodyD * 0.3));
      root.add(cyl(0.05, 0.05, 0.025, MAT.dark, bodyW * 0.22, bodyH / 2 + 0.17, bodyD * 0.3));
    }
    /* payload: action-cam class slung under the nose, cargo class centred */
    if (inp.payload >= 1000){
      const s = 0.16 + Math.cbrt(inp.payload / 1000) * 0.13;
      root.add(box(bodyW * 0.66, s, bodyD * 0.66, MAT.gray, 0, -bodyH / 2 - s / 2 - 0.02, 0));
    } else if (inp.payload >= 100){
      root.add(box(0.2, 0.15, 0.07, MAT.dark, 0, -bodyH / 2 - 0.06, -bodyD * 0.3));
    }

    const ducted = bodyStyle === "ducted";
    const pitchAng = 0.16 + c.pitchRatio * 0.22;
    for (let i = 0; i < stations; i++){
      const a = Math.PI / 4 + i * 2 * Math.PI / stations;
      const mx = R * Math.cos(a), mz = R * Math.sin(a);
      const arm = box(R, 0.055, Math.max(0.07, propR * 0.16), MAT.carbon, mx / 2, 0, mz / 2);
      arm.rotation.y = -a; root.add(arm);
      root.add(cyl(Math.max(0.05, propR * 0.17), Math.max(0.06, propR * 0.2), 0.13, MAT.dark, mx, 0.02, mz));
      root.add(cyl(Math.max(0.055, propR * 0.18), Math.max(0.055, propR * 0.18), 0.03, accent, mx, 0.1, mz));
      if (ducted){
        const duct = new THREE.Mesh(new THREE.TorusGeometry(propR * 1.05, propR * 0.09, 10, 36), MAT.carbon);
        duct.rotation.x = Math.PI / 2; duct.position.set(mx, 0.1, mz); root.add(duct);
      }
      for (let L = 0; L < layers; L++){
        const y = L === 0 ? 0.13 : -0.06;
        const prop = new THREE.Group(); prop.position.set(mx, y, mz);
        const dir = (i % 2 === 0 ? 1 : -1) * (L === 0 ? 1 : -1);
        for (const bs of [0, Math.PI]){
          const blade = box(propR * 0.94, 0.014, propR * 0.17, MAT.blade, Math.cos(bs) * propR * 0.47, 0, -Math.sin(bs) * propR * 0.47);
          blade.rotation.y = bs;
          blade.rotateX(dir * pitchAng);
          prop.add(blade);
        }
        prop.add(cyl(0.035, 0.035, 0.05, MAT.gray, 0, 0, 0));
        prop.userData.dir = dir;
        root.add(prop); spinners.push(prop);
        const disc = new THREE.Mesh(new THREE.CircleGeometry(propR, 36), discMat);
        disc.rotation.x = -Math.PI / 2; disc.position.set(mx, y, mz); root.add(disc);
      }
    }
    root.position.y = 0.32;
    scene.add(root);
    if (userMesh) root.add(userMesh);
    spinSpeed = Math.max(7, Math.min(38, c.kv * c.cells * 4.2 / 60 * 0.30));
    targetDist = Math.max(3.2, Math.min(13, (R + propR) * 3.4));
    const BODY_LABEL = { open: "OPEN FRAME", bullet: "BULLET FUSELAGE", ducted: "DUCTED" };
    if (caption) caption.textContent =
      `${c.n}-MOTOR · ${c.dIn.toFixed(1)}" PROPS · ${c.wb} MM · ${c.cells}S · ${BODY_LABEL[bodyStyle] || "OPEN FRAME"} — drag to orbit · scroll to zoom`;
  }

  /* ---- animation loop ---- */
  let lastTs = 0;
  function frame(ts){
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016); lastTs = ts;
    if (!holder.offsetParent) return; // top-down view or another step is showing: don't burn GPU
    const still = reducedMotion.matches;
    if (!still && !dragging && performance.now() - lastInteract > 2500) az += dt * 0.25;
    dist += (targetDist - dist) * Math.min(1, dt * 5);
    if (!still) for (const p of spinners) p.rotation.y += p.userData.dir * spinSpeed * dt;
    camera.position.set(
      Math.sin(az) * Math.cos(el) * dist,
      Math.sin(el) * dist + 0.2,
      Math.cos(az) * Math.cos(el) * dist
    );
    camera.lookAt(0, 0.15, 0);
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  /* ---- user-uploaded frame model (STL, binary or ASCII) ---- */
  let userGeo = null, userMesh = null;
  function parseSTL(buf){
    const dv = new DataView(buf);
    let isBinary = false, triCount = 0;
    if (buf.byteLength >= 84){
      triCount = dv.getUint32(80, true);
      const expected = 84 + triCount * 50;
      // some exporters pad the end; accept that unless the file says it's ASCII
      const saysAscii = new TextDecoder().decode(new Uint8Array(buf, 0, 5)) === "solid";
      isBinary = expected === buf.byteLength || (triCount > 0 && expected < buf.byteLength && !saysAscii);
    }
    const pos = [];
    if (isBinary){
      let off = 84;
      for (let i = 0; i < triCount; i++){
        off += 12;                                        // face normal
        for (let k = 0; k < 3; k++){
          pos.push(dv.getFloat32(off, true), dv.getFloat32(off + 4, true), dv.getFloat32(off + 8, true));
          off += 12;
        }
        off += 2;                                         // attribute byte count
      }
    } else {
      const text = new TextDecoder().decode(buf);
      if (!/facet/.test(text)) return { error: "not a recognizable STL file" };
      const re = /vertex\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)/g;
      let m; while ((m = re.exec(text))) pos.push(+m[1], +m[2], +m[3]);
      if (pos.length % 9) return { error: "the file looks cut off or damaged" };
      triCount = pos.length / 9;
    }
    if (!triCount) return { error: "no triangles found in the file" };
    if (!pos.every(Number.isFinite)) return { error: "the file contains invalid coordinates" };
    let vol = 0;                                          // signed tetra volume (mm³)
    for (let i = 0; i < pos.length; i += 9){
      const ax = pos[i], ay = pos[i + 1], az = pos[i + 2],
            bx = pos[i + 3], by = pos[i + 4], bz = pos[i + 5],
            cx = pos[i + 6], cy = pos[i + 7], cz = pos[i + 8];
      vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const sx = bb.max.x - bb.min.x, sy = bb.max.y - bb.min.y, sz = bb.max.z - bb.min.z;
    if (sz <= sx && sz <= sy) geo.rotateX(Math.PI / 2);        // flat dimension → vertical
    else if (sx <= sy && sx <= sz) geo.rotateZ(Math.PI / 2);
    geo.computeBoundingBox();
    const b2 = geo.boundingBox;
    geo.translate(-(b2.min.x + b2.max.x) / 2, -b2.min.y, -(b2.min.z + b2.max.z) / 2);
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    const b3 = geo.boundingBox;
    return { geo, sizeMm: { x: b3.max.x - b3.min.x, y: b3.max.y - b3.min.y, z: b3.max.z - b3.min.z },
             volumeCm3: Math.abs(vol) / 1000, triCount };
  }
  /* No design to show: hide the last one rather than let it pass for current. */
  function clear(){
    if (root) root.visible = false;
    if (caption) caption.textContent = "No design to show";
  }

  let markerGroup = null;
  function setUserModel(buf){
    const r = parseSTL(buf);
    if (r.error) return r;
    if (userGeo) userGeo.dispose();
    userGeo = r.geo;
    if (!userMesh){
      userMesh = new THREE.Mesh(userGeo, new THREE.MeshStandardMaterial({
        color: 0xe8933c, roughness: 0.75, metalness: 0.05, flatShading: true, transparent: true, opacity: 0.96 }));
      userMesh.scale.setScalar(1 / 100);                  // STL units are mm; scene is mm/100
      userMesh.position.y = 0.03;
    } else userMesh.geometry = userGeo;
    if (root && !userMesh.parent) root.add(userMesh);
    /* motor-mount detection on the parsed geometry (mm, y-up, centred) —
       markers are children of the mesh, so they inherit its mm->scene scale */
    let mounts = null;
    if (markerGroup){ userMesh.remove(markerGroup); markerGroup = null; }
    if (typeof window !== "undefined" && window.MountDetect){
      try { mounts = window.MountDetect.analyze(userGeo.getAttribute("position").array); } catch (e) { mounts = null; }
    }
    if (mounts && mounts.mounts && mounts.mounts.length){
      markerGroup = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: 0x39d0ff });
      for (const m of mounts.mounts){
        const s = new THREE.Mesh(new THREE.SphereGeometry(6, 12, 10), mat);
        s.position.set(m.x, m.y + 5, m.z);
        markerGroup.add(s);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(12, 1.8, 8, 28), mat);
        ring.rotation.x = Math.PI / 2; ring.position.set(m.x, m.y + 1.5, m.z);
        markerGroup.add(ring);
      }
      userMesh.add(markerGroup);
    }
    return { sizeMm: r.sizeMm, volumeCm3: r.volumeCm3, triCount: r.triCount, mounts };
  }
  function clearUserModel(){
    if (userMesh && userMesh.parent) userMesh.parent.remove(userMesh);
    if (userGeo) userGeo.dispose();
    userMesh = null; userGeo = null; markerGroup = null;
  }

  return {
    available: true,
    update(c, inp, d){ try { build(c, inp, d); } catch (e) { if (caption) caption.textContent = "3D view error: " + (e && e.message); if (window.console) console.error("DroneViz build failed", e); } },
    setUserModel(buf){ try { return setUserModel(buf); } catch (e) { return { error: (e && e.message) || "parse failed" }; } },
    clear,
    clearUserModel,
  };
})();
