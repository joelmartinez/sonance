/**
 * Sonance - Instrument
 * A triggerable Tone.js instrument that can be a single synth voice or a layered
 * composite patch. Each layer can shape its own source, effects, and variation.
 */
import * as Tone from 'tone';
import { buildEffectChain } from './EffectChain.js';
import { applyParamVariations, applyTriggerVariations } from './variation.js';

function normalizeEnvelope(envelope = {}, defaults) {
  return {
    attack: envelope.attack ?? defaults.attack,
    decay: envelope.decay ?? defaults.decay,
    sustain: envelope.sustain ?? defaults.sustain,
    release: envelope.release ?? defaults.release
  };
}

function registerNamedNodes(targets, descriptors = [], nodes = []) {
  descriptors.forEach((desc, index) => {
    const node = nodes[index];
    if (!node) {
      return;
    }

    if (desc.id) {
      targets[desc.id] = node;
    }

    if (desc.type && !targets[desc.type]) {
      targets[desc.type] = node;
    }
  });
}

function applyStaticTranspose(ToneLib, note, semitones = 0) {
  if (note == null || semitones === 0) {
    return note;
  }

  if (Array.isArray(note)) {
    return note.map(entry => applyStaticTranspose(ToneLib, entry, semitones));
  }

  return ToneLib.Frequency(note).transpose(semitones).toFrequency();
}

function createSynthLayer(layer, destination) {
  const output = new Tone.Volume(layer.volume ?? 0);
  output.connect(destination);

  const effects = buildEffectChain(layer.effects ?? [], output);
  const input = effects[0] ?? output;
  const envelope = normalizeEnvelope(layer.envelope, {
    attack: 0.02,
    decay: 0.1,
    sustain: 0.5,
    release: 0.8
  });

  const commonOptions = {
    oscillator: { type: layer.oscillator ?? 'triangle' },
    envelope,
    detune: layer.detune ?? 0
  };

  const polyphonic = layer.polyphonic !== false;
  const source = polyphonic
    ? new Tone.PolySynth(Tone.Synth, {
      ...commonOptions,
      maxPolyphony: layer.maxPolyphony ?? 8
    })
    : new Tone.Synth(commonOptions);

  source.connect(input);

  let pitchEnvelope = null;
  if (!polyphonic && layer.pitchEnvelope) {
    pitchEnvelope = new Tone.FrequencyEnvelope({
      attack: layer.pitchEnvelope.attack ?? 0.001,
      decay: layer.pitchEnvelope.decay ?? 0.04,
      sustain: layer.pitchEnvelope.sustain ?? 0,
      release: layer.pitchEnvelope.release ?? 0.01,
      baseFrequency: layer.pitchEnvelope.baseFrequency ?? 180,
      octaves: layer.pitchEnvelope.octaves ?? 1
    });
    pitchEnvelope.connect(source.oscillator.frequency);
  }

  const targets = {
    source,
    gain: output,
    effects
  };

  registerNamedNodes(targets, layer.effects, effects);

  if (pitchEnvelope) {
    targets.pitchEnvelope = pitchEnvelope;
    if (layer.pitchEnvelope.id) {
      targets[layer.pitchEnvelope.id] = pitchEnvelope;
    }
  }

  return {
    type: 'synth',
    source,
    output,
    effects,
    pitchEnvelope,
    targets,
    layer
  };
}

function createNoiseLayer(layer, destination) {
  const output = new Tone.Volume(layer.volume ?? 0);
  output.connect(destination);

  const effects = buildEffectChain(layer.effects ?? [], output);
  const input = effects[0] ?? output;
  const source = new Tone.NoiseSynth({
    noise: layer.noise ?? { type: 'white' },
    envelope: normalizeEnvelope(layer.envelope, {
      attack: 0.001,
      decay: 0.1,
      sustain: 0,
      release: 0.02
    })
  });

  source.connect(input);

  const targets = {
    source,
    gain: output,
    effects
  };

  registerNamedNodes(targets, layer.effects, effects);

  return {
    type: 'noise',
    source,
    output,
    effects,
    targets,
    layer
  };
}

