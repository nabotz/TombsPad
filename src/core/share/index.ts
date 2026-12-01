// Public entry point of the share module. encode.ts and decode.ts add their exports here.

export type { DecodeError, DecodeResult } from './types';

export { SHARE_MAX_INPUT_LENGTH, SHARE_MAX_DECODED_BYTES } from './limits';

export { encodeState } from './encode';

export { decodeState } from './decode';
