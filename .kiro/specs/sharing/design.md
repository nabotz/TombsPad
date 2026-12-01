# Design Document

## Overview

Spec ini merancang Share_Module TombsPad: kumpulan modul TypeScript murni di `src/core/share/` yang mengubah satu `State` lengkap menjadi string aman-URL (`encodeState`) dan sebaliknya (`decodeState`), lengkap dengan bentuk hasil decode (`DecodeResult`), kode alasan gagal (`DecodeError`), dan batas keamanan (`SHARE_MAX_INPUT_LENGTH`, `SHARE_MAX_DECODED_BYTES`). Pemilik spec ini `nabotz` (bagian C), dikerjakan di branch `feature/sharing` yang bercabang dari `feature/core-model`.

Tujuan desain:

- **Murni dan deterministik.** Tidak ada DOM, Web Audio, `three`, `Math.random`, `crypto`, `Date`, timer, atau `performance`. State yang sama selalu memberi Share_String yang sama, dan string yang sama selalu memberi `DecodeResult` yang sama. Aturan ini dipaksa `eslint.config.js` untuk `src/core/**/*.ts`, dan readonly diperiksa `tsc` saat `npm run build`.
- **Sinkron, tanpa dependency baru** (Keputusan terkunci 1 dan 2). `encodeState(state): string` dan `decodeState(input: unknown): DecodeResult` berjalan sinkron. Payload dipak ke format biner custom yang ringkas lalu di-base64url yang ditulis tangan. Tidak ada `lz-string`, `CompressionStream`, `btoa`/`atob`, atau `TextEncoder`.
- **Aman di trust boundary.** Masukan `decodeState` berasal dari URL yang bisa dibuat siapa saja. Decode memeriksa panjang lebih dulu, membaca byte lewat reader berbatas, menolak bentuk non-kanonik, lalu meloloskan hasil hanya bila `isValidState` bernilai `true`. `decodeState` tidak pernah melempar ke pemanggil.
- **Kanonik dan bijektif.** Encoder selalu menghasilkan satu urutan byte kanonik per `State`, dan decoder menolak bentuk non-kanonik. Akibatnya bukan hanya `decode(encode(s))` sama dengan `s`, tetapi juga setiap string `t` yang berhasil didecode akan menghasilkan `encode(decode(t))` sama persis dengan `t`.
- **Batas kepemilikan bersih.** Semua file spec ini di `src/core/share/` dan `tests/core/share/`. `src/core/share/` saat ini hanya berisi `.gitkeep`. Core_Model dipakai apa adanya, tanpa perubahan; hal yang dibutuhkan dari A dan B dikumpulkan di "Needs from other parts".

Desain mengikuti keputusan terkunci di requirements: API sinkron, format biner custom + base64url tulisan tangan, `DecodeResult` berupa discriminated union dengan delapan `DecodeError`, dan Version_Prefix `v1.` (case-sensitive) yang terbaca sebelum payload didekode.

### Impor dari Core_Model

Share_Module mengimpor dari satu pintu publik `src/core/model/index` (Requirement 9 kriteria 4 mengizinkan `index.ts` atau file di dalamnya). Pilihan `index` diambil, bukan file internal, supaya Share_Module bergantung pada permukaan API Core_Model yang stabil, bukan pada tata letak file internalnya. Yang diimpor:

- Tipe (`import type`): `State`, `Grid`, `Cell`, `ColorIndex`, `CellSpecial`, `Critter`, `CritterCounters`, `CritterType`, `Direction`, `ScaleId`, `Position`.
- Nilai: `isValidState`, `FORMAT_VERSION`, `SCALE_IDS`, `COLOR_COUNT`, `GRID_MIN_SIZE`, `GRID_MAX_SIZE`, `TEMPO_MIN`, `TEMPO_MAX`, `SEED_MAX`, `MAX_CRITTERS`.

Konstanta `Number.MAX_SAFE_INTEGER` adalah nilai bawaan JavaScript (batas `nextCritterId` dan `counters`), bukan impor. Tidak ada impor dari package npm, modul bawaan Node, atau path lain di `src/`.

## Architecture

### Posisi dalam sistem

```mermaid
graph TD
  subgraph core["src/core (murni, bisa dites di Node)"]
    model["model/ — State, isValidState, konstanta [C]"]
    share["share/ — encodeState, decodeState [C]"]
  end
  subgraph impure["lapisan tak-murni (dites di browser)"]
    ui["ui/ — tombol Share, pesan error, contoh painting [B]"]
    maints["main.ts — baca/tulis location.hash [shared, PR]"]
  end
  share -->|import type State, isValidState, konstanta| model
  ui -->|encodeState(state), decodeState(hash)| share
  maints -->|decodeState(location.hash)| share
```

Arah ketergantungan selalu masuk ke Core_Model, tidak keluar. Share_Module tidak diimpor oleh Core_Model.

### Tata letak modul `src/core/share/`

Satu modul per konsep, file kecil (steering `structure.md`). Daftar file dan isinya:

| File | Isi | Ekspor utama |
| --- | --- | --- |
| `types.ts` | Tipe hasil publik, `type`-only | `DecodeError`, `DecodeResult` |
| `limits.ts` | Batas dan penanda versi | `SHARE_MAX_INPUT_LENGTH`, `SHARE_MAX_DECODED_BYTES`, `VERSION_PREFIX`, `VERSION_PREFIX_PATTERN`, `BASE64URL_ALPHABET` |
| `failure.ts` | Pembawa kegagalan internal (tidak di-export dari `index.ts`) | `DecodeFailure`, `fail` |
| `base64url.ts` | base64url byte ⇄ string, tulisan tangan | `bytesToBase64url`, `base64urlToBytes` |
| `varint.ts` | Varint unsigned base-128, aritmetika murni | `encodeVarint`, `decodeVarint` |
| `byteWriter.ts` | Buffer byte tumbuh untuk encoder | `ByteWriter` |
| `byteReader.ts` | Reader byte berbatas untuk decoder | `ByteReader` |
| `format.ts` | Tata letak biner v1 + cek kanonik | `encodePayload`, `decodePayload` |
| `encode.ts` | API encode publik | `encodeState` |
| `decode.ts` | API decode publik (normalisasi, pipa, catch-all) | `decodeState` |
| `index.ts` | Re-export publik Share_Module | semua API publik |

