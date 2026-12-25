// ================= runtime collections =================
const enemies = [], projs = [], teles = [], drops = [], parts = [], lines = [];
const P = { x: 0, z: 0, r: 0.38, face: 0, hp: 100, atkT: 0, swingT: 0, swingDur: 0.15, dodgeT: 0, dodgeCd: 0, dodgeDir: 0, iframes: 0, hurtT: 0, frenzy: 0, frenzyT: 0, burnT: 0, burnD: 0, chillT: 0, dead: false, mesh: null, hand: null, weapon: null, wkind: '', walk: 0, ghostT: 0 };
let flow = null, flowT = 0, flowTile = -1;
let bossRef = null;

// ================= line fx (bursts live in the render core) =================
function zap(ax, az, bx, bz, color) {
  if (!calm()) { boltFx(ax, 1.1, az, bx, 1.0, bz, color, 0.22); return; }
  const pts = [];
  const n = 6;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(new THREE.Vector3(lerp(ax, bx, t) + (i % n ? rand(-0.3, 0.3) : 0), 1 + (i % n ? rand(-0.2, 0.3) : 0), lerp(az, bz, t) + (i % n ? rand(-0.3, 0.3) : 0)));
  }
  const o = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true }));
  fxGroup.add(o); lines.push({ o, t: 0.22, max: 0.22 });
}
const _arcGeo = new Map();
const swings = [];
for (let i = 0; i < 4; i++) {
  // single-sided: the arc lies flat and is only ever seen from above, so no second back-face pass
  const o = new THREE.Mesh(G.tile, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff2c8).multiplyScalar(2.2), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  o.visible = false; fxGroup.add(o); swings.push({ o, t: 0 });
}
let swingIdx = 0;
function swingFx(a, w) {
  const key = w.range.toFixed(2) + w.arc.toFixed(2);
  if (!_arcGeo.has(key)) { const g = new THREE.RingGeometry(0.35, w.range, 24, 1, -w.arc / 2, w.arc); g.rotateX(-Math.PI / 2); _arcGeo.set(key, g); }
  const s = swings[swingIdx = (swingIdx + 1) % swings.length];
  s.o.geometry = _arcGeo.get(key); s.o.visible = true; s.t = 0.14;
  s.o.position.set(P.x, 0.08, P.z); s.o.rotation.y = a - Math.PI / 2;
}
function updSwings(dt) {
  for (const s of swings) {
    if (s.t <= 0) continue;
    s.t -= dt; s.o.material.opacity = Math.max(0, s.t / 0.14) * 0.4;
    if (s.t <= 0) s.o.visible = false;
  }
}

