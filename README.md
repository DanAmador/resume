# drevolan.com

Dan Amador's landing page: a mechanical crow that comes apart as you scroll. TypeScript and Three.js (WebGPU with a WebGL 2 fallback, shaders in TSL), built with Vite. The crow and the landscape are generated in code, so there are no model files.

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

`camino.drevolan.com` needs its own repo and `CNAME` record, because a Pages site serves one custom domain. `believe.drevolan.com` is a Squarespace forward to the IWanTToBelieve repo's Pages site, and works over http only until it has a certificate.

## Where things are

| Path | What |
| --- | --- |
| `index.html` | All text, one `<section>` per chapter |
| `src/main.ts` | Wires everything together; the frame loop |
| `src/chapters.ts` | What the crow does in each chapter |
| `src/crow/` | Generates the 272 parts, and the ink and alien looks |
| `src/splats/` | Gaussian splat renderer, crow cloud, landscape |
| `src/screenOutput.ts` | Tone mapping and colour conversion, shared by all materials |
| `src/scene/` | Stage, turntable, pointer, gaze, feet, moods, crop circles, part movement, community graph, lens |

## Licences

Three.js is MIT (`public/three-LICENSE.txt`). Schibsted Grotesk is under the SIL Open Font License (`public/fonts/OFL.txt`). Both ship with the site.
