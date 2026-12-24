# Project notes for Claude Code

Landing page for Dan Amador (use that name, not a longer one) under the Drevolan name. Vite and strict TypeScript, deployed to GitHub Pages at drevolan.com. README.md has the commands and the file map.

## How it works

- `TRACKS` in `src/chapters.ts` holds one value per chapter for `open`, `graph`, `paint`, `splat` and `turn`. Adding a chapter means adding a `<section>` and a column to every row.
- `sweep` in `src/crow/materials.ts` is a world x position. Mesh is discarded to the left of it and splats show there. The load animation and the Camino chapter both use it.
- Crow parts are added with `add(geometry, material, explodeDirection, { onHead, delay })`. Geometry is in crow space.
- Crow splats belong to a part and use its matrix, so they follow the head and the exploded view.
- `src/scene/gaze.ts` aims the crow at the cursor. The head takes most of the turn and the body follows slowly.
- The lens renders the scene a second time into its own target. Modes are in `VIEWS`.
- One seeded random generator is shared by the crow and then the splats, so the order of `random()` calls decides how both look.
- `?still` stops the loop and exposes `window.still(mode, x, y, now)` for screenshots. Compare its output before and after a refactor.

## Next

1. Camino: replace the invented landscape with a real capture. Either write a loader that returns the same `Splat[]` as `createLandscape()`, or use Spark (`@sparkjsdev/spark`) for full `.ply`/`.spz` files. Check its current docs and Three.js version first. Crop and compress captures; aim for a few MB on the landing page and keep the full scenes on camino.drevolan.com.
2. Mis-Wired chapter: the tumbling is animation. Real physics with grab and throw is still to do.
3. A CV page and PDF link, Impressum and privacy page.
4. Test frame rate on a real phone. Splat counts are set where `createSplats` is called.

## Rules

- Fonts and libraries are self-hosted on purpose, so visitors' browsers contact no third party.
- Keep the text real HTML, `prefers-reduced-motion` working and no sideways scroll at 360px.
- Do not use Assemblio's models, data or screenshots.
