#!/bin/bash
# Raw TRELLIS.2 model -> game model.   tools/models/make.sh raw.glb name height [tris] [turn] [tex] [centre] [dz] [keep] [mirror] [ember]
# e.g. tools/models/make.sh ~/ComfyUI/output/hearthdeep/m_grunt_00001_.glb grunt 1.6
set -e
here="$(cd "$(dirname "$0")" && pwd)"; raw=$1; name=$2; height=$3; tris=${4:-3000}; turn=${5:-0}; tex=${6:-512}; centre=${7:-feet}; dz=${8:-0}; keep=${9:-0.02}; mirror=${10:-0}; ember=${11:-}
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
python3 "$here/rebake.py" "$raw" "$tmp/low.glb" --height "$height" --tris "$tris" --turn "$turn" --tex "$tex" --centre "$centre" --dz "$dz" --keep "$keep" --mirror "$mirror" --ember "$ember"
node "$here/pack.mjs" "$tmp/low.glb" "$here/../../models/$name.glb" --tex "$tex"