`index.ts` adalah satu-satunya pintu masuk publik (Requirement 1). `failure.ts` dan tipe/alat internal tidak di-re-export.

### Ketergantungan antarmodul

```mermaid
graph LR
  index["index.ts"] --> encode["encode.ts"]
  index --> decode["decode.ts"]
  index --> types["types.ts"]
  index --> limits["limits.ts"]
  encode --> format["format.ts"]
  encode --> b64["base64url.ts"]
  encode --> limits
  encode --> modelI["(model/index) isValidState, FORMAT_VERSION"]
  decode --> format
  decode --> b64
  decode --> limits
  decode --> failure["failure.ts"]
  decode --> types
  decode --> modelI
  format --> writer["byteWriter.ts"]
  format --> reader["byteReader.ts"]
  format --> failure
  format --> modelI
  writer --> varint["varint.ts"]
  reader --> varint
  reader --> failure
  b64 --> failure
```

Tidak ada siklus impor. `varint.ts` adalah daun yang dipakai writer dan reader. `failure.ts` dipakai banyak modul tetapi tidak mengimpor apa pun dari Share_Module.

### Aliran encode dan decode

```mermaid
flowchart TD
  subgraph enc["encodeState(state)"]
    E1["isValidState(state)?"] -->|tidak| E2["throw RangeError"]
    E1 -->|ya| E3["encodePayload(state) → Uint8Array"]
    E3 --> E4["bytesToBase64url(bytes)"]
    E4 --> E5["return VERSION_PREFIX + payload"]
  end
  subgraph dec["decodeState(input)"]
    D1["typeof input === 'string'?"] -->|tidak| DR1["not_a_string"]
    D1 -->|ya| D2["input.length > SHARE_MAX_INPUT_LENGTH?"]
    D2 -->|ya| DR2["too_long"]
    D2 -->|tidak| D3["normalisasi: trim whitespace, buang satu '#' di depan"]
    D3 --> D4["kosong?"] -->|ya| DR3["empty"]
    D4 -->|tidak| D5["cocok VERSION_PREFIX_PATTERN?"] -->|tidak| DR4["bad_prefix"]
    D5 -->|ya| D6["versi === FORMAT_VERSION?"] -->|tidak| DR5["unsupported_version"]
    D6 -->|ya| D7["perkiraan byte payload > SHARE_MAX_DECODED_BYTES?"] -->|ya| DR6["too_large"]
    D7 -->|tidak| D8["base64urlToBytes(payload)"] -->|char di luar alfabet| DR7["malformed_payload"]
    D8 -->|bytes| D9["decodePayload(bytes) via ByteReader"] -->|gagal / non-kanonik / sisa byte| DR7
    D9 -->|kandidat State| D10["isValidState(kandidat)?"] -->|tidak| DR8["invalid_state"]
    D10 -->|ya| DOK["{ ok: true, state }"]
  end
```

Seluruh badan `decodeState` dibungkus `try/catch` sebagai pertahanan berlapis: `ByteReader`, `base64urlToBytes`, dan `decodePayload` melempar `DecodeFailure` (pembawa internal) untuk menghentikan pemrosesan, dan `catch` memetakan `DecodeFailure` ke `reason`-nya serta memetakan error tak terduga apa pun ke `malformed_payload`. Dengan begitu `decodeState` tidak pernah melempar ke pemanggil (Requirement 6 kriteria 2).

### Mengapa packing biner memenuhi "terkompres" (steering `tech.md`)

Steering menyebut link "dikompres lalu di-base64url". Share_Module tidak memakai kompresor bernama; ia memadatkan `State` dengan packing biner, lalu meng-base64url byte-nya. Packing inilah kompresinya. Perbandingan kasar untuk grid 16×16 default (256 cell, 4 critter):

- **Serialisasi JSON** `State` itu: tiap cell kosong jadi `{"colorIndex":null}` (19 karakter), 256 cell ≈ 5.1 KB teks, plus pembungkus ≈ 5.3 KB. Mem-base64url teks JSON itu malah memanjangkannya jadi ≈ 7.0 KB.
- **Packing biner v1** State yang sama ≈ 156 byte (lihat Data Models), base64url ≈ 211 karakter.

Jadi packing biner ≈ 25× lebih pendek dari teks JSON dan ≈ 33× lebih pendek dari base64url-atas-JSON. Sumber penghematan: 4 bit per cell (bukan objek JSON per cell), tipe dan arah critter 2 bit masing-masing, field stretch (`special`, `portalPair`) disandikan sebagai daftar sparse (sebagian besar cell tidak punya), dan bilangan sebagai varint. Run-length encoding (RLE) atas bidang warna dipertimbangkan dan tidak diadopsi; alasannya di Data Models (bagian "Keputusan: tanpa RLE").

### Kemurnian dan pemeriksaan

- `eslint.config.js` melarang untuk `src/core/**/*.ts`: impor `three`/`three/*`, global `window`, `document`, `navigator`, `AudioContext`, `OfflineAudioContext`, `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance`, `crypto`, `Date`, dan properti `Math.random`. Share_Module tidak merujuk satu pun (Requirement 9 kriteria 1, 2).
- Semua variabel tingkat modul `const`, dan tabel lookup (alfabet base64url, peta kode) bertipe `readonly` lewat `as const` (Requirement 9 kriteria 3).
- `base64url.ts` boleh memakai operator bitwise karena hanya menggabung kelompok ≤ 24 bit (tiga byte) yang aman di dalam 32 bit. `varint.ts` **tidak** memakai bitwise; ia memakai `Math.floor`, `%`, dan perkalian karena nilainya bisa sampai `2^53 − 1`, di luar jangkauan operator bitwise 32-bit JavaScript.
- Tidak ada dependency baru. `vitest` dan `fast-check` sudah di `devDependencies`.