function createMetalLayer(layer, destination) {
  const output = new Tone.Volume(layer.volume ?? 0);
  output.connect(destination);

  const effects = buildEffectChain(layer.effects ?? [], output);
  const input = effects[0] ?? output;
  const source = new Tone.MetalSynth({
    frequency: layer.frequency ?? 250,
    harmonicity: layer.harmonicity ?? 5.1,
    modulationIndex: layer.modulationIndex ?? 32,
    resonance: layer.resonance ?? 5000,
    octaves: layer.octaves ?? 1.5,
    envelope: {
      attack: layer.envelope?.attack ?? 0.001,
      decay: layer.envelope?.decay ?? 0.08,
      release: layer.envelope?.release ?? 0.02
    }
  });

  source.connect(input);

  const targets = {
    source,
    gain: output,
    effects
  };

  registerNamedNodes(targets, layer.effects, effects);

  return {
    type: 'metal',
    source,
    output,
    effects,
    targets,
    layer
  };
}

function createMembraneLayer(layer, destination) {
  const output = new Tone.Volume(layer.volume ?? 0);
  output.connect(destination);

  const effects = buildEffectChain(layer.effects ?? [], output);
  const input = effects[0] ?? output;
  const source = new Tone.MembraneSynth({
    pitchDecay: layer.pitchDecay ?? 0.05,
    octaves: layer.octaves ?? 4,
    envelope: normalizeEnvelope(layer.envelope, {
      attack: 0.001,
      decay: 0.4,
      sustain: 0,
      release: 0.05
    })
  });

  source.connect(input);

  const targets = {
    source,
    gain: output,
    effects
  };

  registerNamedNodes(targets, layer.effects, effects);

  return {
    type: 'membrane',
    source,
    output,
    effects,
    targets,
    layer
  };
}

function createSamplerLayer(layer, destination) {
  const output = new Tone.Volume(layer.volume ?? 0);
  output.connect(destination);

  const effects = buildEffectChain(layer.effects ?? [], output);
  const input = effects[0] ?? output;
  const source = new Tone.Sampler({
    urls: layer.urls ?? {},
    baseUrl: layer.baseUrl ?? '',
    attack: layer.attack,
    release: layer.release,
    curve: layer.curve
  });

  source.connect(input);

  const targets = {
    source,
    gain: output,
    effects
  };

  registerNamedNodes(targets, layer.effects, effects);

  return {
    type: 'sampler',
    source,
    output,
    effects,
    targets,
    layer
  };
}

/**
 * Additive voice bank: one sine (by default) synth per declared partial.
 * A partial is `{ ratio, gain, envelope?, detune?, velocityCurve?, oscillator?,
 * decayPerOctave?, decayReference? }`: `ratio` multiplies the played note's
 * frequency, `gain` is the partial's level in dB, and `velocityCurve`
 * exponentiates the note velocity for that partial alone, so upper partials
 * can speak only on hard hits (the shape of a struck string) while the
 * fundamental answers every touch. Partials without their own envelope share
 * the layer envelope.
 *
 * `decayPerOctave` (partial or layer; 1 = off) scales the envelope decay with
 * the played pitch: the effective decay is the declared decay multiplied by
 * `decayPerOctave` raised to the octaves between the note and
 * `decayReference` (a note name or frequency, default C4). Real strings ring
 * far longer in the bass than in the treble, and a fixed per-partial decay
 * cannot say that; with 0.55, a note two octaves below the reference rings
 * about 3.3x longer and two octaves above about 0.3x as long. The scaled
 * decay is set on the partial's synth immediately before each attack —
 * already-sounding voices keep the decay they were struck with.
 */
