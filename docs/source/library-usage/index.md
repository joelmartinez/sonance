---
template: Default
title: Using the Library — Sonance
subtitle: Complete guide to the Sonance engine, sounds, soundtracks, scenes, and the modulation injection contract.
---

# Using the Library

Everything in the package is imported from its single entry point. The default export carries the whole surface — `createEngine` plus the classes and helpers as properties — and named imports cover the same names for consumers who prefer them:

```js
import Sonance from '@codecube/sonance';
// or
import { SonanceEngine, SonanceSceneManager, loadSoundtrack } from '@codecube/sonance';
```

Hand-written type declarations in `src/index.d.ts` cover the same public surface for TypeScript consumers, including the option, note-event, effect, soundtrack-definition, and scene-definition shapes.

## The engine

One `SonanceEngine` owns a page's sounds and soundtracks. `Sonance.createEngine(options)` constructs one, and `await engine.start()` starts the audio context — a call that must come from a user gesture such as a click, because browsers refuse to start audio on their own. Starting is safe to call more than once. The engine's sound methods are `createSound(id, options)`, `getSound(id)`, `triggerSound(id, note, duration)`, and `removeSound(id)`; its soundtrack methods are `createSoundtrack(name, options)`, `getSoundtrack(name)`, and `removeSoundtrack(name)`; and `dispose()` tears the whole engine down.

## Sounds and soundtracks in code

A sound's options pick its note, duration, and oscillator, and a trigger can override the note for that one hit:

```js
const engine = Sonance.createEngine();
await engine.start();

const blip = engine.createSound('blip', { note: 'G5', duration: '32n', oscillator: 'square' });
blip.trigger();
engine.triggerSound('blip', 'A5');
```

A soundtrack groups channels that share its tempo. Each channel gets an instrument, an optional effects chain, and sequences to play; sequences are written as text and parsed by `MidiUtils`, as the [concepts page](../concepts/) explorer shows live:

```js
const track = engine.createSoundtrack('main', { bpm: 130 });
const bass = track.addChannel('bass', { instrument: { oscillator: 'sawtooth' } });
bass.playSequence(
  Sonance.MidiUtils.parseNoteSequence('C2:4n C2:4n G2:4n F2:4n'),
  { loop: true }
);
await track.play();
```

A whole soundtrack can also come from data: `loadSoundtrack(engine, definition)` builds the soundtrack a plain object describes — the shape a soundtrack JSON file holds — and returns it ready to play.

## Instrument layers

An `Instrument` is a stack of layers, and each layer's `type` names its synthesis family. A sound is designed by declaring the family and its parameters; the instrument builds the voices. The families are:

- `synth` — the plain oscillator voice (the default when no layers are declared): `oscillator`, `envelope`, `detune`, `maxPolyphony`, and an optional monophonic `pitchEnvelope`.
- `additive` — stacked partials, one sine voice per entry in `partials`. Each partial declares a `ratio` (a multiple of the played note's frequency), a `gain` in dB, and optionally its own `envelope`, `detune`, and `velocityCurve` — the curve exponentiates the note's velocity for that partial alone, so the upper partials can speak only on hard hits while the fundamental answers every touch. A partial (or the layer) may also declare `decayPerOctave` with a `decayReference` note: the envelope decay for each attack is scaled by that factor per octave away from the reference, so bass notes ring longer than treble ones, the way real strings behave. Organs, glass, and choir-like sounds live here, and so does the decay shape of a struck string.
- `subtractive` — one oscillator per voice through a resonant filter: `oscillator`, a `filter` (`type`, `frequency`, `rolloff`, `Q`), an amplitude `envelope`, and an optional `filterEnvelope` — an ADSR plus a `baseFrequency` and `octaves`, the MonoSynth convention, sweeping the cutoff from its base up by that many octaves on every note. Analog keys, basses, and pads live here.
- `fm` — a frequency-modulation voice in the Yamaha tradition: `harmonicity` (the modulator-to-carrier frequency ratio), `modulationIndex` (brightness depth), the carrier `oscillator`, the `modulation` oscillator type, and the `envelope` / `modulationEnvelope` pair. Electric pianos, bells, and metallic basses live here.
- `sampler` — recorded audio mapped across the keyboard: `urls` (note name to file), `baseUrl`, `attack`, `release`, `curve`.
- `noise`, `metal`, and `membrane` — the percussion voices: a filtered noise burst, a metallic FM cluster, and a membrane drum.

Every layer also accepts `volume` (dB), its own `effects`, `transpose` (semitones), `velocity` (a level scale), and `velocityRange: [min, max]` — the layer only answers attacks whose velocity falls inside the window, which is how velocity-split designs (layered samples, a hammer layer that speaks only on hard hits) are expressed in one instrument. Releases are never gated: a note that sounded always releases.

```js
const keys = new Instrument({
  layers: [
    {
      type: 'fm',
      harmonicity: 14,
      modulationIndex: 22,
      envelope: { attack: 0.001, decay: 0.4, sustain: 0, release: 0.6 },
      modulationEnvelope: { attack: 0.001, decay: 0.2, sustain: 0, release: 0.4 }
    },
    // A felt body under the FM tine, answering only soft playing.
    {
      type: 'additive',
      velocityRange: [0, 0.5],
      partials: [
        { ratio: 1, gain: -6 },
        { ratio: 2, gain: -16, velocityCurve: 1.5 }
      ],
      envelope: { attack: 0.004, decay: 0.5, sustain: 0.1, release: 0.8 }
    }
  ],
  effects: [{ type: 'chorus', wet: 0.25 }]
});
```

## Scenes

`SonanceSceneManager` is a static helper, so scene work needs no instance: `listPresets()` returns the four built-in preset names, `getPreset(name)` returns one preset's definition, `applyScene(engine, definition)` builds a scene's sounds and soundtracks on an engine, and `validateScene(definition)` checks a definition first. The save, load, list, and delete methods store a reader's own scenes in the browser's local storage under the `sonance-scene:` prefix and no-op safely where local storage is unavailable, and the download and upload helpers move scene definitions as files. The core operations — listing presets, getting a preset, applying a scene, and validating — work anywhere, including outside a browser.

## Modulation, live

Sonance ships no built-in modulation system. Modulation arrives only by injection: pass a system as `options.modulation` when the engine is created, and the engine calls five methods on it — `createModulator(id, options)`, `getModulator(id)`, `bind(options)`, `update(deltaTime, context)`, and `dispose()`. With no system injected, the engine works fully for sounds and soundtracks, its `modulation` getter returns `null`, and the modulation methods throw a clear error naming the missing piece. The intended system is `@codecube/modulator`, declared as an optional peer dependency; the [install page](../install/) gives the GitHub route for getting it today.

The demo below runs both real libraries on this page: a real `ModulationSystem` is injected into a real Sonance engine, a sine modulator is created through the engine, and a binding through the engine writes its value into a plain target, stepped by `engine.updateModulation` — the exact contract this section documents.

```js
import Sonance from '@codecube/sonance';
import { ModulationSystem } from '@codecube/modulator';

const engine = Sonance.createEngine({ modulation: new ModulationSystem() });
engine.createModulator('pulse', { type: 'sine', frequency: 1 });

const light = { intensity: 0 };
engine.bindModulator({ modulator: 'pulse', target: light, path: 'intensity', min: 200, max: 800 });
engine.updateModulation(0.25); // light.intensity is 800, the sine's peak
```

<div id="sonance-modulation-demo" class="live-example">
    <p>Live: <code>light.intensity</code> is <strong id="sonance-modulation-value">—</strong> (range 200–800, swept by the injected system's sine modulator through the engine).</p>
    <div style="background: rgba(255,255,255,0.08); height: 12px; max-width: 800px;"><div id="sonance-modulation-bar" style="background: #d4c389; height: 12px; width: 0%;"></div></div>
    <p id="sonance-modulation-plain">Loading the live example…</p>
</div>

<script type="module" src="../assets/demos/modulation-demo.js"></script>

## What is not supported

The boundary of the standalone library is plain: built-in modulation (there is none — injection only), the old `window.Sonance` script-tag consumption model and the host site's generated bundle as a way to consume this package, the host site's original 3D forms of the two examples (the rebuilt standalone versions under this repo's `examples/` are the supported ones), and the scene manager's download and upload helpers outside a browser, which are DOM helpers by nature and degrade safely rather than being supported in Node.
