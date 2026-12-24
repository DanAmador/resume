import { prefersReducedMotion } from '../dom';
import { clamp, ease, mix } from '../math';
import { playCaws } from './cawSound';
import type { HeadPose } from './gaze';

const SLEEP_AFTER = 20; // seconds without input
const NOD_OFF_SECONDS = 3;
const STARTLE_SECONDS = .7;
const CAW_SPACING = .5;
const CAW_LENGTH = .36;
const BLINK_SECONDS = .17;
const TILT_SECONDS = 1.3;
/** This many clicks within this many seconds is too many. */
const PESTER_CLICKS = 5;
const PESTER_SECONDS = 2.5;

/** Head laid back over the shoulder on the viewer's side, beak in the feathers. */
const TUCKED: HeadPose = { roll: .15, yaw: -2.55, pitch: -.3 };

/** 0 to 1 and back to 0 as t goes from 0 to 1. */
const bump = (t: number) => t > 0 && t < 1 ? Math.sin(t * Math.PI) : 0;
const between = (min: number, max: number) => mix(min, max, Math.random());

/** What the crow does by itself: blink, tilt its head, nod off, startle awake and caw. */
export function createMood() {
  let lastInput = performance.now() / 1000;
  let lastTime = lastInput;
  let sleepiness = 0;
  let wasDrowsy = false;
  let startledAt = -9;
  let cawedAt = -9, caws = 0;
  let nextBlink = lastInput + 4;
  let nextTilt = lastInput + 6, tilt = 0;
  let clicks: number[] = [];

  const noteInput = () => { lastInput = performance.now() / 1000; };
  for (const type of ['pointermove', 'pointerdown', 'scroll', 'keydown']) {
    addEventListener(type, noteInput, { passive: true });
  }

  const mood = {
    /** All from 0 to 1. */
    asleep: 0,
    beak: 0,
    fluff: 0,
    eyesClosed: 0,
    /** Height of a startled jump. */
    hop: 0,
    /** How far the body sinks: asleep, or bracing for a caw. */
    crouch: 0,
    /** How far it leans into its caws, and the heave of each one. */
    bow: 0,
    heave: 0,
    tilt: 0,

    caw(count: number) {
      if (prefersReducedMotion || performance.now() / 1000 - cawedAt < caws * CAW_SPACING) return;
      cawedAt = performance.now() / 1000;
      caws = count;
      playCaws(count, CAW_SPACING, CAW_LENGTH);
    },

    /** Too many clicks in a row and it complains. */
    click() {
      const now = performance.now() / 1000;
      clicks = [...clicks.filter(t => now - t < PESTER_SECONDS), now];
      if (clicks.length < PESTER_CLICKS) return;
      clicks = [];
      mood.caw(3);
    },

    /** `canSleep` is false while the crow is in pieces or dizzy. */
    update(time: number, canSleep: boolean) {
      if (prefersReducedMotion) return;
      const dt = clamp(time - lastTime, 0, .05);
      lastTime = time;

      const drowsy = canSleep && time - lastInput > SLEEP_AFTER;
      if (!drowsy && wasDrowsy && sleepiness > .6) startledAt = time;
      wasDrowsy = drowsy;
      sleepiness = drowsy ? Math.min(1, sleepiness + dt / NOD_OFF_SECONDS) : Math.max(0, sleepiness - dt / .25);
      mood.asleep = ease(sleepiness);
      const breath = .5 + .5 * Math.sin(time * 1.6);

      const startle = clamp((time - startledAt) / STARTLE_SECONDS);
      mood.hop = bump(startle * 2) * .16;

      const cawTime = time - cawedAt;
      const cawing = cawTime < caws * CAW_SPACING ? bump(cawTime % CAW_SPACING / CAW_LENGTH) : 0;
      // it bends down before the first caw is out, stays there between them, and then gets up slowly
      const cawsEnd = (caws - 1) * CAW_SPACING + CAW_LENGTH;
      mood.bow = caws ? ease(clamp(cawTime / .14)) * ease(clamp((cawsEnd + .45 - cawTime) / .45)) : 0;
      mood.heave = cawing;
      mood.beak = Math.max(cawing * 1.5, bump(startle) * .7);
      mood.fluff = Math.max(cawing * .9, bump(startle) * 1.3, mood.asleep * (.25 + .2 * breath));
      mood.crouch = Math.max(mood.asleep * (.13 - .02 * breath), mood.bow * .15 + cawing * .06);

      if (time > nextBlink + BLINK_SECONDS) nextBlink = time + (Math.random() < .2 ? .12 : between(2, 6));
      mood.eyesClosed = Math.max(bump((time - nextBlink) / BLINK_SECONDS), clamp(sleepiness * 1.6));

      if (time > nextTilt + TILT_SECONDS) {
        nextTilt = time + between(4, 10);
        tilt = between(.2, .38) * Math.sign(Math.random() - .5);
      }
      const tiltTime = (time - nextTilt) / TILT_SECONDS;
      mood.tilt = tilt * ease(clamp(tiltTime * 8)) * ease(clamp((1 - tiltTime) * 6)) * (1 - mood.asleep);
    },

    /** Blends from where the crow is looking to what its mood does with the head. */
    head(look: HeadPose): HeadPose {
      const { asleep, beak, tilt: roll } = mood;
      return {
        roll: mix(look.roll + roll, TUCKED.roll, asleep),
        yaw: mix(look.yaw, TUCKED.yaw, asleep),
        pitch: mix(look.pitch + beak * .12, TUCKED.pitch, asleep),
      };
    },
  };
  return mood;
}
