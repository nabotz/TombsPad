// Lazy audio buffer loader and cache for TombsPad's sampled presets.
// Safe to import in Node tests: never accesses browser globals unless called with an AudioContext.

import { getPresetAudioPaths } from './presets';
import type { InstrumentPreset } from './presets';

export interface SampleLoadStatus {
  readonly loaded: number;
  readonly pending: number;
  readonly failed: number;
  readonly loading: boolean;
}

const decodedBuffers = new Map<string, AudioBuffer>();
const inflightLoads = new Map<string, Promise<AudioBuffer | null>>();
const failedPaths = new Set<string>();

function resolveBaseUrl(): string {
  const metaEnv = (import.meta as { env?: { BASE_URL?: string } }).env;
  const base = metaEnv?.BASE_URL ?? '/';
  return base.endsWith('/') ? base : `${base}/`;
}

/** Synchronously return a cached AudioBuffer, or null if not yet loaded. */
export function getSampleBuffer(path: string): AudioBuffer | null {
  return decodedBuffers.get(path) ?? null;
}

/** Return aggregate sample buffer loading metrics for UI state badges. */
export function getSampleLoadingStatus(): SampleLoadStatus {
  return {
    loaded: decodedBuffers.size,
    pending: inflightLoads.size,
    failed: failedPaths.size,
    loading: inflightLoads.size > 0,
  };
}

/** Fetch and decode an audio file once, deduplicating concurrent requests. */
export function loadSampleBuffer(ctx: AudioContext, path: string): Promise<AudioBuffer | null> {
  const cached = decodedBuffers.get(path);
  if (cached) return Promise.resolve(cached);

  const pending = inflightLoads.get(path);
  if (pending) return pending;

  const promise = (async (): Promise<AudioBuffer | null> => {
    try {
      if (typeof fetch !== 'function') {
        failedPaths.add(path);
        return null;
      }
      const url = `${resolveBaseUrl()}${path}`;
      const response = await fetch(url);
      if (!response.ok) {
        failedPaths.add(path);
        return null;
      }
      const arrayBuffer = await response.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuffer);
      failedPaths.delete(path);
      decodedBuffers.set(path, decoded);
      return decoded;
    } catch {
      failedPaths.add(path);
      return null;
    } finally {
      inflightLoads.delete(path);
    }
  })();

  inflightLoads.set(path, promise);
  return promise;
}

/** Preload every audio sample referenced by a preset in parallel. */
export async function preloadPresetSamples(
  ctx: AudioContext,
  preset: InstrumentPreset,
): Promise<void> {
  const paths = getPresetAudioPaths(preset);
  if (paths.length === 0) return;
  await Promise.all(paths.map((path) => loadSampleBuffer(ctx, path)));
}

/** Clear cached buffers and counters (intended for tests). */
export function clearSampleCache(): void {
  decodedBuffers.clear();
  inflightLoads.clear();
  failedPaths.clear();
}
