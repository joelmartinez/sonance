import {
  FOOTSTEP_SURFACES,
  resolveFootstepSurface,
  footstepPatch,
  footstepPatchForFact
} from '../src/footsteps.js';

const sole = patch => patch.layers.find(l => l.id === 'sole');
const weight = patch => patch.layers.find(l => l.id === 'weight');
const surfaceFilter = patch => sole(patch).effects.find(e => e.id === 'surface');

describe('resolveFootstepSurface', () => {
  test('accepts the name, the maps record, and the mesh userData shape', () => {
    expect(resolveFootstepSurface('carpet')).toBe('carpet');
    expect(resolveFootstepSurface({ floor: 'hardwood', surface: 'hardwood' })).toBe('hardwood');
    expect(resolveFootstepSurface({ surface: 'tile' })).toBe('tile');
    expect(resolveFootstepSurface({ photonicSurface: { surface: 'carpet', floor: 'carpet' } })).toBe('carpet');
    expect(resolveFootstepSurface({ userData: { photonicSurface: { surface: 'tile', floor: 'tile' } } })).toBe('tile');
  });
  test('a non-floor fact resolves to null, never a guessed floor', () => {
    expect(resolveFootstepSurface({ surface: 'painted-wall', floor: null })).toBeNull();
    expect(resolveFootstepSurface({ userData: { photonicSurface: { surface: 'door', floor: null } } })).toBeNull();
    expect(resolveFootstepSurface(null)).toBeNull();
    expect(resolveFootstepSurface(undefined)).toBeNull();
    expect(resolveFootstepSurface('concrete')).toBeNull();
  });
});

describe('footstepPatch', () => {
  test('every surface is a noise sole over a membrane weight', () => {
    for (const surface of FOOTSTEP_SURFACES) {
      const patch = footstepPatch(surface);
      expect(sole(patch).type).toBe('noise');
      expect(weight(patch).type).toBe('membrane');
      expect(surfaceFilter(patch).type).toBe('filter');
    }
  });
  test('carpet is darker, softer, and quieter than hardwood, which is darker than tile', () => {
    const carpet = footstepPatch('carpet');
    const hardwood = footstepPatch('hardwood');
    const tile = footstepPatch('tile');
    expect(surfaceFilter(carpet).frequency).toBeLessThan(surfaceFilter(hardwood).frequency);
    expect(surfaceFilter(hardwood).frequency).toBeLessThan(surfaceFilter(tile).frequency);
    expect(sole(carpet).envelope.attack).toBeGreaterThan(sole(tile).envelope.attack);
    expect(sole(carpet).volume).toBeLessThan(sole(hardwood).volume);
    expect(sole(carpet).envelope.decay).toBeLessThan(sole(tile).envelope.decay);
  });
  test('only the reflective surfaces carry room reverb, tile most of all', () => {
    expect(footstepPatch('carpet').effects).toEqual([]);
    const hardwoodWet = footstepPatch('hardwood').effects.find(e => e.type === 'reverb').wet;
    const tileWet = footstepPatch('tile').effects.find(e => e.type === 'reverb').wet;
    expect(tileWet).toBeGreaterThan(hardwoodWet);
  });
  test('an unknown surface is an error, not a silent default', () => {
    expect(() => footstepPatch('concrete')).toThrow(RangeError);
  });
  test('the same seed makes the same step; a new seed varies it within bounds', () => {
    expect(footstepPatch('hardwood', { seed: 7 })).toEqual(footstepPatch('hardwood', { seed: 7 }));
    // Nominal: 950 Hz at the default velocity's brightness (x1.115),
    // jittered at most ten percent either way by the seed.
    const nominal = 950 * 1.115;
    for (let seed = 0; seed < 40; seed++) {
      const patch = footstepPatch('hardwood', { seed });
      const freq = surfaceFilter(patch).frequency;
      expect(freq).toBeGreaterThan(nominal * 0.89);
      expect(freq).toBeLessThan(nominal * 1.11);
      expect(sole(patch).envelope.decay).toBeGreaterThan(0.12);
      expect(sole(patch).envelope.decay).toBeLessThan(0.18);
    }
    const distinct = new Set(
      Array.from({ length: 20 }, (_, seed) => surfaceFilter(footstepPatch('tile', { seed })).frequency)
    );
    expect(distinct.size).toBeGreaterThan(10);
  });
  test('velocity makes a harder step louder and brighter, clamped to 0-1', () => {
    const soft = footstepPatch('tile', { seed: 3, velocity: 0.2 });
    const hard = footstepPatch('tile', { seed: 3, velocity: 1 });
    expect(sole(hard).volume).toBeGreaterThan(sole(soft).volume);
    expect(surfaceFilter(hard).frequency).toBeGreaterThan(surfaceFilter(soft).frequency);
    expect(footstepPatch('tile', { seed: 3, velocity: 5 })).toEqual(hard);
  });
  test('volume offsets every layer for the consumer mix', () => {
    const base = footstepPatch('carpet', { seed: 1 });
    const lifted = footstepPatch('carpet', { seed: 1, volume: 6 });
    expect(sole(lifted).volume).toBeCloseTo(sole(base).volume + 6);
    expect(weight(lifted).volume).toBeCloseTo(weight(base).volume + 6);
  });
});

describe('footstepPatchForFact', () => {
  test('a Photonic floor mesh fact becomes that floor step; a wall makes no sound', () => {
    const mesh = { userData: { photonicSurface: { surface: 'hardwood', floor: 'hardwood' } } };
    expect(footstepPatchForFact(mesh, { seed: 2 })).toEqual(footstepPatch('hardwood', { seed: 2 }));
    expect(footstepPatchForFact({ surface: 'painted-wall', floor: null })).toBeNull();
  });
});