// ================= labels & floating numbers =================
const labelEls = [];
function addLabel(text, x, y, z, cls, ref) {
  const el = document.createElement('div');
  el.className = 'lbl ' + (cls || '');
  el.textContent = text;
  $('#labels').appendChild(el);
  const L = { el, x, y, z, ref };
  labelEls.push(L);
  return L;
}
function removeLabel(L) { if (!L) return; L.el.remove(); const i = labelEls.indexOf(L); if (i >= 0) labelEls.splice(i, 1); }
function clearLabels() { for (const L of labelEls) L.el.remove(); labelEls.length = 0; }
const floaters = [];
const _v = new THREE.Vector3();
function floatNum(x, y, z, text, cls) {
  let f = floaters.find((q) => q.t <= 0);
  if (!f) {
    if (floaters.length > 50) return;
    const el = document.createElement('div'); el.className = 'fl'; $('#floaters').appendChild(el);
    f = { el, t: 0 }; floaters.push(f);
  }
  f.el.className = 'fl ' + (cls || ''); f.el.textContent = text; f.el.style.display = '';
  f.x = x + rand(-0.3, 0.3); f.y = y; f.z = z; f.t = f.max = cls === 'crit' ? 1 : 0.8; f.big = cls === 'crit';
}
function project(x, y, z) {
  _v.set(x, y, z).project(camera);
  return { x: (_v.x * 0.5 + 0.5) * window.innerWidth, y: (-_v.y * 0.5 + 0.5) * window.innerHeight, ok: _v.z < 1 && _v.z > -1 };
}
function updOverlays(dt) {
  for (const f of floaters) {
    if (f.t <= 0) continue;
    f.t -= dt; f.y += dt * 1.6;
    if (f.t <= 0) { f.el.style.display = 'none'; continue; }
    const p = project(f.x, f.y, f.z), age = f.max - f.t, pop = 1 + Math.max(0, 1 - age / 0.12) * (f.big ? 0.9 : 0.55);
    f.el.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-50%) scale(${pop.toFixed(3)})`;
    f.el.style.opacity = Math.min(1, f.t / f.max * 2);
  }
  const stack = [];
  for (const L of labelEls) {
    if (L.ref && L.ref.mesh) { L.x = L.ref.x; L.z = L.ref.z; L.y = L.ref.h * L.ref.scale + 0.55; }
    const far = Math.hypot(L.x - P.x, L.z - P.z) > (L.ref && L.ref.mesh ? 14 : L.near || 30);
    const p = project(L.x, L.y, L.z);
    const show = p.ok && !far && !(L.ref && L.ref.hideLabel) && p.y > 110 && p.x > 30 && p.x < window.innerWidth - 30;
    L.el.style.display = show ? '' : 'none';
    if (show && L.near && (!L.el.classList.contains('r0') || document.body.classList.contains('alt'))) { stack.push({ L, x: p.x, y: p.y }); continue; }
    if (show) L.el.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-100%)`;
  }
  // item names on the ground stack upward instead of piling on top of each other
  stack.sort((a, b) => b.y - a.y);
  for (let i = 0; i < stack.length; i++) {
    const s = stack[i]; s.w = s.L.w || (s.L.w = s.L.el.offsetWidth || 80);
    for (let guard = 0; guard < 8; guard++) {
      const hit = stack.slice(0, i).find((o) => Math.abs(o.x - s.x) < (o.w + s.w) / 2 + 4 && Math.abs(o.y - s.y) < 19);
      if (!hit) break; s.y = hit.y - 19;
    }
    s.L.el.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-100%)`;
  }
}

// ================= enemies =================
function disposeEnemy(e) {
  world.remove(e.mesh);
  for (const m of e.mats) m.dispose();
  if (e.bar) { world.remove(e.bar); }
  if (e.auraRing) { world.remove(e.auraRing); e.auraRing.material.dispose(); }
  if (e.label) removeLabel(e.label);
  e.mesh = null;
}
const barBgMat = new THREE.MeshBasicMaterial({ color: 0x14141c, depthTest: false });
const barFgMat = new THREE.MeshBasicMaterial({ color: 0xd8473b, depthTest: false });
const barChMat = new THREE.MeshBasicMaterial({ color: 0x5c8ff2, depthTest: false });
function ensureBar(e) {
  if (e.bar || e.boss) return;
  const g = new THREE.Group();
  const bg = new THREE.Mesh(G.plane, barBgMat); bg.scale.set(1, 0.12, 1); bg.renderOrder = 10;
  const fg = new THREE.Mesh(G.plane, e.champ || e.leader ? barChMat : barFgMat); fg.scale.set(0.96, 0.08, 1); fg.position.z = 0.001; fg.renderOrder = 11;
  g.add(bg, fg); g.userData.fg = fg;
  world.add(g); e.bar = g;
}
function spawnEnemy(arch, x, z, o = {}) {
  const A = ARCH[arch], d = RUN.depth, B = biomeOf(d);
  const [name, color] = B.enemies[arch];
  const cr = makeCreature(arch, color, B.eye);
  // tuned against a simulated climb (see README, Balance): foes take a little longer to kill each depth and hit a
  // little harder, and past depth 25 an extra ramp builds steadily instead of jumping at the start of a cycle
  const ramp = Math.max(0, d - 25) / 25;
  const hpm = Math.pow(1.135, d - 1) * (1 + ramp * 1.5), dm = Math.pow(1.088, d - 1) * (1 + ramp * 0.8);
  const e = {
    id: uid++, arch, ai: A.ai, A, name, x, z, r: A.r, spd: A.spd * rand(0.92, 1.08), hp: A.hp * hpm, dmg: A.dmg * dm, xp: A.xp * (1 + 0.18 * (d - 1)),
    cd: rand(0.4, 1.4), wind: 0, mesh: cr.g, mats: cr.mats, u: cr.u, h: cr.h, strikeT: 0, scale: 1, arm: A.armor || 0, kx: 0, kz: 0, burnT: 0, burnD: 0, chillT: 0, flashT: 0,
    awake: false, face: rand(0, 6.28), aff: [], bob: rand(0, 6), losT: 0, los: false, color, minions: 0,
  };
  if (o.champ) {
    const ks = Object.keys(EAFF); const n = d > 8 ? 2 : 1;
    for (let i = 0; i < n; i++) { const k = pick(ks.filter((q) => !e.aff.includes(q))); e.aff.push(k); }
    e.champ = 1; e.hp *= 2.6; e.dmg *= 1.3; e.xp *= 3; e.scale = 1.15; e.r *= 1.15;
    e.aff.forEach((k) => EAFF[k].ap(e));
    e.name = e.aff.map((k) => EAFF[k].n).join(' ') + ' ' + name;
    e.mats[0].emissive.setHex(EAFF[e.aff[0]].col).multiplyScalar(0.35);
  }
  if (o.leader) {
    const ks = Object.keys(EAFF);
    for (let i = 0; i < 2; i++) { const k = pick(ks.filter((q) => !e.aff.includes(q) && q !== 'splitting')); e.aff.push(k); }
    e.leader = 1; e.hp *= 5.5; e.dmg *= 1.6; e.xp *= 6; e.scale = 1.4; e.r *= 1.4;
    e.aff.forEach((k) => EAFF[k].ap(e));
    e.aura = pick(Object.keys(AURAS));
    e.name = `${pick(LEAD_FIRST)} ${pick(LEAD_TITLE)}`;
    e.mats[0].emissive.setHex(AURAS[e.aura].col).multiplyScalar(0.25);
    const crown = new THREE.Group();
    for (let k = 0; k < 5; k++) { const sp = mesh(G.cone4, WMAT.gold || metal(0xe0aa50, 0.3), 0.12, 0.28, 0.12, Math.sin(k * 1.256) * 0.2, cr.h + 0.12, Math.cos(k * 1.256) * 0.2); crown.add(sp); }
    crown.add(mesh(G.cyl, metal(0xe0aa50, 0.3), 0.5, 0.08, 0.5, 0, cr.h, 0));
    cr.g.add(crown);
    const ring = new THREE.Mesh(G.ring, new THREE.MeshBasicMaterial({ color: new THREE.Color(AURAS[e.aura].col).multiplyScalar(2), transparent: true, opacity: 0.5, depthWrite: false }));
    ring.scale.setScalar(2.4); ring.position.set(x, 0.04, z); world.add(ring); e.auraRing = ring;
  }
  if (o.boss) {
    world.remove(cr.g); cr.mats.forEach((m) => m.dispose());
    const bc = modelBoss(B.id, B.boss.color) || makeCreature(B.boss.shape, B.boss.color, 0xffffff);
    e.mesh = bc.g; e.mats = bc.mats; e.h = bc.h; e.u = bc.u;
    const lap = Math.floor((d - 1) / (5 * BIOMES.length)); // how many times this biome has come round
    e.boss = 1; e.name = B.boss.name + (lap ? ' ' + roman(lap + 1) : '');
    e.hp = 950 * hpm; e.dmg = 15 * dm; e.xp = 400 * (1 + 0.2 * d); e.scale = 2.4; e.r = 1.25; e.spd = 2.6; e.arm = 0.1;
    e.patterns = B.boss.patterns; e.patT = 2; e.color = B.boss.color;
    e.mats[0].emissive.setHex(B.boss.color).multiplyScalar(0.25);
    if (bc.model) { // a rigged model has its own colours, so the tint and rim follow its robe, not the code-built body
      e.scale = bc.scale; e.color = bc.tint; e.tintK = bc.tintK; e.mats[0].emissive.setHex(e.color).multiplyScalar(e.tintK);
      if (bc.mixer) { e.mixer = bc.mixer; e.clips = bc.clips; playClip(e, 'idle'); }
    } else bossDress(bc.g, B.id, bc.h);
  }
  e.hp *= diff().hp; e.dmg *= diff().dmg; e.xp *= diff().xp;
  if (riftMod("swift")) e.spd *= 1.3;
  if (riftMod("brutal")) e.dmg *= 1.4;
  e.maxHp = e.hp;
  e.mesh.scale.setScalar(e.scale);
  e.mesh.rotation.order = 'YXZ'; // flinch and topple tilt around the creature's own axis
  e.u.uRim.value.set(e.boss ? e.color : e.leader ? AURAS[e.aura].col : e.champ ? EAFF[e.aff[0]].col : B.torch).multiplyScalar(e.boss ? (e.tintK < 0.1 ? 0.2 : 0.5) : e.leader ? 0.5 : e.champ ? 0.42 : 0.2);
  e.mesh.position.set(x, 0, z);
  world.add(e.mesh);
  if (e.leader) e.label = addLabel(e.name, x, 3, z, 'lead', e);
  else if (e.champ) e.label = addLabel(e.name, x, 3, z, 'champ', e);
  enemies.push(e);
  return e;
}
function wake(e) {
  if (e.awake) return;
  e.awake = true;
  if (e.boss && !bossRef) { bossRef = e; $('#bossBar').hidden = false; $('#bossName').textContent = e.name; bossIntro(e); sfx('boss'); setMusic('boss'); shake(0.35); hint('boss'); }
  else hint('fight');
  // wake the rest of the pack
  for (const o of enemies) if (!o.awake && !o.boss && Math.hypot(o.x - e.x, o.z - e.z) < 7) { o.awake = true; }
}
function los(ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az); const n = Math.ceil(d / 0.4);
  for (let i = 1; i < n; i++) { const t = i / n; if (blocksShot(lerp(ax, bx, t), lerp(az, bz, t))) return false; }
  return true;
}
function collide(o) {
  const minX = Math.floor(o.x - o.r), maxX = Math.floor(o.x + o.r), minZ = Math.floor(o.z - o.r), maxZ = Math.floor(o.z + o.r);
  let hit = false;
  for (let j = minZ; j <= maxZ; j++) for (let i = minX; i <= maxX; i++) {
    if (!solid(i, j)) continue;
    const px = clamp(o.x, i, i + 1), pz = clamp(o.z, j, j + 1);
    const dx = o.x - px, dz = o.z - pz, d2 = dx * dx + dz * dz;
    if (d2 < o.r * o.r) {
      hit = true;
      if (d2 > 1e-7) { const d = Math.sqrt(d2); o.x += (dx / d) * (o.r - d); o.z += (dz / d) * (o.r - d); }
      else { const cx = i + 0.5, cz = j + 0.5; const ax = o.x - cx, az = o.z - cz; if (Math.abs(ax) > Math.abs(az)) o.x = ax > 0 ? i + 1 + o.r : i - o.r; else o.z = az > 0 ? j + 1 + o.r : j - o.r; }
    }
  }
  return hit;
}
function computeFlow() {
  const W = LV.w, H = LV.h;
  if (!flow || flow.length !== W * H) flow = new Int16Array(W * H);
  flow.fill(-1);
  const s = tidx(P.x, P.z); if (LV.g[s] !== 1) return;
  const q = new Int32Array(W * H); let h = 0, t = 0;
  flow[s] = 0; q[t++] = s;
  while (h < t) {
    const c = q[h++], cd = flow[c]; if (cd > 45) continue;
    const x = c % W;
    if (x > 0 && LV.g[c - 1] === 1 && flow[c - 1] < 0) { flow[c - 1] = cd + 1; q[t++] = c - 1; }
    if (x < W - 1 && LV.g[c + 1] === 1 && flow[c + 1] < 0) { flow[c + 1] = cd + 1; q[t++] = c + 1; }
    if (c >= W && LV.g[c - W] === 1 && flow[c - W] < 0) { flow[c - W] = cd + 1; q[t++] = c - W; }
    if (c < W * (H - 1) && LV.g[c + W] === 1 && flow[c + W] < 0) { flow[c + W] = cd + 1; q[t++] = c + W; }
  }
}
const _dir = [0, 0];
const dirOut = (x, z) => { _dir[0] = x; _dir[1] = z; return _dir; };
function steer(e, dist) {
  // returns unit direction toward the player, around walls when needed (shared array: read it right away)
  const dx = P.x - e.x, dz = P.z - e.z;
  if (e.los && dist < 12) return dirOut(dx / (dist || 1), dz / (dist || 1));
  if (!flow) return dirOut(dx / (dist || 1), dz / (dist || 1));
  const W = LV.w, i = Math.floor(e.x), j = Math.floor(e.z);
  let best = flow[j * W + i], bx = 0, bz = 0;
  if (best < 0) best = 1e4;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    if (!di && !dj) continue;
    if (di && dj && (solid(i + di, j) || solid(i, j + dj))) continue;
    const ii = i + di, jj = j + dj; if (solid(ii, jj)) continue;
    const f = flow[jj * W + ii];
    if (f >= 0 && f < best) { best = f; bx = ii + 0.5 - e.x; bz = jj + 0.5 - e.z; }
  }
  const l = Math.hypot(bx, bz);
  if (l < 1e-3) return dirOut(dx / (dist || 1), dz / (dist || 1));
  return dirOut(bx / l, bz / l);
}
function enemyFire(e, a, o = {}) {
  const B = biomeOf(RUN.depth);
  spawnProj({ x: e.x + Math.sin(a) * (e.r + 0.2), z: e.z + Math.cos(a) * (e.r + 0.2), a, spd: o.spd || 9, dmg: o.dmg || e.dmg, owner: 'e', size: o.size || 0.2, col: o.col || B.bolt, src: e, life: o.life || 3 });
}
function updEnemy(e, dt) {
  const dx = P.x - e.x, dz = P.z - e.z, dist = Math.hypot(dx, dz);
  e.losT -= dt;
  if (e.losT <= 0) { e.losT = 0.25 + Math.random() * 0.15; e.los = dist < 16 && los(e.x, e.z, P.x, P.z); }
  if (!e.awake) {
    if (e.boss) { if (dist < 12 && e.los) wake(e); }
    else if (dist < 10 && e.los) wake(e);
    e.bob += dt;
    e.mesh.position.y = Math.sin(e.bob * 2) * 0.02;
    return;
  }
  if (dist > 34 && !e.boss) return;
  // statuses
  let spdM = 1, atkM = 1;
  if (e.chillT > 0) { e.chillT -= dt; spdM *= 0.5; atkM *= 0.7; }
  if (e.frozenT > 0) { // frozen solid: no moving, no attacking
    e.frozenT -= dt; e.wind = 0; e.charging = 0;
    if (e.frozenT <= 0 && e.rim0) { e.u.uRim.value.copy(e.rim0); e.rim0 = null; }
    else { e.mesh.position.set(e.x, 0, e.z); return; }
  }
  if (e.burnT > 0) { e.burnT -= dt; e.hpTick = (e.hpTick || 0) + dt; if (e.hpTick > 0.5) { e.hpTick = 0; damageEnemy(e, e.burnD * 0.5, false, 0, 0, 0, false, 'burn'); if (e.dead) return; } }
  if (e.regen) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * e.regen * dt);
  if (e.wardT > 0) e.wardT -= dt;
  if (!e.enr && e.hp < e.maxHp * 0.5 && riftMod('frenzy')) { e.enr = 1; e.spd *= 1.4; e.dmg *= 1.35; burst(e.x, e.h * e.scale, e.z, 0xff3a3a, 10, 3, 0.12); floatNum(e.x, e.h * e.scale + 0.6, e.z, 'Enraged', 'crit'); }
  e.auraOn = null;
  if (e.lead && !e.lead.dead && Math.hypot(e.lead.x - e.x, e.lead.z - e.z) < 7) {
    e.auraOn = e.lead.aura;
    if (e.auraOn === 'frenzy') { spdM *= 1.35; atkM *= 1.35; }
    if (e.auraOn === 'rally') e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.04 * dt);
  }
  if (e.auraRing) e.auraRing.position.set(e.x, 0.04, e.z);
  e.cd -= dt * atkM;
  const spd = e.spd * spdM;
  let mx = 0, mz = 0;
  const faceP = () => { e.face = Math.atan2(dx, dz); };
  if (e.charging > 0) {
    e.charging -= dt;
    mx = Math.sin(e.cdir) * (e.boss ? 15 : 13); mz = Math.cos(e.cdir) * (e.boss ? 15 : 13);
    if (dist < e.r + P.r + 0.2 && !e.chargeHit) { e.chargeHit = 1; hurtPlayer(e.dmg * 1.4, e); P.kx = Math.sin(e.cdir) * 9; P.kz = Math.cos(e.cdir) * 9; }
  } else if (e.leapW > 0) { // crouch, then spring at where you stood
    e.leapW -= dt; e.face = Math.atan2(e.htx - e.x, e.htz - e.z);
    if (e.leapW <= 0) { e.hopT = e.hopDur = 0.42; e.hx0 = e.x; e.hz0 = e.z; sfx('dodge'); }
  } else if (e.hopT > 0) {
    e.hopT -= dt; const k = clamp(1 - e.hopT / e.hopDur, 0, 1);
    e.x = lerp(e.hx0, e.htx, k); e.z = lerp(e.hz0, e.htz, k); e.hopY = Math.sin(k * Math.PI) * 1.5;
    if (e.hopT <= 0) { e.hopY = 0; burst(e.x, 0.2, e.z, 0xc8b89a, 10, 4, 0.12); }
  } else if (e.boss || (e.guardPat && e.casting)) { updBoss(e, dt, dist, dx, dz, spd); }
  else if (e.guardPat && e.awake && (e.patT -= dt) <= 0 && dist < 13 && e.los) { e.patT = e.hp < e.maxHp * 0.5 ? 3.2 : 4.4; bossPattern(e, pick(e.guardPat), e.hp < e.maxHp * 0.5); }
  else if (e.wind > 0) {
    e.wind -= dt * atkM; faceP();
    if (e.wind <= 0) {
      e.strikeT = 0.2;
      if (e.ai === 'melee' || e.ai === 'charger' || e.ai === 'leaper') { if (dist < e.A.range * e.scale + P.r + 0.35) hurtPlayer(e.dmg, e); swipeFx(e); }
      else if (e.ai === 'totem') { // pulse: a slow ring of bolts and a ward on every ally nearby
        for (let k = 0; k < 10; k++) enemyFire(e, e.face + k * Math.PI / 5, { spd: 5, size: 0.22, dmg: e.dmg });
        ringFx(e.x, e.z, 0.5, 6, 0.4, biomeOf(RUN.depth).bolt, 2);
        for (const o of enemies) if (!o.dead && o !== e && Math.hypot(o.x - e.x, o.z - e.z) < 6) { o.wardT = 4; burst(o.x, o.h * o.scale, o.z, 0x6a9aff, 4, 2, 0.1); }
      }
      else if (e.ai === 'ranged') { enemyFire(e, e.face, { spd: 11, size: 0.16 }); }
      else if (e.ai === 'caster') {
        if (e.castAlt = !e.castAlt) { for (let k = -1; k <= 1; k++) enemyFire(e, e.face + k * 0.22, { spd: 8 }); }
        else { for (let k = 0; k < 8; k++) enemyFire(e, e.face + k * Math.PI / 4, { spd: 6.5, size: 0.24 }); }
      } else if (e.ai === 'summoner') {
        for (let k = 0; k < 2; k++) {
          if (e.minions >= 4) break;
          const a = rand(0, 6.28), sx = e.x + Math.sin(a) * 1.2, sz = e.z + Math.cos(a) * 1.2;
          if (!walkable(sx, sz)) continue;
          const m = spawnEnemy('skitter', sx, sz); m.awake = true; m.owner = e; e.minions++; m.xp *= 0.3;
          burst(sx, 0.5, sz, biomeOf(RUN.depth).bolt, 8, 3);
        }
      }
    }
  } else if (e.fuse > 0) {
    e.fuse -= dt;
    e.mats[0].emissive.setHex(Math.sin(e.fuse * 30) > 0 ? 0xff3a1a : 0x000000);
    if (e.fuse <= 0) { explodeEnemy(e); return; }
  } else {
    switch (e.ai) {
      case 'melee': {
        faceP();
        if (dist < e.A.range * e.scale + P.r && e.cd <= 0) { e.wind = 0.38; e.cd = e.A.cd; }
        else if (dist > e.A.range * e.scale * 0.8 + P.r) { const [sx, sz] = steer(e, dist); mx = sx * spd; mz = sz * spd; }
        break;
      }
      case 'charger': {
        faceP();
        if (dist < e.A.range * e.scale + P.r && e.cd <= 0) { e.wind = 0.55; e.cd = e.A.cd; }
        else if (dist > 3 && dist < 8 && e.los && (e.chargeCd || 0) <= 0) { e.chargeCd = 4.5; e.windCharge = 0.6; }
        else { const [sx, sz] = steer(e, dist); mx = sx * spd; mz = sz * spd; }
        e.chargeCd = (e.chargeCd || 0) - dt;
        break;
      }
      case 'ranged': case 'caster': case 'summoner': {
        faceP();
        const keep = e.ai === 'summoner' ? 7 : e.ai === 'caster' ? 6.5 : 6;
        if (dist < keep - 1.5) { mx = -dx / dist * spd; mz = -dz / dist * spd; }
        else if (dist > e.A.range || !e.los) { const [sx, sz] = steer(e, dist); mx = sx * spd; mz = sz * spd; }
        else { const s = Math.sin(e.bob * 0.7) > 0 ? 1 : -1; mx = dz / dist * spd * 0.4 * s; mz = -dx / dist * spd * 0.4 * s; }
        if (e.los && dist < e.A.range + 1 && e.cd <= 0) { e.wind = e.ai === 'ranged' ? 0.35 : 0.6; e.cd = e.A.cd * rand(0.85, 1.2); }
        break;
      }
      case 'leaper': {
        faceP();
        if (dist < e.A.range * e.scale + P.r && (e.bite || 0) <= 0) { e.wind = 0.32; e.bite = 1.0; }
        else if (dist > 2.4 && dist < 7.5 && e.los && e.cd <= 0 && walkable(P.x, P.z)) {
          e.cd = e.A.cd * rand(0.8, 1.2); e.leapW = 0.5; e.htx = P.x; e.htz = P.z;
          telegraph(P.x, P.z, 1.5, 0.92, e.dmg * 1.25, {});
        } else { const [sx, sz] = steer(e, dist); mx = sx * spd; mz = sz * spd; }
        e.bite = (e.bite || 0) - dt;
        break;
      }
      case 'totem': {
        e.face += dt * 0.5;
        if (e.cd <= 0 && dist < 11 && e.los) { e.cd = e.A.cd * rand(0.9, 1.15); e.wind = 0.7; }
        break;
      }
      case 'bomber': {
        faceP();
        if (dist < e.A.range + P.r) { e.fuse = 0.85; e.tele = telegraph(e.x, e.z, 2.4, 0.85, 0, { visualOnly: true }); }
        else { const [sx, sz] = steer(e, dist); mx = sx * spd; mz = sz * spd; }
        break;
      }
    }
  }
  if (e.windCharge > 0) { e.windCharge -= dt; mx = mz = 0; faceP(); e.flashT = 0.05; if (e.windCharge <= 0) { e.charging = 0.55; e.cdir = Math.atan2(dx, dz); e.chargeHit = 0; } }
  // move
  e.kx *= Math.pow(0.0015, dt); e.kz *= Math.pow(0.0015, dt);
  e.x += (mx + e.kx) * dt; e.z += (mz + e.kz) * dt;
  if (collide(e) && e.charging > 0) { e.charging = 0; }
  // visuals
  e.bob += dt * (Math.abs(mx) + Math.abs(mz) > 0.1 ? 9 : 2);
  e.mesh.position.set(e.x, Math.abs(Math.sin(e.bob)) * 0.08 + (e.hopY || 0), e.z);
  const cur = e.mesh.rotation.y; e.mesh.rotation.y = cur + angDiff(e.face, cur) * Math.min(1, dt * 12);
  const windGlow = e.wind > 0 || e.windCharge > 0;
  if (e.flashT > 0 || windGlow) { e.flashT -= dt; e.mats[0].emissive.setHex(windGlow && !(e.flashT > 0) ? 0x663322 : 0xffffff).multiplyScalar(windGlow ? 0.5 : 0.8); }
  else if (!(e.fuse > 0)) e.mats[0].emissive.setHex(e.leader ? AURAS[e.aura].col : e.champ ? EAFF[e.aff[0]].col : e.boss ? e.color : 0x000000).multiplyScalar(e.leader ? 0.25 : e.champ ? 0.35 : e.boss ? (e.tintK ?? 0.25) : 0);
  // flinch: lean back and squash for a moment after a hit
  e.hitT = Math.max(0, (e.hitT || 0) - dt);
  const fk = e.hitT / 0.16;
  e.mesh.rotation.x = -0.38 * fk * (e.boss ? 0.3 : 1);
  if (e.wind > 0 && e.ai !== 'ranged') e.mesh.scale.setScalar(e.scale * (1 + 0.08 * Math.sin(e.wind * 30)));
  else e.mesh.scale.set(e.scale * (1 + 0.1 * fk), e.scale * (1 - 0.13 * fk), e.scale * (1 + 0.1 * fk));
  for (const c of e.mesh.children) { if (c.userData.float) c.position.y = 1.0 + Math.sin(e.bob) * 0.1; if (c.userData.spin) c.rotation.y += dt * 2; }
  // limbs: walk cycle from ground speed, arm raised during a wind-up and brought down on the strike
  const gs = Math.hypot(mx, mz), u = e.u;
  if (e.mixer) animModel(e, dt, gs);
  u.uWalk.value += dt * (2.2 + gs * 2.4) * (gs > 0.1 ? 1 : 0);
  u.uAmp.value = lerp(u.uAmp.value, gs > 0.1 ? Math.min(0.75, 0.25 + gs * 0.12) : 0, Math.min(1, dt * 8));
  e.strikeT -= dt;
  const ranged = e.ai === 'ranged';
  const tgt = (e.wind > 0 || e.windCharge > 0 || e.fuse > 0 || (e.boss && e.casting)) ? (ranged ? -1.5 : -2.4) : e.strikeT > 0 ? -0.15 : 0;
  u.uArmR.value = tgt === 0 && Math.abs(u.uArmR.value) < 0.05 ? 0 : lerp(u.uArmR.value, tgt, Math.min(1, dt * (tgt === -0.15 ? 22 : 9)));
  u.uArmL.value = ranged && (e.wind > 0 || e.strikeT > 0) ? -1.5 : e.arch === 'warden' && e.awake ? -0.9 : 0;
  if (e.bar) {
    e.bar.position.set(e.x, e.h * e.scale + 0.3, e.z); e.bar.quaternion.copy(camera.quaternion);
    if (SET.cam !== 'top') e.bar.scale.setScalar(clamp(e.bar.position.distanceTo(camera.position) / 9, 0.3, 1)); else if (e.bar.scale.x !== 1) e.bar.scale.setScalar(1);
    const f = clamp(e.hp / e.maxHp, 0, 1); e.bar.userData.fg.scale.x = 0.96 * f; e.bar.userData.fg.position.x = -0.48 * (1 - f);
  }
}
function swipeFx(e) { burst(e.x + Math.sin(e.face) * e.r * 1.4, 0.8, e.z + Math.cos(e.face) * e.r * 1.4, 0xffffff, 4, 2, 0.08); }
function explodeEnemy(e) {
  if (e.tele) { disposeTele(e.tele); teles.splice(teles.indexOf(e.tele), 1); e.tele = null; }
  burst(e.x, 0.6, e.z, 0xff9a3a, 22, 7, 0.2); sfx('boom');
  if (Math.hypot(P.x - e.x, P.z - e.z) < 2.4 + P.r) hurtPlayer(e.dmg, e);
  e.hp = 0; e.exploded = true; killEnemy(e, true);
  shake(0.3);
}
function separate() {
  for (let i = 0; i < enemies.length; i++) {
    const a = enemies[i]; if (a.dead || !a.awake) continue;
    for (let j = i + 1; j < enemies.length; j++) {
      const b = enemies[j]; if (b.dead || !b.awake) continue;
      const dx = b.x - a.x, dz = b.z - a.z, rr = a.r + b.r, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-6) {
        const d = Math.sqrt(d2), push = (rr - d) / 2, nx = dx / d, nz = dz / d;
        const wa = a.boss || a.ai === 'totem' ? 0 : 1, wb = b.boss || b.ai === 'totem' ? 0 : 1;
        a.x -= nx * push * wa; a.z -= nz * push * wa; b.x += nx * push * wb; b.z += nz * push * wb;
      }
    }
    // keep off the player
    const dx = a.x - P.x, dz = a.z - P.z, rr = a.r + P.r, d2 = dx * dx + dz * dz;
    if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2); a.x += dx / d * (rr - d); a.z += dz / d * (rr - d); }
  }
}

// ================= boss models =================
// A boss model replaces the code-built boss once it has loaded; without it the boss is built from code as before.
// It is either painted (one mesh, walked by the limb shader like any creature) or rigged, with a skeleton and clips
// (idle, walk, cast, slam, hit, death). ?boss=code forces the code-built one.
function modelBoss(bid, color) {
  if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('boss') === 'code') return null;
  const M = MODELS.get('boss_' + bid);
  if (!M) return null;
  if (!M.gltf) { // a painted boss: one mesh walked by the limb shader, keeping the orbiting pieces of its code-built dress
    const u = limbU(); u.uWalk.value = rand(0, 6);
    const me = modelMesh(M, u), g = new THREE.Group(), h = M.def.h ?? M.h * 0.9;
    g.add(me);
    const dress = new THREE.Group(); bossDress(dress, bid, h);
    for (const c of [...dress.children]) if (c.userData.spin) g.add(c);
    return { g, mats: [me.material, me.material], h, u, scale: M.def.scale ?? 2.4, model: true, tint: color, tintK: 0.07 };
  }
  const D = M.def, root = MODELS.clone(M.gltf.scene), u = limbU(), conv = new Map();
  let body = null;
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.isSkinnedMesh) { o.visible = false; return; }
    o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false; // the blob shadow grounds it; a skinned shadow pass costs more than it shows
    const swap = (sm) => {
      if (conv.has(sm)) return conv.get(sm);
      const m = limbMat(sm.color.getHex(), { metal: sm.metalness, rough: sm.roughness, map: sm.map || undefined }, u);
      m.side = THREE.DoubleSide;
      body = body || m; conv.set(sm, m); return m;
    };
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
  const lits = [...conv.values()];
  const g = new THREE.Group(); g.add(root);
  const mixer = new THREE.AnimationMixer(root), clips = {};
  for (const c of M.gltf.animations) clips[c.name] = mixer.clipAction(c);
  return { g, mats: [body, lits[1] || body], h: D.h, u, mixer: M.gltf.animations.length ? mixer : null, clips, scale: D.scale, model: true, tint: D.tintCol, tintK: 0.04 };
}
const ONE_SHOT = { cast: 1, slam: 1, hit: 1, death: 1 };
function playClip(e, name, fade = 0.2) {
  const next = e.clips && e.clips[name];
  if (!next || e.clip === name) return;
  const cur = e.clips[e.clip];
  next.reset(); next.enabled = true; next.setEffectiveWeight(1);
  if (ONE_SHOT[name]) { next.setLoop(THREE.LoopOnce, 1); next.clampWhenFinished = true; } else next.setLoop(THREE.LoopRepeat, Infinity);
  next.play();
  if (cur) cur.crossFadeTo(next, fade, false);
  e.clip = name;
}
function animModel(e, dt, gs) {
  const cur = e.clips[e.clip], busy = cur && ONE_SHOT[e.clip] && cur.isRunning();
  if (e.cd > (e.cdPrev || 0) + 0.5) playClip(e, 'slam', 0.12); // a fresh melee swing
  else if (e.casting || e.wind > 0 || e.windCharge > 0) { if (e.clip !== 'cast' && e.clip !== 'slam') playClip(e, 'cast', 0.15); }
  else if (e.hitT > 0.12 && !busy) playClip(e, 'hit', 0.05);
  else if (!busy) playClip(e, gs > 0.1 ? 'walk' : 'idle', 0.25);
  if (e.clips.walk) e.clips.walk.timeScale = 0.6 + gs * 0.25;
  e.cdPrev = e.cd;
  e.mixer.update(dt);
}

// ================= bosses =================
function updBoss(e, dt, dist, dx, dz, spd) {
  const p2 = e.hp < e.maxHp * 0.5;
  if (p2 && !e.p2) { e.p2 = 1; banner('Enraged', e.name); burst(e.x, 1.5, e.z, e.color, 30, 8, 0.25); }
  if (e.charging > 0) return; // handled by generic movement
  if (e.windCharge > 0) return;
  if (e.casting) { e.casting.t -= dt; e.casting.tick(dt); e.face = Math.atan2(dx, dz); if (e.casting.t <= 0) e.casting = null; return; }
  e.face = Math.atan2(dx, dz);
  e.patT -= dt;
  if (dist > 3.5) { const [sx, sz] = steer(e, dist); e.x += sx * spd * 0.75 * dt; e.z += sz * spd * 0.75 * dt; }
  else if (e.cd <= 0) { e.wind = 0; e.cd = 1.6; telegraph(e.x + Math.sin(e.face) * 1.8, e.z + Math.cos(e.face) * 1.8, 2.2, 0.6, e.dmg * 1.3, {}); }
  if (e.patT <= 0) { e.patT = p2 ? 1.7 : 2.6; bossPattern(e, pick(e.patterns), p2); }
}
function bossPattern(e, p, p2) {
  const B = biomeOf(RUN.depth);
  const ring = (n, spd, off) => { for (let k = 0; k < n; k++) enemyFire(e, (off || 0) + (k / n) * Math.PI * 2, { spd, size: 0.3, dmg: e.dmg * 0.8 }); };
  switch (p) {
    case 'ring': {
      ring(p2 ? 22 : 15, 7);
      if (p2) { let fired = false; e.casting = { t: 0.5, tick: () => { if (!fired && e.casting.t < 0.1) { fired = true; ring(22, 6, 0.14); } } }; }
      break;
    }
    case 'spiral': {
      let acc = 0, a = rand(0, 6.28);
      e.casting = { t: p2 ? 2.8 : 2.0, tick: (dt) => { acc += dt; while (acc > 0.075) { acc -= 0.075; a += 0.32; enemyFire(e, a, { spd: 7, size: 0.26, dmg: e.dmg * 0.7 }); enemyFire(e, a + Math.PI, { spd: 7, size: 0.26, dmg: e.dmg * 0.7 }); if (p2) enemyFire(e, a + Math.PI / 2, { spd: 7, size: 0.26, dmg: e.dmg * 0.7 }); } } };
      break;
    }
    case 'fan': {
      let shots = 0, acc = 0.36;
      e.casting = { t: 1.2, tick: (dt) => { acc += dt; if (acc > 0.36 && shots < (p2 ? 4 : 3)) { acc = 0; shots++; const a0 = Math.atan2(P.x - e.x, P.z - e.z); for (let k = -3; k <= 3; k++) enemyFire(e, a0 + k * 0.15, { spd: 10, size: 0.28, dmg: e.dmg * 0.8 }); } } };
      break;
    }
    case 'slam': {
      let n = 0, acc = 0.5;
      e.casting = { t: p2 ? 2 : 1.6, tick: (dt) => { acc += dt; if (acc > 0.5 && n < (p2 ? 4 : 3)) { acc = 0; n++; telegraph(P.x, P.z, 2.4, 0.85, e.dmg * 1.6, {}); } } };
      break;
    }
    case 'meteor': {
      const n = p2 ? 9 : 6;
      for (let k = 0; k < n; k++) { const a = rand(0, 6.28), r = k === 0 ? 0 : rand(1.5, 5); const x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r; if (walkable(x, z)) telegraph(x, z, 1.8, 1.1 + k * 0.08, e.dmg * 1.5, { col: 0xff7a2a }); }
      break;
    }
    case 'charge': {
      e.windCharge = 0.7;
      if (p2) e.patT = 1.1;
      break;
    }
    case 'summon': {
      let alive = enemies.filter((q) => !q.dead && q.owner === e).length;
      for (let k = 0; k < 3 && alive < 7; k++) {
        const a = rand(0, 6.28), sx = e.x + Math.sin(a) * 2.6, sz = e.z + Math.cos(a) * 2.6;
        if (!walkable(sx, sz)) continue;
        const m = spawnEnemy(pick(['skitter', 'grunt', 'skitter', 'bomber']), sx, sz); m.awake = true; m.owner = e; m.xp *= 0.3; alive++;
        burst(sx, 0.5, sz, B.bolt, 10, 3);
      }
      break;
    }
    case 'whirlpool': { // drags you in while bolts circle outward
      let acc = 0, a = rand(0, 6.28);
      ringFx(e.x, e.z, 7, 0.6, 1.2, B.bolt, 2.2);
      e.casting = { t: p2 ? 2.8 : 2.2, tick: (dt) => {
        const dx = e.x - P.x, dz = e.z - P.z, d = Math.hypot(dx, dz) || 1;
        if (d > e.r + 1.2) { P.kx = dx / d * (p2 ? 4.2 : 3.3); P.kz = dz / d * (p2 ? 4.2 : 3.3); }
        acc += dt; while (acc > 0.16) { acc -= 0.16; a += 0.7; enemyFire(e, a, { spd: 5, size: 0.26, dmg: e.dmg * 0.7 }); enemyFire(e, a + Math.PI, { spd: 5, size: 0.26, dmg: e.dmg * 0.7 }); burst(e.x + Math.sin(a) * 4, 0.3, e.z + Math.cos(a) * 4, B.bolt, 2, 2, 0.1); }
      } };
      break;
    }
    case 'wave': { // rows of breakers roll towards you, each with one gap to slip through
      const a0 = Math.atan2(P.x - e.x, P.z - e.z), fx = Math.sin(a0), fz = Math.cos(a0), px = Math.cos(a0), pz = -Math.sin(a0);
      let step = 0, acc = 0; const gap = randi(-2, 2);
      e.casting = { t: 1.9, tick: (dt) => {
        acc += dt; if (acc < 0.28 || step >= (p2 ? 7 : 5)) return; acc = 0; step++;
        const g = gap + (p2 ? randi(-1, 1) : 0);
        for (let k = -4; k <= 4; k++) { if (k === g) continue; const x = e.x + fx * (1.6 + step * 1.9) + px * k * 1.9, z = e.z + fz * (1.6 + step * 1.9) + pz * k * 1.9; if (walkable(x, z)) telegraph(x, z, 1.05, 0.55, e.dmg * 1.2, { col: 0x5ae8ff }); }
      } };
      break;
    }
    case 'beam': { // three turning arms of bolts
      let acc = 0, a = rand(0, 6.28); const arms = p2 ? 4 : 3, turn = (chance(0.5) ? 1 : -1) * (p2 ? 0.95 : 0.75);
      e.casting = { t: 2.6, tick: (dt) => { a += turn * dt; acc += dt; while (acc > 0.05) { acc -= 0.05; for (let k = 0; k < arms; k++) enemyFire(e, a + k * Math.PI * 2 / arms, { spd: 12, size: 0.2, dmg: e.dmg * 0.55, col: 0xffe08a }); } } };
      break;
    }
    case 'roots': { // roots race along the ground towards you
      const a0 = Math.atan2(P.x - e.x, P.z - e.z), lines = p2 ? [-0.5, -0.25, 0, 0.25, 0.5] : [-0.35, 0, 0.35];
      let step = 0, acc = 0;
      e.casting = { t: 1.6, tick: (dt) => {
        acc += dt; if (acc < 0.09 || step >= 11) return; acc = 0; step++;
        for (const o of lines) { const x = e.x + Math.sin(a0 + o) * (1 + step * 1.15), z = e.z + Math.cos(a0 + o) * (1 + step * 1.15); if (walkable(x, z)) telegraph(x, z, 0.9, 0.5, e.dmg * 1.1, { col: 0xd03a5a }); }
      } };
      break;
    }
    case 'ripple': { // rings of breakers spread outward, each with a turning gap to stand in
      let ringN = 0, acc = 0; const g0 = rand(0, 6.28), turn = chance(0.5) ? 0.9 : -0.9;
      e.casting = { t: 2.2, tick: (dt) => {
        acc += dt; if (acc < 0.36 || ringN >= (p2 ? 5 : 4)) return; acc = 0; ringN++;
        const R = 1.8 + ringN * 1.7, n = Math.round(R * 3.2), gap = g0 + ringN * turn;
        for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; if (Math.abs(angDiff(a, gap)) < 0.55) continue; const x = e.x + Math.sin(a) * R, z = e.z + Math.cos(a) * R; if (walkable(x, z)) telegraph(x, z, 0.85, 0.6, e.dmg * 1.1, {}); }
      } };
      break;
    }
    case 'chase': { // blows fall where you stand, again and again: keep moving
      let n = 0, acc = 0.3;
      e.casting = { t: p2 ? 2.6 : 2.0, tick: (dt) => { acc += dt; if (acc > (p2 ? 0.28 : 0.36) && n < (p2 ? 8 : 6)) { acc = 0; n++; telegraph(P.x + (P.mx || 0) * 0.8, P.z + (P.mz || 0) * 0.8, 1.6, 0.6, e.dmg * 1.3, {}); } } };
      break;
    }
    case 'cross': { // a plus, then an X, of falling blows through the boss
      const lines = (off) => { for (let k = 0; k < 4; k++) { const a = off + k * Math.PI / 2; for (let s = 1; s <= 8; s++) { const x = e.x + Math.sin(a) * s * 1.3, z = e.z + Math.cos(a) * s * 1.3; if (!walkable(x, z)) break; telegraph(x, z, 0.8, 0.7 + s * 0.03, e.dmg * 1.2, {}); } } };
      lines(Math.atan2(P.x - e.x, P.z - e.z));
      if (p2) { let done = false; e.casting = { t: 1.2, tick: () => { if (!done && e.casting.t < 0.4) { done = true; lines(Math.atan2(P.x - e.x, P.z - e.z) + Math.PI / 4); } } }; }
      break;
    }
    case 'teleport': {
      for (let k = 0; k < 20; k++) {
        const a = rand(0, 6.28), r = rand(5, 7), x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r;
        if (walkable(x, z) && walkable(x + 1, z) && walkable(x - 1, z) && walkable(x, z + 1) && walkable(x, z - 1)) {
          burst(e.x, 1.5, e.z, e.color, 20, 6, 0.2); e.x = x; e.z = z; burst(x, 1.5, z, e.color, 20, 6, 0.2); break;
        }
      }
      let fired = false;
      e.casting = { t: 0.45, tick: () => { if (!fired && e.casting.t < 0.1) { fired = true; ring(p2 ? 18 : 12, 7.5); } } };
      break;
    }
  }
}

// ================= telegraphs =================
function telegraph(x, z, r, T, dmg, o) {
  const col = o.col || TELE_COL;
  const tm = teleMats(col);
  const disc = new THREE.Mesh(G.disc, tm[0]), fill = new THREE.Mesh(G.disc, tm[1]), ring = new THREE.Mesh(G.ring, tm[2]);
  disc.position.set(x, 0.03, z); fill.position.set(x, 0.035, z); ring.position.set(x, 0.04, z);
  disc.scale.setScalar(r); ring.scale.setScalar(r); fill.scale.setScalar(0.01);
  world.add(disc, fill, ring);
  const t = { x, z, r, t: 0, T, dmg, disc, fill, ring, o, col };
  teles.push(t);
  return t;
}
const _teleMats = new Map();
function teleMats(col) {
  if (!_teleMats.has(col)) _teleMats.set(col, [[0.14, 1], [0.32, 1.4], [0.85, 2.6]].map(([op, k]) => new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), transparent: true, opacity: op, depthWrite: false })));
  return _teleMats.get(col);
}
function disposeTele(t) { world.remove(t.disc, t.fill, t.ring); }
function updTeles(dt) {
  for (let i = teles.length - 1; i >= 0; i--) {
    const t = teles[i]; t.t += dt;
    t.fill.scale.setScalar(Math.max(0.01, t.r * Math.min(1, t.t / t.T)));
    if (t.t >= t.T) {
      teles.splice(i, 1); disposeTele(t);
      if (t.o.visualOnly) continue;
      burst(t.x, 0.4, t.z, t.col, 12, 5, 0.16);
      if (t.o.player) {
        for (const e of enemies) if (!e.dead && Math.hypot(e.x - t.x, e.z - t.z) < t.r + e.r) damageEnemy(e, t.dmg, false, 3, (e.x - t.x), (e.z - t.z), false);
      } else if (Math.hypot(P.x - t.x, P.z - t.z) < t.r + P.r * 0.5) hurtPlayer(t.dmg, t);
    }
  }
}

// ================= projectiles =================
const _projMat = new Map();
function projMat(c) { if (!_projMat.has(c)) _projMat.set(c, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(3.2) })); return _projMat.get(c); }
function spawnProj(o) {
  const m = new THREE.Mesh(G.lsph, projMat(o.col));
  m.scale.set(o.size * 2, o.size * 2, o.spear ? 2.4 : o.size * (o.owner === 'p' && o.size < 0.15 ? 9 : 3));
  if (o.spear) m.scale.set(0.16, 0.16, 2.4);
  m.rotation.y = o.a; m.position.set(o.x, 0.85, o.z);
  world.add(m);
  projs.push(Object.assign({ vx: Math.sin(o.a) * o.spd, vz: Math.cos(o.a) * o.spd, mesh: m, hit: new Set(), life: o.life || 1.6, pierce: o.pierce || 0 }, o));
}
function updProjs(dt) {
  for (let i = projs.length - 1; i >= 0; i--) {
    const p = projs[i];
    if (p.home && !p.home.dead) { // seeking bolts turn toward their mark
      const want = Math.atan2(p.home.x - p.x, p.home.z - p.z), cur = Math.atan2(p.vx, p.vz), a = cur + clamp(angDiff(want, cur), -dt * 7, dt * 7);
      p.vx = Math.sin(a) * p.spd; p.vz = Math.cos(a) * p.spd; p.mesh.rotation.y = a;
    }
    p.life -= dt; p.x += p.vx * dt; p.z += p.vz * dt;
    let dead = p.life <= 0 || blocksShot(p.x, p.z); // shots fly over chasms, not through walls
    if (!dead && p.owner === 'p') {
      for (const e of enemies) {
        if (e.dead || p.hit.has(e.id)) continue;
        if (Math.hypot(e.x - p.x, e.z - p.z) < e.r + p.size + 0.15) {
          p.hit.add(e.id);
          const { d, crit } = rollDmg(e); withElem(p.el || hitElem, () => damageEnemy(e, d * (p.mult || 1), crit, 2, p.vx / p.spd, p.vz / p.spd, true));
          if (p.pierce-- <= 0) { dead = true; break; }
        }
      }
    } else if (!dead && p.owner === 'e') {
      if (Math.hypot(P.x - p.x, P.z - p.z) < P.r + p.size) { hurtPlayer(p.dmg, p.src); dead = true; }
    }
    if (dead) { burst(p.x, 0.85, p.z, p.col, 3, 2, 0.08); world.remove(p.mesh); projs.splice(i, 1); }
    else p.mesh.position.set(p.x, 0.85, p.z);
  }
}

// ================= combat =================
function rollDmg(e) {
  let d = ST.dmg * rand(0.9, 1.1) * (1 + 0.15 * (P.horn || 0));
  if (e) { // talents that care who is on the end of the blade
    if (e.hp < e.maxHp * 0.3) d *= 1 + 0.15 * tal('executioner');
    if (e.champ || e.leader || e.boss) d *= 1 + 0.1 * tal('huntersmark');
  }
  const crit = P.nextCrit || Math.random() * 100 < ST.crit; P.nextCrit = false; // a perfect roll or parry guarantees the next crit
  if (crit) d *= 1.5 + ST.critd / 100;
  return { d, crit };
}
function curWeapon() { return WEAPONS[ST.wk]; }
function playerAttack() {
  if (P.atkT > 0 || P.dodgeT > 0 || P.dashT > 0 || P.spinT > 0 || P.leapT > 0 || P.dead) return;
  const w = curWeapon();
  const fr = 1 + (ST.aspd + P.frenzy * 4) / 100;
  // three-hit string: swings alternate direction, the third is a heavier finisher
  P.combo = elapsed - (P.lastAtk || -9) < w.cd / fr + 0.45 ? ((P.combo || 0) + 1) % 3 : 0;
  P.lastAtk = elapsed; P.fin = !w.ranged && P.combo === 2;
  P.atkT = w.cd / fr * (P.fin ? 1.25 : 1); P.swingDur = P.swingT = Math.min(P.fin ? 0.26 : 0.2, P.atkT * 0.85);
  sfx(w.ranged ? 'shoot' : P.fin || ST.wk === 'hammer' || ST.wk === 'axe' ? 'heavy' : 'swing');
  const a = P.face;
  if (w.ranged) {
    const n = (ST.powers.split ? 3 : 1) + (Math.random() * 100 < 15 * tal('multishot') ? 2 : 0);
    for (let k = 0; k < n; k++) spawnProj({ x: P.x + Math.sin(a) * 0.5, z: P.z + Math.cos(a) * 0.5, a: a + (k - (n - 1) / 2) * 0.18, spd: w.pspd, owner: 'p', size: w.size, col: w.col, pierce: w.pierce + ST.pierce, mult: k === 0 ? 1 : 0.6, life: LV.type === 'town' ? 0.8 : undefined });
  } else {
    if (SET.cam === 'top') swingFx(a, w);
    P.pend = { t: P.swingDur * 0.42, fin: P.fin }; // the blow lands mid-swing, not on the button press
  }
}
function resolveMelee(fin) {
  const w = curWeapon(), a = P.face;
  let hits = 0, crits = 0;
  for (const e of enemies) {
    if (e.dead) continue;
    const dx = e.x - P.x, dz = e.z - P.z, d = Math.hypot(dx, dz);
    if (d > w.range * ST.reachM * (fin ? 1.12 : 1) + e.r) continue;
    if (Math.abs(angDiff(Math.atan2(dx, dz), a)) > w.arc * ST.arcM / 2 + 0.15 + (fin ? 0.25 : 0) && d > e.r + 0.4) continue;
    const r = rollDmg(e);
    damageEnemy(e, r.d * (fin ? 1.35 : 1), r.crit, w.kb * (fin ? 1.6 : 1), dx / (d || 1), dz / (d || 1), true);
    hits++; if (r.crit) crits++;
  }
  if (hits) {
    addHitStop(crits ? 0.075 : fin ? 0.07 : ST.wk === 'hammer' ? 0.065 : 0.045);
    shake((fin ? 0.32 : 0.18) + Math.min(0.2, hits * 0.04) + (crits ? 0.08 : 0));
    if (crits) sfx('crit');
  }
  if (ST.powers.split) for (const k of [-1, 1]) spawnProj({ x: P.x, z: P.z, a: a + k * 0.3, spd: 14, owner: 'p', size: 0.2, col: 0x9fe8ff, pierce: 1, mult: 0.5, life: 0.7 });
}
// ================= elements and combos =================
// Each biome's foes shrug off some elements and fear others; status effects combine.
let hitElem = null; // set around a skill's damage (see withElem)
const withElem = (el, fn) => { const p = hitElem; hitElem = el; try { return fn(); } finally { hitElem = p; } };
const RES = {
  crypt: { fire: 1.25, cold: 0.75 }, fungal: { fire: 1.3, shock: 0.8 }, magma: { fire: 0.5, cold: 1.3 }, frost: { cold: 0.5, fire: 1.3 },
  void: { arcane: 0.6, phys: 1.2 }, drowned: { fire: 0.7, shock: 1.4 }, clock: { phys: 0.75, shock: 1.4 }, blood: { fire: 1.35, arcane: 0.8 },
  shore: { cold: 0.6, arcane: 1.35 }, gilded: { phys: 0.75, fire: 1.3 },
};
const ELEM_N = { phys: 'physical', fire: 'fire', cold: 'cold', shock: 'lightning', arcane: 'arcane' };
const elemOf = (kind) => hitElem || (kind === 'burn' ? 'fire' : ST && ST.wk === 'staff' ? 'arcane' : 'phys');
const resOf = (el) => (RUN && RES[biomeOf(RUN.depth).id] && RES[biomeOf(RUN.depth).id][el]) || 1;
function chillEnemy(e, t) { // chilling a chilled foe freezes it solid
  if (e.dead) return;
  if (e.chillT > 0 && !e.boss && !(e.frozenT > 0)) { e.frozenT = e.leader ? 0.8 : 1.5; e.chillT = 0; floatNum(e.x, e.h * e.scale + 0.7, e.z, 'Frozen', 'xp'); burst(e.x, e.h * e.scale * 0.6, e.z, 0xbfe8ff, 10, 2, 0.14); if (!e.rim0) e.rim0 = e.u.uRim.value.clone(); e.u.uRim.value.setRGB(0.3, 0.6, 1.0); }
  else if (!(e.frozenT > 0)) e.chillT = Math.max(e.chillT, t);
}
function comboBurst(e, r, col, mult, el) {
  ringFx(e.x, e.z, 0.3, r, 0.3, col, 2.4); burst(e.x, 0.8, e.z, col, 16, 6, 0.16);
  withElem(el, () => { for (const o of enemies) if (!o.dead && o !== e && Math.hypot(o.x - e.x, o.z - e.z) < r + o.r) damageEnemy(o, ST.dmg * mult, false, 2, o.x - e.x, o.z - e.z, false, 'combo'); });
}
function damageEnemy(e, d, crit, kb, nx, nz, proc, kind) {
  if (e.dead) return;
  wake(e);
  let m = 1 - e.arm;
  const el = elemOf(kind), rm = resOf(el); m *= rm;
  if (rm !== 1 && kind !== 'burn' && !e.resShown) { e.resShown = 1; floatNum(e.x, e.h * e.scale + 0.9, e.z, rm > 1 ? `Weak to ${ELEM_N[el]}` : `Resists ${ELEM_N[el]}`, rm > 1 ? 'crit' : 'xp'); }
  let combo = null;
  if (kind !== 'burn' && kind !== 'combo') {
    if (e.frozenT > 0 && (crit || kb >= 4.5)) { m *= 2; combo = ['Shatter', 0xbfe8ff, 'cold', 2.4, 0.5]; e.frozenT = 0; }
    else if (el === 'fire' && e.chillT > 0) { m *= 1.5; combo = ['Thermal shock', 0xffc8a0, 'fire', 0, 0]; e.chillT = 0; }
    else if (el === 'shock' && e.burnT > 0) { combo = ['Overload', 0x9fd8ff, 'shock', 2.6, 0.6]; e.burnT = 0; }
  }
  if (e.auraOn === 'ward') m *= 0.6;
  if (e.wardT > 0) m *= 0.5;
  d *= m;
  e.hp -= d; e.flashT = 0.1; e.hitT = 0.16;
  if (nx || nz) { e.lastNx = nx; e.lastNz = nz; }
  // heavy blows and crits stagger ordinary foes out of a wind-up
  if (proc && e.wind > 0 && !e.boss && !e.leader && (crit || kb >= 4.5)) { e.wind = 0; e.cd = Math.max(e.cd, 0.6); floatNum(e.x, e.h * e.scale + 0.6, e.z, 'Staggered', 'xp'); }
  floatNum(e.x, e.h * e.scale + 0.2, e.z, fmt(Math.max(1, d)), crit ? 'crit' : kind === 'burn' ? 'xp' : '');
  if (combo) { floatNum(e.x, e.h * e.scale + 1.1, e.z, combo[0] + '!', 'crit'); sfx('crit'); addHitStop(0.05); novaFx(e.x, e.z, 2.2, 0.4, combo[2] === 'cold' ? 'frost' : combo[2], combo[1]); if (combo[2] === 'cold') iceFx(e.x, e.z, 1.2, 6); if (combo[3]) comboBurst(e, combo[3], combo[1], combo[4], combo[2]); else burst(e.x, 0.9, e.z, combo[1], 12, 4, 0.14); stat('combos'); }
  if (kb && !e.boss && e.ai !== 'totem') { const k = kb * (e.arch === 'brute' || e.arch === 'warden' ? 0.4 : 1) * (e.leader ? 0.5 : 1); e.kx += nx * k * 2.2; e.kz += nz * k * 2.2; }
  ensureBar(e);
  if (proc) {
    burst(e.x, 0.9, e.z, e.color, 4, 3, 0.1);
    sfx('hit');
    if (ST.ls > 0) healPlayer(d * ST.ls / 100, true);
    if (Math.random() * 100 < ST.burn) { e.burnT = 3; e.burnD = ST.dmg * 0.3 * ST.burnM; }
    if (Math.random() * 100 < ST.chill) chillEnemy(e, 2.5);
    if (ST.powers.chain && chance(0.3)) withElem('shock', () => chainLightning(e, d * 0.6));
    if (ST.powers.frenzy) { P.frenzy = Math.min(10, P.frenzy + 1); P.frenzyT = 2; }
  }
  if (e.hp <= 0) killEnemy(e);
}
function chainLightning(src, d) {
  const near = enemies.filter((q) => !q.dead && q !== src && Math.hypot(q.x - src.x, q.z - src.z) < 6).sort((a, b) => Math.hypot(a.x - src.x, a.z - src.z) - Math.hypot(b.x - src.x, b.z - src.z)).slice(0, 3);
  let prev = src;
  for (const t of near) { zap(prev.x, prev.z, t.x, t.z, 0x9fd8ff); damageEnemy(t, d, false, 0, 0, 0, false); prev = t; }
}
function killEnemy(e, noLoot) {
  if (e.dead) return;
  e.dead = true;
  burst(e.x, 0.8, e.z, e.color, e.boss ? 40 : 12, e.boss ? 9 : 5, e.boss ? 0.28 : 0.15);
  if (e.owner) e.owner.minions = Math.max(0, (e.owner.minions || 1) - 1);
  if (e.exploded) disposeEnemy(e); else addCorpse(e);
  if (e === lockT) updLock();
  addHitStop(e.boss ? 0.4 : e.leader ? 0.12 : 0.05); shake(e.boss ? 0.9 : e.leader ? 0.35 : 0.08);
  sfx(e.boss || e.leader ? 'bigkill' : 'kill');
  questEvent('kill', e);
  gainXP(e.xp);
  S.kills++; if (RUN) RUN.kills = (RUN.kills || 0) + 1;
  if (!e.boss && !e.leader) { const bn = e.champ ? e.name.split(' ').slice(e.aff.length).join(' ') : e.name; S.bestiary[bn] = (S.bestiary[bn] || 0) + 1; }
  else S.bestiary[e.name] = (S.bestiary[e.name] || 0) + 1;
  if (e.leader) stat('leaders'); if (e.champ) stat('champs');
  if (tal('rage') || tal('reaper')) for (let i = 0; i < 3; i++) skillCd[i] = Math.max(0, skillCd[i] - 0.3 * tal('rage') - 0.2 * tal('reaper'));
  if (S.cls === 'necro') { healPlayer(ST.maxHp * 0.02); if (!e.boss) addRemains(e); }
  if (Math.random() * 100 < 10 * tal('volatile') && !e.boss) { ringFx(e.x, e.z, 0.4, 2.6, 0.25, 0xb08cff, 2.4); for (const o of enemies) if (!o.dead && o !== e && Math.hypot(o.x - e.x, o.z - e.z) < 2.6 + o.r) damageEnemy(o, ST.dmg * 0.6 * ST.skillM, false, 3, (o.x - e.x), (o.z - e.z), false); }
  if (pet) pet.kills++;
  if (e.riftGuard) riftComplete(e);
  else if (riftMod('volatile') && !e.boss) telegraph(e.x, e.z, 1.8, 0.7, e.dmg * 1.1, { col: 0xb07aff });
  if (!noLoot || e.explode) { dropLoot(e); seasonDrop(e); }
  if (e.mimic) { for (let k = 0; k < 3; k++) spawnDrop(e.x + rand(-0.5, 0.5), e.z + rand(-0.5, 0.5), { item: lootItem(RUN.depth + 2, { mf: ST.mf + 150, min: 2 }) }); spawnDrop(e.x, e.z, { gold: Math.round(randi(60, 90) * Math.pow(1.09, RUN.depth)) }); }
  if (e.split) for (let k = 0; k < 2; k++) { const s = spawnEnemy('skitter', e.x + rand(-0.6, 0.6), e.z + rand(-0.6, 0.6)); s.awake = true; s.xp *= 0.3; }
  if (e.explode && !e.ai.startsWith('bomb')) { telegraph(e.x, e.z, 2.2, 0.6, e.dmg * 0.9, { col: 0xffb02a }); }
  if (ST.powers.nova) { telegraph(e.x, e.z, 3, 0.25, ST.dmg * 0.7, { player: true, col: 0xff8a2a }); }
  if (ST.powers.vamp) healPlayer(ST.maxHp * 0.03);
  if (e.leader) { toast(`Leader slain: ${e.name}`, 'var(--r4)'); for (const o of enemies) if (o.lead === e) o.lead = null; }
  if (e.boss) bossDefeated(e);
}
// a roll that slips a blow at the last moment, or a swing that meets one, earns a reward
function perfectRoll() {
  P.perfect = true; P.nextCrit = true; slowT = Math.max(slowT, 0.4);
  for (let i = 0; i < 3; i++) skillCd[i] = Math.max(0, skillCd[i] - 1.5);
  floatNum(P.x, 2.3, P.z, 'Perfect roll', 'crit'); haptic(15); ringFx(P.x, P.z, 0.2, 2.2, 0.25, 0x9fd4ff, 2.4); sfx('blink'); stat('perfects');
}
function tryParry(src) {
  if (!src || !src.ai || !['melee', 'charger', 'leaper'].includes(src.ai) || src.boss) return false;
  if (!(P.swingT > 0) || P.swingDur - P.swingT > 0.16 || Math.hypot(src.x - P.x, src.z - P.z) > 3.2 || WEAPONS[ST.wk].ranged) return false;
  P.nextCrit = true; P.iframes = 0.2;
  src.wind = 0; src.cd = Math.max(src.cd, 1.6); src.chillT = Math.max(src.chillT, 0.8);
  const dx = src.x - P.x, dz = src.z - P.z, l = Math.hypot(dx, dz) || 1; src.kx += dx / l * 9; src.kz += dz / l * 9;
  floatNum(src.x, src.h * src.scale + 0.7, src.z, 'Parried', 'crit'); burst((src.x + P.x) / 2, 1.1, (src.z + P.z) / 2, 0xfff2c8, 14, 5, 0.12);
  addHitStop(0.08); shake(0.2); sfx('block'); stat('parries'); haptic(20);
  return true;
}
function hurtPlayer(d, src) {
  if (src && P.dodgeT > 0 && !P.perfect && LV.type === 'dungeon' && !P.dead) perfectRoll();
  if (P.iframes > 0 || P.dead || LV.type !== 'dungeon') return;
  if (tryParry(src)) return;
  if (Math.random() * 100 < ST.block) { floatNum(P.x, 2, P.z, 'Blocked', 'xp'); sfx('block'); burst(P.x + Math.sin(P.face) * 0.5, 1, P.z + Math.cos(P.face) * 0.5, 0xd8e0ff, 6, 3, 0.1); P.iframes = 0.15; return; }
  if (Math.random() * 100 < ST.evade) { floatNum(P.x, 2, P.z, 'Evaded', 'xp'); P.iframes = 0.15; return; }
  const red = ST.armor / (ST.armor + 40 + 9 * RUN.depth);
  d *= (1 - red) * (1 - ST.dr / 100) * (riftMod('glass') ? 2 : 1);
  P.hp -= d; P.hurtT = 0.2; haptic(d > ST.maxHp * 0.15 ? 60 : 22);
  shake(clamp(d / ST.maxHp * 2.2, 0.18, 0.55)); addHitStop(0.04);
  floatNum(P.x, 2, P.z, '-' + fmt(d), 'hurt');
  const v = $('#vignette'); v.classList.add('hit'); setTimeout(() => v.classList.remove('hit'), 90);
  sfx('hurt');
  if (RUN) { RUN.taken = (RUN.taken || 0) + d; if (src && src.name) RUN.lastHit = src.name; }
  if (P.hp < ST.maxHp * 0.4 && P.hp > 0) hint('potion');
  if (src) {
    if (src.vamp) src.hp = Math.min(src.maxHp, src.hp + d * 2);
    if (src.burn) { P.burnT = 2.5; P.burnD = d * 0.2; }
    if (src.chill) P.chillT = 1.6;
  }
  if (P.hp <= 0) {
    if (ST.powers.phoenix && !RUN.phoenixUsed) { RUN.phoenixUsed = true; P.hp = ST.maxHp * 0.3; P.iframes = 1.5; burst(P.x, 1, P.z, 0xff9a3a, 30, 7, 0.22); toast('Phoenix Plume flares. You stand again.', 'var(--r4)'); }
    else die();
  }
}
function healPlayer(n, quiet) {
  if (P.dead) return;
  const before = P.hp; P.hp = Math.min(ST.maxHp, P.hp + n);
  if (!quiet && P.hp - before >= 1) floatNum(P.x, 2, P.z, '+' + fmt(P.hp - before), 'heal');
}
function gainXP(x) {
  if (S.decor && S.decor.dummy) x *= 1.05;
  x *= seasonXP();
  if (S.level >= LVL_CAP) { gainParagon(x); return; }
  S.xp += x;
  let up = false; const from = S.level;
  while (S.level < LVL_CAP && S.xp >= xpNeed(S.level)) { S.xp -= xpNeed(S.level); S.level++; up = true; }
  if (S.level >= LVL_CAP && S.xp > 0) { const rest = S.xp; S.xp = 0; gainParagon(rest); }
  if (up) { ST = calcStats(); P.hp = ST.maxHp; sfx('level'); levelUpFx(from, S.level); }
}

// ================= loot =================
const RCOL = [0xbdb7a7, 0x74c269, 0x5c8ff2, 0xb56ff2, 0xf19a33];
function spawnDrop(x, z, data) {
  const a = rand(0, 6.28), r = rand(0.2, 1.3);
  const tx = x + Math.sin(a) * r, tz = z + Math.cos(a) * r;
  const fx = walkable(tx, tz) ? tx : x, fz = walkable(tx, tz) ? tz : z;
  const g = new THREE.Group();
  if (data.gold) { for (let k = 0; k < 3; k++) g.add(mesh(G.cyl, metal(0xe8b450, 0.25), 0.22, 0.05, 0.22, rand(-0.1, 0.1), k * 0.06, rand(-0.1, 0.1))); }
  else if (data.mat) { g.add(mesh(G.oct, mat(new THREE.Color(MATS[data.mat].c).getHex(), 1.8), 0.26, 0.34, 0.26, 0, 0.1, 0)); }
  else if (data.gem) { g.add(mesh(G.oct, mat(new THREE.Color(GEMS[gemSplit(data.gem)[0]].c).getHex(), 3), 0.22, 0.3, 0.22, 0, 0.12, 0)); }
  else if (data.potion) { g.add(mesh(G.sph, mat(0xe0473b, 2), 0.28, 0.28, 0.28, 0, 0.1, 0), mesh(G.box, mat(0x8a6a4a), 0.08, 0.12, 0.08, 0, 0.3, 0)); }
  else if (data.token) { const s = season(); g.add(mesh(G.cyl, mat(s ? s.lamp : 0xff8a2a, 2.6), 0.3, 0.06, 0.3, 0, 0.1, 0)); g.children[0].rotation.x = Math.PI / 2; }
  else if (data.item) {
    hint('loot');
    const c = data.item.set ? 0x5fd38a : RCOL[data.item.rarity];
    g.add(mesh(G.box, mat(c, 2.4), 0.3, 0.3, 0.3, 0, 0.2, 0)); g.children[0].rotation.set(0.6, 0, 0.6);
    if (data.item.rarity >= 2) { const beam = new THREE.Mesh(G.cyl, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.5), transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending })); beam.scale.set(0.35, 6, 0.35); beam.position.y = 3; g.add(beam); levelDisp.push(beam.material); }
    if (data.item.rarity >= 3) sfx('rare');
  }
  g.position.set(fx, 0.3, fz);
  world.add(g);
  const D = { x: fx, z: fz, g, data, t: 0, vy: 4 };
  if (data.item) { // a name over every item on the ground; commons show only while Alt is held
    const it = data.item;
    D.lbl = addLabel(it.name, fx, 1.0, fz, `drop r${it.rarity}${it.set ? ' set' : ''}${it.anc ? ' anc' + it.anc : ''}${filtered(it) ? ' junk' : ''}`);
    D.lbl.el.dataset.r = it.set ? 'S' : 'CURELS'[it.rarity]; D.lbl.near = 13;
  }
  drops.push(D);
}
function dropLoot(e) {
  const d = RUN.depth, B = biomeOf(d), mf = ST.mf + diff().mf;
  const gm = 1 + ST.gold / 100 + (ST.powers.midas ? 0.6 : 0);
  const mult = e.boss ? 6 : e.leader ? 3 : e.champ ? 2 : 1;
  if (chance(0.5) || e.leader || e.boss) spawnDrop(e.x, e.z, { gold: Math.max(1, Math.round(randi(2, 6) * Math.pow(1.09, d) * mult * gm)) });
  if (chance(0.22 * mult)) spawnDrop(e.x, e.z, { mat: pick(B.mats), n: e.boss ? randi(4, 7) : randi(1, 2) });
  if (chance(0.1 * mult)) spawnDrop(e.x, e.z, { mat: 'iron', n: randi(1, 2) });
  if (chance(0.06 * mult)) spawnDrop(e.x, e.z, { mat: 'herb', n: 1 });
  if (chance(0.03 * mult)) spawnDrop(e.x, e.z, { mat: 'essence', n: 1 });
  if (chance(0.02)) spawnDrop(e.x, e.z, { potion: 1 });
  let n = e.boss ? 3 : e.leader ? 1 : 0;
  if (chance(e.champ ? 0.4 : 0.065 + 0.002 * d)) n++;
  for (let k = 0; k < n; k++) spawnDrop(e.x, e.z, { item: lootItem(d + (e.boss ? 1 : 0), { mf, min: e.boss ? (k === 0 ? 3 : 2) : e.leader ? 2 : 0 }) });
  if (chance(0.025 * mult)) spawnDrop(e.x, e.z, { gem: gemKey(pick(Object.keys(GEMS)), d >= 30 && chance(0.15) ? 3 : d >= 12 && chance(0.3) ? 2 : 1) });
  if (e.boss) { spawnDrop(e.x, e.z, { mat: 'sigil', n: 1 + cycleOf(d) }); spawnDrop(e.x, e.z, { mat: 'essence', n: randi(3, 6) }); }
}
function updDrops(dt) {
  for (let i = drops.length - 1; i >= 0; i--) {
    const D = drops[i];
    D.t += dt;
    if (D.vy > -10) { D.vy -= 18 * dt; D.g.position.y = Math.max(0.3, D.g.position.y + D.vy * dt); }
    D.g.rotation.y += dt * 1.8;
    const dist = Math.hypot(P.x - D.x, P.z - D.z);
    const auto = !D.data.item;
    if (auto && dist < 3.2 && D.t > 0.4) { const s = Math.min(1, dt * 9); D.x = lerp(D.x, P.x, s); D.z = lerp(D.z, P.z, s); }
    D.g.position.x = D.x; D.g.position.z = D.z;
    if (D.lbl) { D.lbl.x = D.x; D.lbl.z = D.z; D.lbl.y = D.g.position.y + 0.7; }
    if (D.t > 0.35 && dist < 0.8) {
      if (D.data.item && S.inv.length >= BAG_CAP && !filtered(D.data.item)) { if (!D.warned) { D.warned = 1; toast('Your bag is full. Salvage or sell something.', 'var(--bad)'); } continue; }
      pickup(D.data);
      if (D.lbl) removeLabel(D.lbl);
      world.remove(D.g); drops.splice(i, 1);
    }
  }
}
// the loot filter salvages low gear on pickup; sets and legendaries are always kept
const filtered = (it) => !it.set && it.rarity < 4 && !it.power && (S.filter === 'uncommon' ? it.rarity <= 1 : S.filter === 'common' ? it.rarity === 0 : false);
function pickup(dt) {
  if (dt.gold) { S.gold += dt.gold; RUN && (RUN.gold += dt.gold); floatNum(P.x, 1.8, P.z, '+' + dt.gold + 'g', 'crit'); sfx('coin'); }
  else if (dt.mat) { addMat(dt.mat, dt.n); toast(`+${dt.n} ${MATS[dt.mat].n}`, MATS[dt.mat].c); sfx('coin'); questEvent('mat', dt.mat, dt.n); }
  else if (dt.gem) { hint('gem'); S.gems[dt.gem] = (S.gems[dt.gem] || 0) + 1; toast(`+1 ${gemName(dt.gem)}`, GEMS[gemSplit(dt.gem)[0]].c); sfx('coin'); }
  else if (dt.token) { S.tokens = (S.tokens || 0) + dt.token; const s = season(); floatNum(P.x, 1.8, P.z, `+${dt.token} ${s ? s.token : 'token'}${dt.token > 1 ? 's' : ''}`, 'xp'); sfx('coin'); }
  else if (dt.potion) { S.potions++; toast('+1 Healing Draught', 'var(--blood-2)'); sfx('coin'); }
  else if (dt.item && filtered(dt.item)) { const n = RAR[dt.item.rarity].salv; addMat('essence', n); floatNum(P.x, 1.8, P.z, `+${n} essence`, 'xp'); sfx('coin'); }
  else if (dt.item) { S.inv.push(dt.item); toast(dt.item.name, dt.item.set ? 'var(--set)' : `var(--r${dt.item.rarity})`); sfx('coin'); if (RUN) RUN.items++; if (dt.item.set) { stat('sets'); hint('set'); } else if (dt.item.rarity === 4) stat('legs'); }
}
