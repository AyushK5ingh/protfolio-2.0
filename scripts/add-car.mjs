#!/usr/bin/env node
/**
 * Add a car model to the local rotation.
 *
 *   npm run car:add -- <path/to/model.glb> [--name mp45] [--recolor] [--yaw 180] [--hide "sponsor|decal"] [--no-simplify]
 *
 * Optimises the .glb (meshopt geometry, 1024px WebP textures, light simplification),
 * writes it to public/local/<name>.glb, adds it to public/local/models.json and makes
 * sure .env.local points PUBLIC_CAR_MODELS at that list.
 *
 * public/local/ and .env.local are gitignored: models stay on this machine unless you
 * deliberately publish them. Only publish models whose licence allows it.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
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
const outDir = resolve('public/local');
const out = resolve(outDir, `${slug}.glb`);
mkdirSync(outDir, { recursive: true });

console.log(`Optimising ${input} → public/local/${slug}.glb …`);
// Run the CLI's JS entry with this Node binary: no shell, so paths are passed as-is.
const cli = resolve('node_modules/@gltf-transform/cli/bin/cli.js');
if (!existsSync(cli)) {
  console.error('Missing @gltf-transform/cli. Run npm install first.');
  process.exit(1);
}
const res = spawnSync(
  process.execPath,
  [
    cli, 'optimize', resolve(input), out,
    '--compress', 'meshopt',
    '--texture-compress', 'webp',
    '--texture-size', '1024',
    '--flatten', 'false',
    '--join', 'false',
    '--instance', 'false',
    '--palette', 'false',
    '--simplify', args.includes('--no-simplify') ? 'false' : 'true',
    '--simplify-ratio', '0.35',
    '--simplify-error', '0.0006',
  ],
  { stdio: ['ignore', 'inherit', 'inherit'] },
);
if (res.status !== 0) process.exit(res.status ?? 1);

const listPath = resolve(outDir, 'models.json');
const list = existsSync(listPath) ? JSON.parse(readFileSync(listPath, 'utf8')) : [];
const entry = { url: `/local/${slug}.glb` };
if (args.includes('--recolor')) entry.recolor = true;
if (flag('yaw')) entry.yaw = Number(flag('yaw'));
if (flag('hide')) entry.hide = flag('hide');
const next = list.filter((m) => m.url !== entry.url).concat(entry);
writeFileSync(listPath, JSON.stringify(next, null, 2) + '\n');

const envPath = resolve('.env.local');
let env = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '# Local preview only. Not committed (see .gitignore).\n';
env = env.replace(/^PUBLIC_CAR_MODEL=.*$/m, '').replace(/^PUBLIC_CAR_MODELS=.*$/m, '').trimEnd();
env += '\nPUBLIC_CAR_MODELS=/local/models.json\n';
writeFileSync(envPath, env);

const mb = (statSync(out).size / 1e6).toFixed(1);
console.log(`Added ${entry.url} (${mb} MB). ${next.length} model(s) in rotation. Rebuild to see it.`);
