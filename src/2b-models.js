// ================= painted models =================
// Painted .glb models (TRELLIS.2 from concept art, shrunk by tools/models/shrink.mjs) stand in for the code-built
// creatures and heroes once they have downloaded. Nothing waits for them: a creature is built from code at once and
// swapped in place when its model arrives, and the game plays the same with no models at all (offline single file,
// "Painted models: Off", a failed download).
//
// A model is one mesh with one texture, so one draw call. It has no skeleton: tagLimbs() gives every vertex the
// same aLimb / aPivot tags the code-built creatures carry, plus aBend, which fades the swing out across the joint
// so a continuous skin bends instead of tearing. The limb shader in 2-render.js then walks it like everything else.
//
// MODEL_DEFS: sizes are metres in the model's own space (feet on y = 0, facing +z, x = 0 down the middle).
//   rig 'biped'  hip: leg pivot height · leg: leg pivot |x| · sh: [|x|, y] shoulder pivot · arm: |x| beyond which a
//                vertex below the shoulder top belongs to the arm · robe: how far a long skirt sways with the stride (0.3 is gentle)
//                back: arms start in front of this z (a keg on the back is not an arm)
//                cape: everything behind this z and below the collar is a cape (above hem, clear of the boot heels) · reach: the lowest an arm hangs
//   rig 'quad'   hip: leg pivot height · leg: |x| · mid: z that splits front legs from back · front, back: leg pivot z
//                tail: [pivot y, z it starts behind, lowest y] or none
//   rig 'legs'   body: |x| beyond which a vertex is a leg · hip: pivot height · band: leg spacing along z (spiders)
//   rig 'none'   stands still (a totem)
//   tint: how strongly pale paint takes the creature's colour (0 keeps the painted colours, as heroes do)
//   rig 'lid': seam (height of the lid's edge) and hinge (z of the hinge line), for a chest
//   armK: scales how far the arms swing, for wide sleeves that would rise like a sail
//   gain: brightens that colour, for a model painted too dark to read in a dungeon · both: draw both faces
//   hand: where the weapon hand is, for heroes
const MODEL_DEFS = {
  grunt: { rig: 'biped', hip: 0.56, leg: 0.2, sh: [0.44, 1.2], arm: 0.39 },
  archer: { rig: 'biped', hip: 0.85, leg: 0.12, sh: [0.24, 1.3], arm: 0.27 },
  brute: { rig: 'biped', hip: 0.42, leg: 0.26, sh: [0.55, 1.15], arm: 0.47 },
  caster: { rig: 'biped', robe: 0.32, hip: 0.7, leg: 0.12, sh: [0.3, 1.22], arm: 0.34 },
  bomber: { rig: 'biped', hip: 0.3, leg: 0.2, sh: [0.38, 0.98], arm: 0.43, back: -0.2 },
  summoner: { rig: 'biped', robe: 0.32, hip: 0.8, leg: 0.12, sh: [0.26, 1.38], arm: 0.28, armIn: 0.26, reach: 0.5 },
  warden: { rig: 'biped', hip: 0.72, leg: 0.2, sh: [0.42, 1.36], arm: 0.35, reach: 0.4, both: true },
  villager: { rig: 'biped', hip: 0.6, leg: 0.12, sh: [0.28, 1.12], arm: 0.32, reach: 0.45, tint: 0.9 },
  skitter: { rig: 'legs', body: 0.35, hip: 0.25, band: 0.3, gain: 2 },
  hound: { rig: 'quad', hip: 0.52, leg: 0.12, mid: -0.05, front: 0.3, back: -0.42, tail: [0.62, -0.57, 0.18] },
  leaper: { rig: 'quad', hip: 0.3, leg: 0.4, mid: 0.1, front: 0.45, back: -0.35, gapIn: 0.18, gap: 0.28 },
  totem: { rig: 'none' },
  // props: a chest whose lid (everything above seam) opens about a hinge line at the back, and an ore deposit whose pale crystals take the material's colour
  prop_chest: { rig: 'lid', seam: 0.385, hinge: -0.34, lock: [0.14, 0.33, 0.5], tint: 0, both: true, rough: 0.7 }, // lock: the plate on the front (half width, nearest z, top) stays on the box
  prop_node: { rig: 'none', tint: 1, gain: 1.1, glow: 1 },
  prop_herb: { rig: 'none', tint: 0, both: true },
  // room dressing, drawn as one instanced mesh per kind (see modelInstances)
  prop_shelf: { rig: 'none', tint: 0 },
  prop_coffin: { rig: 'none', tint: 0 },
  hero_warrior: { rig: 'biped', hip: 0.84, leg: 0.13, sh: [0.3, 1.3], arm: 0.29, cape: -0.1, hem: 0.27, reach: 0.6, tint: 0, hand: [0.46, 0.76, 0.05] },
  hero_ranger: { rig: 'biped', hip: 0.8, leg: 0.12, sh: [0.27, 1.26], arm: 0.3, cape: -0.1, hem: 0.3, reach: 0.52, tint: 0, hand: [0.4, 0.63, 0.06] },
  hero_mage: { rig: 'biped', robe: 0.32, hip: 0.74, leg: 0.13, sh: [0.27, 1.36], arm: 0.31, armIn: 0.3, reach: 0.6, tint: 0, hand: [0.47, 0.76, 0.05] },
  hero_necro: { rig: 'biped', robe: 0.32, hip: 0.74, leg: 0.13, sh: [0.27, 1.25], arm: 0.3, armIn: 0.28, reach: 0.5, tint: 0, hand: [0.44, 0.66, 0.1] },
  // painted bosses: built at creature size and scaled up in the fight, keeping their own colours (tint 0)
  boss_fungal: { rig: 'biped', hip: 0.28, leg: 0.2, sh: [0.42, 0.95], arm: 0.43, reach: 0.25, tint: 0 },
  boss_magma: { rig: 'biped', hip: 0.42, leg: 0.25, sh: [0.5, 1.2], arm: 0.42, reach: 0.2, tint: 0, glow: 2.4 },
  boss_frost: { rig: 'biped', hip: 0.7, leg: 0.2, sh: [0.48, 1.4], arm: 0.44, reach: 0.35, tint: 0 },
  boss_void: { rig: 'biped', robe: 0.3, hip: 0.8, leg: 0.14, sh: [0.3, 1.28], arm: 0.36, armIn: 0.34, reach: 0.4, tint: 0, glow: 2.4 },
  boss_drowned: { rig: 'biped', hip: 0.42, leg: 0.3, sh: [0.5, 1.2], arm: 0.45, reach: 0.18, tailZ: -0.35, tint: 0 },
  boss_clock: { rig: 'biped', hip: 0.8, leg: 0.25, sh: [0.5, 1.45], arm: 0.42, reach: 0.4, tint: 0, metal: 0.25, rough: 0.6 },
  boss_gilded: { rig: 'biped', hip: 0.8, leg: 0.18, sh: [0.42, 1.45], arm: 0.38, reach: 0.55, tint: 0, metal: 0.35, rough: 0.5 },
  boss_shore: { rig: 'biped', robe: 0.3, hip: 0.8, leg: 0.14, sh: [0.2, 1.3], arm: 0.26, armIn: 0.3, reach: 0.25, armK: 0.4, tint: 0, glow: 2 },
  boss_blood: { rig: 'biped', robe: 0.25, hip: 0.7, leg: 0.14, sh: [0.22, 1.36], arm: 0.26, armIn: 0.3, reach: 0.4, tint: 0, glow: 2.2 },
  // a boss with a skeleton and clips (idle, walk, cast, slam, hit, death); see modelBoss() in 4-entities.js
  boss_crypt: { skel: true, file: 'regent', scale: 2.2, h: 2.3, tintCol: 0x7a3ad0 },
};
const MODEL_LIST = Object.keys(MODEL_DEFS).filter((n) => !MODEL_FILES || MODEL_FILES.includes(MODEL_DEFS[n].file || n));

