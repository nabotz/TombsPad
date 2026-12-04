import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, step, type NoteEvent, type State } from '../../src/core/model';

vi.mock('../../src/audio/sampleLoader', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/audio/sampleLoader')>()),
  // Duration of the Whisper Choir sample used by the default Ghost at color 0.
  getSampleBuffer: () => ({ duration: 2.43 }),
}));

class TestAudioParam {
  value = 0;
  setValueAtTime = vi.fn();
  linearRampToValueAtTime = vi.fn();
}

class TestNode extends EventTarget {
  gain = new TestAudioParam();
  frequency = new TestAudioParam();
  Q = new TestAudioParam();
  connect = vi.fn<(target: TestNode) => void>();
  disconnect = vi.fn();
}

class TestSource extends TestNode {
  playbackRate = new TestAudioParam();
  start = vi.fn();
  stop = vi.fn();
}

class TestAudioContext {
  currentTime = 0;
  readonly sampleRate = 8000;
  readonly destination = new TestNode();
  readonly sources: TestSource[] = [];

  createGain = () => new TestNode();
  createBiquadFilter = () => new TestNode();
  createConvolver = () => new TestNode();
  createDynamicsCompressor = () =>
    Object.assign(new TestNode(), {
      threshold: new TestAudioParam(),
      knee: new TestAudioParam(),
      ratio: new TestAudioParam(),
      attack: new TestAudioParam(),
      release: new TestAudioParam(),
    });
  createBuffer = (_channels: number, length: number) => ({
    getChannelData: () => new Float32Array(length),
  });
  createBufferSource(): TestSource {
    const source = new TestSource();
    this.sources.push(source);
    return source;
  }
}

const paint: NoteEvent = { x: 6, y: 0, colorIndex: 0, critterId: 1, critterType: 'ghost' };
const scale = 'pentatonic_minor';

// Sample source -> preset envelope -> per-note output.
const outputOf = (source: TestSource): TestNode =>
  source.connect.mock.calls[0][0].connect.mock.calls[0][0];

describe('repeated playback notes', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('AudioContext', TestAudioContext);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fades the first hit when a Ghost revisits a tile one step from the edge', async () => {
    const engine = await import('../../src/audio/AudioEngine');
    const initial: State = {
      ...createInitialState(),
      grid: {
        width: 8,
        height: 8,
        cells: Array.from({ length: 64 }, (_, i) => ({ colorIndex: i === 6 ? 0 : null })),
      },
      critters: [{ id: 1, type: 'ghost', position: { x: 5, y: 0 }, direction: 'right' }],
      nextCritterId: 2,
      scaleId: scale,
      tempo: 120,
    };
    const approach = step(initial);
    const edge = step(approach.state);
    const bounce = step(edge.state);
    expect(approach.notes).toEqual([paint]);
    expect(edge.notes).toEqual([]);
    expect(bounce.notes).toEqual([paint]);

    engine.triggerNote(approach.notes[0], scale, 0);
    const context = engine.getAudioContext() as unknown as TestAudioContext;
    context.currentTime = 1.01; // A timer tick after the beat at 1 second.
    engine.triggerNote(bounce.notes[0], scale, 1);

    const [first, second] = context.sources;
    expect(first.stop).toHaveBeenCalledWith(1.52);
    expect(second.start).toHaveBeenCalledOnce();
    const [level, at] = outputOf(first).gain.linearRampToValueAtTime.mock.lastCall ?? [];
    expect(level).toBe(0);
    expect(at).toBeGreaterThan(context.currentTime);
    expect(at).toBeLessThan(context.currentTime + 0.03);
  });

  it('lets different pitches and different critters ring independently', async () => {
    const engine = await import('../../src/audio/AudioEngine');
    engine.triggerNote(paint, scale, 0);
    const context = engine.getAudioContext() as unknown as TestAudioContext;
    context.currentTime = 0.5;
    engine.triggerNote({ ...paint, critterId: 2 }, scale, 0.5);
    engine.triggerNote({ ...paint, colorIndex: 1 }, scale, 0.5);
    context.currentTime = 1;
    engine.triggerNote(paint, scale, 1);
    const [first, otherCritter, otherPitch, repeat] = context.sources.map(outputOf);
    expect(first.gain.linearRampToValueAtTime).toHaveBeenCalledOnce();
    expect(otherCritter.gain.linearRampToValueAtTime).not.toHaveBeenCalled();
    expect(otherPitch.gain.linearRampToValueAtTime).not.toHaveBeenCalled();
    expect(repeat.gain.linearRampToValueAtTime).not.toHaveBeenCalled();
  });

  it('cleans up an ended voice without unregistering its replacement', async () => {
    const engine = await import('../../src/audio/AudioEngine');
    engine.triggerNote(paint, scale, 0);
    const context = engine.getAudioContext() as unknown as TestAudioContext;
    context.currentTime = 1;
    engine.triggerNote(paint, scale, 1);
    context.currentTime = 1.52;
    const [first, second] = context.sources;
    first.dispatchEvent(new Event('ended'));
    expect(outputOf(first).disconnect).toHaveBeenCalledOnce();
    context.currentTime = 2;
    engine.triggerNote(paint, scale, 2);
    expect(outputOf(second).gain.linearRampToValueAtTime).toHaveBeenCalledOnce();
  });
});
