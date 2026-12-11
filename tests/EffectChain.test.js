import { jest } from '@jest/globals';

class MockPanner3D {
  constructor(options = {}) {
    this.options = options;
    this.position = null;
    MockPanner3D.instances.push(this);
  }
  setPosition(x, y, z) { this.position = { x, y, z }; return this; }
  connect() {}
  static instances = [];
}

jest.unstable_mockModule('tone', () => ({
  Panner3D: MockPanner3D,
  Gain: class { constructor(gain) { this.gain = gain; } connect() {} }
}));

const { createEffect, resolvePannerOptions } = await import('../src/EffectChain.js');

describe('panner effect (positional emitter)', () => {
  test('defaults suit a room-scale scene in metres', () => {
    expect(resolvePannerOptions()).toEqual({
      positionX: 0, positionY: 0, positionZ: 0,
      refDistance: 1.5, maxDistance: 24, rolloffFactor: 1,
      distanceModel: 'inverse', panningModel: 'HRTF'
    });
  });

  test('descriptor values pass through; nonsense falls back', () => {
    const opts = resolvePannerOptions({
      positionX: 3, positionY: 2.6, positionZ: -4,
      refDistance: 2, maxDistance: 10, rolloffFactor: 0.5,
      distanceModel: 'linear', panningModel: 'equalpower'
    });
    expect(opts).toEqual({
      positionX: 3, positionY: 2.6, positionZ: -4,
      refDistance: 2, maxDistance: 10, rolloffFactor: 0.5,
      distanceModel: 'linear', panningModel: 'equalpower'
    });
    const bad = resolvePannerOptions({
      positionX: NaN, refDistance: -1, maxDistance: 0.01,
      distanceModel: 'sideways', panningModel: 'mono'
    });
    expect(bad.positionX).toBe(0);
    expect(bad.refDistance).toBe(0.1);
    expect(bad.maxDistance).toBeGreaterThanOrEqual(bad.refDistance);
    expect(bad.distanceModel).toBe('inverse');
    expect(bad.panningModel).toBe('HRTF');
  });

  test('createEffect builds a movable Panner3D for type panner', () => {
    const node = createEffect({ id: 'emitter', type: 'panner', positionX: 1, positionZ: -2 });
    expect(node).toBeInstanceOf(MockPanner3D);
    expect(node.options.positionX).toBe(1);
    node.setPosition(5, 1.6, -3);
    expect(node.position).toEqual({ x: 5, y: 1.6, z: -3 });
  });
});
