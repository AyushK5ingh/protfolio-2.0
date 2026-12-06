#!/usr/bin/env node
/**
 * Turn a .blend into a car in the rotation:
 *   npm run car:blend -- <file.blend> --name slug [car:add flags…]
 *
 * Runs Blender headless with --disable-autoexec (scripts embedded in the .blend never run):
 *   1. scripts/blender/convert_groups.py  – custom shader groups → Principled BSDF (glTF-exportable)
 *   2. scripts/blender/optimize_export.py – wheel parts grouped under Wheel_XX hubs, static parts
 *      merged per material (hundreds of meshes → dozens), export visible geometry to .glb
 * then hands the .glb to car:add (optimise, desktop + mobile variants, models.json).
 * --prep <script.py> runs a per-model Blender step first (e.g. scripts/blender/prep/jesko.py).
 * Set BLENDER=<path to blender.exe> if Blender is not in the default install location.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [input, ...args] = process.argv.slice(2);
// --prep <script.py>: an extra Blender step run before the conversion (see scripts/blender/prep/)
const pi = args.indexOf('--prep');
const prep = pi >= 0 ? resolve(args[pi + 1]) : '';
const rest = pi >= 0 ? args.filter((_, i) => i !== pi && i !== pi + 1) : args;
if (!input || !existsSync(input) || !input.toLowerCase().endsWith('.blend')) {
  console.error('Usage: npm run car:blend -- <file.blend> --name slug [--recolor] [--yaw deg] [--hide regex]');
  process.exit(1);
}

const findBlender = () => {
  if (process.env.BLENDER && existsSync(process.env.BLENDER)) return process.env.BLENDER;
  const root = 'C:/Program Files/Blender Foundation';
  if (existsSync(root)) {
    const v = readdirSync(root).filter((d) => existsSync(join(root, d, 'blender.exe'))).sort().pop();
    if (v) return join(root, v, 'blender.exe');
  }
  return 'blender'; // on PATH (macOS/Linux)
};

const tmp = mkdtempSync(join(tmpdir(), 'car-blend-'));
const glb = join(tmp, 'export.glb');
console.log('Exporting with Blender (autoexec disabled)…');
const b = spawnSync(findBlender(), ['-b', '--disable-autoexec', resolve(input), '--python', resolve('scripts/blender/run_both.py'), '--', glb], {
  stdio: ['ignore', 'inherit', 'inherit'],
  env: { ...process.env, CAR_PREP: prep },
});
if (b.status !== 0 || !existsSync(glb)) {
  console.error('Blender export failed.');
  process.exit(b.status || 1);
}
const add = spawnSync(process.execPath, [resolve('scripts/add-car.mjs'), glb, ...rest], { stdio: 'inherit' });
rmSync(tmp, { recursive: true, force: true });
process.exit(add.status ?? 0);
