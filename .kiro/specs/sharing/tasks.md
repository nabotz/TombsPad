# Implementation Plan: sharing

## Overview

Rencana ini membangun Share_Module di `src/core/share/` beserta tesnya di `tests/core/share/`, mengikuti design.md. Bahasa implementasinya TypeScript (strict), karena design.md sudah memakai TypeScript. Tes memakai Vitest dan fast-check yang sudah ada di `devDependencies`, jadi tidak ada dependency baru.

Urutan task dibuat bottom-up: tiap modul langsung diikuti tes unit dan property test-nya, dan modul daun (base64url, varint, byte writer/reader) selesai sebelum `format.ts`, `encode.ts`, dan `decode.ts` yang memakainya. Tipe hasil, batas, pembawa kegagalan, dan `index.ts` awal dikerjakan lebih dulu supaya bisa di-push awal; `encodeState` dan `decodeState` di-re-export ke `index.ts` oleh task modulnya masing-masing, lalu daftar ekspor publik dikunci di `tests/core/share/index.test.ts`.

Semua task hanya membuat, mengubah, atau menghapus file di `src/core/share/` dan `tests/core/share/` (Requirement 11 kriteria 7). Tes mengimpor `State` dan generator bersama dari `tests/core/model/arbitraries.ts` tanpa mengubahnya. Kebutuhan dari A dan B sudah tercatat di bagian "Needs from other parts" pada design.md dan tidak dijadikan task. `src/core/share/` saat ini hanya berisi `.gitkeep`; task pertama yang menambah file sumber nyata menghapusnya.