## Components and Interfaces

Semua tanda tangan publik di bawah diekspor dari `src/core/share/index.ts` (Requirement 1).

### API publik: `encodeState`, `decodeState` (`encode.ts`, `decode.ts`)

```ts
export function encodeState(state: State): string;
export function decodeState(input: unknown): DecodeResult;
```

- `encodeState(state)`: jika `isValidState(state)` `false` → `throw new RangeError(...)` tanpa mengembalikan string (Requirement 2 kriteria 3); jika tidak, kembalikan `VERSION_PREFIX + bytesToBase64url(encodePayload(state))`. Karena `isValidState` mensyaratkan `version === FORMAT_VERSION`, sebuah `State` yang `version`-nya bukan `FORMAT_VERSION` otomatis ditolak lewat jalur `RangeError` yang sama. `encodeState` hanya membaca argumennya dan membangun nilai baru, jadi argumennya tidak pernah berubah (Requirement 2 kriteria 4).
- `decodeState(input)`: sinkron, mengikuti diagram alir di atas, selalu mengembalikan `DecodeResult`, tidak pernah melempar (Requirement 5, 6). Argumen bertipe `unknown` supaya pemanggil JavaScript yang mengirim nilai non-string tertangani sebagai `'not_a_string'` secara tipe-aman (Requirement 5 kriteria 9).

### Tipe hasil (`types.ts`)

```ts
export type DecodeError =
  | 'empty'
  | 'too_long'
  | 'bad_prefix'
  | 'unsupported_version'
  | 'malformed_payload'
  | 'too_large'
  | 'invalid_state'
  | 'not_a_string';

export type DecodeResult =
  | { readonly ok: true; readonly state: State }
  | { readonly ok: false; readonly reason: DecodeError };
```

Discriminated union pada `ok`; semua field `readonly` (Requirement 1 kriteria 2, 4).

### Batas dan penanda versi (`limits.ts`)

```ts
export const VERSION_PREFIX = 'v1.' as const;
export const VERSION_PREFIX_PATTERN = /^v([1-9][0-9]*)\./;
export const BASE64URL_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_' as const;
export const SHARE_MAX_DECODED_BYTES = 28_000;
export const SHARE_MAX_INPUT_LENGTH = 40_000;
```

`VERSION_PREFIX_PATTERN` menuntut `v`, lalu digit `1`–`9` diikuti nol atau lebih digit `0`–`9` (tanpa nol di depan), lalu titik (Requirement 3 kriteria 3). Angka asal perhitungan batas ada di Data Models. `VERSION_PREFIX` memakai Format_Version dari Core_Model secara tidak langsung: nilai `'v1.'` dikunci untuk `FORMAT_VERSION = 1`, dan sebuah unit test menegaskan `VERSION_PREFIX === 'v' + FORMAT_VERSION + '.'` supaya keduanya tak pernah lepas sinkron.

### base64url (`base64url.ts`)

```ts
export function bytesToBase64url(bytes: Uint8Array): string;
export function base64urlToBytes(text: string, maxBytes: number): Uint8Array;
```

- `bytesToBase64url` memetakan tiap kelompok 3 byte ke 4 karakter alfabet, kelompok sisa 1 atau 2 byte ke 2 atau 3 karakter, tanpa padding `=` (Requirement 8 kriteria 1). Keluarannya hanya karakter alfabet (Requirement 8 kriteria 3, bagian kedua).
- `base64urlToBytes(text, maxBytes)`: panjang keluaran byte ditentukan dari panjang `text` (`floor(len / 4) * 3 + {0,1,2}`). Jika perkiraan itu melebihi `maxBytes` → `DecodeFailure('too_large')` tanpa mengalokasikan buffer lebih besar dari `maxBytes` (Requirement 7 kriteria 2). Jika ada karakter di luar alfabet, atau panjang sisa tidak sah (sisa 1 karakter mustahil di base64), atau bit sisa yang seharusnya nol tidak nol → `DecodeFailure('malformed_payload')` (Requirement 8 kriteria 2). Tidak melempar ke pemanggil publik; `DecodeFailure` ditangkap di `decodeState`.

### varint (`varint.ts`)

```ts
export function encodeVarint(value: number): number[];
export function decodeVarint(
  bytes: Uint8Array,
  offset: number,
  max: number,
): { readonly value: number; readonly nextOffset: number };
```

Varint unsigned base-128, little-endian per grup 7 bit, bit tertinggi tiap byte = penanda lanjut. `encodeVarint` memakai `Math.floor(v / 128)` dan `v % 128` (bukan bitwise). `decodeVarint`:

- Mengakumulasi `value += group * multiplier` dengan `multiplier *= 128` (aritmetika, bukan bitwise), paling banyak **8 byte** (cukup untuk `2^53 − 1`). Byte ke-9 yang masih berpenanda lanjut → `DecodeFailure('malformed_payload')`, sehingga masukan jahat tidak bisa berputar atau meluap.
- **Kanonik**: menolak bentuk over-long. Sebuah varint ≥ 2 byte yang byte terakhirnya `0x00` adalah bentuk tidak minimal → `DecodeFailure('malformed_payload')`.
- Menolak `value > max` → `DecodeFailure('malformed_payload')`. `max` diberikan pemanggil per field (lihat Data Models).
- Menolak baca di luar `bytes` → `DecodeFailure('malformed_payload')`.

### ByteWriter dan ByteReader (`byteWriter.ts`, `byteReader.ts`)

