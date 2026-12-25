// Lifts the dark end of a model's texture: node gamma.mjs in.glb out.glb 0.55
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import sharp from 'sharp';
const [src, dst, g] = process.argv.slice(2); const io = new NodeIO().registerExtensions(ALL_EXTENSIONS); const doc = await io.read(src);
for (const t of doc.getRoot().listTextures()) { const { data, info } = await sharp(t.getImage()).raw().toBuffer({ resolveWithObject: true });
  const lut = new Uint8Array(256); for (let i = 0; i < 256; i++) lut[i] = Math.round(255 * Math.pow(i / 255, +g));
  for (let i = 0; i < data.length; i++) if (info.channels < 4 || i % 4 !== 3) data[i] = lut[data[i]];
  t.setImage(await sharp(data, { raw: info }).webp({ quality: 88 }).toBuffer()); }
await io.write(dst, doc); console.log('wrote', dst);
