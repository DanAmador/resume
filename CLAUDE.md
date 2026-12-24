# Project notes for Claude Code

Landing page for Dan Amador (use that name, not a longer one) under the Drevolan name. Vite and strict TypeScript, deployed to GitHub Pages at drevolan.com. README.md has the commands and the file map.

## How it works

- `TRACKS` in `src/chapters.ts` holds one value per chapter for `open`, `graph`, `paint`, `splat` and `turn`. Adding a chapter means adding a `<section>` and a column to every row.
- `sweep` in `src/crow/materials.ts` is a world x position. Mesh is discarded to the left of it and splats show there. The load animation and the Camino chapter both use it.
- Shaders are TSL (`three/tsl`) on `WebGPURenderer`, which falls back to WebGL 2. Don't add GLSL or `onBeforeCompile`. `?webgl` forces the fallback; check both after a shader change.
- The renderer does no tone mapping or colour conversion. Materials that draw to the screen set `outputNode = screenOutput` (`src/screenOutput.ts`); a new one without it looks too dark.
- Crow parts are added with `add(geometry, material, explodeDirection, { bone, delay, fixed })`. Geometry is in crow space.
- Crow splats belong to a part and use its matrix, so they follow the head and the exploded view.
- `src/scene/gaze.ts` aims the crow at the cursor. The head takes most of the turn and the body follows slowly. It only gives a look; `poseCrow` in `src/main.ts` blends it with `mood` and `dizzy`.
- `src/scene/stance.ts` keeps the feet planted with two-bone inverse kinematics and steps when they are left behind. Give it a new `Ground` function when the crow stands on something else. Legs return to rest when the crow comes apart.
- `src/scene/mood.ts` is what it does alone: blink, tilt, sleep after 20 s, caw. `src/scene/dizzy.ts` is the circling easter egg. All of it is off with `prefers-reduced-motion`, and `?still` leaves `mood` out.
- Caw sound is synthesised in `src/scene/cawSound.ts`. Browsers keep it silent until the visitor clicks.
- The lens draws the scene into its own target first, by swapping materials. A quad in the main render then shows it. Modes are in `VIEWS`.
- One seeded random generator is shared by the crow and then the splats, so the order of `random()` calls decides how both look.
- `?still` stops the loop and exposes `window.still(mode, x, y, now)` for screenshots. Compare its output before and after a refactor.

## Next

1. Camino: replace the invented landscape with a real capture. Either write a loader that returns the same `Splat[]` as `createLandscape()`, or use Spark (`@sparkjsdev/spark`) for full `.ply`/`.spz` files. Check its current docs and Three.js version first. Crop and compress captures; aim for a few MB on the landing page and keep the full scenes on camino.drevolan.com.
2. Mis-Wired chapter: the tumbling is animation. Real physics with grab and throw is still to do.
3. A CV page and PDF link. An Impressum and privacy page is drafted on the local branch `impressum`; it needs a name and address.
4. Test frame rate on a real phone. Splat counts are set where `createSplats` is called.

## Rules

- Fonts and libraries are self-hosted on purpose, so visitors' browsers contact no third party.
- Keep the text real HTML, `prefers-reduced-motion` working and no sideways scroll at 360px.
- Do not use Assemblio's models, data or screenshots.
