#!/bin/bash
# Assembles the game from src/ into:
#   game.js + index.html          -> served as-is (GitHub Pages, any static host); uses vendor/three.module.js,
#                                    and loads the painted models in models/ through vendor/three.gltf.js
#   dist/hearthdeep.html          -> single self-contained file; loads three.js r186 from jsDelivr and, when
#                                    online, the painted models from the GitHub Pages copy
set -e
export LC_ALL=C # the same file order (models/*.glb) on every machine, so the committed build matches CI
cd "$(dirname "$0")"
{ echo "// Built from src/ by build.sh — edit src/, not this file."; echo "window.startHearthdeep = function (THREE) {"; cat src/1-data.js src/1b-meta.js src/2-render.js; echo "const MODEL_FILES = [$(ls models/*.glb 2>/dev/null | sed -e 's|models/||' -e "s|\\.glb\$||" -e "s|.*|'&'|" | paste -sd, -)];"; cat src/2b-models.js src/3-world.js src/3b-visuals.js src/4-entities.js src/4b-feel.js src/4c-juice.js src/4d-vfx.js src/5-game.js src/5b-depth.js src/5c-audio.js src/5d-class.js src/5e-town.js src/5f-modes.js src/5g-story.js src/6-ui.js src/6b-meta-ui.js src/6c-pad.js src/6d-share.js src/5h-endgame.js src/6e-settings.js src/6f-online.js src/7-main.js; echo "};"; } > game.js
loader() {
  cat <<JS
<script type="module">
const sources = [$1];
let T = null;
for (const u of sources) { try { T = await import(u); break; } catch (err) { console.warn('three.js failed to load from', u); } }
if (!T) { document.querySelector('.tag').textContent = 'The 3D engine could not load. Check your connection and reload the page.'; }
else {
  window.hearthdeep = window.startHearthdeep(T);
$2
}
</script>
JS
}
# Painted models (models/*.glb) load after the game is on screen; without them it plays with its code-built creatures.
MODELS_HOSTED="  import('./vendor/three.gltf.js').then(({ GLTFLoader, clone }) => { const gl = new GLTFLoader(); window.hearthdeep.models.attach({ load: (u) => gl.loadAsync(u), clone, base: 'models/' }); }).catch((err) => console.warn('Painted models unavailable', err));"
CDN='https://cdn.jsdelivr.net/npm/three@0.186.1'
MODELS_CDN="  if (T === await import('three').catch(() => null)) Promise.all([import('$CDN/examples/jsm/loaders/GLTFLoader.js'), import('$CDN/examples/jsm/utils/SkeletonUtils.js')]).then(([a, b]) => { const gl = new a.GLTFLoader(); window.hearthdeep.models.attach({ load: (u) => gl.loadAsync(u), clone: b.clone, base: 'https://cptnope.github.io/JAT-Dungeon-Crawler/models/' }); }).catch((err) => console.warn('Painted models unavailable', err));"
PWA='<link rel="modulepreload" href="vendor/three.module.js"><link rel="modulepreload" href="vendor/three.core.js"><link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icons/apple-touch-icon.png"><meta name="theme-color" content="#15131b"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">'
{ echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'"$PWA"; cat src/head.html; echo '</head><body>'; cat src/body.html; echo '<script src="game.js"></script>'; loader "'./vendor/three.module.js', 'https://cdn.jsdelivr.net/npm/three@0.186.1/build/three.module.js'" "$MODELS_HOSTED"; echo '</body></html>'; } > index.html
mkdir -p dist
{ echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><script type="importmap">{"imports":{"three":"'"$CDN"'/build/three.module.js"}}</script>'; cat src/head.html; echo '</head><body>'; cat src/body.html; echo "<script>"; tail -n +2 game.js; echo "</script>"; loader "'$CDN/build/three.module.js', 'https://cdn.jsdelivr.net/npm/three@0.186.0/build/three.module.js'" "$MODELS_CDN"; echo '</body></html>'; } > dist/hearthdeep.html
sed "s/__VERSION__/$(cat game.js src/head.html src/body.html models/*.glb 2>/dev/null | md5sum | cut -c1-10)/" src/sw.js > sw.js
node --check game.js 2>/dev/null && echo "built: game.js, index.html, dist/hearthdeep.html" || echo "built (node not found, syntax unchecked)"