Branch `feature/sharing` bercabang dari `feature/core-model` (PR #7 masih terbuka, belum merge ke `main`), jadi perbandingan diff di checkpoint akhir memakai `feature/core-model...HEAD`.

## Tasks

- [ ] 1. Tipe hasil, batas, pembawa kegagalan, dan pintu masuk awal `index.ts`
  - [ ] 1.1 Buat `types.ts`, `limits.ts`, `failure.ts`, dan `index.ts` awal di `src/core/share/`, lalu hapus `.gitkeep`
    - `types.ts`: tipe `DecodeError` (union delapan kode `'empty' | 'too_long' | 'bad_prefix' | 'unsupported_version' | 'malformed_payload' | 'too_large' | 'invalid_state' | 'not_a_string'`) dan `DecodeResult` (discriminated union pada field `ok`: `{ readonly ok: true; readonly state: State } | { readonly ok: false; readonly reason: DecodeError }`). Impor `State` dengan `import type` dari `src/core/model/index`. File ini hanya berisi tipe.
    - `limits.ts`: `VERSION_PREFIX = 'v1.' as const`, `VERSION_PREFIX_PATTERN = /^v([1-9][0-9]*)\./`, `BASE64URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_' as const`, `SHARE_MAX_DECODED_BYTES = 28_000`, dan `SHARE_MAX_INPUT_LENGTH = 40_000` dengan nilai persis dari design.md. Semua variabel tingkat modul `const`.
    - `failure.ts`: kelas `DecodeFailure` dengan `constructor(readonly reason: DecodeError)` (bukan subclass `Error`) dan fungsi `fail(reason: DecodeError): never` yang melempar `new DecodeFailure(reason)`. Impor `DecodeError` dengan `import type` dari `./types`. `failure.ts` tidak di-re-export dari `index.ts`.
    - `index.ts`: `export type { DecodeError, DecodeResult } from './types'` (wajib karena `verbatimModuleSyntax`) dan `export { SHARE_MAX_INPUT_LENGTH, SHARE_MAX_DECODED_BYTES } from './limits'`. Modul `encode.ts` dan `decode.ts` ditambahkan ke `index.ts` oleh task-nya masing-masing.
    - Keempat file hanya mengimpor dari `src/core/model/index` (lewat `import type`) dan dari file lain di `src/core/share/`. Tidak ada impor package npm, modul bawaan Node, `three`, DOM, Web Audio, timer, `Math.random`, `crypto`, `Date`, atau `performance`.
    - Hapus `src/core/share/.gitkeep` di task yang sama lewat `git rm src/core/share/.gitkeep`, supaya user bisa meng-commit penghapusan itu bersama file baru.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 3.1, 7.5, 9.1, 9.2, 9.3, 9.4, 11.1_

  - [ ] 1.2 Tulis tes unit `tests/core/share/limits.test.ts`
    - Impor konstanta dari `src/core/share/index.ts` (untuk `SHARE_MAX_INPUT_LENGTH`, `SHARE_MAX_DECODED_BYTES`) dan dari `src/core/share/limits` (untuk `VERSION_PREFIX`, `VERSION_PREFIX_PATTERN`, `BASE64URL_ALPHABET`). Impor `FORMAT_VERSION` dari `src/core/model/index`.
    - Cek `SHARE_MAX_INPUT_LENGTH` dan `SHARE_MAX_DECODED_BYTES` bilangan bulat positif (`Number.isInteger` dan `> 0`) dengan nilai persis 40_000 dan 28_000.
    - Cek `VERSION_PREFIX === 'v' + FORMAT_VERSION + '.'` supaya prefix dan Format_Version tak pernah lepas sinkron, dan cek `VERSION_PREFIX_PATTERN` cocok `'v1.'` tetapi tidak cocok `'V1.'`, `'v01.'`, `'v1'`, atau `'v0.'`.
    - Cek batas menampung Largest_Valid_State sesuai perhitungan design.md: `SHARE_MAX_DECODED_BYTES >= 24_341` (payload terbesar) dan `SHARE_MAX_INPUT_LENGTH >= 32_458` (Share_String terbesar).
    - Cek `BASE64URL_ALPHABET` panjangnya 64, hurufnya unik, dan tidak memuat `'+'`, `'/'`, atau `'='`.
    - _Requirements: 1.3, 3.1, 7.5_

  - [ ] 1.3 Tulis pengecekan tipe dan ekspor awal di `tests/core/share/index.test.ts`
    - Impor runtime `* as shareIndex` dari `src/core/share/index.ts`, dan `import type { DecodeError, DecodeResult }` dari `src/core/share/index.ts`.
    - Cek `SHARE_MAX_INPUT_LENGTH` dan `SHARE_MAX_DECODED_BYTES` ada di ekspor runtime dan bertipe `number`.
    - Pakai `expectTypeOf` dari Vitest untuk mengunci bentuk `DecodeResult` sebagai discriminated union pada `ok`: pada cabang `ok === true` ada `state: State` tanpa `reason`, pada cabang `ok === false` ada `reason: DecodeError` tanpa `state`, dan setiap field `readonly`. Tambahkan `// @ts-expect-error` untuk penugasan ke field `readonly` di dalam fungsi yang dirujuk tetapi tidak dipanggil, supaya tidak ada efek runtime dan tetap lolos `noUnusedLocals`.
    - Daftar ekspor fungsi publik (`encodeState`, `decodeState`) dikunci nanti di task 8.1 setelah kedua fungsi ada. File ini tidak memakai impor `node:` apa pun.
    - _Requirements: 1.2, 1.3, 1.4_

- [ ] 2. base64url byte ⇄ string
  - [ ] 2.1 Implementasikan `src/core/share/base64url.ts`
    - Tulis `bytesToBase64url(bytes: Uint8Array): string` dan `base64urlToBytes(text: string, maxBytes: number): Uint8Array` sesuai design.md. Impor `BASE64URL_ALPHABET` dari `./limits` dan `fail` dari `./failure`.
    - `bytesToBase64url`: petakan tiap kelompok 3 byte ke 4 karakter alfabet, kelompok sisa 1 atau 2 byte ke 2 atau 3 karakter, tanpa padding `=`. Keluarannya hanya karakter alfabet. Boleh memakai operator bitwise karena hanya menggabung kelompok ≤ 24 bit.
    - `base64urlToBytes(text, maxBytes)`: hitung panjang keluaran byte dari panjang `text` (`floor(len / 4) * 3 + {0,1,2}`); kalau perkiraan itu melebihi `maxBytes`, panggil `fail('too_large')` sebelum mengalokasikan buffer lebih besar dari `maxBytes`. Kalau ada karakter di luar alfabet, atau panjang sisa tidak sah (sisa 1 karakter mustahil di base64), atau bit sisa yang seharusnya nol tidak nol, panggil `fail('malformed_payload')`. Keduanya lewat `DecodeFailure`, bukan lemparan `Error` ke pemanggil publik.
    - Semua konstanta tabel lookup `readonly`/`as const`. Tanpa `Math.random`, `crypto`, `Date`, timer, DOM, atau Web Audio.
    - _Requirements: 7.2, 8.1, 8.2, 8.3_

  - [ ] 2.2 Tulis tes unit `tests/core/share/base64url.test.ts`
    - Impor dari `src/core/share/base64url`. Cek vektor dikenal dan sisa byte: array kosong → `''`; 1 byte → 2 karakter; 2 byte → 3 karakter; 3 byte → 4 karakter, lalu didekode balik Deep_Equal.
    - Cek `base64urlToBytes` menolak (lewat `DecodeFailure`, ditangkap dengan `expect(() => ...).toThrow()` atau cek `instanceof DecodeFailure`) untuk: karakter di luar alfabet (`'+'`, `'/'`, `'='`, spasi, non-ASCII), panjang sisa 1 karakter, dan bit sisa bukan-nol.
    - Cek `base64urlToBytes(text, maxBytes)` dengan `maxBytes` lebih kecil dari perkiraan byte memicu `DecodeFailure('too_large')`.
    - _Requirements: 8.1, 8.2, 8.3_

  - [ ] 2.3 Tulis property test Property 6 di `tests/core/share/base64url.prop.test.ts`
    - **Property 6: Round trip base64url dan alfabet**
    - **Validates: Requirements 8.1, 8.3**
    - Untuk semua `b` dari `fc.uint8Array()`, cek `base64urlToBytes(bytesToBase64url(b), b.length)` Deep_Equal `b`, dan `bytesToBase64url(b)` cocok `^[A-Za-z0-9_-]*$` tanpa `=`.

  - [ ] 2.4 Tulis property test Property 7 di `tests/core/share/base64url.prop.test.ts`
    - **Property 7: base64url menolak karakter di luar alfabet tanpa melempar ke pemanggil publik**
    - **Validates: Requirements 8.2**
    - Bangkitkan string yang memuat paling sedikit satu karakter di luar alfabet base64url (sisipkan karakter seperti `'+'`, `'/'`, `'='`, atau spasi ke posisi acak). Cek `base64urlToBytes(text, SHARE_MAX_DECODED_BYTES)` gagal lewat `DecodeFailure('malformed_payload')`, bukan mengembalikan byte.

- [ ] 3. Varint unsigned base-128
  - [ ] 3.1 Implementasikan `src/core/share/varint.ts`
    - Tulis `encodeVarint(value: number): number[]` dan `decodeVarint(bytes: Uint8Array, offset: number, max: number): { readonly value: number; readonly nextOffset: number }` sesuai design.md. Impor `fail` dari `./failure`.
    - `encodeVarint` memakai `Math.floor(v / 128)` dan `v % 128` (bukan bitwise) karena nilai bisa sampai `2^53 − 1`. Little-endian per grup 7 bit, bit tertinggi tiap byte penanda lanjut.
    - `decodeVarint` mengakumulasi `value += group * multiplier` dengan `multiplier *= 128` (aritmetika, bukan bitwise), paling banyak 8 byte; byte ke-9 yang masih berpenanda lanjut → `fail('malformed_payload')`. Menolak bentuk over-long (varint ≥ 2 byte yang byte terakhirnya `0x00`) → `fail('malformed_payload')`. Menolak `value > max` → `fail('malformed_payload')`. Menolak baca di luar `bytes` → `fail('malformed_payload')`.
    - Tanpa operator bitwise di `varint.ts`. Semua variabel tingkat modul `const`.
    - _Requirements: 4.2, 5.6_

  - [ ] 3.2 Tulis tes unit `tests/core/share/varint.test.ts`
    - Impor dari `src/core/share/varint`. Cek round trip untuk `0`, `127`, `128`, `16_383`, `16_384`, `2 ** 32 - 1`, dan `Number.MAX_SAFE_INTEGER` (`2 ** 53 - 1`): `decodeVarint(Uint8Array.from(encodeVarint(n)), 0, Number.MAX_SAFE_INTEGER).value === n`, dan `nextOffset` sama dengan panjang byte.
    - Cek `encodeVarint(Number.MAX_SAFE_INTEGER)` memakai 8 byte, dan nilai kecil 1 byte.
    - Cek penolakan (lewat `DecodeFailure`): bentuk over-long (mis. `[0x81, 0x00]`), byte ke-9 masih berpenanda lanjut, `value > max`, dan `offset` yang membuat baca di luar `bytes`.
    - _Requirements: 4.2, 5.6_

  - [ ] 3.3 Tulis property test Property 14 di `tests/core/share/varint.prop.test.ts`
    - **Property 14: Round trip dan kanonik varint**
    - **Validates: Requirements 4.2, 9.5**
    - Untuk semua bilangan bulat `n` dengan `0 ≤ n ≤ Number.MAX_SAFE_INTEGER` (`fc.integer`/`fc.nat` dengan `max: Number.MAX_SAFE_INTEGER`), cek `decodeVarint(Uint8Array.from(encodeVarint(n)), 0, Number.MAX_SAFE_INTEGER).value === n`, bentuk tulisnya ≤ 8 byte, dan `decodeVarint` menolak bentuk over-long (byte `0x00` tambahan di akhir) serta nilai yang melebihi `max`.

- [ ] 4. Byte writer dan byte reader berbatas
  - [ ] 4.1 Implementasikan `src/core/share/byteWriter.ts`
    - Tulis kelas `ByteWriter` dengan `byte(value: number): void` (0..255), `varint(value: number): void` (memakai `encodeVarint`), dan `toBytes(): Uint8Array`. Tampung `number[]` yang tumbuh lalu padatkan ke `Uint8Array`. Impor `encodeVarint` dari `./varint`.
    - _Requirements: 2.1_

  - [ ] 4.2 Tulis tes unit `tests/core/share/byteWriter.test.ts`
    - Impor dari `src/core/share/byteWriter`. Cek `byte` menambah satu byte, `varint` menambah byte sesuai `encodeVarint`, dan `toBytes()` mengembalikan `Uint8Array` dengan isi dan panjang yang benar, termasuk writer kosong → `Uint8Array` panjang 0.
    - _Requirements: 2.1_

  - [ ] 4.3 Implementasikan `src/core/share/byteReader.ts`
    - Tulis kelas `ByteReader` dengan `constructor(bytes: Uint8Array)`, `byte(): number` (0..255; posisi di luar batas → `fail('malformed_payload')`), `varint(max: number): number` (memakai `decodeVarint`, majukan posisi ke `nextOffset`), dan `atEnd(): boolean`. Impor `decodeVarint` dari `./varint` dan `fail` dari `./failure`.
    - Setiap baca memeriksa posisi terhadap panjang buffer sehingga tidak pernah membaca di luar array.
    - _Requirements: 5.6, 6.2, 7.2, 7.4_

  - [ ] 4.4 Tulis tes unit `tests/core/share/byteReader.test.ts`
    - Impor dari `src/core/share/byteReader`. Cek `byte` dan `varint` membaca berurutan dengan nilai benar; `atEnd()` `false` sebelum byte terakhir terbaca dan `true` sesudahnya.
    - Cek baca melewati akhir buffer (`byte()` saat `atEnd()`, atau `varint()` pada buffer terpotong) memicu `DecodeFailure('malformed_payload')`, bukan membaca di luar array atau melempar `RangeError` bawaan.
    - _Requirements: 5.6, 6.2, 7.4_

- [ ] 5. Checkpoint: modul daun
  - Pastikan semua tes lolos dengan `npm test`, lalu jalankan `npm run lint` dan `npm run build` sampai keduanya lolos. Tanyakan ke user kalau ada pertanyaan.
  - _Requirements: 9.1, 9.2, 9.3_

- [ ] 6. Format payload v1 dan encode
  - [ ] 6.1 Implementasikan `src/core/share/format.ts`
    - Tulis `encodePayload(state: State): Uint8Array` (asumsi `state` sudah valid) dan `decodePayload(bytes: Uint8Array): State` sesuai tata letak biner v1 di design.md. Impor `ByteWriter` dari `./byteWriter`, `ByteReader` dari `./byteReader`, `fail` dari `./failure`, dan tipe serta konstanta dari `src/core/model/index` (`SCALE_IDS`, `COLOR_COUNT`, `GRID_MAX_SIZE`, `TEMPO_MIN`, `TEMPO_MAX`, `SEED_MAX`, `MAX_CRITTERS`, `FORMAT_VERSION`).
    - Tabel kode enum (`readonly`/`as const`): `ScaleId` 0..2, `CritterType` `ghost|pumpkin|bat|spider` → 0..3, `Direction` `up|down|left|right` → 0..3, kode cell special `tombstone|web|candle|portal-tanpa-pair` → 0..3 dan `portal-dengan-pair` → 4, nibble warna 0..7 untuk `colorIndex`, 8 untuk `null`.
    - `encodePayload` menulis Header (A), Bidang warna nibble (B, dua cell per byte, nibble rendah byte terakhir `0` kalau `N` ganjil), Daftar special sparse terurut naik ketat (C), lalu Critter (D) memakai `ByteWriter`.
    - `decodePayload` membaca dengan `ByteReader`, menegakkan semua aturan kanonik design.md: varint minimal (dari `decodeVarint`), rentang tiap field, nibble 9..15 → `malformed_payload`, `width − 1`/`height − 1` > `GRID_MAX_SIZE − 1` → `malformed_payload`, indeks special tak terurut atau duplikat → `malformed_payload`, kode special ≥ 5 → `malformed_payload`, `critterCount` > `MAX_CRITTERS` → `malformed_payload`, `typeDir` nibble atas bukan-nol → `malformed_payload`, `flags` di luar `{0,1,3,5,7}` → `malformed_payload`, lalu setelah critter terakhir menuntut `reader.atEnd()`; sisa byte → `malformed_payload`. Susun kandidat `State` dengan `version: FORMAT_VERSION`. Validasi `isValidState` tidak dilakukan di sini (dilakukan di `decode.ts`).
    - _Requirements: 2.1, 4.2, 5.6, 7.4_

  - [ ] 6.2 Tulis tes unit `tests/core/share/format.test.ts`
    - Impor `encodePayload`, `decodePayload` dari `src/core/share/format` dan `DecodeFailure` dari `src/core/share/failure`.
    - Susun State kecil secara manual (mis. grid 2×2 dengan satu cell berwarna dan satu critter) lalu cek byte keluaran `encodePayload` cocok dengan tata letak v1 yang dihitung tangan (header, nibble warna, daftar special, rekaman critter), dan `decodePayload` dari byte itu Deep_Equal State semula.
    - Cek penolakan kanonik (`DecodeFailure('malformed_payload')`): indeks special tak terurut atau duplikat, varint over-long, byte sisa di akhir, kode special ≥ 5, nibble warna 9..15, nibble rendah bukan-nol pada `N` ganjil, `typeDir` nibble atas bukan-nol, dan `flags` ilegal (mis. 2, 4, 6).
    - _Requirements: 2.1, 5.6_

  - [ ] 6.3 Implementasikan `src/core/share/encode.ts` dan re-export dari `index.ts`
    - Tulis `encodeState(state: State): string` sesuai design.md: kalau `isValidState(state)` `false`, `throw new RangeError(...)` tanpa mengembalikan string; selain itu kembalikan `VERSION_PREFIX + bytesToBase64url(encodePayload(state))`. Hanya membaca argumen dan membangun nilai baru, jadi argumen tidak berubah. Sinkron, bukan `Promise`.
    - Impor `encodePayload` dari `./format`, `bytesToBase64url` dari `./base64url`, `VERSION_PREFIX` dari `./limits`, dan `isValidState` dari `src/core/model/index`.
    - Tambahkan `export { encodeState } from './encode'` ke `src/core/share/index.ts`.
    - _Requirements: 1.1, 1.5, 2.1, 2.2, 2.3, 3.1, 8.1_

  - [ ] 6.4 Tulis tes unit `tests/core/share/encode.test.ts`
    - Impor `encodeState` dari `src/core/share/index.ts`. Tulis helper lokal `buildLargestValidState()` yang menyusun Largest_Valid_State sesuai design.md (grid 64×64, tiap cell `special: 'portal'` dengan `portalPair`, 64 critter dengan `id` besar dan kedua `counters` di `Number.MAX_SAFE_INTEGER`, `seed = SEED_MAX`, `nextCritterId = Number.MAX_SAFE_INTEGER`, `tempo = TEMPO_MAX`), dan cek `isValidState(buildLargestValidState())` `true`.
    - Cek Share_String untuk State kecil yang disusun tangan diawali `'v1.'` dan sisanya hanya karakter alfabet base64url (`/^v1\.[A-Za-z0-9_-]*$/`).
    - Cek `RangeError` dilempar untuk nilai yang bukan Valid_State (mis. objek kosong, `null`, State dengan `width` 0) dan untuk State yang `version`-nya bukan `FORMAT_VERSION` (mis. 2), tanpa mengembalikan string.
    - Cek `encodeState(buildLargestValidState()).length <= SHARE_MAX_INPUT_LENGTH` dan `<= 32_458`, serta Share_String-nya cocok pola base64url.
    - _Requirements: 2.1, 2.2, 2.3, 4.4, 10.1, 10.2_

  - [ ] 6.5 Tulis property test Property 8 di `tests/core/share/encode.prop.test.ts`
    - **Property 8: Encode deterministik**
    - **Validates: Requirements 2.5, 9.5**
    - Untuk semua Valid_State `s` dari `stateArb()`, cek dua panggilan `encodeState(s)` berturut-turut menghasilkan string yang sama, dan sama dengan `encodeState(JSON.parse(JSON.stringify(s)))`.

  - [ ] 6.6 Tulis property test Property 9 di `tests/core/share/encode.prop.test.ts`
    - **Property 9: Encode tidak mengubah argumennya**
    - **Validates: Requirements 2.4**
    - Untuk semua Valid_State `s` dari `stateArb()` (ambil salinan dalam dengan `structuredClone` sebelum panggilan), cek `s` tetap Deep_Equal salinannya setelah `encodeState(s)` berhasil. Tambahkan kasus nilai tak-valid yang memicu `RangeError` dan cek argumennya juga tetap Deep_Equal salinannya.

  - [ ] 6.7 Tulis property test Property 11 di `tests/core/share/encode.prop.test.ts`
    - **Property 11: Ukuran encode di dalam batas untuk setiap State valid**
    - **Validates: Requirements 7.5, 7.6, 10.2, 4.4**
    - Tarik `s` dari `stateArb()`, dari `stateArb({ width: 64, height: 64, minCritters: 64, maxCritters: 64 })`, dan dari contoh `buildLargestValidState()` yang disuntikkan (pakai helper lokal yang sama seperti task 6.4). Cek `encodeState(s).length <= SHARE_MAX_INPUT_LENGTH`.

  - [ ] 6.8 Tulis property test Property 12 di `tests/core/share/encode.prop.test.ts`
    - **Property 12: Link tipikal 16×16 tidak melebihi 2000 karakter**
    - **Validates: Requirements 10.1**
    - Untuk semua `s` dari `stateArb({ width: 16, height: 16, maxCritters: 8, stretchFields: false })`, cek `encodeState(s).length <= 2000`.

- [ ] 7. Decode yang tahan banting
  - [ ] 7.1 Implementasikan `src/core/share/decode.ts` dan re-export dari `index.ts`
    - Tulis `decodeState(input: unknown): DecodeResult` sinkron sesuai diagram alir design.md. Urutan pemetaan ke `DecodeError`: `not_a_string` → `too_long` → `empty` → `bad_prefix` → `unsupported_version` → `too_large` → `malformed_payload` → `invalid_state`.
    - Langkah: tolak non-string → `not_a_string`; `input.length > SHARE_MAX_INPUT_LENGTH` → `too_long`; normalisasi (buang spasi ASCII di ujung dengan trim, lalu buang paling banyak satu `#` di depan); kosong → `empty`; tidak cocok `VERSION_PREFIX_PATTERN` → `bad_prefix`; versi bukan `FORMAT_VERSION` → `unsupported_version`; `base64urlToBytes(payload, SHARE_MAX_DECODED_BYTES)` (perkiraan byte > batas → `too_large`, char di luar alfabet → `malformed_payload`); `decodePayload(bytes)` (gagal/non-kanonik/sisa byte → `malformed_payload`); `isValidState(kandidat)` `false` → `invalid_state`; selain itu `{ ok: true, state }`.
    - Bungkus seluruh badan dengan `try/catch`: `DecodeFailure` dipetakan ke `{ ok: false, reason: e.reason }`, dan error tak terduga apa pun dipetakan ke `malformed_payload` sebagai pertahanan berlapis, sehingga `decodeState` tidak pernah melempar. Hitung hasil hanya dari argumen dan konstanta Share_Module, tanpa mengubah apa pun di luar nilai kembalian. Tanpa `eval` atau konstruktor `Function`.
    - Impor `base64urlToBytes` dari `./base64url`, `decodePayload` dari `./format`, `VERSION_PREFIX_PATTERN`/`SHARE_MAX_INPUT_LENGTH`/`SHARE_MAX_DECODED_BYTES` dari `./limits`, `DecodeFailure` dari `./failure`, tipe `DecodeResult` dari `./types`, dan `isValidState`/`FORMAT_VERSION` dari `src/core/model/index`.
    - Tambahkan `export { decodeState } from './decode'` ke `src/core/share/index.ts`.
    - _Requirements: 1.1, 1.5, 3.2, 3.3, 3.4, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 6.1, 6.2, 6.3, 6.4, 7.1, 7.2, 7.3, 7.4_

  - [ ] 7.2 Tulis tes unit `tests/core/share/decode.test.ts`
    - Impor `decodeState` dan `encodeState` dari `src/core/share/index.ts`, plus helper lokal `buildLargestValidState()`.
    - Cek setiap kasus batas Requirement 11 kriteria 5 dan tambahan dari design.md, memeriksa `ok` dan `reason`: string kosong (`'empty'`); `'#'` saja (`'empty'`); hanya spasi (`'empty'`); prefix salah/huruf besar `'V1.'`/`'v01.'` (`'bad_prefix'`); versi tak didukung `'v2.'` + payload sah (`'unsupported_version'`); karakter di luar base64url, padding `'='`, dan `'+'`/`'/'` (`'malformed_payload'`); payload base64url terpotong (`'malformed_payload'`); base64url sah dari byte acak yang bukan payload v1 (`'malformed_payload'`); byte payload yang terdekode kanonik tetapi melanggar aturan silang sehingga `isValidState` `false`, mis. `id >= nextCritterId` atau `portalPair` di luar grid (`'invalid_state'`); varint over-long, byte sisa, dan indeks special tak terurut (`'malformed_payload'`); masukan melebihi `SHARE_MAX_INPUT_LENGTH` (`'too_long'`); base64url sah panjang yang terdekode > `SHARE_MAX_DECODED_BYTES` (`'too_large'`); nilai non-string (`number`, `null`, `undefined`, objek, `bigint`, `symbol`, fungsi) (`'not_a_string'`).
    - Cek normalisasi: `decodeState('#' + encodeState(s))` dan `decodeState('  ' + encodeState(s) + '  ')` untuk State kecil mengembalikan `{ ok: true }` dengan `state` Deep_Equal `s`.
    - Cek Largest_Valid_State round trip: `decodeState(encodeState(buildLargestValidState()))` `ok` dan `state` Deep_Equal, tanpa ditolak `'too_long'` atau `'too_large'`.
    - _Requirements: 3.3, 3.4, 4.4, 5.3, 5.4, 5.6, 5.7, 5.8, 5.9, 6.1, 7.1, 7.3_

  - [ ] 7.3 Tulis property test Property 1 di `tests/core/share/decode.prop.test.ts`
    - **Property 1: Round trip encode lalu decode**
    - **Validates: Requirements 4.1, 4.2, 4.3, 5.1, 2.1, 2.2, 3.1, 6.1, 9.5**
    - Tarik `s` dari `stateArb()`, `stateArb({ stretchFields: false })`, dan contoh dengan `seed = SEED_MAX`, `nextCritterId = Number.MAX_SAFE_INTEGER`, serta `counters` di `Number.MAX_SAFE_INTEGER`. Cek `decodeState(encodeState(s))` `{ ok: true, state }` dengan `state` Deep_Equal `s` dan `isValidState(state)` `true`; Share_String cocok `^v1\.[A-Za-z0-9_-]*$`; dan `decodeState('#' + t)` serta `decodeState('  ' + t + '  ')` juga Deep_Equal `s`.

  - [ ] 7.4 Tulis property test Property 2 di `tests/core/share/decode.prop.test.ts`
    - **Property 2: Decode lalu encode identik (kanonik)**
    - **Validates: Requirements 2.1, 2.5**
    - Untuk semua Valid_State `s`, dengan `t = encodeState(s)`, cek `decodeState(t).ok` `true` dan `encodeState(decodeState(t).state) === t`.

  - [ ] 7.5 Tulis property test Property 3 di `tests/core/share/decode.prop.test.ts`
    - **Property 3: Decode total untuk string apa pun**
    - **Validates: Requirements 6.2, 6.3, 5.2, 5.6, 7.3**
    - Sumber: `fc.string()` ditambah generator berbias (Version_Prefix diikuti base64url acak, link valid termasuk yang diberi awalan `#`/spasi, string JSON-mirip). Cek `decodeState(x)` mengembalikan `DecodeResult` tanpa melempar; kalau `ok` maka `isValidState(state)` `true`; kalau tidak `ok` maka `reason` salah satu dari delapan `DecodeError` dan tidak ada field `state`. Pakai `numRuns` lebih besar (mis. 1000).

  - [ ] 7.6 Tulis property test Property 4 di `tests/core/share/decode.prop.test.ts`
    - **Property 4: Decode tahan terhadap link valid yang dimutasi**
    - **Validates: Requirements 6.2, 6.3**
    - Untuk semua Valid_State `s` dan setiap mutasi tunggal atas `encodeState(s)` (balik satu karakter, sisipkan satu karakter, hapus satu karakter, potong di titik acak, tambahkan karakter acak), cek `decodeState(mutasi)` mengembalikan `DecodeResult` tanpa melempar dan tidak pernah `{ ok: true, state }` dengan `state` yang membuat `isValidState` `false`.

  - [ ] 7.7 Tulis property test Property 5 di `tests/core/share/decode.prop.test.ts`
    - **Property 5: Decode total untuk nilai non-string**
    - **Validates: Requirements 5.9, 6.2**
    - Sumber: `fc.anything()` ditambah `bigint`, `symbol`, `undefined`, dan fungsi. Cek `decodeState(v)` mengembalikan `DecodeResult` tanpa melempar; kalau `typeof v !== 'string'` maka hasilnya `{ ok: false, reason: 'not_a_string' }`. Pakai `numRuns` lebih besar (mis. 1000).

  - [ ] 7.8 Tulis property test Property 10 di `tests/core/share/decode.prop.test.ts`
    - **Property 10: Decode deterministik**
    - **Validates: Requirements 6.4, 6.5, 9.5**
    - Untuk semua `string` `x` yang panjangnya tidak melebihi `SHARE_MAX_INPUT_LENGTH` (campur string acak dan `encodeState(s)` dari `stateArb()`), cek dua panggilan `decodeState(x)` berturut-turut mengembalikan `DecodeResult` yang Deep_Equal.

  - [ ] 7.9 Tulis property test Property 13 di `tests/core/share/decode.prop.test.ts`
    - **Property 13: Versi tak didukung ditolak sebagai unsupported_version**
    - **Validates: Requirements 3.4**
    - Untuk semua bilangan bulat `v` dengan `2 ≤ v ≤ 1000` dan semua Valid_State `s`, dengan `payload` bagian setelah Version_Prefix pada `encodeState(s)`, cek `decodeState('v' + v + '.' + payload)` `{ ok: false, reason: 'unsupported_version' }`.

- [ ] 8. Satukan dan kunci API publik `index.ts`
  - [ ] 8.1 Kunci daftar ekspor publik di `tests/core/share/index.test.ts`
    - Tambahkan tes bahwa `src/core/share/index.ts` mengekspor tepat: konstanta `SHARE_MAX_INPUT_LENGTH` dan `SHARE_MAX_DECODED_BYTES`, fungsi `encodeState` dan `decodeState`, serta tipe `DecodeError` dan `DecodeResult`. `encodeState` dan `decodeState` bertipe `function` dan identik `===` dengan ekspor modul asalnya (`./encode`, `./decode`). `DecodeFailure`, `fail`, `VERSION_PREFIX`, `VERSION_PREFIX_PATTERN`, `BASE64URL_ALPHABET`, dan alat internal tidak ikut diekspor dari `index.ts`.
    - Cek `decodeState('')` mengembalikan objek `DecodeResult` biasa (bukan `Promise`, cek `typeof result.then !== 'function'` dan `result.ok === false`), dan untuk satu State kecil `encodeState(s)` mengembalikan `string` (bukan `Promise`). Ini mengunci Requirement 1 kriteria 5 (sinkron).
    - Kalau ada ekspor yang terlewat, tambahkan re-export-nya di `src/core/share/index.ts`. File tes ini tetap tanpa impor `node:`.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

- [ ] 9. Checkpoint: encode dan decode
  - Pastikan semua tes lolos dengan `npm test`, lalu jalankan `npm run lint` dan `npm run build` sampai keduanya lolos. Tanyakan ke user kalau ada pertanyaan.
  - _Requirements: 9.1, 9.2, 9.3_

- [ ] 10. Checkpoint akhir: semua pengecekan dan batas kepemilikan
  - Pada checkout bersih branch `feature/sharing` (pakai `git worktree` sementara di luar repo) setelah `npm ci`, jalankan `npm test`, `npm run lint`, dan `npm run build`, dan pastikan ketiganya keluar dengan exit code 0. Pastikan `npm ci` tidak mengubah `package.json` maupun `package-lock.json` (tidak ada dependency baru).
  - Pastikan laporan `npm test` mencantumkan setiap file di `tests/core/share/`, tanpa tes yang berstatus skipped atau todo. Pastikan juga setiap `src/core/share/<nama>.ts` yang punya tes mengikuti penamaan `<nama>.test.ts`/`<nama>.prop.test.ts`, dan setiap property P1–P14 di design.md punya property test dengan tag `Feature: sharing, Property {n}: {judul}`.
  - Setelah semua perubahan di-commit, pastikan `git status` bersih dan `git diff --name-only feature/core-model...HEAD` (atau `origin/feature/core-model...HEAD`) hanya menampilkan path di `src/core/share/`, `tests/core/share/`, `.kiro/specs/sharing/`, dan opsional `docs/kiro-log/nabotz.md`. Kalau ada perubahan di luar path itu yang dibutuhkan, jangan buat perubahannya. Minta user mencatatnya, beserta nama file dan pemiliknya, di bagian "Needs from other parts" pada design.md. Catatan: setelah PR #7 (core-model) merge ke `main`, `git diff --name-only main...HEAD` memberi daftar yang sama.
  - Tanyakan ke user kalau ada pertanyaan.
  - _Requirements: 9.1, 9.2, 9.4, 11.6, 11.7_

## Notes

- Semua task wajib dan tidak ada yang ditandai opsional (`*`). Requirement 11 kriteria 4 mewajibkan property test untuk round trip (Property 1) dan decode-tahan-banting (Property 3 dan 4), dan steering mencantumkan property test share link sebagai target PBT milik C. Requirement 11 kriteria 7 mewajibkan `npm test` lolos tanpa tes skipped atau todo.
- Setiap property test memakai fast-check dengan minimal `numRuns: 100`, dan nama tesnya memuat tag `Feature: sharing, Property {n}: {judul}` sesuai design.md. Property 3, 4, dan 5 (totalitas decode) sebaiknya memakai lebih banyak iterasi (mis. 1000) karena ruang masukannya paling luas dan murah.
- Tes mengimpor fungsi publik (`encodeState`, `decodeState`) dan konstanta dari `src/core/share/index.ts`, sehingga re-export ikut teruji. Modul internal yang tidak dipublikasikan (`base64url`, `varint`, `byteWriter`, `byteReader`, `format`, `failure`, `limits`) diimpor dari file-nya sendiri, sesuai design.md.
- Data uji `State` berasal dari generator bersama `tests/core/model/arbitraries.ts` (`stateArb`, `stateArb({ stretchFields: false })`, `stateArb({ width, height, minCritters, maxCritters })`), byte mentah dari `fc.uint8Array`, string dari `fc.string`, dan nilai sembarang dari `fc.anything` (Requirement 11 kriteria 3). Generator itu tidak diubah oleh spec ini.
- Largest_Valid_State dibangun eksplisit lewat helper lokal `buildLargestValidState()` di tiap file tes yang memerlukannya (`encode.test.ts`, `encode.prop.test.ts`, `decode.test.ts`), bukan diandalkan dari pembangkitan acak, sesuai design.md.
- Salinan dalam untuk pengecekan "tidak mengubah argumen" memakai `structuredClone` atau `JSON.parse(JSON.stringify(...))`.
- Tes sharing menghindari impor `node:` (mis. `node:fs`). `@types/node` tidak terpasang; kalau suatu tes benar-benar butuh `node:`, ikuti pola `// @ts-expect-error -- no @types/node` di `tests/core/model/index.test.ts`. Pengecekan penamaan file dan impor (Requirement 9 kriteria 4, Requirement 11 kriteria 2, 3) diandalkan pada `npm run lint` dan checkpoint akhir, bukan tes pembaca file.
- Requirement 9 kriteria 1, 2, 3 sudah ditegakkan `eslint.config.js` untuk `src/core/**/*.ts` dan readonly oleh `tsc` saat `npm run build`, jadi cukup diperiksa lewat `npm run lint` dan `npm run build` di checkpoint.
- Untuk menjalankan satu file tes, pakai `npx vitest run tests/core/share/<nama>.test.ts`. Jangan memakai mode watch.
- `types.ts` dan `failure.ts` tidak punya file tes berdiri sendiri; keduanya teruji lewat `encode`/`decode` dan pengecekan tipe di `index.test.ts`, sesuai design.md.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "2.1", "3.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "3.2", "3.3", "4.1", "4.3"] },
    { "id": 3, "tasks": ["2.4", "4.2", "4.4", "6.1"] },
    { "id": 4, "tasks": ["6.2", "6.3"] },
    { "id": 5, "tasks": ["6.4", "6.5"] },
    { "id": 6, "tasks": ["6.6", "7.1"] },
    { "id": 7, "tasks": ["6.7", "7.2", "7.3"] },
    { "id": 8, "tasks": ["6.8", "7.4"] },
    { "id": 9, "tasks": ["7.5"] },
    { "id": 10, "tasks": ["7.6"] },
    { "id": 11, "tasks": ["7.7"] },
    { "id": 12, "tasks": ["7.8"] },
    { "id": 13, "tasks": ["7.9"] },
    { "id": 14, "tasks": ["8.1"] }
  ]
}
```