class AdditiveVoiceBank {
  constructor(layer, input) {
    this._layer = layer;
    this._partials = (layer.partials ?? [{ ratio: 1 }]).map(partial => {
      const envelope = normalizeEnvelope(partial.envelope ?? layer.envelope, {
        attack: 0.01,
        decay: 0.3,
        sustain: 0.6,
        release: 1.0
      });
      const synth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: partial.oscillator ?? 'sine' },
        envelope,
        detune: partial.detune ?? layer.detune ?? 0,
        volume: partial.gain ?? 0,
        maxPolyphony: layer.maxPolyphony ?? 24
      });
      synth.connect(input);
      return {
        ratio: partial.ratio ?? 1,
        velocityCurve: partial.velocityCurve ?? 1,
        hasOwnEnvelope: partial.envelope != null,
        baseDecay: envelope.decay,
        decayPerOctave: partial.decayPerOctave ?? layer.decayPerOctave ?? 1,
        decayReferenceFreq: Tone.Frequency(
          partial.decayReference ?? layer.decayReference ?? 'C4'
        ).toFrequency(),
        synth
      };
    });
  }

  _partialFrequency(note, ratio) {
    return Tone.Frequency(note).toFrequency() * ratio;
  }

  _partialVelocity(velocity, curve) {
    return Math.min(1, Math.max(0.0001, Math.pow(velocity ?? 1, curve)));
  }

  /** Set the pitch-scaled decay on partials that declare it, before an attack. */
  _applyDecayScaling(partial, note) {
    if (partial.decayPerOctave === 1) return;
    const freq = Tone.Frequency(note).toFrequency();
    const octaves = Math.log2(freq / partial.decayReferenceFreq);
    const decay = Math.min(60, Math.max(0.01,
      partial.baseDecay * Math.pow(partial.decayPerOctave, octaves)));
    partial.synth.set({ envelope: { decay } });
  }

  triggerAttack(note, time, velocity = 1) {
    this._partials.forEach(partial => {
      this._applyDecayScaling(partial, note);
      partial.synth.triggerAttack(
        this._partialFrequency(note, partial.ratio),
        time,
        this._partialVelocity(velocity, partial.velocityCurve)
      );
    });
  }

  triggerRelease(note, time) {
    this._partials.forEach(partial => {
      partial.synth.triggerRelease(this._partialFrequency(note, partial.ratio), time);
    });
  }

  triggerAttackRelease(note, duration = '8n', time, velocity = 1) {
    this._partials.forEach(partial => {
      this._applyDecayScaling(partial, note);
      partial.synth.triggerAttackRelease(
        this._partialFrequency(note, partial.ratio),
        duration,
        time,
        this._partialVelocity(velocity, partial.velocityCurve)
      );
    });
  }

  set(options = {}) {
    if (options.envelope) {
      this._partials.forEach(partial => {
        if (!partial.hasOwnEnvelope) {
          partial.synth.set({ envelope: options.envelope });
        }
      });
    }
  }

  dispose() {
    this._partials.forEach(partial => partial.synth.dispose());
  }
}

function createAdditiveLayer(layer, destination) {
  const output = new Tone.Volume(layer.volume ?? 0);
  output.connect(destination);

  const effects = buildEffectChain(layer.effects ?? [], output);
  const input = effects[0] ?? output;
  const source = new AdditiveVoiceBank(layer, input);

  const targets = {
    source,
    gain: output,
    effects
  };

  registerNamedNodes(targets, layer.effects, effects);

  return {
    type: 'additive',
    source,
    output,
    effects,
    targets,
    layer
  };
}

/**
 * FM layer: a Tone.FMSynth voice (polyphonic by default). The descriptor is
 * the FMSynth's own vocabulary — `harmonicity` (modulator:carrier frequency
 * ratio), `modulationIndex` (brightness depth), carrier `oscillator`,
 * `modulation` (modulator oscillator type, string or `{ type }`), and the
 * amplitude `envelope` plus `modulationEnvelope` pair.
 */
