import { clamp, ease, mix } from './math';

/** One column per <section> in index.html. */
const TRACKS = {
  //        whole  job   graph paint  splat alien contact
  open:    [0,     0,    1,    0,    0,    0,    0],
  graph:   [0,     0,    1,    0,    0,    0,    0],
  paint:   [0,     0,    0,    1,    0,    0,    0],
  splat:   [0,     0,    0,    0,    1,    0,    0],
  alien:   [0,     0,    0,    0,    0,    1,    0],
  gloom:   [0,     1,   0,    0,    0,    0,    0],
  turn:    [-.42,  -.5,  -.15, -.5, -.42, -.8, -.42],
};

export type Pose = Record<keyof typeof TRACKS, number>;

const sections = [...document.querySelectorAll('section')];
const last = sections.length - 1;

/** Scroll position in chapters: 2.5 is halfway through the third. */
export function scrollProgress(): number {
  const y = scrollY;
  for (let i = 0; i < last; i++) {
    const start = sections[i].offsetTop;
    const end = sections[i + 1].offsetTop;
    if (y < end) return i + clamp((y - start) / (end - start));
  }
  return last;
}

/** Each chapter holds its values for the first quarter, then eases to the next. */
export function poseAt(progress: number): Pose {
  const i = Math.min(last - 1, Math.floor(progress));
  const t = ease(clamp((progress - i - .25) / .7));
  const at = (track: number[]) => mix(track[i], track[i + 1], t);
  return {
    open: at(TRACKS.open),
    graph: at(TRACKS.graph),
    paint: at(TRACKS.paint),
    splat: at(TRACKS.splat),
    alien: at(TRACKS.alien),
    gloom: at(TRACKS.gloom),
    turn: at(TRACKS.turn),
  };
}
