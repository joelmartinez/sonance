/**
 * Sonance - Surface footsteps
 * A footstep whose sound follows the floor it lands on. The floor is one
 * fact shared with the renderer: Photonic's procedural materials name it
 * (`userData.photonicSurface.floor` — 'carpet', 'hardwood', or 'tile'),
 * and this module turns that same fact into a synthesized step, so what
 * a floor looks like and what it sounds like cannot drift apart.
 *
 * Like piano.js and synthesis.js, everything here is plain Instrument
 * data from pure functions: a noise layer for the sole's contact, a
 * membrane layer for the body's weight, and the surface deciding how
 * bright, how long, and how present each part is. No audio files.
 */

/** The floor surfaces a footstep can land on. */
export const FOOTSTEP_SURFACES = Object.freeze(['carpet', 'hardwood', 'tile']);

// Per-surface voice. Carpet swallows the contact: dark noise, soft
// attack, barely any ring. Hardwood knocks: a resonant band of noise
// over a woody membrane thump. Tile clicks and reflects: bright noise,
// the longest tail, and a short room reflection the other two do not get.
const SURFACE_VOICES = {
  carpet: {
    noiseType: 'pink',
    filterType: 'lowpass',
    frequency: 520,
    Q: 0.7,
    attack: 0.009,
    decay: 0.09,
    noiseVolume: -24,
    thumpVolume: -26,
    pitchDecay: 0.02,
    octaves: 1.2,
    reverbWet: 0
  },
  hardwood: {
    noiseType: 'pink',
    filterType: 'bandpass',
    frequency: 950,
    Q: 1.6,
    attack: 0.002,
    decay: 0.15,
    noiseVolume: -18,
    thumpVolume: -17,
    pitchDecay: 0.045,
    octaves: 2.2,
    reverbWet: 0.04
  },
  tile: {
    noiseType: 'white',
    filterType: 'bandpass',
    frequency: 2600,
    Q: 1.1,
    attack: 0.001,
    decay: 0.2,
    noiseVolume: -17,
    thumpVolume: -22,
    pitchDecay: 0.03,
    octaves: 1.6,
    reverbWet: 0.13
  }
};

function isSurface(value) {
  return FOOTSTEP_SURFACES.includes(value);
}

/**
 * Read the floor fact out of whatever shape the consumer holds: the
 * surface name itself, a `{ floor }` or `{ surface }` record (what
 * Photonic's generateProceduralMaps returns), a `{ photonicSurface }`
 * record, or a mesh-like `{ userData: { photonicSurface } }`. Returns
 * the surface name, or null when the fact names no floor (a wall, a
 * door, nothing) — silence is the consumer's call to make from null.
 */
export function resolveFootstepSurface(fact) {
  if (isSurface(fact)) return fact;
  if (!fact || typeof fact !== 'object') return null;
  if (isSurface(fact.floor)) return fact.floor;
  if (isSurface(fact.surface)) return fact.surface;
  const nested = fact.photonicSurface ?? fact.userData?.photonicSurface;
  if (nested && typeof nested === 'object') {
    if (isSurface(nested.floor)) return nested.floor;
    if (isSurface(nested.surface)) return nested.surface;
  }
  return null;
}

// Deterministic per-step variation: the same seed always makes the same
// step, so a consumer can seed by step count and left/right feet differ
// without any step sounding like a copy of the last.
function seededRandom(seed) {
  let state = (Math.floor(Math.abs(seed ?? 0)) || 1) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp01 = value => Math.min(1, Math.max(0, value ?? 0.7));

/**
 * The footstep patch for one surface, as Instrument data a consumer
 * hands to `new Instrument(patch)` and triggers per step.
 *
 * Options: `seed` varies the step deterministically (filter frequency,
 * decay, and level jitter within a few percent); `velocity` (0–1,
 * default 0.7) scales level and brightness the way a harder step does,
 * so a walk cycle can lean on it; `volume` (dB) offsets the whole step
 * for the consumer's mix.
 */
export function footstepPatch(surface, { seed = 0, velocity = 0.7, volume = 0 } = {}) {
  const voice = SURFACE_VOICES[surface];
  if (!voice) {
    throw new RangeError(`Unknown footstep surface: ${surface} (expected one of ${FOOTSTEP_SURFACES.join(', ')})`);
  }
  const random = seededRandom(seed);
  const jitter = spread => 1 + (random() * 2 - 1) * spread;
  const effort = clamp01(velocity);
  // A harder step is louder and brighter; a soft step stays dark.
  const levelDb = volume + (effort - 0.7) * 10;
  const brightness = 0.8 + effort * 0.45;

  const effects = voice.reverbWet > 0
    ? [{ type: 'reverb', decay: 1.1, wet: voice.reverbWet }]
    : [];

  return {
    effects,
    layers: [
      {
        id: 'sole',
        type: 'noise',
        noise: { type: voice.noiseType },
        envelope: {
          attack: voice.attack,
          decay: voice.decay * jitter(0.12),
          sustain: 0,
          release: 0.03
        },
        volume: voice.noiseVolume + levelDb + (random() * 2 - 1) * 1.2,
        effects: [{
          id: 'surface',
          type: 'filter',
          filterType: voice.filterType,
          frequency: Math.round(voice.frequency * brightness * jitter(0.1)),
          Q: voice.Q,
          rolloff: -24
        }]
      },
      {
        id: 'weight',
        type: 'membrane',
        pitchDecay: voice.pitchDecay * jitter(0.1),
        octaves: voice.octaves,
        envelope: {
          attack: 0.001,
          decay: voice.decay * 1.4 * jitter(0.1),
          sustain: 0,
          release: 0.04
        },
        volume: voice.thumpVolume + levelDb
      }
    ]
  };
}

/**
 * The footstep patch for a floor fact in any shape resolveFootstepSurface
 * accepts — the one-call path from a Photonic floor mesh to a step.
 * Returns null when the fact names no floor, so a consumer stepping on
 * a non-floor surface makes no sound instead of a wrong one.
 */
export function footstepPatchForFact(fact, options = {}) {
  const surface = resolveFootstepSurface(fact);
  return surface ? footstepPatch(surface, options) : null;
}