```ts
export class ByteWriter {
  byte(value: number): void;      // 0..255
  varint(value: number): void;    // memakai encodeVarint
  toBytes(): Uint8Array;
}

export class ByteReader {
  constructor(bytes: Uint8Array);
  byte(): number;                 // DecodeFailure('malformed_payload') bila di luar batas
  varint(max: number): number;    // memakai decodeVarint
  atEnd(): boolean;
}
```

`ByteReader` berbatas: setiap baca memeriksa posisi terhadap panjang buffer dan melempar `DecodeFailure` (ditangkap `decodeState`), jadi tidak pernah membaca di luar array. `ByteWriter` menampung `number[]` yang tumbuh lalu dipadatkan ke `Uint8Array`. Packing nibble bidang warna dikerjakan di `format.ts` memakai `ByteWriter.byte`/`ByteReader.byte`.

### Format payload v1 (`format.ts`)

```ts
export function encodePayload(state: State): Uint8Array;  // asumsi state sudah valid
export function decodePayload(bytes: Uint8Array): State;  // DecodeFailure pada bentuk tak sah
```

`encodePayload` menulis tata letak di Data Models memakai `ByteWriter`. `decodePayload` membacanya memakai `ByteReader`, menegakkan semua aturan kanonik, lalu — setelah byte terakhir — menuntut `reader.atEnd()`; sisa byte → `DecodeFailure('malformed_payload')` (Requirement 5 kriteria 6). `decodePayload` menyusun kandidat `State` dengan `version: FORMAT_VERSION`; nilai `version` tidak disimpan di payload karena sudah dibawa Version_Prefix. Validasi akhir `isValidState` dilakukan di `decodeState`, bukan di sini.

### failure (`failure.ts`)

```ts
export class DecodeFailure {
  constructor(readonly reason: DecodeError) {}
}
export function fail(reason: DecodeError): never; // throw new DecodeFailure(reason)
```

`DecodeFailure` adalah pembawa alur internal, bukan `Error`, dan tidak di-export dari `index.ts`. `decodeState` menangkapnya untuk mengubahnya menjadi `{ ok: false, reason }`.

## Data Models

### Urutan kode enum (kanonik)

Indeks ini tetap dan menjadi bagian format v1. Urutannya mengikuti tipe dan validator Core_Model.

| Enum | Kode | Nilai |
| --- | --- | --- |
| `ScaleId` | 0,1,2 | indeks ke `SCALE_IDS` = `pentatonic_minor`, `harmonic_minor`, `phrygian` |
| `CritterType` | 0,1,2,3 | `ghost`, `pumpkin`, `bat`, `spider` |
| `Direction` | 0,1,2,3 | `up`, `down`, `left`, `right` |
| `CellSpecial` (kode cell) | 0,1,2,3 | `tombstone`, `web`, `candle`, `portal` tanpa pair |
| | 4 | `portal` dengan `portalPair` |
| cell color nibble | 0..7 | `colorIndex` 0..7 |
| | 8 | `colorIndex: null` (Empty_Cell) |
| | 9..15 | ilegal → `malformed_payload` |

### Tata letak biner v1 (payload sebelum base64url)

Semua indeks cell row-major `i = y * width + x`, sama dengan Core_Model.

**A. Header**

| Field | Penyandian | Byte |
| --- | --- | --- |
| `width − 1` | 1 byte, 0..63 (tolak > `GRID_MAX_SIZE − 1`) | 1 |
| `height − 1` | 1 byte, 0..63 | 1 |
| `scaleId` | 1 byte, indeks 0..`SCALE_IDS.length − 1` | 1 |
| `tempo − TEMPO_MIN` | varint, max `TEMPO_MAX − TEMPO_MIN` (280) | 1–2 |
| `seed` | varint, max `SEED_MAX` (2^32 − 1) | 1–5 |
| `nextCritterId` | varint, max `Number.MAX_SAFE_INTEGER` (2^53 − 1) | 1–8 |

**B. Bidang warna** — `N = width × height` nibble (4 bit/cell), dua cell per byte: cell genap di nibble tinggi, cell ganjil di nibble rendah. Panjang `ceil(N / 2)` byte. Jika `N` ganjil, nibble rendah byte terakhir harus `0` (kanonik). Nibble bernilai 9..15 → `malformed_payload`.

**C. Daftar special (sparse)**

| Field | Penyandian |
| --- | --- |
| `specialCount` | varint, max `N` |
| per entri (×`specialCount`), terurut naik ketat menurut `cellIndex`: | |
| `cellIndex` | varint, max `N − 1` (duplikat atau tak terurut → `malformed_payload`) |
| `code` | 1 byte 0..4 (≥ 5 → `malformed_payload`) |
| `x`, `y` (hanya bila `code === 4`) | 1 byte masing-masing, `x < width`, `y < height` |

**D. Critter**

| Field | Penyandian |
| --- | --- |
| `critterCount` | 1 byte, 0..`MAX_CRITTERS` (> 64 → `malformed_payload`) |
| per critter (×`critterCount`, urutan dipertahankan): | |
| `typeDir` | 1 byte = `typeIndex × 4 + dirIndex`, 0..15 (nibble atas harus 0) |
| `x`, `y` | 1 byte masing-masing, `x < width`, `y < height` |
| `id` | varint, max `Number.MAX_SAFE_INTEGER` (cek `id < nextCritterId` dan keunikan diserahkan ke `isValidState`) |
| `flags` | 1 byte: bit0 counters ada, bit1 `slowBeatCounter` ada, bit2 `zigzagStep` ada. Hanya nilai `{0,1,3,5,7}` sah; selain itu → `malformed_payload` |
| `slowBeatCounter` (bila bit1) | varint, max `Number.MAX_SAFE_INTEGER` |
| `zigzagStep` (bila bit2) | varint, max `Number.MAX_SAFE_INTEGER` |

