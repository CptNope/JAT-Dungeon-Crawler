// Headless smoke test: serves the repo, boots the game in Chromium, starts a hero and lets the autoplay bot
// fight through a short delve. Fails on any page error, failed game file, bot-reported script error, or a hero that
// does not move.
//   npm i --no-save playwright && npx playwright install chromium && node tools/smoke-test.mjs
// Set CHROME_PATH to use an installed Chrome instead of Playwright's download; SMOKE_SECONDS to change the delve length.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.glb': 'model/gltf-binary' };
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(req.url.split('?')[0]); if (rel.endsWith('/')) rel += 'index.html';
  const file = path.join(root, rel);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
await new Promise((ok) => server.listen(+(process.env.SMOKE_PORT || 0), '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}/`;

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } }); // small and on Low: software rendering is slow
// a scripted controller: the test flips window.__padOn and pokes axes and buttons the way a real pad reports them
await page.addInitScript(() => {
  window.__rumbles = 0; window.__padOn = false;
  window.__pad = { id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 1, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), vibrationActuator: { playEffect() { window.__rumbles++; return Promise.resolve('complete'); } } };
  window.__press = (i, on) => { window.__pad.buttons[i] = { pressed: on, touched: on, value: on ? 1 : 0 }; window.__pad.timestamp++; };
  navigator.getGamepads = () => (window.__padOn ? [window.__pad] : []);
});
// HEARTHDEEP_API=http://127.0.0.1:8123 points the game at a running leaderboard server (server/) and adds the online checks
const API = (process.env.HEARTHDEEP_API || '').replace(/\/+$/, '');
// with no server given, the game is told to stay offline, so the test never calls the live server named in the build
await page.addInitScript((api) => { window.HEARTHDEEP_API = api; }, API || 'off');
const problems = [];
// if anything waits forever, say how far the run got and stop, so CI keeps the log
let lastStep = 'starting';
const watchdog = setTimeout(() => { console.error('\nGave up after ' + (+(process.env.SMOKE_LIMIT_MIN || 9)) + ' minutes. Last check passed or failed: ' + lastStep); process.exit(1); }, +(process.env.SMOKE_LIMIT_MIN || 9) * 60000);
watchdog.unref();
page.on('pageerror', (e) => problems.push('page error: ' + String(e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.|net::ERR_|status of 422/.test(m.text())) problems.push('console error: ' + m.text().slice(0, 300)); });
page.on('response', (r) => { if (r.url().startsWith(base) && r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`); });
const check = (ok, what) => { lastStep = what; console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) problems.push(what); };
const seconds = +(process.env.SMOKE_SECONDS || 60);

try {
  // 1. boots to the title menu, arriving from a challenge link
  await page.goto(base + '?rift=HD-4-SB-1A2B3C');
  await page.waitForFunction(() => window.hearthdeep && window.hearthdeep.ready, null, { timeout: 90000 });
  check(await page.evaluate(() => document.querySelectorAll('#menuBtns button').length >= 3), 'title menu shows the save slots');
  check(await page.evaluate(() => !!document.querySelector('meta[property="og:image"]') && !!document.querySelector('script[type="application/ld+json"]') && JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent)['@type'] === 'VideoGame'), 'share tags and structured data are present and parse');
  await page.evaluate(() => { const low = [...document.querySelectorAll('#opts button')].find((b) => b.textContent.trim() === 'Low'); if (low) low.click(); });
  // 2. a new hero reaches the village
  await page.evaluate(() => document.querySelector('#mSlot0').click());
  await page.waitForTimeout(800);
  await page.evaluate(() => { hearthdeep.debug.chooseClass('mage'); });
  await page.waitForTimeout(1500);
  check(await page.evaluate(() => hearthdeep.LV.type === 'town' && hearthdeep.S.cls === 'mage'), 'a new mage stands in the village');
  // 2b. painted models: every model file loads, a creature built from one is a single mesh the limb shader can walk,
  // the hero is rebuilt from the mage model, and switching them off goes back to code-built creatures
  const modelFiles = fs.readdirSync(path.join(root, 'models')).filter((f) => f.endsWith('.glb')).length;
  const painted = () => hearthdeep.models.list.filter((k) => !k.startsWith('boss_'));
  await page.waitForFunction(`(${painted})().every((k) => hearthdeep.models.has(k))`, null, { timeout: 60000 }).catch(() => {});
  check(await page.evaluate(`hearthdeep.models.list.length === ${modelFiles} && (${painted})().every((k) => hearthdeep.models.has(k))`), `every file in models/ is a known model (${modelFiles}) and the creatures and heroes have loaded`);
  check(await page.evaluate(() => Object.keys(hearthdeep.modelDefs).filter((k) => !k.startsWith('boss_') && hearthdeep.models.has(k)).every((k) => {
    const c = k.startsWith('hero_') ? hearthdeep.debug.makeHero(k.slice(5)) : hearthdeep.debug.makeCreature(k, 0xe8dfc4);
    const base = c.g.children.filter((o) => o.userData.base); const g = base[0] && base[0].geometry;
    return base.length === 1 && g.attributes.aLimb && g.attributes.aPivot && g.attributes.aBend && g.attributes.uv && !!base[0].material.map && g.index.count / 3 < 4200;
  })), 'each painted creature and hero is one textured mesh under 4,200 triangles with limb tags');
  check(await page.evaluate(() => !hearthdeep.models.has('hero_mage') || hearthdeep.P.mesh.children.some((o) => o.userData.base)), 'the hero wears the painted mage model');
  check(await page.evaluate(() => hearthdeep.models.list.filter((k) => k.startsWith('boss_')).every((k) => !hearthdeep.models.has(k))), 'boss models wait until their biome is entered');
  check(await page.evaluate(() => { const SET = hearthdeep.debug.SET; SET.models = false; const c = hearthdeep.debug.makeCreature('grunt', 0xe8dfc4); SET.models = true; return c.g.children.filter((o) => o.userData.base).length > 1 && !c.g.children[0].geometry.attributes.aBend; }), 'with painted models off, creatures are built from code');
  // 3. the challenge link filled in the code box
  for (let i = 0; i < 20; i++) { // click through the opening dialogue the way a player would
    const open = await page.evaluate(() => { const d = document.querySelector('#dlg'); if (d.hidden) return false; const n = document.querySelector('#dlgNext'); if (n) n.click(); return true; });
    if (!open) break; await page.waitForTimeout(150);
  }
  await page.evaluate(() => hearthdeep.openPanel('delve', 'rift'));
  const code = await page.evaluate(() => { const i = document.querySelector('#seedIn'); return i ? i.value : null; });
  check(code === null || code === 'HD-4-SB-1A2B3C', 'the rift code from the link is waiting in the Delve' + (code === null ? ' (rift tab not open for a new hero; skipped)' : ''));
  await page.evaluate(() => hearthdeep.closePanel());
  // 4. the bot delves
  await page.addScriptTag({ content: fs.readFileSync(path.join(root, 'tools/autoplay-bot.js'), 'utf8') });
  // turbo 3, not the bot's default 8: at a few frames a second, big simulation jumps make it overshoot its waypoints
  await page.evaluate(() => { window.startBot('mage', [['delve', 1, 100000, 6]]); hearthdeep.debug.DBG.turbo = 3; });
  await page.waitForFunction(() => hearthdeep.ready && hearthdeep.LV.type === 'dungeon', null, { timeout: 90000 });
  check(true, 'the first dungeon floor generated and loaded');
  const seen = () => page.evaluate(() => hearthdeep.LV.explored.reduce((n, v) => n + (v ? 1 : 0), 0));
  const seen0 = await seen();
  await page.waitForTimeout(seconds * 1000);
  const seen1 = await seen();
  const rep = JSON.parse(await page.evaluate(() => window.botReport()));
  if (rep.events && rep.events.length) console.log('     bot events:', rep.events.join(' | '));
  console.log('     bot:', JSON.stringify({ explored: [seen0, seen1], floors: rep.floors, kills: rep.kills, deaths: rep.deaths, softlocks: rep.softlocks, frameMs: rep.frameMs }));
  check(rep.errors.length === 0, 'no script errors while delving' + (rep.errors.length ? ': ' + rep.errors.join(' | ') : ''));
  // (the bot's own softlock timer is wall-clock and trips on slow renderers, so it is reported above but not judged)
  check(seen1 > seen0 + 20 || rep.kills > 0 || rep.floors > 1, 'the hero moves and explores under bot control');
  // 4b. the crypt's rigged boss was fetched on entering the crypt; spawned, it carries a skeleton and plays its clips
  await page.evaluate(() => { window.stopBot(); hearthdeep.P.iframes = 1e9; }); // the hero stands still for the checks below, so nothing may kill it and end the run meanwhile
  check(await page.evaluate(async () => { for (let i = 0; i < 300 && !hearthdeep.models.has('boss_crypt'); i++) await new Promise((r) => setTimeout(r, 100)); return hearthdeep.models.has('boss_crypt'); }), 'the Bone Regent model loads once the crypt is entered');
  // a painted chest is one mesh whose lid opens in the shader; a painted ore node is one mesh
  check(await page.evaluate(() => { const H = hearthdeep, D = H.debug, P = H.P, n0 = D.interacts.length; if (!H.models.has('prop_chest') || !H.models.has('prop_node') || !H.models.has('prop_herb')) return false;
    D.addChest(P.x + 300, P.z + 300, false); D.addNode(P.x + 302, P.z + 300, 'iron'); const c = D.interacts[n0], base = c.g.children.find((o) => o.userData.base);
    const shut = base.material.userData.u ? base.material.userData.u.uArmL.value : 0; c.act(c); D.interacts.length = n0;
    return !!base && !!base.material.map && base.geometry.attributes.aLimb.array.some((v) => v === 3) && c.dead === true && shut === 0; }), 'a painted chest is one mesh with a lid that opens, beside a painted ore node');
  // painted room dressing is one instanced mesh per kind
  check(await page.evaluate(() => { const H = hearthdeep, T = H.debug.THREE; if (!H.models.has('prop_shelf') || !H.models.has('prop_coffin')) return false;
    return ['prop_shelf', 'prop_coffin'].every((k) => { const M = H.models.get(k); return M && M.map && M.geo.index.count / 3 < 2000; }); }), 'the bookshelf and sarcophagus models load and are under 2,000 triangles each');
  // slow frames lower the render scale (to 0.75 only in a big window) and the canvas follows; fast frames with headroom bring it back
  check(await page.evaluate(() => { const H = hearthdeep, p = H.perf, was = p.dropped, floor = innerWidth * innerHeight > 1.6e6 ? 0.75 : 1, start = p.ratio; p.dropped = true;
    for (let i = 0; i < 60 * 8; i++) H.debug.perfTick(0.03, 2);
    const low = p.ratio, w = H.renderer.domElement.width; for (let i = 0; i < 60 * 30 && p.ratio < p.cap; i++) H.debug.perfTick(0.01, 2); p.dropped = was; p.slow = p.fast = 0;
    return low === Math.min(start, floor) && w === Math.floor(innerWidth * low) && p.ratio === p.cap; }), 'slow frames lower the render scale to its floor, and fast ones restore it');
  // every other boss is a painted model: fetched on demand, one tagged mesh, built by modelBoss() for its biome
  check(await page.evaluate(async () => { const H = hearthdeep, ids = H.models.list.filter((k) => k.startsWith('boss_') && !H.modelDefs[k].skel); H.models.warm(ids);
    for (let i = 0; i < 400 && !ids.every((k) => H.models.has(k)); i++) await new Promise((r) => setTimeout(r, 100));
    return ids.length >= 9 && ids.every((k) => { const b = H.debug.modelBoss(k.slice(5), 0xffffff); const base = b && b.g.children.filter((o) => o.userData.base); const g = base && base[0] && base[0].geometry; return b && b.model && base.length === 1 && g.attributes.aLimb && g.attributes.aBend && !!base[0].material.map && g.index.count / 3 < 6000; }); }), 'the nine painted bosses load on demand and each is one tagged mesh under 6,000 triangles');
  check(await page.evaluate(async () => { const H = hearthdeep, e = H.debug.spawnEnemy('grunt', H.P.x + 60, H.P.z + 60, { boss: true }); await new Promise((r) => setTimeout(r, 600)); const ok = !!e.mixer && !!e.clips.idle && !!e.clips.death && e.mesh.children.length > 0; H.enemies.splice(H.enemies.indexOf(e), 1); if (e.mesh.parent) e.mesh.parent.remove(e.mesh); if (e.bar && e.bar.parent) e.bar.parent.remove(e.bar); if (e.label) e.label.el.remove(); document.querySelector('#bossBar').hidden = true; return ok; }), 'the Bone Regent spawns with its skeleton and clips');
  // 5. sealing a rift offers the challenge link and remembers the rift
  await page.evaluate(() => { window.stopBot(); const H = hearthdeep, D = H.debug; if (H.LV.type !== 'town') D.returnToTown(false); });
  await page.waitForFunction(() => hearthdeep.ready && hearthdeep.LV.type === 'town', null, { timeout: 90000 });
  await page.evaluate(() => hearthdeep.debug.startRift(1, false));
  await page.waitForFunction(() => hearthdeep.ready && hearthdeep.LV.type === 'dungeon' && hearthdeep.RUN.rift, null, { timeout: 90000 });
  await page.evaluate(() => { const H = hearthdeep, D = H.debug; const e = D.spawnEnemy(Object.keys(D.ARCH)[0], H.P.x + 1.2, H.P.z, { leader: true }); e.riftGuard = 1; D.damageEnemy(e, 1e9, false, 0, 0, 0); });
  await page.waitForTimeout(1500);
  const seal = await page.evaluate(() => ({ dare: !!document.querySelector('.toast.dare button'), share: hearthdeep.RUN.rift.share, last: hearthdeep.S.lastRift && hearthdeep.S.lastRift.code, ok: !!hearthdeep.debug.parseRiftCode(hearthdeep.RUN.rift.share) }));
  check(seal.dare && seal.ok && seal.last === seal.share, 'a sealed rift offers its challenge link (' + seal.share + ')');
  // 6. a controller: stick moves the hero, key caps follow the pad in hand, feedback rumbles, Start pauses, keyboard takes over again
  // (back in the village first: a hero left standing in a rift gets frozen, swarmed or killed mid-check. Then wait for
  // the village to hold still, clicking through anything that opens: on a slow machine a second level load or a
  // late dialogue can land seconds after the first "ready".)
  await page.evaluate(() => hearthdeep.debug.returnToTown(false));
  for (let calm = 0, i = 0; calm < 6 && i < 120; i++) {
    const st = await page.evaluate(() => { const H = hearthdeep, d = document.querySelector('#dlg'); if (!d.hidden) { const n = document.querySelector('#dlgNext'); if (n) n.click(); return 'busy'; } if (!document.querySelector('#panel').hidden) { H.closePanel(); return 'busy'; } return H.ready && H.LV.type === 'town' && !H.debug.isPaused() ? 'calm' : 'busy'; });
    calm = st === 'calm' ? calm + 1 : 0; await page.waitForTimeout(500);
  }
  const until = (fn, arg, ms = 20000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const cap = () => page.evaluate(() => document.querySelector('#actionBar .slot .k').textContent);
  const kbCap = await cap();
  await page.evaluate(() => { window.__x0 = hearthdeep.P.x; window.__z0 = hearthdeep.P.z; window.__padOn = true; window.__pad.axes[0] = 1; });
  const moved = await until(() => document.body.classList.contains('pad') && Math.hypot(hearthdeep.P.x - window.__x0, hearthdeep.P.z - window.__z0) > 0.3);
  await page.evaluate(() => { window.__pad.axes[0] = 0; });
  check(moved, 'the left stick moves the hero');
  check(await until(() => document.querySelector('#actionBar .slot .k').textContent === 'A'), 'the action bar shows Xbox button names with an Xbox pad');
  await page.evaluate(() => { window.__pad.id = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'; window.__pad.timestamp++; });
  check(await until(() => document.querySelector('#actionBar .slot .k').textContent === '✕'), 'and PlayStation symbols with a DualSense');
  // a button tap held across several rendered frames, however slow the machine: the game reads the pad once a frame
  const frames = (n) => page.evaluate((n) => new Promise((done) => { const step = () => (n-- > 0 ? requestAnimationFrame(step) : done()); step(); }), n);
  const tap = async (i) => { await page.evaluate((i) => window.__press(i, true), i); await frames(8); await page.waitForTimeout(250); await page.evaluate((i) => window.__press(i, false), i); await frames(8); await page.waitForTimeout(250); };
  await page.evaluate(() => hearthdeep.debug.haptic(60)); // the call every hit, parry and level-up makes
  await page.waitForTimeout(300);
  check(await page.evaluate(() => window.__rumbles > 0), 'game feedback rumbles the controller');
  await tap(9);
  const paused = await page.evaluate(() => ({ title: !document.querySelector('#title').hidden, focus: document.querySelector('#title').contains(document.activeElement) }));
  check(paused.title && paused.focus, 'Start opens the menu with a button focused');
  await tap(9);
  check(await page.evaluate(() => document.querySelector('#title').hidden), 'Start again resumes');
  // 7. the parts that used to need a mouse or keyboard: zoom, typing, photo mode
  // (L3 answers an on-screen offer first: clear the challenge offer left by the rift sealed above, or a quick run presses that instead)
  await page.evaluate(() => { document.querySelectorAll('#toasts .toast.dare').forEach((el) => el.remove()); hearthdeep.debug.setCamMode('top'); });
  await tap(10);
  check(await page.evaluate(() => hearthdeep.debug.camZoom < 0.9), 'L3 steps the camera zoom');
  await page.evaluate(() => { hearthdeep.openPanel('delve', 'rift'); const i = document.querySelector('#seedIn'); i.value = ''; i.focus(); });
  await page.waitForTimeout(400); await tap(0);
  check(await page.evaluate(() => !!document.querySelector('#osk')), 'A on a text box opens the on-screen keyboard');
  for (const ch of ['H', 'D', '-']) { await page.evaluate((ch) => { const b = [...document.querySelectorAll('#osk [data-osk]')].find((x) => x.dataset.osk.toUpperCase() === ch); b.focus(); }, ch); await tap(0); }
  await tap(2); // X deletes the dash
  const typed = await page.evaluate(() => document.querySelector('#seedIn').value);
  await tap(9); // Start: done
  check(typed.toUpperCase() === 'HD' && await page.evaluate(() => !document.querySelector('#osk') && document.activeElement.id === 'seedIn'), `typing with the pad fills the field ("${typed}") and Start closes the keyboard`);
  await tap(1); // B closes the panel
  check(await page.evaluate(() => document.querySelector('#panel').hidden), 'B closes the panel');
  await tap(9); await page.evaluate(() => document.querySelector('#mPhoto').focus()); await tap(0);
  const ph0 = await page.evaluate(() => { const P = hearthdeep.debug.PHOTO; window.__pad.axes[2] = 1; window.__pad.axes[1] = -1; window.__pad.timestamp++; return { on: P.on, yaw: P.yaw, tx: P.tx, tz: P.tz }; });
  await page.waitForTimeout(1500);
  const ph1 = await page.evaluate(() => { const P = hearthdeep.debug.PHOTO; window.__pad.axes[2] = 0; window.__pad.axes[1] = 0; return { yaw: P.yaw, tx: P.tx, tz: P.tz, help: document.querySelector('#photo .hint').textContent }; });
  check(ph0.on && Math.abs(ph1.yaw - ph0.yaw) > 0.1 && Math.hypot(ph1.tx - ph0.tx, ph1.tz - ph0.tz) > 0.2 && /orbit/.test(ph1.help), 'photo mode opens from the menu and the sticks fly and orbit the camera');
  await tap(1);
  check(await page.evaluate(() => !hearthdeep.debug.PHOTO.on), 'B leaves photo mode');
  await page.keyboard.press('F8'); await page.evaluate(() => { window.__padOn = false; }); await page.waitForTimeout(500);
  check(await cap() === kbCap && !(await page.evaluate(() => document.body.classList.contains('pad'))), 'touching the keyboard brings the key names back');
  // 8. your own leaderboard server, when one is given: join with a name, send a depth and a weekly time, read both boards
  if (API) {
    check(await until(() => document.body.classList.contains('online')), 'the game finds the leaderboard server');
    const tag = 'Smoke ' + Math.random().toString(36).slice(2, 7);
    await page.evaluate(() => hearthdeep.openPanel('online', 'deep'));
    check(await until(() => !!document.querySelector('#olName')), 'the Online panel offers a display name');
    await page.evaluate((tag) => { document.querySelector('#olName').value = tag; document.querySelector('[data-act="olName"]').click(); }, tag);
    check(await until((tag) => { try { const j = JSON.parse(localStorage.getItem('hearthdeep-online')); return j && j.token && j.name === tag; } catch (e) { return false; } }, tag), 'saving a name joins the boards and remembers this browser');
    await page.evaluate(() => { hearthdeep.S.best = Math.max(hearthdeep.S.best || 0, 7); return hearthdeep.debug.submitBoard(); });
    await page.evaluate(() => hearthdeep.debug.submitBoard({ time: 123.4, ghost: Array.from({ length: 500 }, (v, i) => `1.${100 + (i % 40)}.120`).join(',') })); // a path as long as the run, as the game records it
    await page.evaluate(() => { hearthdeep.closePanel(); hearthdeep.openPanel('online', 'deep'); });
    check(await until((tag) => { const b = document.querySelector('#pBody .board'); return !!b && b.textContent.includes(tag) && /Depth \d+/.test(b.textContent); }, tag), 'the depth board lists this player');
    await page.evaluate(() => { hearthdeep.closePanel(); hearthdeep.openPanel('online', 'week'); });
    check(await until((tag) => { const b = document.querySelector('#pBody .board'); return !!b && b.textContent.includes(tag) && b.textContent.includes('2:03'); }, tag), 'the weekly board shows the time sent (2:03)');
    await page.evaluate(() => { document.querySelector('#olName').value = '<b>x'; document.querySelector('[data-act="olName"]').click(); });
    check(await until(() => /cannot be used/.test((document.querySelector('#olMsg') || {}).textContent || '')), 'a name the server refuses is explained, not saved');
    await page.evaluate(() => hearthdeep.closePanel());

    // 9. a party: a second player (played by this script, straight against the server) joins the hero's room
    const call = async (method, path, body, token) => { const r = await fetch(API + '/api/v1' + path, { method, signal: AbortSignal.timeout(15000), headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json().catch(() => null) }; };
    const room = Math.random().toString(36).slice(2, 7).padEnd(5, 'x');
    const made = await call('POST', '/players', { name: 'Friend ' + Math.floor(Math.random() * 900 + 100) });
    check(made.status === 201, 'a second player can join the server (HTTP ' + made.status + ')');
    const friend = made.json || {};
    await page.evaluate((room) => hearthdeep.debug.partyJoin(room), room);
    check(await until(() => !!hearthdeep.debug.ONLINE.party), 'the hero starts a party on the server');
    const here = await page.evaluate(() => ({ x: hearthdeep.P.x, z: hearthdeep.P.z }));
    const say = (since) => call('POST', `/rooms/${room}/sync`, { presence: { cls: 'ranger', lvl: 9, sc: 'town', x: here.x + 2, z: here.z + 1, f: 0, hp: 77 }, since }, friend.token);
    const first = await say(null);
    check(first.status === 200 && first.json.peers.length === 2, 'a friend joins with the party code (HTTP ' + first.status + ')');
    if (first.status !== 200) throw new Error('the friend could not enter the room: ' + JSON.stringify(first.json));
    const keep = setInterval(() => say(first.json.cursor).catch(() => {}), 1500); // the friend keeps saying where they are
    try {
      check(await until(() => hearthdeep.debug.ONLINE.peers.length === 1 && hearthdeep.debug.ONLINE.avatars.size === 1, null, 25000), 'the friend appears in the village as an avatar');
      await page.evaluate(() => hearthdeep.openPanel('online', 'party'));
      check(await until((n) => (document.querySelector('#pBody') || {}).textContent.includes(n), friend.name), 'and is listed in the party panel by name');
      await page.evaluate(() => hearthdeep.closePanel());
      let seen = null; for (let i = 0; i < 20 && !seen; i++) { const j = (await say(first.json.cursor)).json; seen = j.peers.find((p) => p.id !== friend.id && p.presence.sc === 'town' && typeof p.presence.x === 'number' && typeof p.presence.vx === 'number') || null; if (!seen) await page.waitForTimeout(500); }
      check(!!seen, 'the friend is told where the hero is');
      await call('POST', `/rooms/${room}/emit`, { data: { k: 'go', code: 'HD-1-S-ABC123' } }, friend.token);
      check(await until(() => { const el = document.querySelector('#invite'); return !!el && !el.hidden && /HD-1-S-ABC123|rift/i.test(el.textContent); }, null, 25000), "the friend's call into a rift shows as an invitation");
    } finally { clearInterval(keep); }
    await call('POST', `/rooms/${room}/leave`, {}, friend.token);
    check(await until(() => hearthdeep.debug.ONLINE.peers.length === 0 && hearthdeep.debug.ONLINE.avatars.size === 0, null, 25000), 'when the friend leaves, their avatar goes');
    await page.evaluate(() => hearthdeep.debug.partyLeave(true));

    // 10. the Daily Rift: seal today's seeded rift (the clock wound on to a believable time) and find it on the board
    await page.evaluate(() => { const D = hearthdeep.debug; D.startRift(0, false, D.parseRiftCode(D.dailyCode())); });
    await page.waitForFunction(() => hearthdeep.ready && hearthdeep.LV.type === 'dungeon' && hearthdeep.RUN.rift && hearthdeep.RUN.rift.day, null, { timeout: 90000 });
    await page.evaluate(() => { const H = hearthdeep, D = H.debug; H.RUN.rift.t0 -= 125000; const e = D.spawnEnemy(Object.keys(D.ARCH)[0], H.P.x + 1.2, H.P.z, { leader: true }); e.riftGuard = 1; D.damageEnemy(e, 1e9, false, 0, 0, 0); });
    await page.waitForTimeout(1500);
    await page.evaluate(() => { document.querySelectorAll('#toasts .toast.dare').forEach((el) => el.remove()); hearthdeep.debug.returnToTown(false); });
    await page.waitForFunction(() => hearthdeep.ready && hearthdeep.LV.type === 'town', null, { timeout: 90000 });
    for (let i = 0; i < 20; i++) { const open = await page.evaluate(() => { const d = document.querySelector('#dlg'); if (!d.hidden) { const n = document.querySelector('#dlgNext'); if (n) n.click(); return true; } if (!document.querySelector('#panel').hidden) { hearthdeep.closePanel(); return true; } return false; }); if (!open) break; await page.waitForTimeout(150); }
    await page.evaluate(() => hearthdeep.openPanel('online', 'day'));
    check(await until((tag) => { const b = document.querySelector('#pBody .board'); return !!b && b.textContent.includes(tag) && /2:0\d/.test(b.textContent); }, tag), 'a sealed Daily Rift shows on today\'s board with its time (about 2:05)');
    await page.evaluate(() => hearthdeep.closePanel());
  }
} catch (err) { problems.push('test crashed: ' + String(err).slice(0, 400)); }
await browser.close(); server.close();
if (problems.length) { console.error('\n' + problems.length + ' problem(s):\n- ' + [...new Set(problems)].join('\n- ')); process.exit(1); }
console.log('\nSmoke test passed.');
