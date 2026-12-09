// Downloads CC0 PBR textures from Poly Haven (api.polyhaven.com) and prepares them for terrain use.
// Albedo is converted to a mean-normalised greyscale "detail" map so per-vertex biome colours still show.
// Usage: TOOLS_NODE_MODULES=<dir containing sharp> node tools/fetch-terrain-textures.mjs
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
const require = createRequire(path.join(process.env.TOOLS_NODE_MODULES, 'x.js'));
const sharp = require('sharp');

const SETS = {
  grass: 'aerial_grass_rock',
  rock: 'rocky_terrain_02',
  snow: 'snow_02',
  sand: 'red_laterite_soil_stones',
};
const out = 'public/textures/terrain';
fs.mkdirSync(out, { recursive: true });

const get = async (url) => Buffer.from(await (await fetch(url)).arrayBuffer());

for (const [name, id] of Object.entries(SETS)) {
  const files = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
  const diff = await get(files.Diffuse['1k'].jpg.url);
  const nor = await get(files.nor_gl['1k'].jpg.url);
  const rough = await get(files.Rough['1k'].jpg.url);

  const grey = await sharp(diff).greyscale().raw().toBuffer({ resolveWithObject: true });
  let sum = 0;
  for (const v of grey.data) sum += v;
  const mean = sum / grey.data.length;
  const gain = 190 / mean;
  await sharp(diff).greyscale().linear(gain, 0).jpeg({ quality: 82 }).toFile(`${out}/${name}_albedo.jpg`);
  await sharp(nor).jpeg({ quality: 85 }).toFile(`${out}/${name}_normal.jpg`);
  await sharp(rough).greyscale().jpeg({ quality: 82 }).toFile(`${out}/${name}_rough.jpg`);
  console.log(name, id, 'mean', mean.toFixed(1), 'gain', gain.toFixed(2));
}
fs.writeFileSync(
  `${out}/LICENSE.txt`,
  'Terrain textures from Poly Haven (polyhaven.com), CC0 1.0:\n' +
    Object.entries(SETS).map(([n, id]) => `- ${n}: ${id}`).join('\n') + '\n',
);