`flags` membedakan tiga kasus yang harus round-trip: tanpa field `counters` (0), `counters: {}` (1), dan `counters` berisi satu/dua penghitung (3/5/7). Setelah critter terakhir, reader harus `atEnd()`; sisa byte → `malformed_payload`.

### Keputusan: kanonik satu-ke-satu

Untuk setiap `State` valid hanya ada satu urutan byte v1 yang mungkin, karena: setiap varint minimal (over-long ditolak), setiap field kecil punya satu representasi dan diperiksa rentangnya, bidang warna memetakan tiap cell ke tepat satu nibble, daftar special terurut ketat tanpa duplikat, kehadiran `portalPair`/`counters` tersandi di `code`/`flags`, dan tidak boleh ada byte sisa atau bit tak terpakai bukan-nol. Maka decoder yang berhasil selalu memegang bentuk kanonik, sehingga untuk setiap `t` yang didecode `ok`, `encodeState(decodeState(t).state) === t` (Property 2). Kasus yang byte-nya sah tetapi State-nya melanggar aturan silang (mis. `id ≥ nextCritterId`, `id` duplikat, `portalPair` di luar grid) lolos cek kanonik tetapi ditolak `isValidState` sebagai `invalid_state` — kasus itu tidak pernah `ok`, jadi tidak melanggar Property 2.

### Keputusan: tanpa RLE pada bidang warna

RLE atas bidang warna dipertimbangkan karena painting umum banyak cell kosong beruntun. Diputuskan **tidak** dipakai, dengan alasan terukur:

- Satu-satunya target ukuran keras (Requirement 10 kriteria 1) adalah grid 16×16 tanpa special: packing nibble tetap menghasilkan bidang warna 128 byte → Share_String ≈ 211–238 karakter, jauh di bawah 2000. RLE tidak diperlukan untuk memenuhinya.
- Nibble tetap memberi batas ukuran bidang warna yang bebas-isi (`ceil(N/2)` byte), sehingga batas kasus terburuk mudah dihitung dan dibuktikan.
- Kasus terburuk RLE justru **membengkak** (data tanpa keberulangan), yang akan menaikkan `SHARE_MAX_INPUT_LENGTH` dan memperumit bukti kanonik (RLE perlu menolak run tidak maksimal).
- Grid 64×64 tidak punya target ukuran di requirements, hanya batas keamanan. RLE untuk 64×64 dicatat sebagai optimasi masa depan di Open Questions.

### Perhitungan batas ukuran

**Largest_Valid_State** (acuan requirements): grid 64×64 (`N = 4096`), setiap cell `special: 'portal'` dengan `portalPair`, 64 critter dengan `id` besar dan kedua `counters` di `Number.MAX_SAFE_INTEGER`, `seed = SEED_MAX`, `nextCritterId = Number.MAX_SAFE_INTEGER`, `tempo = TEMPO_MAX`.

| Bagian | Hitungan | Byte |
| --- | --- | --- |
| Header | 1 + 1 + 1 + 2 + 5 + 8 | 18 |
| Bidang warna | `ceil(4096 / 2)` | 2 048 |
| `specialCount` | varint(4096) | 2 |
| Entri special | 4096 × (varint cellIndex 2 + code 1 + x 1 + y 1) | 20 480 |
| `critterCount` | 1 byte | 1 |
| Rekaman critter | 64 × (typeDir 1 + x 1 + y 1 + id 8 + flags 1 + slow 8 + zigzag 8) = 64 × 28 | 1 792 |
| **Total payload** | | **24 341** |

base64url tanpa padding dari 24 341 byte = `floor(24341/3)×4 + 3` = 32 455 karakter; ditambah Version_Prefix `v1.` (3) = **32 458 karakter**.

Batas dipilih dengan sedikit headroom di atas kasus terburuk:

- `SHARE_MAX_DECODED_BYTES = 28_000` ≥ 24 341 (payload terbesar), jadi tidak ada State valid yang payload-nya ditolak `'too_large'` (Requirement 7 kriteria 5).
- `SHARE_MAX_INPUT_LENGTH = 40_000` ≥ 32 458 (Share_String terbesar), jadi tidak ada link dari State valid yang ditolak `'too_long'` (Requirement 7 kriteria 5, 6; Requirement 10 kriteria 2). Angka ini juga menampung base64url dari batas byte (28 000 byte ≈ 37 337 karакter), sehingga kedua gerbang konsisten.

Kedua gerbang tetap bisa dipicu input jahat sehingga teruji: input > 40 000 karakter → `too_long`; input base64url sah sepanjang 37 338–40 000 karakter → terdekode 28 001–30 000 byte > `SHARE_MAX_DECODED_BYTES` → `too_large` sebelum payload di-parse. Perkiraan byte dihitung dari panjang teks dulu, jadi `too_large` tidak pernah mengalokasikan di atas batas.

**Link tipikal 16×16** (Requirement 10 kriteria 1): grid 16×16 (`N = 256`), 8 critter, tanpa special, ~30% cell berwarna.

| Bagian | Byte |
| --- | --- |
| Header (tempo/seed/nextCritterId kecil) | ~6 |
| Bidang warna `ceil(256/2)` | 128 |
| `specialCount` = varint(0) | 1 |
| `critterCount` + 8 × (typeDir 1 + x 1 + y 1 + id 1 + flags 1) | 1 + 40 = 41 |
| **Total** | **~176** |

base64url(176) + prefix ≈ **238 karakter**, ≪ 2000 (Requirement 10 kriteria 1 terpenuhi dengan margin ~8×). Bidang warna 128 byte mendominasi, dan ukurannya tidak bergantung berapa cell diwarnai.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Tiap properti ditulis untuk property-based test fast-check (minimal 100 iterasi) dan, untuk yang memerlukan `State`, memakai generator bersama `tests/core/model/arbitraries.ts` (`stateArb` dan opsinya). Nomor properti dirujuk test lewat tag `Feature: sharing, Property {n}: {teks}`.

