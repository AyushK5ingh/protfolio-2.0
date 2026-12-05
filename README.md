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
