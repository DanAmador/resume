let context: AudioContext | undefined;

const PITCH = 520; // Hz
const VOLUME = .14;

/** A raspy caw, made on the spot: a buzzing falling tone through two throat-like filters. */
function caw(audio: AudioContext, at: number, length: number) {
  const voice = new OscillatorNode(audio, { type: 'sawtooth', frequency: PITCH });
  voice.frequency.setValueAtTime(PITCH * .8, at);
  voice.frequency.linearRampToValueAtTime(PITCH, at + length * .2);
  voice.frequency.exponentialRampToValueAtTime(PITCH * .6, at + length);

  const rasp = new OscillatorNode(audio, { type: 'square', frequency: 74 });
  const raspDepth = new GainNode(audio, { gain: 150 });
  rasp.connect(raspDepth).connect(voice.frequency);

  const envelope = new GainNode(audio, { gain: 0 });
  envelope.gain.setValueAtTime(0, at);
  envelope.gain.linearRampToValueAtTime(VOLUME, at + .03);
  envelope.gain.setValueAtTime(VOLUME, at + length * .55);
  envelope.gain.linearRampToValueAtTime(0, at + length);
  envelope.connect(audio.destination);
  for (const [frequency, Q] of [[1250, 3], [2100, 4]]) {
    voice.connect(new BiquadFilterNode(audio, { type: 'bandpass', frequency, Q })).connect(envelope);
  }

  for (const node of [voice, rasp]) {
    node.start(at);
    node.stop(at + length);
  }
}

/** Browsers allow sound only once the visitor has clicked or typed. Before that it stays silent. */
export function playCaws(count: number, spacing: number, length: number) {
  if (!navigator.userActivation?.hasBeenActive) return;
  context ??= new AudioContext();
  void context.resume();
  for (let i = 0; i < count; i++) caw(context, context.currentTime + .02 + i * spacing, length);
}