function createFmLayer(layer, destination) {
  const output = new Tone.Volume(layer.volume ?? 0);
  output.connect(destination);

  const effects = buildEffectChain(layer.effects ?? [], output);
  const input = effects[0] ?? output;
  const options = {
    harmonicity: layer.harmonicity ?? 3.01,
    modulationIndex: layer.modulationIndex ?? 14,
    oscillator: { type: layer.oscillator ?? 'sine' },
    envelope: normalizeEnvelope(layer.envelope, {
      attack: 0.01,
      decay: 0.2,
      sustain: 0.4,
      release: 1.2
    }),
    modulation: {
      type: (typeof layer.modulation === 'string' ? layer.modulation : layer.modulation?.type) ?? 'square'
    },
    modulationEnvelope: normalizeEnvelope(layer.modulationEnvelope, {
      attack: 0.002,
      decay: 0.2,
      sustain: 0.3,
      release: 1.0
    }),
    detune: layer.detune ?? 0
  };

  const polyphonic = layer.polyphonic !== false;
  const source = polyphonic
    ? new Tone.PolySynth(Tone.FMSynth, {
      ...options,
      maxPolyphony: layer.maxPolyphony ?? 16
    })
    : new Tone.FMSynth(options);

  source.connect(input);

  const targets = {
    source,
    gain: output,
    effects
  };

  registerNamedNodes(targets, layer.effects, effects);

  return {
    type: 'fm',
    source,
    output,
    effects,
    targets,
    layer
  };
}

/**
 * Subtractive voice bank: one oscillator per voice through a resonant filter
 * whose cutoff can be swept by its own envelope, then an amplitude envelope.
 * The descriptor declares `oscillator`, `filter` (`{ type, frequency, rolloff,
 * Q }`), an optional `filterEnvelope` (an ADSR plus `baseFrequency` and
 * `octaves`, the MonoSynth convention: the cutoff sweeps from the base up by
 * that many octaves), and the amplitude `envelope`. Voices are keyed by
 * frequency, retrigger cleanly, and the oldest voice is retired first when
 * `maxPolyphony` is reached.
 */
class SubtractiveVoiceBank {
  constructor(layer, input) {
    this._layer = layer;
    this._input = input;
    this._voices = new Map();
    this._maxPolyphony = layer.maxPolyphony ?? 16;
    this._oscillatorType = layer.oscillator ?? 'sawtooth';
    this._envelope = normalizeEnvelope(layer.envelope, {
      attack: 0.005,
      decay: 0.25,
      sustain: 0.6,
      release: 0.45
    });
  }

  _key(note) {
    return Tone.Frequency(note).toFrequency().toFixed(3);
  }

  _disposeVoice(voice) {
    [voice.oscillator, voice.filter, voice.ampEnvelope, voice.filterEnvelope, voice.filterDepth]
      .forEach(node => {
        if (node) {
          try {
            node.dispose();
          } catch {
            // Already disposed; retiring a voice must never throw.
          }
        }
      });
  }

  _retire(key, voice, delaySeconds) {
    if (this._voices.get(key) === voice) {
      this._voices.delete(key);
    }

    if (delaySeconds <= 0) {
      this._disposeVoice(voice);
      return;
    }

    const timer = setTimeout(() => this._disposeVoice(voice), delaySeconds * 1000);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  }

  triggerAttack(note, time, velocity = 1) {
    const t = time ?? Tone.now();
    const key = this._key(note);
    const existing = this._voices.get(key);
    if (existing) {
      existing.ampEnvelope.triggerRelease(t);
      this._retire(key, existing, 0.08);
    }

    if (this._voices.size >= this._maxPolyphony) {
      const oldestKey = this._voices.keys().next().value;
      const oldest = this._voices.get(oldestKey);
      oldest.ampEnvelope.triggerRelease(t);
      this._retire(oldestKey, oldest, 0.08);
    }

    const filterSpec = this._layer.filter ?? {};
    const baseFrequency = filterSpec.frequency ?? 1200;
    const filter = new Tone.Filter({
      type: filterSpec.type ?? 'lowpass',
      frequency: baseFrequency,
      rolloff: filterSpec.rolloff ?? -24,
      Q: filterSpec.Q ?? 1
    });
    const ampEnvelope = new Tone.AmplitudeEnvelope(this._envelope);
    const oscillator = new Tone.Oscillator({
      type: this._oscillatorType,
      frequency: Tone.Frequency(note).toFrequency(),
      detune: this._layer.detune ?? 0
    });

    oscillator.connect(filter);
    filter.connect(ampEnvelope);
    ampEnvelope.connect(this._input);

    let filterEnvelope = null;
    let filterDepth = null;
    const feSpec = this._layer.filterEnvelope;
    if (feSpec) {
      const feBase = feSpec.baseFrequency ?? baseFrequency;
      const octaves = feSpec.octaves ?? 3;
      filter.frequency.value = feBase;
      filterEnvelope = new Tone.Envelope(normalizeEnvelope(feSpec, {
        attack: 0.003,
        decay: 0.3,
        sustain: 0.25,
        release: 0.4
      }));
      filterDepth = new Tone.Gain(feBase * (Math.pow(2, octaves) - 1));
      filterEnvelope.connect(filterDepth);
      filterDepth.connect(filter.frequency);
      filterEnvelope.triggerAttack(t);
    }

    oscillator.start(t);
    ampEnvelope.triggerAttack(t, velocity);
    this._voices.set(key, { oscillator, filter, ampEnvelope, filterEnvelope, filterDepth });
  }

