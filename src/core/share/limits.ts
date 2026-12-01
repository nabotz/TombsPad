// Version prefix, base64url alphabet, and size limits for share strings.
// The limits leave headroom above the largest valid State (see design.md, Data Models).

// Prefix for FORMAT_VERSION 1. Must stay equal to 'v' + FORMAT_VERSION + '.'.
export const VERSION_PREFIX = 'v1.' as const;

// 'v', a version number without leading zeros, then '.'. Group 1 is the version number.
export const VERSION_PREFIX_PATTERN = /^v([1-9][0-9]*)\./;

// RFC 4648 section 5 alphabet, no padding.
export const BASE64URL_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_' as const;

// Largest valid payload is 24 341 bytes.
export const SHARE_MAX_DECODED_BYTES = 28_000;

// Largest valid share string is 32 458 characters.
export const SHARE_MAX_INPUT_LENGTH = 40_000;
