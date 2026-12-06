#!/usr/bin/env node
/**
 * Add a car model to the rotation.
 *
 *   npm run car:add -- <path/to/model.glb> [--name mp45] [--recolor] [--yaw 180] [--hide "sponsor|decal"] [--no-simplify]
 *
 * Optimises the .glb (meshopt geometry, 1024px WebP textures, light simplification),
 * writes it to public/cars/<name>.glb (+ a .mobile.glb for phones) and adds it to
 * public/cars/models.json, which the site loads. public/cars/ is committed, so the car
 * ships with the next deploy. Use public/local/ (gitignored) for experiments.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { basename, extname, resolve } from 'node:path';

const args = process.argv.slice(2);
const input = args.find((a) => !a.startsWith('--') && !isFlagValue(a));
function isFlagValue(a) {
  const i = args.indexOf(a);
  return i > 0 && ['--name', '--yaw', '--hide'].includes(args[i - 1]);
}
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

if (!input || !existsSync(input) || !['.glb', '.gltf'].includes(extname(input).toLowerCase())) {
  console.error('Usage: npm run car:add -- <model.glb or model.gltf> [--name slug] [--recolor] [--yaw deg] [--hide "regex"]');
  process.exit(1);
}

const slug = (flag('name') || basename(input, extname(input)))
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '')
  .slice(0, 40);
const outDir = resolve('public/cars');
const out = resolve(outDir, `${slug}.glb`);
mkdirSync(outDir, { recursive: true });

// Run the CLI's JS entry with this Node binary: no shell, so paths are passed as-is.
const cli = resolve('node_modules/@gltf-transform/cli/bin/cli.js');
if (!existsSync(cli)) {
  console.error('Missing @gltf-transform/cli. Run npm install first.');
  process.exit(1);
}
const run = (argv) => {
  const res = spawnSync(process.execPath, [cli, ...argv], { stdio: ['ignore', 'inherit', 'inherit'] });
  if (res.status !== 0) process.exit(res.status ?? 1);
};

/**
 * Two passes: optimise (dedup, textures, simplification) without compression, then meshopt
 * compression with explicit precision. Quality profile per target:
 *   desktop – 2048 px textures, gentle simplification with a tight error bound (curved glossy
 *             panels keep their shape), 12-bit normals (smooth reflections)
 *   mobile  – 512 px textures, stronger simplification, default precision
 */
const optimise = (target, { textureSize, ratio, error, normalBits, simplify = true }, label) => {
  console.log(`Optimising ${input} → public/cars/${basename(target)} (${label}) …`);
  const mid = target.replace(/.glb$/, '.tmp.glb');
  const noSimplify = !simplify;
  run([
    'optimize', resolve(input), mid,
    '--compress', 'false',
    '--texture-compress', 'webp',
    '--texture-size', String(textureSize),
    '--flatten', 'false',
    '--join', 'false',
    '--instance', 'false',
    '--palette', 'false',
    '--simplify', noSimplify ? 'false' : 'true',
    '--simplify-ratio', String(ratio),
    '--simplify-error', String(error),
  ]);
  run(['meshopt', mid, target, '--level', 'medium', '--quantize-position', '16', '--quantize-normal', String(normalBits), '--quantize-texcoord', '14']);
  rmSync(mid, { force: true });
};
// --no-simplify keeps every triangle on desktop (showcase cars); phones always get the light version
optimise(out, { textureSize: 2048, ratio: 0.8, error: 0.0001, normalBits: 12, simplify: !args.includes('--no-simplify') }, 'desktop');
// lighter variant for phones: smaller download + faster GPU upload
const outMobile = resolve(outDir, `${slug}.mobile.glb`);
optimise(outMobile, { textureSize: 512, ratio: 0.2, error: 0.0006, normalBits: 10 }, 'mobile');

const listPath = resolve(outDir, 'models.json');
const list = existsSync(listPath) ? JSON.parse(readFileSync(listPath, 'utf8')) : [];
const entry = { url: `/cars/${slug}.glb`, bytes: statSync(out).size, mobileUrl: `/cars/${slug}.mobile.glb`, mobileBytes: statSync(outMobile).size };
if (args.includes('--recolor')) entry.recolor = true;
if (flag('yaw')) entry.yaw = Number(flag('yaw'));
if (flag('hide')) entry.hide = flag('hide');
const prev = list.find((m) => m.url === entry.url) ?? {};
const next = list.filter((m) => m.url !== entry.url).concat({ ...prev, ...entry });
writeFileSync(listPath, JSON.stringify(next, null, 2) + '\n');


const mb = (statSync(out).size / 1e6).toFixed(1);
console.log(`Added ${entry.url} (${mb} MB). ${next.length} model(s) in rotation. Rebuild to see it.`);