  triggerRelease(note, time) {
    const t = time ?? Tone.now();
    const key = this._key(note);
    const voice = this._voices.get(key);
    if (!voice) {
      return;
    }

    voice.ampEnvelope.triggerRelease(t);
    if (voice.filterEnvelope) {
      voice.filterEnvelope.triggerRelease(t);
    }

    const tail = Math.max(this._envelope.release, this._layer.filterEnvelope?.release ?? 0) + 0.3;
    this._retire(key, voice, Math.max(0, t - Tone.now()) + tail);
  }

  triggerAttackRelease(note, duration = '8n', time, velocity = 1) {
    const t = time ?? Tone.now();
    this.triggerAttack(note, t, velocity);
    this.triggerRelease(note, t + Tone.Time(duration).toSeconds());
  }

  set(options = {}) {
    if (options.oscillator?.type) {
      this._oscillatorType = options.oscillator.type;
    }

    if (options.envelope) {
      this._envelope = { ...this._envelope, ...options.envelope };
    }
  }

  dispose() {
    this._voices.forEach(voice => this._disposeVoice(voice));
    this._voices.clear();
  }
}

function createSubtractiveLayer(layer, destination) {
  const output = new Tone.Volume(layer.volume ?? 0);
  output.connect(destination);

  const effects = buildEffectChain(layer.effects ?? [], output);
  const input = effects[0] ?? output;
  const source = new SubtractiveVoiceBank(layer, input);

  const targets = {
    source,
    gain: output,
    effects
  };

  registerNamedNodes(targets, layer.effects, effects);

  return {
    type: 'subtractive',
    source,
    output,
    effects,
    targets,
    layer
  };
}

function createLayer(layer, destination) {
  switch (layer.type ?? 'synth') {
    case 'noise':
      return createNoiseLayer(layer, destination);
    case 'metal':
      return createMetalLayer(layer, destination);
    case 'membrane':
      return createMembraneLayer(layer, destination);
    case 'sampler':
      return createSamplerLayer(layer, destination);
    case 'additive':
      return createAdditiveLayer(layer, destination);
    case 'fm':
      return createFmLayer(layer, destination);
    case 'subtractive':
      return createSubtractiveLayer(layer, destination);
    case 'synth':
    default:
      return createSynthLayer(layer, destination);
  }
}

function resolveLayerConfig(options = {}) {
  if (Array.isArray(options.layers) && options.layers.length > 0) {
    return options.layers;
  }

  return [{
    type: 'synth',
    oscillator: options.oscillator ?? 'triangle',
    envelope: options.envelope ?? {},
    maxPolyphony: options.maxPolyphony ?? 8,
    polyphonic: true,
    effects: options.layerEffects ?? []
  }];
}

function resolveTrigger(layer, ToneLib, note, duration, velocity, variations) {
  const layeredNote = applyStaticTranspose(
    ToneLib,
    layer.note ?? note,
    layer.transpose ?? 0
  );

  return applyTriggerVariations(ToneLib, {
    note: layeredNote,
    duration: layer.duration ?? duration,
    velocity: (velocity ?? 1) * (layer.velocity ?? 1)
  }, variations);
}

