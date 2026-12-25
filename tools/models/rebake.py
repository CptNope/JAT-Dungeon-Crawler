"""Rebuilds a raw TRELLIS.2 model as a low-poly game model with a fresh, tidy texture.

TRELLIS paints its 60,000-triangle mesh through an atlas of thousands of tiny UV islands, so an ordinary simplifier
stalls at about 6,700 triangles: nearly every edge is a UV seam it will not collapse. This tool ignores the old UVs:

  1. welds the mesh by position and simplifies it to --tris triangles (quadric decimation),
  2. unwraps the low-poly mesh into a new atlas (xatlas),
  3. repaints that atlas from the original: each texel takes the colour of the nearest point on the original surface
     that faces the same way, so the inside of a cloak does not take the colour of the outside,
  4. turns the model to face +z, stands it on y = 0, centres it (between its feet, or on its box) and scales it to --height,
  5. writes a .glb with one mesh and one colour texture (shrink.mjs then turns the texture into WebP).

    pip install trimesh xatlas fast-simplification scipy pillow numpy
    python tools/models/rebake.py raw.glb out.glb --height 1.6 [--tris 3000] [--tex 512] [--turn 0]
"""
import argparse, io, sys
import numpy as np, trimesh, xatlas, fast_simplification
from PIL import Image
from scipy.spatial import cKDTree
from scipy import ndimage

ap = argparse.ArgumentParser()
ap.add_argument('src'); ap.add_argument('dst')
ap.add_argument('--height', type=float, default=1.7)
ap.add_argument('--tris', type=int, default=3000)
ap.add_argument('--tex', type=int, default=512)
ap.add_argument('--turn', type=float, default=0, help='degrees about the up axis')
ap.add_argument('--samples', type=int, default=1500000)
ap.add_argument('--centre', default='feet', choices=['feet', 'box'], help="what sits on x = 0: the point halfway between the feet (so a bow or shield on one side does not shift a biped) or the middle of the bounding box")
ap.add_argument('--dz', type=float, default=0, help='slide the model back (+) or forward (-) by this share of its height, for one that carries something big on its back')
ap.add_argument('--mirror', type=int, default=0, help='1 swaps left and right (a shield or bow that came out in the wrong hand)')
ap.add_argument('--ember', default='', help='"lo,hi" hue band in degrees to relight, e.g. 8,50 for lava. TRELLIS bakes glowing paint dim; this brightens the paint in that band, most where it was brightest, so cracks glow again and the rock stays dark')
ap.add_argument('--keep', type=float, default=0.02, help='drop loose pieces smaller than this share of the surface')
a = ap.parse_args()

scene = trimesh.load(a.src, process=False)
hi = scene.to_geometry() if isinstance(scene, trimesh.Scene) else scene
mat = hi.visual.material
img = getattr(mat, 'baseColorTexture', None) or getattr(mat, 'image', None)
tex = np.asarray(img.convert('RGB'), dtype=np.float32)
V, F, UV = np.asarray(hi.vertices, dtype=np.float64), np.asarray(hi.faces), np.asarray(hi.visual.uv, dtype=np.float64)

# ---- colour samples all over the original surface
tri = V[F]; area = 0.5 * np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1)
rng = np.random.default_rng(7)
pick = rng.choice(len(F), size=a.samples, p=area / area.sum())
r1, r2 = np.sqrt(rng.random(a.samples)), rng.random(a.samples)
bc = np.stack([1 - r1, r1 * (1 - r2), r1 * r2], axis=1)
sp = (tri[pick] * bc[:, :, None]).sum(axis=1)
suv = (UV[F[pick]] * bc[:, :, None]).sum(axis=1)
th, tw = tex.shape[:2]
px = np.clip((suv[:, 0] % 1.0) * (tw - 1), 0, tw - 1).astype(int); py = np.clip((1 - (suv[:, 1] % 1.0)) * (th - 1), 0, th - 1).astype(int)
scol = tex[py, px]
fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); fn /= (np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12)
sn = fn[pick]
tree = cKDTree(sp)

# ---- low-poly shape: weld by position, decimate, drop crumbs
low = trimesh.Trimesh(V, F, process=False); low.merge_vertices(merge_tex=True, merge_norm=True)
lv, lf = fast_simplification.simplify(np.asarray(low.vertices, dtype=np.float32), np.asarray(low.faces), target_count=a.tris, agg=5)
low = trimesh.Trimesh(lv, lf, process=True)
parts = low.split(only_watertight=False)
if len(parts) > 1:
    total = sum(p.area for p in parts); keep = [p for p in parts if p.area >= total * a.keep]
    low = trimesh.util.concatenate(keep) if keep else low
lv, lf = np.asarray(low.vertices, dtype=np.float64), np.asarray(low.faces)

# ---- new atlas
atlas = xatlas.Atlas(); atlas.add_mesh(lv.astype(np.float32), lf.astype(np.uint32))
co = xatlas.ChartOptions(); co.max_iterations = 2
po = xatlas.PackOptions(); po.resolution = a.tex; po.padding = 3; po.bilinear = True
atlas.generate(chart_options=co, pack_options=po)
vmap, nf, nuv = atlas[0]
nv = lv[vmap]

