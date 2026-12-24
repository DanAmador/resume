# Project notes for Claude Code

Landing page for Dan Amador (use that name, not a longer one) under the Drevolan name. Vite and strict TypeScript, deployed to GitHub Pages at drevolan.com. README.md has the commands and the file map.

## How it works

- `crow.html` with `src/workbench.ts` is the crow on its own, with sliders. It uses the same modules as `src/main.ts`, so a changed signature needs both; keep it short and readable, because it explains the crow. Nothing links to it except `#secret`, which `rewardMouseHunters` in `src/main.ts` shows once the lens has watched a mouse for a moment.
- `TRACKS` in `src/chapters.ts` holds one value per chapter for `open`, `graph`, `paint`, `splat`, `alien`, `gloom` and `turn`. Adding a chapter means adding a `<section>` and a column to every row.
- `sweep` in `src/crow/materials.ts` is a world x position. Mesh is discarded to the left of it and splats show there. The Camino chapter uses it.
- Shaders are TSL (`three/tsl`) on `WebGPURenderer`, which falls back to WebGL 2. Don't add GLSL or `onBeforeCompile`. `?webgl` forces the fallback; check both after a shader change.
- The renderer does no tone mapping or colour conversion. Materials that draw to the screen set `outputNode = screenOutput` (`src/screenOutput.ts`); a new one without it looks too dark.
- Mis-Wired is unlit: `flatInk` for the stand, `inkOutput` for the crow, and no shadow is drawn meanwhile. Each piece's row lists the few splatters that touch it (`setMarks`, filled in by `src/scene/paint.ts`), so a pixel never tries all 24.
- Building the crow takes about 50 ms, and it stays code on purpose: baked into a file it would add about 650 kB gzipped. `loft` remembers its slices and `gear` its shapes. Neither changes a single vertex.
- Crow parts are added with `add(geometry, material, explodeDirection, { bone, delay, fixed })`. Geometry is in crow space.
- Nothing draws parts one by one. `src/crow/partTable.ts` is one texture with the matrix and colour of every piece, uploaded once a frame by `uploadPieces`. `src/crow/batch.ts` merges pieces into one mesh per material, and the outline, the alien's extras and the splats read the same rows. Part meshes are only holders (`createHolder`). A material for merged pieces goes through `forPieces`; it must use `positionGeometry`, because `positionLocal` is already in world space there. Take crow materials from `crowMaterial`.
- Start-up: `#poster` is a picture of the crow that shows until the third live frame. It has to match the camera, so after a change to the crow, the stand or `poseCamera` take it again: `npm run dev`, then open `/?poster` once in a wide window and once at 390 by 844. Only the first chapter is built before the crow shows; `buildChapters` in `src/main.ts` adds the rest, the one nearest to the scroll position first, and each is undefined until then. So builders must not need each other or an order; what two of them share is made by whoever comes first (`getAlien`). Keep costly shader parts out of the `plain` look in `src/crow/materials.ts`.
- The crow has one material in three looks (`crowMaterial`); what a part is made of is a row of numbers from `src/crow/surfaces.ts`. Phones get a standard material with a tinted reflection instead of clearcoat and iridescence.
- Per-frame easing goes through `share` and `decay` in `src/scene/pace.ts`, so slow phones don't lag behind. Don't skip animation frames to cap the rate: it stalled the page for a second at a time.
- `?stats` shows the backend, frame rate and resolution on the page.
- Phones: `isSmallScreen` in `src/dom.ts` lowers splat, stalk and shadow budgets, `src/scene/quality.ts` lowers the resolution while frames are slow, and shadows skip frames (`SHADOW_EVERY`). Use `viewWidth()` and `viewHeight()`, not `innerHeight`: the canvas is `100lvh`, so a sliding toolbar doesn't resize it. `src/scene/warmUp.ts` builds later chapters' shaders in the background and draws each once (`rehearse`), because WebGL drivers finish compiling at the first draw. Anything a chapter shows, and any material it swaps to, must be passed to `ready` in `buildChapters`, or the transition stalls. Instance colours must exist from the start.
- Building a chapter must not block the page: long loops call `breathe` from `src/slices.ts`. Splats are sorted in a worker (`src/splats/depthSort.worker.ts`), which also leaves out the ones that can't be seen; `?still` sorts on the page. Splats are by far the most expensive thing on the page, also while the chapters next to Camino are still on screen.
- The crow's shadow comes from its own mesh on `SHADOW_LAYER`, so a change of look needs no new shadow shader.
- To measure transitions, keep the browser tab visible: a hidden one is throttled to a few frames a second.
- Crow splats belong to a part and use its matrix, so they follow the head and the exploded view.
- `src/scene/gaze.ts` aims the crow at the cursor. The head takes most of the turn and the body follows slowly. It only gives a look; `poseCrow` in `src/main.ts` blends it with `mood` and `dizzy`.
- `src/scene/stance.ts` keeps the feet planted with two-bone inverse kinematics and steps when they are left behind. Give it a new `Ground` function when the crow stands on something else. Legs return to rest when the crow comes apart.
- `src/scene/graph.ts` is the Semantra chapter: every part is a node, `Community` in `src/crow/assembly.ts` is its community, and a small force layout runs once at load. Hover focuses a community and a click sends a pulse along the links. The style follows Semantra's own: flat dots, thin ink links, soft territories.
- `src/scene/gloom.ts` is the day job: slump, sighs, rain cloud, tie, falling feathers, and a coffee it sips. `SIP` is the drinking pose, and the mug's place follows from it. A click cheers it up for a moment.
- `src/scene/tie.ts` is its tie: Verlet cloth in the crow's space, held by the knot and pushed out of the chest (`LIFT`). It takes the crow's movement from `body.matrixWorld`, so call it after the crow is posed; `snap` or a gap in time starts it again at rest.
- `src/crow/ink.ts` is the Mis-Wired look: three greys with comic dots between them, black shells for outlines, and flat paint. `src/scene/paint.ts` lands the paint, one more splatter per click. Paint sticks through the `rest` attribute, a vertex's place in the assembled crow, so any geometry with a crow material needs one.
- `src/crow/alien.ts` adds the alien crow's eyes, antennae, halo and four-dimensional cube. Its starry skin is `alienOutput` in `src/crow/materials.ts`, driven by `setOtherworld`: stars on spheres and gas in the crow's own space, so they have real depth; the floating plates and the glitch are in `src/scene/plumage.ts`.
- `src/scene/field.ts` is the wheat: instanced stalks bent in the vertex shader. `src/scene/cropCircles.ts` holds the formations, four at most. A click spreads the next one. The wheat draws itself, so the lens switches its look with `setXray`.
- `src/scene/hop.ts` is the two-footed hop, by itself every few seconds or on a tap. It only ever hops the way it faces: forward to the front, later a loop of six turning hops to the back. The body and feet have their own paths, and springs drive knees, tilt, wings (`plumage.balance`) and tail. `mood.bow` and `mood.heave` are the cawing posture, during which it doesn't hop. There is no hop in the day job, the exploded view or while it floats.
- `src/scene/mood.ts` is what it does alone: blink, tilt, sleep after 20 s, caw. `src/scene/dizzy.ts` is the circling easter egg. All of it is off with `prefers-reduced-motion`, and `?still` leaves `mood` out.
- Caw sound is synthesised in `src/scene/cawSound.ts`. Browsers keep it silent until the visitor clicks.
- The lens is an x-ray and nothing else. It shows only while the crow or its platform is held (or Enter, on the focused canvas). A quick click is for paint, crop circles and caws, and a drag turns the crow.
- The lens draws the scene into its own target first, by swapping materials. A quad in the main render then shows it.
- `src/scene/stowaway.ts` is the easter egg: one mouse, in a different hiding place in each platform. Its meshes are on `STOWAWAY_LAYER`, which only the lens draws.
- One seeded random generator is shared by the crow and then the splats, so the order of `random()` calls decides how both look.
- `?still` stops the loop and exposes `window.still(lens, x, y, now)` for screenshots. Compare its output before and after a refactor.
- `src/count.ts` counts visits with GoatCounter, only on drevolan.com; `npm run dev` logs the names to the console. No cookies and no script of theirs. If what it sends changes, change `privacy.html` too.
- `public/share.jpg` (link previews) and `public/icon.png` are made from the poster, so take them again when the crow changes much.

## Next

1. Camino: replace the invented landscape with a real capture. Either write a loader that returns the same `Splat[]` as `createLandscape()`, or use Spark (`@sparkjsdev/spark`) for full `.ply`/`.spz` files. Check its current docs and Three.js version first. Crop and compress captures; aim for a few MB on the landing page and keep the full scenes on camino.drevolan.com.
2. Mis-Wired chapter: real physics with grab and throw for the crow is still to do.
3. A CV page and PDF link. An Impressum and privacy page is drafted on the local branch `impressum`; it needs a name and address.
4. Test frame rate on a real phone, Safari above all. Splat and stalk counts are set where `createSplats` and `createField` are called.

## Rules

- Fonts and libraries are self-hosted on purpose, so visitors' browsers contact no third party. The one exception is the visit count sent to GoatCounter.
- Keep the text real HTML, `prefers-reduced-motion` working and no sideways scroll at 360px.
- Do not use Assemblio's models, data or screenshots.
