import { describe, expect, it } from 'vitest';
import { FORMAT_VERSION } from '../../../src/core/model/index';
import { SHARE_MAX_DECODED_BYTES, SHARE_MAX_INPUT_LENGTH } from '../../../src/core/share/index';
import {
  BASE64URL_ALPHABET,
  VERSION_PREFIX,
  VERSION_PREFIX_PATTERN,
} from '../../../src/core/share/limits';

// Worst case from design.md (Data Models): the Largest_Valid_State payload is
// 24 341 bytes, and its share string is 32 458 characters.
const LARGEST_PAYLOAD_BYTES = 24_341;
const LARGEST_SHARE_STRING_LENGTH = 32_458;

describe('share size limits', () => {
  it('are positive integers', () => {
    for (const limit of [SHARE_MAX_INPUT_LENGTH, SHARE_MAX_DECODED_BYTES]) {
      expect(Number.isInteger(limit)).toBe(true);
      expect(limit).toBeGreaterThan(0);
    }
  });

  it('have the exact values from design.md', () => {
    expect(SHARE_MAX_INPUT_LENGTH).toBe(40_000);
    expect(SHARE_MAX_DECODED_BYTES).toBe(28_000);
  });

  it('fit the Largest_Valid_State', () => {
    expect(SHARE_MAX_DECODED_BYTES).toBeGreaterThanOrEqual(LARGEST_PAYLOAD_BYTES);
    expect(SHARE_MAX_INPUT_LENGTH).toBeGreaterThanOrEqual(LARGEST_SHARE_STRING_LENGTH);
  });
});

describe('VERSION_PREFIX', () => {
  it('stays in sync with FORMAT_VERSION', () => {
    expect(VERSION_PREFIX).toBe('v' + FORMAT_VERSION + '.');
  });
});

describe('VERSION_PREFIX_PATTERN', () => {
  it("matches 'v1.' and captures the version number", () => {
    expect(VERSION_PREFIX_PATTERN.test('v1.')).toBe(true);
    expect(VERSION_PREFIX_PATTERN.exec('v1.')?.[1]).toBe('1');
  });

  it.each(['V1.', 'v01.', 'v1', 'v0.'])('does not match %j', (text) => {
    expect(VERSION_PREFIX_PATTERN.test(text)).toBe(false);
  });
});

describe('BASE64URL_ALPHABET', () => {
  it('has 64 unique characters', () => {
    expect(BASE64URL_ALPHABET).toHaveLength(64);
    expect(new Set(BASE64URL_ALPHABET).size).toBe(64);
  });

  it.each(['+', '/', '='])('does not contain %j', (char) => {
    expect(BASE64URL_ALPHABET).not.toContain(char);
  });
});
