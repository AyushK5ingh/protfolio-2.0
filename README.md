# ayushk5ingh.tech

Personal site of Ayush Kumar Singh. Astro 7, static output, hand-written CSS, about 1 KB of JS.

```sh
npm install
npm run dev       # http://localhost:4321
npm run build     # astro check + static build to dist/
npm run preview   # serve dist/
```

## Editing content
- **Profile, experience, projects, OSS PRs, toolbox:** `src/data/site.ts`
- **Case studies:** `src/content/work/*.md` (frontmatter is validated in `src/content.config.ts`)
- **Design tokens (colours, type, spacing):** top of `src/styles/global.css`

See [PLAN.md](PLAN.md) for the concept, design rules, roadmap and deployment checklist.

## Optional: external car models (local preview)
The home page car is built in code (`src/scripts/car3d.ts`). To rotate real models instead:

```sh
npm run car:add -- path/to/model.glb --name mp45            # keeps the model's own livery
npm run car:add -- path/to/model.gltf --name f40 --recolor  # repaints "paint/body" materials to the theme
# other flags: --yaw 180 (fix heading), --hide "sponsor|decal" (hide matching materials/meshes), --no-simplify
```

Each run optimises the file into a desktop version and a lighter `.mobile.glb` (512 px textures) used on phones, (meshopt + 1024px WebP, ~30 MB → ~3 MB), writes it to `public/local/`, adds it to
`public/local/models.json` and points `.env.local` at that list. Rebuild to see it. Cars appear in the order of `models.json`:
each visit opens on the car after the one seen last, and the "Next car" button or the `n` key steps to the next one.

Per-model tweaks can also be edited by hand in `public/local/models.json`: `"exposure": 1.15` brightens a dark car, `"paint": "#16171a"` sets a fixed body colour, `"credit"` overrides the caption.
On load, mis-converted materials are cleaned up automatically (non-metal parts marked metallic, dimmed paint), so most models need no tweaks.

Accepted input: `.glb` or `.gltf` (unzip first). For `.blend` files use `npm run car:blend -- file.blend --name slug`
(needs Blender installed): it converts custom shader groups to exportable materials, groups wheel parts, merges static
parts per material and exports, then runs car:add. `.fbx`/`.obj`: import into Blender, save as .blend, then car:blend.

`public/local/` and `.env.local` are gitignored, so a git-based deploy always ships the built-in car.
Only publish models whose licence allows it. The caption shows each model's embedded credit automatically.
