# drevolan.com

**See it live: [drevolan.com](https://drevolan.com)**

[![The same crow in six chapters: plain, at its day job, as a graph, in ink, as splats and as an alien](docs/crows.webp)](https://drevolan.com)

Dan Amador's landing page: a mechanical crow that comes apart as you scroll. TypeScript and Three.js (WebGPU with a WebGL 2 fallback, shaders in TSL), built with Vite. The crow and the landscape are generated in code, so there are no model files.

## Easter egg: how the crow works

A mouse hides in the platform of every chapter but Semantra. Press and hold on the crow or its platform to open the x-ray, then keep the mouse in view for a moment. A link appears to a hidden page with only the crow: sliders for everything it can do, its joints, a hop button, and a description of each piece you click.

Spoiler: the page is [drevolan.com/crow.html](https://drevolan.com/crow.html).

To read the code, start with `src/workbench.ts`, which runs that page. Its `frame()` goes through the steps in order.

## Run it

Needs Node 22.12 or later.

```
npm install
npm run dev
```

`npm run build` type-checks and writes the site to `dist/`. `npm run preview` serves that build.

## Deploy

Every push to `main` builds and publishes to GitHub Pages through `.github/workflows/deploy.yml`. Pull requests are built but not published.

The custom domain is set in the repo under Settings, Pages. Workflow deployments ignore a `CNAME` file, so there isn't one. DNS needs:

| Type | Host | Value |
| --- | --- | --- |
| A | `@` | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` |
| CNAME | `www` | `danamador.github.io` |

`camino.drevolan.com` needs its own repo and `CNAME` record, because a Pages site serves one custom domain. `believe.drevolan.com` is a Squarespace forward to the IWanTToBelieve repo's Pages site.

## Where things are

| Path | What |
| --- | --- |
| `index.html` | All text, one `<section>` per chapter |
| `crow.html`, `src/workbench.ts` | The hidden page: the crow on its own, with sliders |
| `privacy.html`, `src/count.ts` | Visitor counting with GoatCounter, and the page that explains it |
| `src/main.ts` | Wires everything together; the frame loop |
| `src/chapters.ts` | What the crow does in each chapter |
| `src/crow/` | Generates the 274 parts, and the ink and alien looks |
| `src/splats/` | Gaussian splat renderer, crow cloud, landscape |
| `src/screenOutput.ts` | Tone mapping and colour conversion, shared by all materials |
| `src/scene/` | Stage, turntable, pointer, gaze, feet, hops, moods, crop circles, part movement, community graph, lens |

## Licences

Three.js is MIT (`public/three-LICENSE.txt`). Schibsted Grotesk is under the SIL Open Font License (`public/fonts/OFL.txt`). Both ship with the site.
