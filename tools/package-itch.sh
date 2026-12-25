#!/bin/bash
# Packs the hosted build into dist/hearthdeep-itch.zip for itch.io (Kind of project: HTML; "This file will be played in the browser").
# The web app manifest link is left out, so no service worker is registered inside itch's frame.
set -e
cd "$(dirname "$0")/.."
./build.sh
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/vendor" "$tmp/icons"
# The nine painted bosses stay out of the zip (they would add 2.7 MB) and are fetched from the GitHub Pages site when their biome is entered.
FAR=$(ls models/boss_*.glb | sed -e 's|models/||' -e 's|\.glb$||' -e "s|.*|'&'|" | paste -sd, -)
sed -e 's|<link rel="manifest" href="manifest.webmanifest">||' -e 's|<link rel="canonical"[^>]*>||' -e "s|base: 'models/' }|base: 'models/', far: { base: 'https://cptnope.github.io/JAT-Dungeon-Crawler/models/', names: [$FAR] } }|" index.html > "$tmp/index.html"
grep -q "far: { base" "$tmp/index.html" || { echo "package-itch: could not point the boss models at the hosted site" >&2; exit 1; }
cp game.js "$tmp/"; cp vendor/three.module.js vendor/three.core.js vendor/three.gltf.js vendor/THREE-LICENSE "$tmp/vendor/"; mkdir -p "$tmp/models"; cp models/*.glb "$tmp/models/"; rm -f "$tmp"/models/boss_*.glb; cp icons/icon.svg icons/icon-192.png icons/apple-touch-icon.png "$tmp/icons/"
rm -f dist/hearthdeep-itch.zip
(cd "$tmp" && zip -q -r -9 out.zip .) && mv "$tmp/out.zip" dist/hearthdeep-itch.zip
echo "packed: dist/hearthdeep-itch.zip ($(du -h dist/hearthdeep-itch.zip | cut -f1))"
