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

## Optional: external car model (local preview)
The home page car is built in code (`src/scripts/car3d.ts`). To preview a `.glb` model instead:

1. Optimise it: `npx @gltf-transform/cli optimize in.glb public/local/car.glb --compress meshopt --texture-compress webp --texture-size 1024 --flatten false --join false --instance false --palette false --simplify true --simplify-ratio 0.35`
2. Create `.env.local` with `PUBLIC_CAR_MODEL=/local/car.glb`, then rebuild.

`public/local/` and `.env.local` are gitignored, so a git-based deploy always ships the built-in car.
Only publish a model whose licence allows it (e.g. CC-BY, generic/unbranded). The caption shows the model's embedded credit automatically.
The loader expects nodes named `Headlight*` / `RearLight*` (for orientation), `Tire.*` hubs (for spinning wheels) and a material named `Paint` (for theme colours); it degrades gracefully without them.