function smooth01(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function tagLimbs(geo, D) {
  const P = geo.attributes.position, n = P.count;
  const limb = new Float32Array(n), piv = new Float32Array(n * 3), bend = new Float32Array(n);
  const S = D.soft ?? 0.07;
  const set = (i, L, w, px, py, pz) => { limb[i] = L; bend[i] = w; piv[i * 3] = px; piv[i * 3 + 1] = py; piv[i * 3 + 2] = pz; };
  // Arms. Above the armpit an arm is whatever lies outside the arm line; below it, a hanging forearm and fist curl
  // in past that line, so the arm is grown down the mesh from there instead: every vertex joined to it by an edge
  // belongs to it. A band just under the armpit is closed to that growth, so it cannot cross into the flank. Vertices are matched by position, because UV seams split them.
  const arm = new Uint8Array(n), cape = new Uint8Array(n);
  if (D.rig === 'biped') {
    const ids = new Int32Array(n), seen = new Map(), near = [];
    for (let i = 0; i < n; i++) { const k = Math.round(P.getX(i) * 400) + ',' + Math.round(P.getY(i) * 400) + ',' + Math.round(P.getZ(i) * 400); let id = seen.get(k); if (id === undefined) { id = near.length; seen.set(k, id); near.push([]); } ids[i] = id; }
    const I = geo.index.array;
    for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = ids[I[t + e]], b = ids[I[t + (e + 1) % 3]]; near[a].push(b); near[b].push(a); }
    const top = D.sh[1] + (D.armTop ?? 0.12), pit = D.pit ?? D.sh[1] - 0.22, inner = D.armIn ?? D.arm - 0.24;
    const side = new Int8Array(near.length), ok = new Uint8Array(near.length), stack = [];
    // a cape is whatever hangs behind the cape line below the collar; marked first so the arms do not claim its edges
    if (D.cape != null) for (let i = 0; i < n; i++) if (P.getZ(i) < D.cape && P.getY(i) < D.sh[1] - (D.collar ?? 0.1) && P.getY(i) > (D.hem ?? 0)) cape[i] = 1;
    for (let i = 0; i < n; i++) { const ax = Math.abs(P.getX(i)), y = P.getY(i); if (cape[i]) continue; if (y < pit - 0.15 && y > (D.reach ?? 0) && ax > inner) ok[ids[i]] = 1; if (ax > D.arm && y < top && y > pit - 0.15 && P.getZ(i) > (D.back ?? -9) && !side[ids[i]]) { side[ids[i]] = P.getX(i) < 0 ? -1 : 1; stack.push(ids[i]); } }
    while (stack.length) { const a = stack.pop(); for (const b of near[a]) if (!side[b] && ok[b]) { side[b] = side[a]; stack.push(b); } }
    for (let i = 0; i < n; i++) if (side[ids[i]] && !cape[i] && (P.getX(i) < 0 ? -1 : 1) === side[ids[i]]) arm[i] = 1;
  }
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ax = Math.abs(x), sx = x < 0 ? -1 : 1;
    if (D.rig === 'biped') {
      if (arm[i]) {
        const top = D.sh[1] + (D.armTop ?? 0.12), r = Math.hypot(ax - D.sh[0], y - D.sh[1], z);
        const wa = (1 - smooth01(top - 0.06, top, y)) * smooth01(D.joint ?? 0.05, (D.joint ?? 0.05) + 0.22, r);
        if (wa > 0.001) { set(i, sx < 0 ? 3 : 4, wa * (D.armK ?? 1), sx * D.sh[0], D.sh[1], 0); continue; }
      }
      // a cape hangs behind the body from the shoulders and lifts as the hero runs
      if (cape[i]) { set(i, 5, smooth01(0.1, 0.5, D.sh[1] - y), 0, D.sh[1], D.cape); continue; }
      // under a robe the legs are hidden, so the skirt itself strides: each half swings a little, fading to nothing
      // down the middle, so the cloth sways instead of splitting
      if (D.robe) { const wr = (1 - smooth01(D.hip - 0.15, D.hip + 0.15, y)) * smooth01(0, 0.24, ax) * D.robe; if (wr > 0.001) set(i, sx < 0 ? 1 : 2, wr, sx * D.leg, D.hip + 0.1, 0); continue; }
      // a leg bends across a band at hip height; the strip down the middle (a loincloth, a tabard) stays put
      if (D.tailZ != null && z < D.tailZ) continue; // a tail behind the legs stays put
      const wl = (1 - smooth01(D.hip - S, D.hip + S, y)) * smooth01(0.0, D.gap ?? 0.04, ax);
      if (wl > 0.001) set(i, sx < 0 ? 1 : 2, wl, sx * D.leg, D.hip, 0);
    } else if (D.rig === 'quad') {
      if (D.tail && z < D.tail[1] + S && y > (D.tail[2] ?? D.hip)) { const w = 1 - smooth01(D.tail[1] - S, D.tail[1] + S, z); if (w > 0.001) { set(i, 5, w * 0.6, 0, D.tail[0], D.tail[1]); continue; } }
      const wl = (1 - smooth01(D.hip - S, D.hip + S, y)) * smooth01(D.gapIn ?? 0.01, D.gap ?? 0.05, ax); // a low belly between the legs stays put
      // diagonal pairs share a tag, so the walk reads as a trot
      if (wl > 0.001) { const front = z > D.mid; set(i, (sx < 0) === front ? 1 : 2, wl, sx * D.leg, D.hip, front ? (D.front ?? 0.3) : (D.back ?? -0.3)); }
    } else if (D.rig === 'legs') {
      const w = smooth01(D.body - S, D.body + S, ax);
      // each vertex swings round its own spot on the body's edge, so a leg sweeps forward and back; neighbours alternate
      if (w > 0.001) { const band = Math.floor((z + 4) / (D.band ?? 0.22)); set(i, (band % 2 === 0) === (sx < 0) ? 1 : 2, w * 0.7, sx * D.body, D.hip, z); }
    } else if (D.rig === 'lid') {
      if (y > D.seam && !(D.lock && ax < D.lock[0] && z > D.lock[1] && y < D.lock[2])) set(i, 3, 1, 0, D.seam, D.hinge); // everything above the seam turns about the hinge line at the back
    }
  }
  geo.setAttribute('aLimb', new THREE.BufferAttribute(limb, 1));
  geo.setAttribute('aPivot', new THREE.BufferAttribute(piv, 3));
  geo.setAttribute('aBend', new THREE.BufferAttribute(bend, 1));
  return geo;
}

