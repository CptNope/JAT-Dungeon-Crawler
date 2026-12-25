// Packs a model for the game: turns its colour texture into WebP at the size asked for and drops anything unused.
// Skeletons and animation clips are kept, so it serves the rigged bosses too.
//
//   npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions sharp
//   node tools/models/pack.mjs in.glb models/grunt.glb [--tex 512] [--quality 82]
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, textureCompress } from '@gltf-transform/functions';
import sharp from 'sharp';

const [src, dst, ...rest] = process.argv.slice(2);
const opt = { tex: 512, quality: 82 };
for (let i = 0; i < rest.length; i += 2) opt[rest[i].replace(/^--/, '')] = +rest[i + 1];
if (!src || !dst) { console.error('usage: node pack.mjs in.glb out.glb [--tex 512] [--quality 82]'); process.exit(1); }
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src);
// colour only: the game's own material supplies roughness, and the limb shader has no use for the other maps
for (const m of doc.getRoot().listMaterials()) m.setMetallicRoughnessTexture(null).setNormalTexture(null).setOcclusionTexture(null).setEmissiveTexture(null);
await doc.transform(dedup(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [opt.tex, opt.tex], quality: opt.quality }), prune({ keepAttributes: false }));
await io.write(dst, doc);
console.log(`${dst}: ${(fs.statSync(src).size / 1024).toFixed(0)} KB -> ${(fs.statSync(dst).size / 1024).toFixed(0)} KB`);