### Property 1: Round trip encode lalu decode

Untuk semua Valid_State `s` dari `stateArb()` (yang secara acak menyertakan/menghilangkan field stretch dan memakai `seed`/`nextCritterId`/`counters` sembarang), `decodeState(encodeState(s))` bernilai `{ ok: true, state }` dengan `state` Deep_Equal `s`, dan `isValidState(state)` `true`. Share_String yang dihasilkan cocok dengan pola `^v1\.[A-Za-z0-9_-]*$`, dan `decodeState('#' + encodeState(s))` serta `decodeState('  ' + encodeState(s) + '  ')` juga menghasilkan `state` Deep_Equal `s`. Test menarik dari `stateArb()`, `stateArb({ stretchFields: false })`, dan contoh dengan `seed = SEED_MAX`, `nextCritterId = Number.MAX_SAFE_INTEGER`, serta `counters` di `Number.MAX_SAFE_INTEGER`.

**Validates: Requirements 4.1, 4.2, 4.3, 5.1, 2.1, 2.2, 3.1, 6.1, 9.5**

### Property 2: Decode lalu encode identik (kanonik)

Untuk semua Valid_State `s`, dengan `t = encodeState(s)`, `decodeState(t).ok` bernilai `true` dan `encodeState(decodeState(t).state) === t`. Dengan kata lain setiap Share_String yang berhasil didecode sudah berbentuk kanonik.

**Validates: Requirements 2.1, 2.5**

### Property 3: Decode total untuk string apa pun

Untuk semua `string` `x` (dari `fc.string()` dan generator berbias: Version_Prefix diikuti base64url acak, link valid termasuk yang diberi awalan `#`/spasi, dan string JSON-mirip), `decodeState(x)` mengembalikan sebuah `DecodeResult` tanpa melempar; bila `ok` bernilai `true` maka `isValidState(state)` `true`, dan bila `ok` bernilai `false` maka `reason` salah satu dari delapan `DecodeError` dan tidak ada field `state`.

**Validates: Requirements 6.2, 6.3, 5.2, 5.6, 7.3**

### Property 4: Decode tahan terhadap link valid yang dimutasi

Untuk semua Valid_State `s` dan setiap mutasi tunggal atas `encodeState(s)` — membalik satu karakter, menyisipkan satu karakter, menghapus satu karakter, memotong di titik acak, atau menambahkan karakter acak — `decodeState(mutasi)` mengembalikan sebuah `DecodeResult` tanpa melempar dan tidak pernah mengembalikan `{ ok: true, state }` dengan `state` yang membuat `isValidState` `false`.

**Validates: Requirements 6.2, 6.3**

### Property 5: Decode total untuk nilai non-string

Untuk semua nilai `v` (dari `fc.anything()` ditambah `bigint`, `symbol`, `undefined`, fungsi), `decodeState(v)` mengembalikan sebuah `DecodeResult` tanpa melempar; bila `typeof v !== 'string'` maka hasilnya `{ ok: false, reason: 'not_a_string' }`.

**Validates: Requirements 5.9, 6.2**

### Property 6: Round trip base64url dan alfabet

Untuk semua urutan byte `b` (`fc.uint8Array()`), `base64urlToBytes(bytesToBase64url(b), b.length)` Deep_Equal `b`, dan `bytesToBase64url(b)` hanya berisi karakter alfabet base64url (`^[A-Za-z0-9_-]*$`, tanpa `=`).

**Validates: Requirements 8.1, 8.3**

### Property 7: base64url menolak karakter di luar alfabet tanpa melempar

Untuk semua string yang memuat paling sedikit satu karakter di luar alfabet base64url, `base64urlToBytes(text, SHARE_MAX_DECODED_BYTES)` gagal lewat `DecodeFailure('malformed_payload')` (ditangkap sebagai kegagalan, bukan lemparan ke pemanggil publik), bukan mengembalikan byte.

**Validates: Requirements 8.2**

### Property 8: Encode deterministik

Untuk semua Valid_State `s`, dua panggilan `encodeState(s)` berturut-turut menghasilkan string yang sama, dan sama dengan `encodeState(JSON.parse(JSON.stringify(s)))`.

**Validates: Requirements 2.5, 9.5**

### Property 9: Encode tidak mengubah argumennya

Untuk semua Valid_State `s` (dan untuk nilai tak-valid yang memicu `RangeError`), `encodeState` membiarkan argumennya Deep_Equal dengan salinan dalam yang diambil sebelum panggilan, baik saat mengembalikan string maupun saat melempar.

**Validates: Requirements 2.4**

### Property 10: Decode deterministik

Untuk semua `string` `x` yang panjangnya tidak melebihi `SHARE_MAX_INPUT_LENGTH`, dua panggilan `decodeState(x)` berturut-turut mengembalikan `DecodeResult` yang Deep_Equal.

**Validates: Requirements 6.4, 6.5, 9.5**

### Property 11: Ukuran encode di dalam batas untuk setiap State valid

Untuk semua Valid_State `s` (dari `stateArb()`, dari `stateArb({ width: 64, height: 64, minCritters: 64, maxCritters: 64 })`, dan contoh Largest_Valid_State yang disuntikkan), `encodeState(s).length ≤ SHARE_MAX_INPUT_LENGTH`, dan `decodeState(encodeState(s))` tidak pernah menolak dengan `'too_long'` atau `'too_large'`.

**Validates: Requirements 7.5, 7.6, 10.2, 4.4**

### Property 12: Link tipikal 16×16 tidak melebihi 2000 karakter

Untuk semua Valid_State `s` dari `stateArb({ width: 16, height: 16, maxCritters: 8, stretchFields: false })`, `encodeState(s).length ≤ 2000`.

**Validates: Requirements 10.1**

### Property 13: Versi tak didukung ditolak sebagai unsupported_version