const MODELS = (() => {
  const got = new Map(), pending = new Set(), failed = new Set(), waiting = [], swaps = [];
  let io = null, busy = 0, dead = false;
  const on = () => SET.models !== false && !!MODEL_LIST.length && !dead;
  function prep(name, gltf) {
    const D = MODEL_DEFS[name];
    if (D.skel) return { def: D, gltf };
    let src = null;
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => { if (o.isMesh && !src) src = o; });
    const geo = src.geometry.clone(); geo.applyMatrix4(src.matrixWorld);
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    tagLimbs(geo, D);
    if (D.rig === 'lid' && geo.index) { // triangles that span the seam would stretch into sheets when the lid opens: drop them
      const L = geo.attributes.aLimb.array, I = geo.index.array, keep = [];
      for (let t = 0; t < I.length; t += 3) if (L[I[t]] === L[I[t + 1]] && L[I[t]] === L[I[t + 2]]) keep.push(I[t], I[t + 1], I[t + 2]);
      geo.setIndex(keep);
    }
    geo.computeBoundingBox(); geo.computeBoundingSphere();
    geo.boundingSphere.radius *= 1.35; // limbs swing outside the rest pose
    const map = src.material.map || null;
    if (map) { map.anisotropy = 4; }
    return { def: D, geo, map, h: geo.boundingBox.max.y };
  }
  function pump() {
    while (io && busy < 2 && waiting.length) {
      const name = waiting.shift(); busy++;
      io.load((io.far && io.far.names.includes(MODEL_DEFS[name].file || name) ? io.far.base : io.base) + (MODEL_DEFS[name].file || name) + '.glb').then((g) => { got.set(name, prep(name, g)); }, (err) => { failed.add(name); console.warn('Hearthdeep: model ' + name + ' did not load; the code-built one stays.', err && err.message); })
        .then(() => {
          busy--; pending.delete(name);
          // nothing loads and two have failed: the models cannot be reached from here (offline, a blocked host), so stop asking
          if (!got.size && failed.size >= 2) { dead = true; waiting.length = 0; pending.clear(); swaps.length = 0; return; }
          if (got.has(name)) arrived(name); pump();
        });
    }
  }
  function load(name, first) {
    if (first && pending.has(name)) { const i = waiting.indexOf(name); if (i > 0) { waiting.splice(i, 1); waiting.unshift(name); } } // already queued: move it to the front
    if (!on() || !MODEL_LIST.includes(name) || got.has(name) || pending.has(name) || failed.has(name)) return;
    pending.add(name); if (first) waiting.unshift(name); else waiting.push(name);
    pump();
  }
  // creatures built from code while their model was on its way are swapped where they stand
  function arrived(name) {
    for (let i = swaps.length - 1; i >= 0; i--) {
      const s = swaps[i];
      if (s.name !== name) continue;
      swaps.splice(i, 1);
      if (s.g.parent) s.swap();
    }
    if (MODELS.onLoad) MODELS.onLoad(name);
  }
  return {
    attach(o) { io = o; pump(); }, // o.far = { base, names }: files a small package leaves out and fetches from the hosted site instead
    get(name, first) { if (!on()) return null; const m = got.get(name); if (!m) load(name, first); return m || null; },
    has: (name) => on() && got.has(name),
    later(name, g, swap) { if (on() && pending.has(name)) { if (swaps.length > 400) swaps.splice(0, 200); swaps.push({ name, g, swap }); } },
    // bosses are fetched when their biome is entered; props go first, because a floor's chests are built once and do not swap later
    warm(names) { for (const n of names || [...MODEL_LIST].sort((a, b) => b.startsWith('prop_') - a.startsWith('prop_'))) if (names || !n.startsWith('boss_')) load(n); },
    clone: (scene) => io.clone(scene),
    get on() { return on(); },
    get count() { return got.size; },
    list: MODEL_LIST,
    onLoad: null,
  };
})();