# ---- repaint: rasterise each low-poly triangle into the atlas, look the colour up on the original
T = a.tex
out = np.zeros((T, T, 3), dtype=np.float32); mask = np.zeros((T, T), dtype=bool)
ltri = nv[nf]; ln = np.cross(ltri[:, 1] - ltri[:, 0], ltri[:, 2] - ltri[:, 0]); ln /= (np.linalg.norm(ln, axis=1, keepdims=True) + 1e-12)
uvp = nuv[nf] * T
P, N, XY = [], [], []
for f in range(len(nf)):
    u = uvp[f]; mn = np.floor(u.min(axis=0)).astype(int) - 1; mx = np.ceil(u.max(axis=0)).astype(int) + 1
    mn = np.clip(mn, 0, T - 1); mx = np.clip(mx, 0, T - 1)
    xs, ys = np.meshgrid(np.arange(mn[0], mx[0] + 1), np.arange(mn[1], mx[1] + 1)); pts = np.stack([xs.ravel() + 0.5, ys.ravel() + 0.5], axis=1)
    d = (u[1, 1] - u[2, 1]) * (u[0, 0] - u[2, 0]) + (u[2, 0] - u[1, 0]) * (u[0, 1] - u[2, 1])
    if abs(d) < 1e-9: continue
    w0 = ((u[1, 1] - u[2, 1]) * (pts[:, 0] - u[2, 0]) + (u[2, 0] - u[1, 0]) * (pts[:, 1] - u[2, 1])) / d
    w1 = ((u[2, 1] - u[0, 1]) * (pts[:, 0] - u[2, 0]) + (u[0, 0] - u[2, 0]) * (pts[:, 1] - u[2, 1])) / d
    w2 = 1 - w0 - w1; ok = (w0 >= -0.35) & (w1 >= -0.35) & (w2 >= -0.35)  # a little past the edge, so seams are padded
    if not ok.any(): continue
    w = np.stack([w0[ok], w1[ok], w2[ok]], axis=1); w = np.clip(w, 0, 1); w /= w.sum(axis=1, keepdims=True)
    P.append((ltri[f][None] * w[:, :, None]).sum(axis=1)); N.append(np.repeat(ln[f][None], len(w), axis=0)); XY.append(pts[ok].astype(int))
P, N, XY = np.concatenate(P), np.concatenate(N), np.concatenate(XY)
dist, idx = tree.query(P, k=6, workers=-1)
agree = (sn[idx] * N[:, None, :]).sum(axis=2)                      # does the sample face the way this texel does?
score = dist / (dist[:, :1] + 1e-6) - 1.0 + np.where(agree > 0.1, 0, 4.0)  # nearest wins unless it faces away
best = idx[np.arange(len(P)), score.argmin(axis=1)]
out[T - 1 - XY[:, 1], XY[:, 0]] = scol[best]; mask[T - 1 - XY[:, 1], XY[:, 0]] = True
# fill what is left with the nearest painted texel, so mip-maps never pull in black
if (~mask).any():
    ii = ndimage.distance_transform_edt(~mask, return_distances=False, return_indices=True); out = out[ii[0], ii[1]]

if a.ember:
    lo, hi = [float(v) for v in a.ember.split(',')]
    hsv = np.asarray(Image.fromarray(out.clip(0, 255).astype(np.uint8)).convert('HSV')).astype(np.float32)
    Hh, Ss, Vv = hsv[..., 0] * 360 / 255, hsv[..., 1] / 255, hsv[..., 2] / 255
    band = (Hh > lo) & (Hh < hi) & (Ss > 0.5)
    if band.sum() > 50:
        p50, p97 = np.percentile(Vv[band], [50, 97]); t = np.clip((Vv - p50) / max(p97 - p50, 1e-3), 0, 1); t = np.where(band, t * t * (3 - 2 * t), 0)
        Vv = Vv + t * (1.0 - Vv); Ss = Ss + t * np.maximum(0.9 - Ss, 0)
        hsv = np.stack([hsv[..., 0], Ss * 255, Vv * 255], axis=-1)
        out = np.asarray(Image.fromarray(hsv.clip(0, 255).astype(np.uint8), 'HSV').convert('RGB')).astype(np.float32)

# ---- stand, centre, turn, scale
t0 = np.radians(a.turn); c0, s0 = np.cos(t0), np.sin(t0)
nv = np.stack([nv[:, 0] * c0 + nv[:, 2] * s0, nv[:, 1], -nv[:, 0] * s0 + nv[:, 2] * c0], axis=1)
cx, cz = (nv[:, 0].min() + nv[:, 0].max()) / 2, (nv[:, 2].min() + nv[:, 2].max()) / 2
if a.centre == 'feet':  # halfway between the two feet: the lowest vertices, split at the widest gap
    H = nv[:, 1].max() - nv[:, 1].min(); feet = nv[nv[:, 1] < nv[:, 1].min() + 0.05 * H]
    if len(feet) > 8:
        fx = np.sort(feet[:, 0]); g = np.argmax(np.diff(fx))
        if fx[g + 1] - fx[g] > 0.04 * H: cx = (fx[:g + 1].mean() + fx[g + 1:].mean()) / 2
nv = nv - np.array([cx, nv[:, 1].min(), cz + a.dz * (nv[:, 1].max() - nv[:, 1].min())])
nv *= a.height / nv[:, 1].max()

if a.mirror: nv[:, 0] *= -1; nf = nf[:, ::-1].copy()
res = trimesh.Trimesh(nv, nf, process=False)
res.visual = trimesh.visual.TextureVisuals(uv=nuv, material=trimesh.visual.material.PBRMaterial(baseColorTexture=Image.fromarray(out.clip(0, 255).astype(np.uint8)), metallicFactor=0.0, roughnessFactor=0.8))
_ = res.vertex_normals
res.export(a.dst)
ext = res.extents
print(f'{a.dst}: {len(F)} -> {len(nf)} triangles, {len(nv)} vertices, {ext[0]:.2f} x {ext[1]:.2f} x {ext[2]:.2f} m')