Untuk semua bilangan bulat `v` dengan `2 ≤ v ≤ 1000` dan semua Valid_State `s`, dengan `payload` bagian setelah Version_Prefix pada `encodeState(s)`, `decodeState('v' + v + '.' + payload)` bernilai `{ ok: false, reason: 'unsupported_version' }`.

**Validates: Requirements 3.4**

### Property 14: Round trip dan kanonik varint

Untuk semua bilangan bulat `n` dengan `0 ≤ n ≤ Number.MAX_SAFE_INTEGER`, `decodeVarint(Uint8Array.from(encodeVarint(n)), 0, Number.MAX_SAFE_INTEGER).value === n`, bentuk tulisnya memakai paling banyak 8 byte, dan `decodeVarint` menolak (lewat `DecodeFailure`) bentuk over-long (byte `0x00` di akhir varint multi-byte) serta nilai yang melebihi `max`.

**Validates: Requirements 4.2, 9.5**

## Error Handling

Share_Module membedakan tiga sikap: **melempar `RangeError`** dari `encodeState` untuk State tak valid, **mengembalikan `{ ok: false, reason }`** dari `decodeState` untuk masukan bermasalah, dan **`DecodeFailure` internal** yang tidak pernah keluar dari `decodeState`.

- **`encodeState(state)`** melempar `RangeError` bila `isValidState(state)` `false`, termasuk saat `version !== FORMAT_VERSION` (Requirement 2 kriteria 3). Tidak mengembalikan string, tidak mengubah argumen (Requirement 2 kriteria 4).
- **`decodeState(input)`** tidak pernah melempar (Requirement 6 kriteria 2). Urutan pemetaan ke `DecodeError`: `not_a_string` → `too_long` → `empty` → `bad_prefix` → `unsupported_version` → `too_large` → `malformed_payload` → `invalid_state`. Seluruh badannya dibungkus `try/catch`: `DecodeFailure` dipetakan ke `reason`-nya, dan error tak terduga apa pun dipetakan ke `malformed_payload` sebagai pertahanan berlapis (Requirement 6 kriteria 2).
- **`ByteReader`**, **`base64urlToBytes`**, **`decodeVarint`**, dan **`decodePayload`** melempar `DecodeFailure` (bukan `Error`) untuk menghentikan pemrosesan. `ByteReader` berbatas sehingga tidak pernah membaca di luar buffer; `decodeVarint` dibatasi 8 byte sehingga tidak berputar atau meluap pada masukan jahat.
- **Gerbang `isValidState`**: `decodeState` meloloskan kandidat sebagai `{ ok: true, state }` hanya bila `isValidState` `true`; selain itu `invalid_state` (Requirement 5 kriteria 8, Requirement 7 kriteria 3, Requirement 6 kriteria 3). Ini menangkap pelanggaran aturan silang yang lolos cek kanonik (mis. `id ≥ nextCritterId`).
- **Tanpa eksekusi kode**: decode hanya membaca byte lewat parser biner sendiri, tanpa `eval` atau konstruktor `Function` (Requirement 7 kriteria 4).

## Testing Strategy

### Pendekatan ganda

- **Property test (fast-check):** 14 properti di atas, masing-masing satu property test, minimal 100 iterasi (`fc.assert(fc.property(...), { numRuns: 100 })` atau lebih). Tag tiap test: `Feature: sharing, Property {n}: {teks properti}`. Property 1 (round trip) dan Property 3 (decode tahan banting) memenuhi Requirement 11 kriteria 4.
- **Unit test (Vitest):** contoh konkret, kasus batas, dan kondisi error. Requirement 11 kriteria 5 menuntut unit test untuk: string kosong, `'#'` saja, prefix salah, versi tak didukung, karakter di luar base64url, payload base64url terpotong, base64url sah dari byte acak (→ `malformed_payload`), payload yang terdekode menjadi State tak valid (→ `invalid_state`), dan masukan melebihi `SHARE_MAX_INPUT_LENGTH`. Ditambah: normalisasi `#`/whitespace, `too_large` dari payload panjang, `RangeError` untuk State tak valid dan `version` salah, Largest_Valid_State round trip, dan `VERSION_PREFIX === 'v' + FORMAT_VERSION + '.'`.
- **Gerbang SMOKE/konfigurasi:** `npm run build` (tsc) menegakkan readonly dan tipe (Requirement 1); `npm run lint` menegakkan larangan `three`/DOM/Web Audio/timer/`Math.random`/`crypto`/`Date`/`performance` dan `const`/`readonly` untuk `src/core/share/` (Requirement 9 kriteria 1, 2, 3); impor hanya dari `src/core/model/` diperiksa review dan lint (Requirement 9 kriteria 4). Larangan `eval`/`Function` (Requirement 7 kriteria 4) ditegakkan review dan lint.

### Lokasi dan penamaan file (Requirement 11 kriteria 1, 2)

Test mirror sumber: `src/core/share/<name>.ts` → `tests/core/share/<name>.test.ts` (unit) dan/atau `tests/core/share/<name>.prop.test.ts` (property). Semua file sumber di `src/core/share/`, semua test di `tests/core/share/`.

| Properti | Property test file | Unit test file terkait |
| --- | --- | --- |
| P6, P7 | `base64url.prop.test.ts` | `base64url.test.ts` (vektor dikenal, sisa 1/2/3 byte, string kosong) |
| P14 | `varint.prop.test.ts` | `varint.test.ts` (0, 127, 128, 2^32−1, 2^53−1; over-long ditolak; > max ditolak) |
| P8, P9, P11, P12 | `encode.prop.test.ts` | `encode.test.ts` (`RangeError` untuk State tak valid & `version` salah; ukuran & round trip Largest_Valid_State) |
| P1, P2, P3, P4, P5, P10, P13 | `decode.prop.test.ts` | `decode.test.ts` (semua kasus Requirement 11.5 + normalisasi + `too_large` + gerbang `invalid_state`) |
| — | — | `format.test.ts` (tata letak contoh kecil; penolakan kanonik: indeks special tak terurut/duplikat, varint over-long, byte sisa, kode di luar rentang, nibble 9..15, bit tak terpakai bukan-nol, `flags` ilegal) |
| — | — | `byteWriter.test.ts`, `byteReader.test.ts` (baca di luar batas gagal; `atEnd`) |
| — | — | `limits.test.ts` (konstanta bilangan bulat positif; batas menampung Largest_Valid_State) |
| — | — | `index.test.ts` (permukaan API Requirement 1: fungsi ada, hasil bukan `Promise`, union `ok`) |