// one mesh and one material for a painted creature or hero; u carries the walk and the colour
// Many copies of one static model in a single draw call: list entries are { x, z, ry } with an optional y, s (scale) and sy (height scale).
function modelInstances(M, list, o = {}) {
  const m = new THREE.MeshStandardMaterial({ map: M.map, roughness: M.def.rough ?? 0.85, metalness: M.def.metal ?? 0.02 });
  levelDisp.push(m);
  return instanced(M.geo, m, list.map((t) => ({ x: t.x, y: t.y || 0, z: t.z, sx: t.s || 1, sy: t.sy || t.s || 1, sz: t.s || 1, ry: t.ry || 0, c: 0xffffff })), { keep: true, cast: true, ...o });
}
function modelMesh(M, u, color) {
  const D = M.def;
  if (color != null && (D.tint ?? 1) > 0) { u.uTint.value.set(color).multiplyScalar(D.gain ?? 1); u.uTintK.value = D.tint ?? 1; }
  u.uGlow.value = D.glow ?? 1.6;
  const m = limbMat(0xffffff, { rough: D.rough ?? 0.8, metal: D.metal ?? 0.04, map: M.map, model: 1 }, u);
  if (D.both) m.side = THREE.DoubleSide; // a mesh that came out with holes shows its inside instead of the room behind
  const me = new THREE.Mesh(M.geo, m);
  me.castShadow = me.userData.cs = true; me.userData.base = 1;
  return me;
}