function maybeTriggerPitchEnvelope(layerState, duration, time) {
  if (layerState.pitchEnvelope) {
    layerState.pitchEnvelope.triggerAttackRelease(duration ?? '16n', time);
  }
}

/**
 * A layer may declare `velocityRange: [min, max]` (velocities are 0..1, after
 * the layer's own velocity scaling). Attacks outside the range skip the layer,
 * which is what makes velocity-split designs — layered samples, a hammer
 * layer that only speaks on hard hits — expressible in one instrument.
 * Releases are never gated: a note that sounded must always be releasable.
 */
function velocityInRange(layer, velocity) {
  const range = layer.velocityRange;
  if (!Array.isArray(range) || range.length < 2) {
    return true;
  }

  return velocity >= range[0] && velocity <= range[1];
}

function triggerLayerAttackRelease(layerState, ToneLib, note, duration, time, velocity, variations) {
  const trigger = resolveTrigger(layerState.layer, ToneLib, note, duration, velocity, variations);
  if (!velocityInRange(layerState.layer, trigger.velocity)) {
    return;
  }

  applyParamVariations(layerState.targets, variations);

  switch (layerState.type) {
    case 'noise':
      layerState.source.triggerAttackRelease(trigger.duration ?? '16n', time, trigger.velocity);
      break;
    case 'metal':
      layerState.source.triggerAttack(time, trigger.velocity);
      break;
    default:
      if (trigger.note == null) {
        return;
      }
      maybeTriggerPitchEnvelope(layerState, trigger.duration, time);
      layerState.source.triggerAttackRelease(trigger.note, trigger.duration ?? '8n', time, trigger.velocity);
      break;
  }
}

function triggerLayerAttack(layerState, ToneLib, note, time, velocity, variations) {
  const trigger = resolveTrigger(layerState.layer, ToneLib, note, undefined, velocity, variations);
  if (!velocityInRange(layerState.layer, trigger.velocity)) {
    return;
  }

  applyParamVariations(layerState.targets, variations);

  switch (layerState.type) {
    case 'noise':
      if (typeof layerState.source.triggerAttack === 'function') {
        layerState.source.triggerAttack(time, trigger.velocity);
      }
      break;
    case 'metal':
      layerState.source.triggerAttack(time, trigger.velocity);
      break;
    default:
      if (trigger.note == null) {
        return;
      }
      maybeTriggerPitchEnvelope(layerState, undefined, time);
      layerState.source.triggerAttack(trigger.note, time, trigger.velocity);
      break;
  }
}

function triggerLayerRelease(layerState, ToneLib, note, time) {
  switch (layerState.type) {
    case 'noise':
      if (typeof layerState.source.triggerRelease === 'function') {
        layerState.source.triggerRelease(time);
      }
      break;
    case 'metal':
      break;
    default: {
      // Release the note the layer actually attacked: a transposed or
      // fixed-note layer sounds a different pitch than the one requested,
      // and releasing the requested pitch would leave that voice ringing.
      const releasedNote = applyStaticTranspose(
        ToneLib,
        layerState.layer.note ?? note,
        layerState.layer.transpose ?? 0
      );
      if (releasedNote != null) {
        layerState.source.triggerRelease(releasedNote, time);
      } else {
        layerState.source.triggerRelease(time);
      }
      break;
    }
  }
}