`types.ts` (hanya tipe) dan `failure.ts` (pembawa internal) tidak punya test berdiri sendiri; keduanya teruji lewat `encode`/`decode`.

### Konfigurasi property test

- Minimal 100 iterasi per properti. P3, P4, dan P5 (totalitas decode) sebaiknya memakai lebih banyak iterasi (mis. 1000) karena ruang masukannya paling luas dan murah.
- Memakai library fast-check 4.11 yang sudah ada; tidak ada implementasi PBT dari nol.
- Generator `State` hanya dari `tests/core/model/arbitraries.ts` (`stateArb`, `stateArb({ stretchFields: false })`, `stateArb({ width, height, minCritters, maxCritters })`). Byte mentah dari `fc.uint8Array`, string dari `fc.string`, nilai sembarang dari `fc.anything` (Requirement 11 kriteria 3).

### Kriteria selesai

`npm test`, `npm run lint`, dan `npm run build` keluar dengan kode 0 pada branch `feature/sharing`, dengan perubahan hanya di `src/core/share/`, `tests/core/share/`, `.kiro/specs/sharing/`, dan `docs/kiro-log/nabotz.md` (Requirement 11 kriteria 7).

## Needs from other parts

Spec ini hanya mengubah path milik `nabotz` (`src/core/share/`, `tests/core/share/`, `.kiro/specs/sharing/`, `docs/kiro-log/nabotz.md`). Tidak ada perubahan yang dibutuhkan pada `src/core/model/`: `isValidState`, `FORMAT_VERSION`, `SCALE_IDS`, dan semua konstanta batas sudah diekspor dari `src/core/model/index`. Hal berikut dibutuhkan dari A dan B dan **tidak** dikerjakan di spec ini; semuanya diubah pemiliknya di branch masing-masing (Requirement 11 kriteria 6).

### Dari B (`zenquessence`) — `src/ui/` dan `public/`

1. **Tombol Share memakai `encodeState`.** Tombol Share memanggil `encodeState(state)` lalu menaruh `'#' + hasil` di URL (`location.hash`) dan/atau menyalinnya ke clipboard. Share_Module hanya menyediakan string; penulisan `location.hash` dan clipboard adalah kode tak-murni milik B.
2. **Pesan error per `reason`.** Saat membuka link gagal, UI memanggil `decodeState(location.hash)` dan menampilkan pesan sesuai `reason` (`DecodeError`). Pemetaan `reason` → teks ramah-pengguna dibuat B.
3. **Contoh painting sebagai string `v1.`.** Contoh painting siap-main disimpan sebagai Share_String (`'v1.' + payload`) yang **dihasilkan dengan `encodeState`** dari `State` yang disusun B, bukan ditulis tangan, supaya selalu valid dan kanonik. Jika `FORMAT_VERSION` naik, contoh-contoh itu diregenerasi dengan `encodeState` pada versi baru.

### Dari A (`sendori`) — branch `feature/audio-engine`

4. **Lepas `lz-string`.** Draft audio-engine menambahkan `lz-string` untuk share link (lihat `pesan-untuk-sendori.md`). Sharing tidak memerlukannya: format biner + base64url ditulis tangan tanpa dependency (Keputusan terkunci 2). Mohon `lz-string` tidak ikut masuk dari branch A.

### Shared — `src/main.ts` (usulan lewat PR, bukan task spec ini)

5. **Penyambungan saat load.** Saat aplikasi dimuat, `src/main.ts` membaca `location.hash`, memanggil `decodeState(location.hash)`, memakai `state` bila `ok` dan jatuh ke `createInitialState()` bila tidak. Opsional, mendengarkan event `hashchange` untuk memuat ulang saat hash berubah. Ini perubahan file **shared** yang diusulkan untuk PR bersama — bukan task spec ini — dan diumumkan ke tim. `src/main.ts` dan `index.html` tidak disentuh di branch `feature/sharing`.

## Open Questions

Butuh konfirmasi user/tim; tidak diputuskan sepihak oleh spec ini:

1. **Nilai batas.** `SHARE_MAX_INPUT_LENGTH = 40000` dan `SHARE_MAX_DECODED_BYTES = 28000` diturunkan dari Largest_Valid_State (payload terbesar 24 341 byte, Share_String terbesar 32 458 karakter) plus headroom. Keduanya bisa diperketat tanpa menolak State valid mana pun. Apakah nilai ini oke, atau tim ingin lebih ketat?
2. **RLE untuk grid besar.** Bidang warna 64×64 memakai 2 048 byte tetap (≈ 2 731 karakter base64url). RLE bisa memperpendek link 64×64 yang jarang terisi, dengan biaya kompleksitas kanonik dan kasus terburuk yang membengkak. Tidak diadopsi sekarang. Perlu diadopsi bila painting 64×64 sering dibagikan?
3. **Normalisasi masukan.** Decode membuang satu `#` di depan dan spasi ASCII di ujung sebelum memproses. Konfirmasi dengan B bahwa UI meneruskan `location.hash` apa adanya (termasuk `#`), bukan sudah dipotong.
4. **Sumber impor model.** Share_Module mengimpor dari `src/core/model/index` (barrel publik), bukan file internal. Konfirmasi bahwa ini pilihan yang disepakati untuk mengurangi kopling ke tata letak internal Core_Model.
