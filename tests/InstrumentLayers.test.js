import { jest } from '@jest/globals';

/**
 * The synthesis-family layer tests run against a recording Tone double: the
 * point is the contract between a layer descriptor and the voices it builds
 * (frequencies, velocities, releases), not Web Audio itself. The double's
 * Frequency math is the real equal-temperament math so transposition and
 * partial ratios assert true values.
 */

const NOTE_OFFSETS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function noteToMidi(note) {
  if (typeof note === 'number') {
    return Math.round(69 + 12 * Math.log2(note / 440));
  }
  const match = /^([A-G])(#|b)?(-?\d)$/.exec(note);
  if (!match) {
    throw new Error(`mock Frequency cannot parse ${note}`);
  }
  let offset = NOTE_OFFSETS[match[1]];
  if (match[2] === '#') offset += 1;
  if (match[2] === 'b') offset -= 1;
  return offset + (parseInt(match[3], 10) + 1) * 12;
}

function midiToFrequency(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class MockFrequency {
  constructor(value) {
    this._midi = noteToMidi(value);
  }

  transpose(semitones) {
    this._midi += semitones;
    return this;
  }

  toFrequency() {
    return midiToFrequency(this._midi);
  }
}

class MockNode {
  constructor(kind, options = {}) {
    this.kind = kind;
    this.options = options;
    this.volume = { value: options.volume ?? 0 };
    this.frequency = { value: options.frequency ?? 0 };
    this.connectedTo = [];
    this.disposed = false;
    MockNode.instances.push(this);
  }

  connect(target) {
    this.connectedTo.push(target);
    return target;
  }

  disconnect() {}

  dispose() {
    this.disposed = true;
  }

  set(options) {
    this.setCalls = [...(this.setCalls ?? []), options];
    Object.assign(this.options, options);
  }

  start() {}

  static instances = [];
}

class MockSynth extends MockNode {
  constructor(options = {}) {
    super('Synth', options);
    this.attacks = [];
    this.releases = [];
    this.attackReleases = [];
  }

  triggerAttack(note, time, velocity) {
    this.attacks.push({ note, time, velocity });
  }

  triggerRelease(note, time) {
    this.releases.push({ note, time });
  }

  triggerAttackRelease(note, duration, time, velocity) {
    this.attackReleases.push({ note, duration, time, velocity });
  }
}

class MockPolySynth extends MockNode {
  constructor(voiceClass, options = {}) {
    super('PolySynth', options);
    this.voiceClass = voiceClass;
    this.attacks = [];
    this.releases = [];
    this.attackReleases = [];
    MockPolySynth.instances.push(this);
  }

  triggerAttack(note, time, velocity) {
    this.attacks.push({ note, time, velocity });
  }

  triggerRelease(note, time) {
    this.releases.push({ note, time });
  }

  triggerAttackRelease(note, duration, time, velocity) {
    this.attackReleases.push({ note, duration, time, velocity });
  }

  static instances = [];
}

const toneMock = {
  Volume: class extends MockNode {
    constructor(volume) {
      super('Volume', { volume });
    }
  },
  PolySynth: MockPolySynth,
  Synth: MockSynth,
  FMSynth: class extends MockSynth {
    constructor(options) {
      super(options);
      this.kind = 'FMSynth';
    }
  },
  Sampler: class extends MockSynth {
    constructor(options) {
      super(options);
      this.kind = 'Sampler';
    }
  },
  NoiseSynth: class extends MockSynth {},
  MetalSynth: class extends MockSynth {},
  MembraneSynth: class extends MockSynth {},
  FrequencyEnvelope: class extends MockNode {},
  Filter: class extends MockNode {
    constructor(options) {
      super('Filter', options);
      this.frequency = { value: options.frequency ?? 0 };
    }
  },
  Oscillator: class extends MockNode {
    constructor(options) {
      super('Oscillator', options);
      this.frequency = { value: options.frequency ?? 0 };
    }
  },
  AmplitudeEnvelope: class extends MockNode {
    constructor(options) {
      super('AmplitudeEnvelope', options);
      this.attacks = [];
      this.releases = [];
    }

    triggerAttack(time, velocity) {
      this.attacks.push({ time, velocity });
    }

    triggerRelease(time) {
      this.releases.push({ time });
    }
  },
  Envelope: class extends MockNode {
    constructor(options) {
      super('Envelope', options);
      this.attacks = [];
      this.releases = [];
    }

    triggerAttack(time) {
      this.attacks.push({ time });
    }

    triggerRelease(time) {
      this.releases.push({ time });
    }
  },
  Gain: class extends MockNode {
    constructor(gain) {
      super('Gain', { gain });
    }
  },
  Frequency: (value) => new MockFrequency(value),
  Time: (value) => ({
    toSeconds: () => (typeof value === 'number' ? value : 0.5)
  }),
  now: () => 0
};

jest.unstable_mockModule('tone', () => toneMock);

const { Instrument } = await import('../src/Instrument.js');

function resetMocks() {
  MockNode.instances = [];
  MockPolySynth.instances = [];
}

function nodesOf(kind) {
  return MockNode.instances.filter(node => node.kind === kind);
}

describe('Sonance Instrument synthesis layers', () => {
  beforeEach(resetMocks);

  test('additive layer attacks every partial at ratio x the note frequency', () => {
    const instrument = new Instrument({
      layers: [{
        type: 'additive',
        partials: [
          { ratio: 1, gain: 0 },
          { ratio: 2, gain: -9 },
          { ratio: 3.01, gain: -18, velocityCurve: 2 }
        ]
      }]
    });

    instrument.triggerAttack('A4', 1, 0.5);

    const partials = MockPolySynth.instances;
    expect(partials).toHaveLength(3);
    expect(partials[0].attacks).toEqual([{ note: 440, time: 1, velocity: 0.5 }]);
    expect(partials[1].attacks).toEqual([{ note: 880, time: 1, velocity: 0.5 }]);
    // velocityCurve 2 squares the velocity for the upper partial alone.
    expect(partials[2].attacks).toEqual([{ note: 440 * 3.01, time: 1, velocity: 0.25 }]);
    expect(partials[1].options.volume).toBe(-9);

    instrument.triggerRelease('A4', 2);
    expect(partials[0].releases).toEqual([{ note: 440, time: 2 }]);
    expect(partials[2].releases).toEqual([{ note: 440 * 3.01, time: 2 }]);
  });

  test('additive partial decay scales with pitch when decayPerOctave is declared', () => {
    const instrument = new Instrument({
      layers: [{
        type: 'additive',
        partials: [
          { ratio: 1, gain: 0, envelope: { attack: 0.003, decay: 4, sustain: 0, release: 0.12 }, decayPerOctave: 0.5, decayReference: 'C4' },
          { ratio: 2, gain: -6, envelope: { attack: 0.003, decay: 2, sustain: 0, release: 0.12 } }
        ]
      }]
    });

    const [scaled, plain] = MockPolySynth.instances;
    instrument.triggerAttack('C4', 1, 1);
    // At the reference pitch the declared decay is used unchanged.
    expect(scaled.setCalls).toEqual([{ envelope: { decay: 4 } }]);
    instrument.triggerAttack('C5', 2, 1);
    // One octave up at 0.5 per octave: the decay halves.
    expect(scaled.setCalls[1]).toEqual({ envelope: { decay: 2 } });
    instrument.triggerAttack('C3', 3, 1);
    // One octave down: it doubles — bass strings ring longer.
    expect(scaled.setCalls[2]).toEqual({ envelope: { decay: 8 } });
    // A partial that declares no scaling is never touched.
    expect(plain.setCalls ?? []).toEqual([]);
  });

  test('fm layer builds a PolySynth of FMSynth with the declared FM parameters', () => {
    const instrument = new Instrument({
      layers: [{
        type: 'fm',
        harmonicity: 14,
        modulationIndex: 22,
        modulation: 'sine',
        envelope: { attack: 0.001, decay: 0.4, sustain: 0, release: 0.6 }
      }]
    });

    const [poly] = MockPolySynth.instances;
    expect(poly.voiceClass).toBe(toneMock.FMSynth);
    expect(poly.options.harmonicity).toBe(14);
    expect(poly.options.modulationIndex).toBe(22);
    expect(poly.options.modulation).toEqual({ type: 'sine' });
    expect(poly.options.envelope.sustain).toBe(0);

    instrument.triggerAttack('C4', 0, 0.9);
    expect(poly.attacks).toHaveLength(1);
    instrument.triggerRelease('C4', 1);
    expect(poly.releases).toHaveLength(1);
  });

  test('subtractive layer builds one filtered voice per note and releases it', () => {
    const instrument = new Instrument({
      layers: [{
        type: 'subtractive',
        oscillator: 'sawtooth',
        filter: { frequency: 900, Q: 2 },
        filterEnvelope: { baseFrequency: 300, octaves: 2, attack: 0.002, decay: 0.2, sustain: 0.2, release: 0.3 },
        envelope: { attack: 0.004, decay: 0.2, sustain: 0.5, release: 0.4 }
      }]
    });

    instrument.triggerAttack('C3', 0, 0.8);

    const [oscillator] = nodesOf('Oscillator');
    expect(oscillator.options.type).toBe('sawtooth');
    expect(oscillator.options.frequency).toBeCloseTo(130.81, 1);

    const [filter] = nodesOf('Filter');
    // The filter envelope owns the cutoff: it rests at its base frequency.
    expect(filter.frequency.value).toBe(300);

    const [depth] = nodesOf('Gain');
    // base x (2^octaves - 1) of sweep depth.
    expect(depth.options.gain).toBe(300 * 3);

    const [amp] = nodesOf('AmplitudeEnvelope');
    expect(amp.attacks).toEqual([{ time: 0, velocity: 0.8 }]);

    instrument.triggerRelease('C3', 1);
    expect(amp.releases).toEqual([{ time: 1 }]);
  });

  test('velocityRange gates attacks but never releases', () => {
    const instrument = new Instrument({
      layers: [
        { type: 'synth', oscillator: 'sine', velocityRange: [0, 0.6] },
        { type: 'synth', oscillator: 'square', velocityRange: [0.6, 1] }
      ]
    });

    const [soft, hard] = MockPolySynth.instances;
    instrument.triggerAttack('C4', 0, 0.3);
    expect(soft.attacks).toHaveLength(1);
    expect(hard.attacks).toHaveLength(0);

    instrument.triggerAttack('D4', 0, 0.9);
    expect(soft.attacks).toHaveLength(1);
    expect(hard.attacks).toHaveLength(1);

    // Releases reach both layers regardless of the range.
    instrument.triggerRelease('C4', 1);
    expect(soft.releases).toHaveLength(1);
    expect(hard.releases).toHaveLength(1);
  });

  test('a transposed layer releases the pitch it actually attacked', () => {
    const instrument = new Instrument({
      layers: [{ type: 'synth', oscillator: 'sine', transpose: 12 }]
    });

    const [poly] = MockPolySynth.instances;
    instrument.triggerAttack('C4', 0, 1);
    expect(poly.attacks[0].note).toBeCloseTo(523.25, 1);

    instrument.triggerRelease('C4', 1);
    expect(poly.releases[0].note).toBeCloseTo(523.25, 1);
  });

  test('setOscillator and setEnvelope reach fm and subtractive layers', () => {
    const instrument = new Instrument({
      layers: [
        { type: 'fm' },
        { type: 'subtractive' }
      ]
    });

    instrument.setOscillator('square');
    instrument.setEnvelope({ attack: 0.5, decay: 0.1, sustain: 0.2, release: 0.3 });

    const [fm] = MockPolySynth.instances;
    expect(fm.setCalls).toContainEqual({ oscillator: { type: 'square' } });
    expect(fm.setCalls).toContainEqual({ envelope: { attack: 0.5, decay: 0.1, sustain: 0.2, release: 0.3 } });

    const bank = instrument.modulationTargets.layers.layer1.source;
    expect(bank._oscillatorType).toBe('square');
    expect(bank._envelope.attack).toBe(0.5);
  });
});