export class Instrument {
  /**
   * @param {Object} options
   * @param {string} [options.oscillator='triangle'] - Backward-compatible shorthand for a single synth layer
   * @param {Object} [options.envelope] - Backward-compatible shorthand for a single synth layer
   * @param {number} [options.maxPolyphony=8] - Backward-compatible shorthand for a single synth layer
   * @param {Object[]} [options.layers] - Composite layer descriptors. A layer's
   * `type` picks its synthesis family: 'synth' (the default oscillator voice),
   * 'additive' (stacked partials, each `{ ratio, gain, envelope?, detune?,
   * velocityCurve?, decayPerOctave?, decayReference? }` under `partials`), 'subtractive' (an oscillator through
   * an enveloped resonant filter: `oscillator`, `filter`, `filterEnvelope`,
   * `envelope`), 'fm' (a frequency-modulation voice: `harmonicity`,
   * `modulationIndex`, `modulation`, `modulationEnvelope`), 'sampler'
   * (`urls`, `baseUrl`), 'noise', 'metal', and 'membrane'. Any layer may also
   * declare `velocityRange: [min, max]` so it only answers notes struck inside
   * that velocity window, `transpose` (semitones), `velocity` (a level scale),
   * `volume` (dB), and its own `effects`.
   * @param {Object[]} [options.effects] - Instrument-level effects applied after layers are mixed
   * @param {Object} [options.variation] - Trigger variation shared by all layers
   */
  constructor(options = {}) {
    this._variation = options.variation ?? null;
    this._output = new Tone.Volume(options.volume ?? 0);
    this._effects = buildEffectChain(options.effects ?? [], this._output);
    this._mixInput = this._effects[0] ?? this._output;
    this._layers = resolveLayerConfig(options).map(layer => createLayer(layer, this._mixInput));
    this._modulationTargets = {
      output: this._output,
      mix: this._mixInput,
      effects: this._effects,
      layers: {},
      nodes: {
        output: this._output,
        mix: this._mixInput,
        volume: this._output.volume
      }
    };

    registerNamedNodes(this._modulationTargets.nodes, options.effects, this._effects);

    this._layers.forEach((layer, index) => {
      const layerKey = layer.layer.id ?? `layer${index}`;
      this._modulationTargets.layers[layerKey] = layer.targets;
      this._modulationTargets.nodes[layerKey] = layer.targets;

      Object.entries(layer.targets).forEach(([name, node]) => {
        if (!(name in this._modulationTargets.nodes)) {
          this._modulationTargets.nodes[name] = node;
        }
      });
    });
  }

  connect(destination) {
    this._output.disconnect();
    this._output.connect(destination);
    return this;
  }

  disconnect() {
    this._output.disconnect();
    return this;
  }

  setOscillator(type) {
    this._layers.forEach(layer => {
      if (layer.type === 'synth' || layer.type === 'fm' || layer.type === 'subtractive') {
        layer.source.set({ oscillator: { type } });
      }
    });
    return this;
  }

  setEnvelope(envelope) {
    this._layers.forEach(layer => {
      if (layer.type === 'synth' || layer.type === 'fm'
        || layer.type === 'subtractive' || layer.type === 'additive') {
        layer.source.set({ envelope });
      }
    });
    return this;
  }

  triggerAttackRelease(notes, duration = '8n', time = undefined, velocity = 1) {
    const variations = this._variation ? [this._variation] : [];
    this._layers.forEach(layer => {
      const layerVariations = [...variations, layer.layer.variation].filter(Boolean);
      triggerLayerAttackRelease(layer, Tone, notes, duration, time, velocity, layerVariations);
    });
    return this;
  }

  triggerAttack(notes, time = undefined, velocity = 1) {
    const variations = this._variation ? [this._variation] : [];
    this._layers.forEach(layer => {
      const layerVariations = [...variations, layer.layer.variation].filter(Boolean);
      triggerLayerAttack(layer, Tone, notes, time, velocity, layerVariations);
    });
    return this;
  }

  triggerRelease(notes, time = undefined) {
    this._layers.forEach(layer => {
      triggerLayerRelease(layer, Tone, notes, time);
    });
    return this;
  }

  dispose() {
    this._layers.forEach(layer => {
      if (layer.pitchEnvelope) {
        layer.pitchEnvelope.dispose();
      }
      layer.source.dispose();
      layer.effects.forEach(effect => effect.dispose());
      layer.output.dispose();
    });
    this._effects.forEach(effect => effect.dispose());
    this._output.dispose();
  }

  /** Underlying Tone node for advanced usage. */
  get toneNode() {
    if (this._layers.length === 1 && this._effects.length === 0) {
      return this._layers[0].source;
    }

    return this._output;
  }

  get outputNode() {
    return this._output;
  }

  get modulationTargets() {
    return this._modulationTargets;
  }
}
