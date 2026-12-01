# Design Document

## Overview

Spec ini merancang Core_Model TombsPad: kumpulan modul TypeScript murni di `src/core/model/` yang menjadi fondasi data dan satu jam permainan (`step`) untuk ketiga bagian tim. Core_Model mendefinisikan tipe bersama (`State`, `Grid`, `Cell`, `Critter`, `NoteEvent`, dan lainnya), helper grid (`cellAt`, `isInBounds`), pembuat State awal (`createInitialState`), validator (`isValidState`), pemberi id critter (`allocateCritterId`), antarmuka aturan gerak (`MovementRule`, `CritterMove`), aturan gerak sementara (`stubMovementRule`), dan fungsi `step`/`createStep`. Generator fast-check bersama tinggal di `tests/core/model/arbitraries.ts`.

Tujuan desain:

- **Murni dan deterministik.** Tidak ada `Math.random`, `Date`, timer, DOM, Three.js, atau Web Audio. State yang sama selalu memberi hasil yang sama, sehingga share link membuka karya identik dan property test bisa ditulis. Aturan ini sudah dipaksa `eslint.config.js` untuk `src/core/**/*.ts`, dan readonly diperiksa `tsc` saat `npm run build`.
- **Immutable.** Semua field tipe inti `readonly` dan semua array `ReadonlyArray`. Fungsi tidak pernah mengubah argumennya, bahkan saat argumen dibekukan `Object.freeze` secara rekursif.
- **Satu jam.** `step(state) → { state, notes }` memajukan setiap critter satu cell dengan memanggil `MovementRule` per critter. Scheduler audio A memanggilnya sekali per beat; render hanya menganimasikan di antara beat.
- **Batas kepemilikan bersih.** Semua file spec ini berada di `src/core/model/` dan `tests/core/model/` (milik `nabotz`, bagian C). Hal yang dibutuhkan dari A (`sendori`) dan B (`zenquessence`) dikumpulkan di bagian "Needs from other parts", bukan diubah langsung.

Desain mengikuti semua asumsi di pendahuluan requirements: `up` berarti `y − 1` (baris 0 di atas), ukuran grid 1–64 (default 16), tempo bilangan bulat 20–300 (default 120), skala default `pentatonic_minor`, `seed` 0..2^32−1 (default 0), maksimal 64 critter, `NoteEvent` diurutkan mengikuti urutan critter di `state.critters`, dan pada grid selebar atau setinggi 1 critter yang memantul tetap di cell-nya lalu berbalik arah.

## Architecture

### Posisi dalam sistem

```mermaid
graph TD
  subgraph core["src/core (murni, bisa dites di Node)"]
    model["model/ — tipe, step, validator, factory [C]"]
    critters["critters/ — MovementRule final [B]"]
    scale["scale.ts — colorToNote [A]"]
  end
  subgraph impure["lapisan tak-murni (dites di browser)"]
    audio["audio/ + scheduler [A]"]
    render["render/ [A, B]"]
    ui["ui/ [B]"]
    share["core/share/ [C]"]
  end
  critters -->|MovementRule| model
  model -->|State, step, NoteEvent| audio
  model -->|State, cellAt| render
  model -->|ScaleId, ColorIndex| scale
  scale -->|colorToNote| audio
  model -->|isValidState, State| share
  audio -->|step per beat| model
```

Core_Model tidak mengimpor apa pun dari luar `src/core/model/`, dengan satu pengecualian terkendali: file penentu Movement_Rule default akan mengimpor aturan gerak B dari `src/core/critters/` setelah modul itu di-merge (Requirement 6 kriteria 5). Arah ketergantungan lain selalu masuk ke Core_Model, tidak keluar.

### Tata letak modul `src/core/model/`

Satu modul per konsep, file kecil (steering `structure.md`). Daftar file dan isinya:

| File | Isi | Ekspor utama |
| --- | --- | --- |
| `types.ts` | Semua tipe bersama, `type`-only | `State`, `Grid`, `Cell`, `ColorIndex`, `CellSpecial`, `Position`, `Direction`, `CritterType`, `CritterId`, `CritterCounters`, `Critter`, `ScaleId`, `NoteEvent`, `CritterMove`, `MovementRule`, `StepResult`, `StepFunction` |
| `constants.ts` | Konstanta batas dan `SCALE_IDS` | `FORMAT_VERSION`, `COLOR_COUNT`, `GRID_MIN_SIZE`, `GRID_MAX_SIZE`, `DEFAULT_GRID_SIZE`, `TEMPO_MIN`, `TEMPO_MAX`, `DEFAULT_TEMPO`, `DEFAULT_SCALE_ID`, `SEED_MAX`, `MAX_CRITTERS`, `SCALE_IDS` |
| `grid.ts` | Pembacaan cell, cek batas, dan pembaruan satu cell | `cellAt`, `isInBounds`, `withCell` |
| `state.ts` | Pembuat State awal | `createInitialState` |
| `validate.ts` | Validator type guard | `isValidState` |
| `ids.ts` | Alokasi id critter | `allocateCritterId` |
| `stubMovement.ts` | Aturan gerak sementara | `stubMovementRule` |
| `step.ts` | Mesin step dan factory | `createStep`, `stepWith` |
| `defaultStep.ts` | **Satu-satunya** tempat memilih Movement_Rule default; satu-satunya file model yang kelak mengimpor dari `src/core/critters/` | `step` |
| `index.ts` | Re-export publik seluruh Core_Model | semua di atas |

`index.ts` adalah satu-satunya pintu masuk publik. Modul internal boleh saling impor di dalam `src/core/model/` (misalnya `grid.ts` dari `step.ts`), tetapi tidak mengimpor dari package npm, modul bawaan Node, `src/core/scale.ts`, atau path lain (Requirement 1 kriteria 9).

### Ketergantungan antarmodul

```mermaid
graph LR
  index["index.ts"] --> types
  index --> constants
  index --> grid
  index --> state
  index --> validate
  index --> ids
  index --> stub["stubMovement.ts"]
  index --> step["step.ts"]
  index --> def["defaultStep.ts"]
  constants --> types
  grid --> types
  grid --> validate
  state --> types
  state --> constants
  state --> validate
  validate --> types
  validate --> constants
  ids --> types
  stub --> types
  stub --> grid
  step --> types
  step --> grid
  def --> step
  def --> stub
  def --> types
  def -. "nanti (setelah B merge)" .-> cr["../critters/move.ts"]
  cr -. "nanti" .-> index
```

Garis `grid --> validate` adalah tambahan untuk `withCell` (lihat bagian `withCell` di Components and Interfaces): `grid.ts` memakai helper internal `isValidCell` dari `validate.ts` agar aturan Cell tidak diduplikasi. Ini tidak membuat siklus, karena `validate.ts` hanya mengimpor `constants.ts` dan `types.ts` dan tidak pernah mengimpor `grid.ts`.

Garis putus-putus adalah ketergantungan masa depan yang membentuk siklus `index.ts → defaultStep.ts → critters/move.ts → index.ts`. Penanganannya dijelaskan di bawah.

### Keputusan desain: siklus impor aman di segala urutan (Requirement 6 kriteria 8)

Setelah aturan gerak B di-merge, `defaultStep.ts` akan mengimpor `moveCritter` dari `src/core/critters/move.ts`, sementara `move.ts` mengimpor tipe dan helper dari `src/core/model/index.ts`. Dengan ES module, siklus ini berisiko kalau `step` dibangun saat inisialisasi modul:

```ts
// BERISIKO — jangan dipakai:
export const step = createStep(moveCritter); // moveCritter bisa belum terinisialisasi saat siklus
```

Kalau `move.ts` diimpor lebih dulu, ia memicu evaluasi `index.ts`, yang mengevaluasi `defaultStep.ts`, yang membaca `moveCritter` saat binding itu masih `undefined` (temporal dead zone / binding belum terisi), sehingga `createStep(undefined)` menghasilkan `step` yang rusak.

**Solusi:** `step` adalah **deklarasi fungsi** (ter-hoist, binding tersedia sejak awal) yang membaca aturan geraknya **saat dipanggil**, bukan saat modul dievaluasi:

```ts
// src/core/model/defaultStep.ts
import { stubMovementRule } from './stubMovement'; // nanti: import { moveCritter } from '../critters/move'
import { stepWith } from './step';
import type { State, StepResult } from './types';

export function step(state: State): StepResult {
  return stepWith(stubMovementRule, state); // nanti: stepWith(moveCritter, state)
}
```

`step` dan `createStep` adalah fungsi begitu impor selesai, apa pun modul yang dievaluasi lebih dulu, karena deklarasi fungsi ter-hoist dan tidak ada aturan gerak yang dipanggil di tingkat modul. Aturan gerak hanya dibaca di badan fungsi, yaitu saat semua modul sudah terinisialisasi. Mengganti stub dengan aturan B nanti hanya mengubah satu baris impor di `defaultStep.ts`: tipe `MovementRule`, `CritterMove`, `StepFunction`, serta signature `step` dan `createStep` tidak berubah, dan tidak ada file di `src/core/critters/` yang ikut berubah (Requirement 6 kriteria 5).

Untuk memperkecil permukaan siklus, kami juga **menyarankan B mengimpor dari file spesifik** (`src/core/model/types`, `src/core/model/grid`) alih-alih dari `index.ts`. Ini bukan syarat kebenaran (desain di atas sudah aman walau B mengimpor dari `index.ts`), hanya pengurang risiko. Pilihan ini dicatat di "Needs from other parts".

### Kemurnian dan pemeriksaan

- `eslint.config.js` sudah melarang untuk `src/core/**/*.ts`: impor `three`/`three/*`, global `window`, `document`, `navigator`, `AudioContext`, `OfflineAudioContext`, `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance`, `crypto`, `Date`, dan properti `Math.random`. Core_Model tidak merujuk satu pun dari itu (Requirement 10 kriteria 4, 5).
- Semua variabel tingkat modul dideklarasikan `const`, dan konstanta array/objek (termasuk `SCALE_IDS`) bertipe `readonly` serta dibekukan nilainya lewat anotasi `as const`, sehingga tidak ada state tersembunyi di luar argumen dan nilai kembalian (Requirement 10 kriteria 6).
- `tsc` pada `npm run build` memeriksa readonly: kode yang menugaskan ke field inti atau memanggil `push`/`pop`/`splice`/`sort` pada array inti gagal dikompilasi (Requirement 1 kriteria 5).
- Vitest berjalan di environment `node` (`vite.config.ts`), pada Node yang memenuhi `engines` `package.json` (`^22.13.0 || ^24.0.0 || >=26.0.0`; lingkungan uji saat ini Node 24).
- Tidak ada dependency baru. `vitest` dan `fast-check` sudah di `devDependencies`. Jika suatu saat butuh dependency baru, itu akan dilaporkan ke user lebih dulu (steering `tech.md`).

## Components and Interfaces

Semua tanda tangan di bawah diekspor dari `src/core/model/index.ts` (Requirement 1 kriteria 1, Requirement 2 kriteria 6, Requirement 6 kriteria 3, Requirement 8 kriteria 1).

### Grid: `cellAt`, `isInBounds`, `withCell` (`grid.ts`)

```ts
export function isInBounds(grid: Grid, x: number, y: number): boolean;
export function cellAt(grid: Grid, x: number, y: number): Cell | undefined;
export function withCell(grid: Grid, x: number, y: number, cell: Cell): Grid;
```

- `isInBounds` mengembalikan `true` tepat ketika `x` dan `y` bilangan bulat berhingga dengan `0 ≤ x < width` dan `0 ≤ y < height`. `-0` dihitung sama dengan `0`. Nilai pecahan, `NaN`, `Infinity`, `-Infinity` → `false`, tanpa melempar (Requirement 2 kriteria 4). Implementasi: `Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < width && y >= 0 && y < height`. `Number.isInteger` sudah menolak pecahan/`NaN`/`Infinity`; `-0` lolos sebagai `0` secara alami (tidak dipaksa ditolak di sini, berbeda dari validator).
- `cellAt` mengembalikan `grid.cells[y * width + x]` **identik menurut `===`** (bukan salinan) tepat ketika `isInBounds(grid, x, y)`, selain itu `undefined` (Requirement 2 kriteria 2, 3, 5). Guard memakai `isInBounds` dulu, sehingga kasus `x = width, y = 0` (yang indeks datarnya masih di dalam `cells`) tetap mengembalikan `undefined`, bukan cell baris lain (Requirement 2 kriteria 3).
- `withCell(grid, x, y, cell)` mengembalikan Grid baru yang `width`/`height`-nya sama dan `cells`-nya array baru (hasil `grid.cells.slice()`), dengan elemen pada indeks `y * width + x` diganti salinan segar `cell` (Requirement 13 kriteria 2, 3, 4). Dipakai A di `Canvas.ts` untuk melukis dan meng-undo (Requirement 13 user story). Rancangannya (Requirement 13):
  - **Cek batas dulu.** Kalau `!isInBounds(grid, x, y)` → `RangeError` yang menyebut `x` dan `y` beserta ukuran grid, memakai gaya pesan `createInitialState`/`allocateCritterId` (menyebut nama/field, tidak pernah mengubah objek argumen menjadi string). `-0` lolos sebagai 0, sama seperti `isInBounds` (kriteria 6).
  - **Cek cell berikutnya.** Kalau `!isValidCell(cell, grid.width, grid.height)` → `RangeError` tanpa mengembalikan Grid, sehingga Valid_State tetap valid (kriteria 7). `isValidCell` adalah helper internal `validate.ts` (lihat di bawah), jadi aturan Cell tidak diduplikasi.
  - **Salinan segar, tanpa aliasing.** Cell yang ditulis dibangun ulang: `colorIndex` selalu disalin; `special` dan `portalPair` hanya disertakan kalau ada pada `cell` (field opsional yang absen dihilangkan), dan `portalPair` disalin sebagai `{ x, y }` baru agar hasilnya tidak berbagi objek `portalPair` dengan argumen (kriteria 3). Elemen `cells` lain memakai referensi `===` yang sama dengan masukan — murah dan aman karena Cell `readonly` (kriteria 4).
  - **Murni.** `grid` dan `cell` tidak pernah diubah, baik saat berhasil maupun saat melempar, karena `withCell` hanya membaca masukan lalu membangun objek baru (kriteria 5, 10). Deterministik: hasil hanya bergantung pada argumen (kriteria 10).

### Validasi Cell bersama: `isValidCell` (internal `validate.ts`)

`withCell` dan State_Validator memakai aturan Cell yang sama. Agar tidak terduplikasi, `validate.ts` mengekspor helper internal:

```ts
export function isValidCell(value: unknown, width: number, height: number): boolean;
```

`isValidCell` sudah ada di `validate.ts` dan dipakai `isValidGrid` untuk memeriksa tiap Cell (Requirement 4 kriteria 3, 7, 8, 9, 18, 21). Perubahannya hanya menambahkan kata kunci `export` supaya `grid.ts` bisa mengimpornya; perilakunya tidak berubah, jadi semua tes validator yang ada tetap lolos. Seperti `isStrictInteger`, helper ini **tidak** di-re-export dari `index.ts`, jadi bukan bagian API publik (dikunci oleh `tests/core/model/index.test.ts`). Ini menambah satu garis `grid → validate` pada diagram ketergantungan; karena `validate.ts` hanya mengimpor `constants.ts` dan `types.ts`, tidak ada siklus.

### State awal: `createInitialState` (`state.ts`)

```ts
export interface CreateInitialStateOptions {
  readonly width?: number;
  readonly height?: number;
  readonly scaleId?: ScaleId;
  readonly tempo?: number;
  readonly seed?: number;
}
export function createInitialState(options?: CreateInitialStateOptions): State;
```

- Tanpa argumen, `undefined`, atau `{}` → State default: grid `16 × 16` berisi Cell `{ colorIndex: null }`, `critters: []`, `scaleId: 'pentatonic_minor'`, `tempo: 120`, `seed: 0`, `nextCritterId: 0`, `version: FORMAT_VERSION` (Requirement 3 kriteria 1, 2).
- Opsi yang diisi dipakai; opsi `undefined`/tak-diisi pakai default (Requirement 3 kriteria 3, 6).
- Validasi opsi urut `width`, `height`, `scaleId`, `tempo`, `seed`. Opsi pertama yang tidak valid memicu `RangeError` yang pesannya memuat nama opsi itu; State tidak dikembalikan (Requirement 3 kriteria 4, 7). "Bilangan bulat" memakai aturan ketat (lihat `isStrictInteger` di Data Models; helper ini tinggal di `validate.ts`, diimpor `state.ts`, dan tidak di-re-export dari `index.ts`): `-0`, `NaN`, `Infinity`, pecahan, string angka, dan tipe non-`number` (selain `undefined`) ditolak.
- Untuk semua kombinasi opsi valid, State yang dikembalikan membuat `isValidState` mengembalikan `true` dan field-nya sesuai opsi/default (Requirement 3 kriteria 5, 6).

### Validator: `isValidState` (`validate.ts`)

```ts
export function isValidState(value: unknown): value is State;
```

Algoritma dirancang agar **tidak pernah melempar** untuk input apa pun yang tersusun dari objek biasa, array (termasuk bercelah), dan primitif (termasuk `undefined`, `bigint`, `symbol`), bahkan dengan **referensi melingkar** (Requirement 4 kriteria 20). Kuncinya: validator hanya menelusuri field yang **dikenal** dari tiap tipe, dan setiap field dikenal punya kedalaman berhingga (`State → grid → cells[] → cell → portalPair → {x, y: number}`, dan `State → critters[] → critter → position/counters`). Validator tidak pernah rekursi ke struktur asing, sehingga siklus di tempat tak dikenal tidak bisa membuatnya berputar.

Langkah (semua "bilangan bulat" = `isStrictInteger`, yang menolak `-0`):

1. **Whitelist kunci per tipe.** Untuk tiap objek (State, Grid, Cell, Position, Critter, Critter_Counters), kumpulkan own key lewat `Reflect.ownKeys`. `Object.keys` melewatkan key symbol dan key non-enumerable, padahal Requirement 4 kriteria 18 menolak setiap own property di luar daftar field; `Reflect.ownKeys` tidak bisa melempar pada objek biasa (hanya Proxy yang bisa, dan Proxy di luar cakupan kriteria 20). Tolak kalau ada key di luar daftar field tipe itu, kalau ada field wajib yang hilang, atau kalau field wajib/opsional mana pun bernilai `undefined` (Requirement 4 kriteria 3, 18). Objek harus "objek biasa": `typeof === 'object'`, bukan `null`, bukan array (Requirement 4 kriteria 3). `cells` dan `critters` justru harus `Array.isArray`.
2. `version === FORMAT_VERSION` (identik `===`, string `'1'` ditolak) (kriteria 4).
3. `grid.width`, `grid.height` bilangan bulat `GRID_MIN_SIZE..GRID_MAX_SIZE` (kriteria 5). `grid.cells` array dengan panjang `width × height` (kriteria 6).
4. Tiap Cell: objek dengan kunci subset `{colorIndex, special?, portalPair?}`; `colorIndex` `null` atau bilangan bulat `0..COLOR_COUNT−1` (kriteria 7); `special` kalau ada harus salah satu string Cell_Special persis (kriteria 8); `portalPair` kalau ada hanya sah bila `special === 'portal'` dan `portalPair` Position In_Bounds untuk grid ini (kriteria 9). Celah array bercelah terbaca `undefined` → bukan objek → ditolak tanpa melempar (kriteria 20).
5. `critters` array dengan ≤ `MAX_CRITTERS` elemen (64 diterima, 65 ditolak) (kriteria 10). Tiap Critter: `type` ∈ Critter_Type, `direction` ∈ Direction, `position` In_Bounds (dengan x, y bilangan bulat ketat, sehingga `-0` ditolak) (kriteria 11); `id` bilangan bulat `0..nextCritterId−1` dan unik antar-critter (kriteria 12); `counters` kalau ada objek dengan `slowBeatCounter`/`zigzagStep` bilangan bulat `0..Number.MAX_SAFE_INTEGER` (kriteria 13).
6. `scaleId` ∈ `SCALE_IDS` (kriteria 14); `tempo` bilangan bulat `TEMPO_MIN..TEMPO_MAX` (kriteria 15); `seed` bilangan bulat `0..SEED_MAX` (kriteria 16); `nextCritterId` bilangan bulat `0..Number.MAX_SAFE_INTEGER` (kriteria 17).
7. Kalau tak satu pun kondisi penolakan terpenuhi → `true`, termasuk kasus batas sah: dua critter pada posisi sama, `critters` kosong, `id` tidak berurutan/tidak urut naik, Cell `'portal'` tanpa `portalPair`, dan `counters` objek kosong (kriteria 19).

Catatan `-0` disengaja: Cek In_Bounds milik validator (`isInBoundsPosition` di `validate.ts`, bukan `isInBounds` publik) memakai cek bilangan bulat ketat untuk x, y Position (menolak `-0`), sedangkan helper publik `isInBounds` memperlakukan `-0` sebagai `0`. Jadi Valid_State tidak pernah berisi `-0`, konsisten dengan property round-trip JSON (Requirement 1 kriteria 10).

### Alokasi id: `allocateCritterId` (`ids.ts`)

```ts
export interface AllocateCritterIdResult {
  readonly id: CritterId;
  readonly state: State;
}
export function allocateCritterId(state: State): AllocateCritterIdResult;
```

- Hasil berupa objek dengan tepat dua field: `id` = `state.nextCritterId`, dan `state` = objek State baru (`{ ...state, nextCritterId: state.nextCritterId + 1 }`) yang field lainnya Deep_Equal dengan masukan (Requirement 5 kriteria 1, 2). State masukan tidak diubah (kriteria 9).
- `id` berbeda dari semua `id` critter di masukan karena `nextCritterId` selalu > semua `id` pada Valid_State (kriteria 4).
- Kalau `nextCritterId` bukan bilangan bulat `0..Number.MAX_SAFE_INTEGER − 1` → `RangeError` menyebut `nextCritterId` (kriteria 3).
- Deterministik: masukan Deep_Equal → hasil Deep_Equal (kriteria 8). Rantai n panggilan menaikkan id berurutan (kriteria 5). Menambahkan critter ber-`id` hasil alokasi ke akhir `critters` tetap menghasilkan Valid_State (kriteria 6, 7).

### Aturan gerak: `MovementRule`, `createStep`, `stubMovementRule`, `step`

```ts
// types.ts
export type MovementRule = (critter: Critter, grid: Grid) => CritterMove;
export type StepFunction = (state: State) => StepResult;

// step.ts
export function stepWith(rule: MovementRule, state: State): StepResult;
export function createStep(rule: MovementRule): StepFunction; // mengembalikan StepFunction tanpa memanggil rule

// stubMovement.ts
export const stubMovementRule: MovementRule;

// defaultStep.ts
export function step(state: State): StepResult; // StepFunction dengan Movement_Rule default
```

- `createStep(rule)` mengembalikan `(state) => stepWith(rule, state)` tanpa memanggil `rule` saat dibuat (Requirement 6 kriteria 3).
- Selama aturan B belum di-merge, `step(s)` Deep_Equal dengan `createStep(stubMovementRule)(s)` untuk semua Valid_State (Requirement 6 kriteria 4).
- `stubMovementRule(critter, grid)` (Requirement 7):
  - Maju satu cell ke arah Direction; kalau In_Bounds → kembalikan posisi itu dan Direction tanpa berubah (kriteria 1).
  - Kalau maju keluar grid tetapi mundur (Opposite_Direction) In_Bounds → kembalikan posisi mundur dan Opposite_Direction (berbalik lalu mundur satu cell dalam satu beat) (kriteria 2).
  - Kalau maju dan mundur sama-sama keluar grid (hanya terjadi saat `width === 1` untuk `left`/`right` atau `height === 1` untuk `up`/`down`) → kembalikan salinan posisi sekarang dan Opposite_Direction (kriteria 3).
  - `counters`: kalau Critter punya field `counters` → sertakan `counters` Deep_Equal dengan milik Critter (kriteria 4); kalau tidak → hilangkan (kriteria 5).
  - Hanya `position`, `direction`, `width`, `height` yang memengaruhi `position`/`direction` hasil; `id`, `type`, `counters`, dan isi `cells` tidak (kriteria 6). Tidak melempar meski posisi masukan tidak In_Bounds (kriteria 8). Tidak mengubah masukan (kriteria 9).

### Step: `step`/`createStep`/`stepWith` dan `NoteEvent` (`step.ts`)

`stepWith(rule, state)` (Requirement 8, 9):

```mermaid
flowchart TD
  A["stepWith(rule, state)"] --> B{"critters kosong?"}
  B -- ya --> C["kembalikan { state, notes: [] } tanpa memanggil rule"]
  B -- tidak --> D["untuk tiap critter i (urut daftar)"]
  D --> E["move = rule(critter_i, grid)"]
  E --> F["bangun nextCritter: id,type dari masukan; position,direction,counters dari move; counters dihilangkan bila tak ada/undefined"]
  F --> G{"nextCritter.position In_Bounds DAN cell colored?"}
  G -- ya --> H["tambah NoteEvent { critterId, critterType, x, y, colorIndex }"]
  G -- tidak --> I["tidak ada note"]
  H --> J["lanjut critter berikutnya"]
  I --> J
  J --> K["nextState: version,grid,scaleId,tempo,seed,nextCritterId dari masukan; critters = daftar nextCritter"]
  K --> L["kembalikan { state: nextState, notes }"]
```

- Memanggil `rule` tepat sekali per critter, urut daftar, dengan `critter` dan `grid` yang Deep_Equal dengan masukan di tiap panggilan (Requirement 8 kriteria 2, 3).
- `nextState.critters` sama panjang; `id` indeks i sama; tiap `nextCritter` mengisi `id`/`type` dari masukan, `position`/`direction`/`counters` dari `CritterMove`, tanpa field lain; `counters` dihilangkan bila `CritterMove` tak punya atau `undefined` (kriteria 4, 5, 6). `version`, `grid`, `scaleId`, `tempo`, `seed`, `nextCritterId` Deep_Equal masukan (kriteria 7).
- `critters` kosong → kembalikan State Deep_Equal masukan dan `notes` kosong tanpa memanggil `rule` (kriteria 8).
- Note dibaca dari **grid masukan** di posisi akhir critter: In_Bounds dan Colored_Cell (termasuk `colorIndex` 0) → satu `NoteEvent`; Empty_Cell (termasuk yang punya `special`) → tidak ada (Requirement 9 kriteria 2, 3). Dua critter di cell berwarna sama → dua `NoteEvent` (kriteria 4). Critter yang berbalik di tempat pada Colored_Cell tetap berbunyi (kriteria 5). `notes` urut indeks critter (kriteria 6).
- Posisi dari `rule` yang tidak In_Bounds → tidak ada note untuk critter itu, tetap susun critter berikutnya, tidak melempar (Requirement 8 kriteria 10, Requirement 9 kriteria 7). `isInBounds` dipakai sebagai guard sebelum `cellAt`, sehingga `NaN`/`Infinity`/pecahan/negatif aman.
- `rule` melempar → `stepWith` meneruskan error yang sama, tanpa Step_Result, dan masukan tetap Deep_Equal salinan sebelum panggilan (Requirement 8 kriteria 11, Requirement 6 kriteria 7). Karena `stepWith` hanya membaca masukan dan membangun objek baru, tidak ada mutasi parsial.
- Bekerja pada masukan yang dibekukan rekursif (Requirement 10 kriteria 2) karena hanya membaca.

## Data Models

Semua tipe berada di `types.ts`. Semua field `readonly` dan semua array `ReadonlyArray` (Requirement 1 kriteria 5).

```ts
export type ColorIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7; // COLOR_COUNT nilai
export type CellSpecial = 'tombstone' | 'web' | 'candle' | 'portal';
export type Direction = 'up' | 'down' | 'left' | 'right';
export type CritterType = 'ghost' | 'pumpkin' | 'bat' | 'spider';
export type ScaleId = 'pentatonic_minor' | 'harmonic_minor' | 'phrygian';
export type CritterId = number;

export interface Position {
  readonly x: number;
  readonly y: number;
}

export interface Cell {
  readonly colorIndex: ColorIndex | null;
  readonly special?: CellSpecial;
  readonly portalPair?: Position;
}

export interface Grid {
  readonly width: number;
  readonly height: number;
  readonly cells: ReadonlyArray<Cell>; // panjang width × height, indeks y*width + x
}

export interface CritterCounters {
  readonly slowBeatCounter?: number;
  readonly zigzagStep?: number;
}

export interface Critter {
  readonly id: CritterId;
  readonly type: CritterType;
  readonly position: Position;
  readonly direction: Direction;
  readonly counters?: CritterCounters;
}

export interface NoteEvent {
  readonly critterId: CritterId;
  readonly critterType: CritterType;
  readonly x: number;
  readonly y: number;
  readonly colorIndex: ColorIndex; // tidak menerima null
}

export interface CritterMove {
  readonly position: Position;
  readonly direction: Direction;
  readonly counters?: CritterCounters;
}

export interface State {
  readonly version: number;
  readonly grid: Grid;
  readonly critters: ReadonlyArray<Critter>;
  readonly scaleId: ScaleId;
  readonly tempo: number;
  readonly seed: number;
  readonly nextCritterId: number;
}

export type MovementRule = (critter: Critter, grid: Grid) => CritterMove;
export type StepFunction = (state: State) => StepResult;
export interface StepResult {
  readonly state: State;
  readonly notes: ReadonlyArray<NoteEvent>;
}
```

### Konstanta (`constants.ts`)

```ts
export const FORMAT_VERSION = 1;
export const COLOR_COUNT = 8;
export const GRID_MIN_SIZE = 1;
export const GRID_MAX_SIZE = 64;
export const DEFAULT_GRID_SIZE = 16;
export const TEMPO_MIN = 20;
export const TEMPO_MAX = 300;
export const DEFAULT_TEMPO = 120;
export const DEFAULT_SCALE_ID: ScaleId = 'pentatonic_minor';
export const SEED_MAX = 4294967295; // 2^32 − 1
export const MAX_CRITTERS = 64;
export const SCALE_IDS = ['pentatonic_minor', 'harmonic_minor', 'phrygian'] as const satisfies ReadonlyArray<ScaleId>;
```

`SCALE_IDS` berisi tepat tiga nilai tanpa duplikat, urut `pentatonic_minor`, `harmonic_minor`, `phrygian` (Requirement 1 kriteria 7). `as const` membuatnya `readonly` (Requirement 10 kriteria 6). Warna hanya ada sebagai `colorIndex` 0..7; tidak ada hex/RGB di State/Grid/Cell (Requirement 1 kriteria 6).

### Helper integer ketat (internal Core_Model, di `validate.ts`)

```ts
export function isStrictInteger(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && !Object.is(v, -0);
}
```

`Number.isInteger` menolak `NaN`, `Infinity`, `-Infinity`, dan pecahan. `typeof === 'number'` menolak string angka, objek `Number`, `bigint`, dan `symbol`. `Object.is(v, -0)` menolak `-0` secara eksplisit (Requirement 4 kriteria 21). Helper ini dipakai validator dan `createInitialState`. Helper ini tinggal di `validate.ts` dan diekspor dari sana hanya agar `state.ts` bisa mengimpornya; `index.ts` tidak me-re-export-nya, jadi helper ini bukan bagian API publik. Untuk `createInitialState`, opsi `undefined` dilewati lebih dulu (karena berarti "pakai default") sebelum cek ketat.

### Generator fast-check bersama (`tests/core/model/arbitraries.ts`)

API (Requirement 11 kriteria 1, 2):

```ts
export interface GridArbOptions {
  readonly width?: number;
  readonly height?: number;
  readonly stretchFields?: boolean;
}
export interface StateArbOptions extends GridArbOptions {
  readonly minCritters?: number;
  readonly maxCritters?: number;
}

export function colorIndexArb(): fc.Arbitrary<ColorIndex>;
export function scaleIdArb(): fc.Arbitrary<ScaleId>;
export function directionArb(): fc.Arbitrary<Direction>;
export function critterTypeArb(): fc.Arbitrary<CritterType>;
export function cellArb(width: number, height: number, options?: { stretchFields?: boolean }): fc.Arbitrary<Cell>;
export function gridArb(options?: GridArbOptions): fc.Arbitrary<Grid>;
export function positionArb(grid: Grid): fc.Arbitrary<Position>;
export function critterArb(grid: Grid, options?: { stretchFields?: boolean }): fc.Arbitrary<Critter>;
export function stateArb(options?: StateArbOptions): fc.Arbitrary<State>;
```

Strategi konstruksi (agar semua nilai, termasuk hasil shrinking, lolos `isValidState` — Requirement 11 kriteria 3):

- **Union kecil** (`colorIndexArb`, `scaleIdArb`, `directionArb`, `critterTypeArb`): `fc.constantFrom(...)` atas nilai literal. `scaleIdArb` memakai `fc.constantFrom(...SCALE_IDS)`.
- **`cellArb(width, height, options?)`**: `colorIndex` lewat `fc.option(colorIndexArb(), { nil: null })`. Bila `stretchFields` (default `true`), `special` dan `portalPair` disusun lewat `map` atas tuple agar bergantung dengan benar dan **tidak pernah bernilai `undefined`**: pilih `special` opsional; `portalPair` hanya disertakan saat `special === 'portal'`, berupa Position In_Bounds pada `width × height`. `map` selalu merakit objek yang hanya memuat kunci yang ada, sehingga setiap hasil shrinking tetap Cell sah (tanpa kunci `undefined`, `portalPair` hanya menyertai `'portal'`). Validasi `width`/`height` ketat di awal (Requirement 11 kriteria 12).
- **`gridArb(options?)`**: validasi `width`/`height` bila diisi (bilangan bulat `GRID_MIN_SIZE..GRID_MAX_SIZE`, kalau tidak `RangeError` saat fungsi dipanggil — kriteria 12). Dimensi yang tak diisi dipilih dari `GRID_MIN_SIZE..DEFAULT_GRID_SIZE`, terpisah untuk `width` dan `height` (kriteria 7). Dimensi dibangkitkan **lebih dulu** lewat `fc.chain`, lalu `cells` dibangun `fc.array(cellArb(width, height, opts), { minLength: n, maxLength: n })` dengan `n = width × height`. Karena bagian dependen dibangun dari dimensi konkret, setiap shrink tetap konsisten (panjang `cells` selalu cocok).
- **`positionArb(grid)`**: `fc.record({ x: fc.integer({ min: 0, max: width − 1 }), y: fc.integer({ min: 0, max: height − 1 }) })`. In_Bounds dan bilangan bulat tanpa `-0` by construction.
- **`critterArb(grid, options?)`**: `type`, `direction`, `position` dari arbitrary di atas; `id` dari `fc.nat`. `counters` (bila `stretchFields`) opsional lewat `map` tuple dengan `slowBeatCounter`/`zigzagStep` dari `fc.nat` (0..`Number.MAX_SAFE_INTEGER`), boleh objek kosong, tak pernah `undefined`.
- **`stateArb(options?)`**: validasi `minCritters`/`maxCritters` (bilangan bulat `0..MAX_CRITTERS`, dan `minCritters ≤ maxCritters` setelah default `min = 0`, `max = 8`; kalau tidak `RangeError` saat dipanggil — kriteria 8, 12). Alur `fc.chain`: bangkitkan `grid` dari `gridArb(opts)`; pilih `count` di `minCritters..maxCritters`; bangkitkan **id unik** lewat `fc.uniqueArray(fc.nat({ max }), { minLength: count, maxLength: count })`, lalu `nextCritterId = count > 0 ? max(ids) + 1 : 0` dihitung di dalam `map` (sehingga shrinking id menurunkan `nextCritterId` seiringan — semua `id` tetap `< nextCritterId`, menjaga Requirement 4 kriteria 12). **Posisi dibangkitkan per-critter secara independen** lewat `positionArb(grid)` tanpa batasan keunikan, sehingga tumpang tindih muncul alami (lebih sering di grid kecil) dan tetap sah (Requirement 4 kriteria 19). `scaleId`, `tempo` (`TEMPO_MIN..TEMPO_MAX`), `seed` (`0..SEED_MAX`), `version = FORMAT_VERSION` dirakit menjadi `State`.
- **Opsi `stretchFields: false`** di `cellArb`/`gridArb`/`critterArb`/`stateArb` → tidak ada `special`/`portalPair` di Cell dan tidak ada `counters` di Critter (Requirement 11 kriteria 6). Default `stretchFields = true`, `minCritters = 0`, `maxCritters = 8` (kriteria 8).
- **Impor**: hanya dari `fast-check` dan `src/core/model/` (lewat `index.ts`), dan semua keacakan dari fast-check — tanpa `Math.random`, `Date`, `performance.now` (Requirement 11 kriteria 10).
- **Determinisme sampling** (Requirement 11 kriteria 13): `fc.sample(arb, { seed, numRuns })` dengan seed dan jumlah sama menghasilkan daftar Deep_Equal (sudah diverifikasi pada fast-check 4.11).

Catatan verifikasi fast-check 4.11 yang relevan: `fc.record` secara default menghasilkan objek ber-prototype `Object.prototype` (bukan null-prototype), dan dengan `requiredKeys` yang mengecualikan sebuah kunci, kunci itu **dihilangkan** (bukan di-set `undefined`). Ini penting agar generator tidak pernah membuat field opsional bernilai `undefined` yang akan ditolak validator (Requirement 4 kriteria 18). Di desain ini field opsional dirakit lewat `map` tuple, yang juga menjamin properti tersebut.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Setiap properti ditulis untuk property-based test fast-check (minimal 100 iterasi) dan memakai generator bersama dari `tests/core/model/arbitraries.ts`. Nomor properti dirujuk oleh test lewat tag `Feature: core-model, Property {n}: {teks}`.

### Property 1: Round-trip JSON untuk State valid

Untuk semua Valid_State `s` dari `stateArb()` (yang tak pernah berisi `-0`), `JSON.parse(JSON.stringify(s))` Deep_Equal dengan `s`.

**Validates: Requirements 1.10**

### Property 2: cellAt sepadan dengan isInBounds

Untuk semua Grid `g` dari `gridArb()` dan semua `x`, `y` yang mencakup bilangan bulat `−1..width` dan `−1..height` serta nilai negatif, pecahan, `-0`, `NaN`, `Infinity`, dan `-Infinity`, `cellAt(g, x, y)` identik menurut `===` dengan `g.cells[y * width + x]` tepat ketika `isInBounds(g, x, y)` bernilai `true`, dan `undefined` selain itu, tanpa melempar.

**Validates: Requirements 2.4, 2.5**

### Property 3: Setiap cell terbaca lewat tepat satu posisi In_Bounds

Untuk semua Grid `g` dari `gridArb()` dan setiap indeks `i` dari `0` sampai `width × height − 1`, `cellAt(g, i mod width, ⌊i / width⌋)` identik menurut `===` dengan `g.cells[i]`.

**Validates: Requirements 2.7**

### Property 4: State awal selalu valid

Untuk semua kombinasi opsi valid (`width`, `height`, `scaleId`, `tempo`, `seed` yang masing-masing diisi nilai valid atau dibiarkan `undefined`), `isValidState(createInitialState(options))` bernilai `true`.

**Validates: Requirements 3.5**

### Property 5: State awal mencerminkan opsi atau default

Untuk semua kombinasi opsi valid, State hasil `createInitialState(options)` punya `grid.width`, `grid.height`, `scaleId`, `tempo`, dan `seed` sama dengan opsi yang diisi, dan sama dengan nilai default untuk opsi yang tidak diisi atau `undefined`.

**Validates: Requirements 3.6**

### Property 6: Validator tidak pernah melempar

Untuk semua nilai yang tersusun dari objek biasa, array (termasuk bercelah), dan primitif (termasuk `undefined`, `bigint`, `symbol`), termasuk struktur dengan referensi melingkar, `isValidState(value)` mengembalikan boolean `true` atau `false` tanpa melempar.

**Validates: Requirements 4.20**

### Property 7: Id yang dialokasikan selalu baru

Untuk semua Valid_State dengan `nextCritterId < Number.MAX_SAFE_INTEGER`, `allocateCritterId(state).id` berbeda dari `id` semua Critter di State masukan.

**Validates: Requirements 5.4**

### Property 8: Rantai alokasi menaikkan id berurutan

Untuk semua `n` dari 1 sampai 100 dan Valid_State dengan `nextCritterId ≤ Number.MAX_SAFE_INTEGER − n`, pada `n` panggilan berantai (tiap panggilan memakai `state` hasil sebelumnya), `id` ke-`k` sama dengan `nextCritterId` awal `+ (k − 1)` untuk setiap `k` dari 1 sampai `n`.

**Validates: Requirements 5.5**

### Property 9: Menambahkan critter hasil alokasi tetap valid

Untuk semua Valid_State dengan kurang dari `MAX_CRITTERS` Critter dan `nextCritterId < Number.MAX_SAFE_INTEGER`, menambahkan satu Critter (ber-`id` hasil alokasi, Critter_Type/Direction apa pun, Position In_Bounds tanpa `-0`, dengan atau tanpa `counters` sah) ke akhir `critters` pada `state` hasil alokasi menghasilkan State yang membuat `isValidState` bernilai `true`.

**Validates: Requirements 5.6**

### Property 10: State hasil alokasi selalu valid

Untuk semua Valid_State dengan `nextCritterId < Number.MAX_SAFE_INTEGER`, `isValidState(allocateCritterId(state).state)` bernilai `true`, dan field `version`, `grid`, `critters`, `scaleId`, `tempo`, `seed`-nya Deep_Equal dengan State masukan.

**Validates: Requirements 5.1, 5.2, 5.7**

### Property 11: Alokasi deterministik

Untuk semua Valid_State dengan `nextCritterId < Number.MAX_SAFE_INTEGER`, `allocateCritterId(state)` menghasilkan nilai yang Deep_Equal dengan `allocateCritterId(JSON.parse(JSON.stringify(state)))`.

**Validates: Requirements 5.8**

### Property 12: step setara createStep(stub)

Untuk semua Valid_State `s`, `step(s)` Deep_Equal dengan `createStep(stubMovementRule)(s)`.

**Validates: Requirements 6.4**

### Property 13: Gerak stub hanya bergantung pada posisi, arah, dan dimensi

Untuk semua dua pasang `(critter, grid)` yang `position`, `direction`, `width`, dan `height`-nya sama, `stubMovementRule` menghasilkan `position` dan `direction` yang Deep_Equal untuk kedua pasang, berapa pun `id`, `type`, `counters` Critter dan apa pun isi `cells` Grid.

**Validates: Requirements 7.6**

### Property 14: Gerak stub tetap In_Bounds dan hanya berubah di sumbu arah

Untuk semua Valid_State dan setiap Critter di dalamnya, `stubMovementRule` menghasilkan Position In_Bounds yang hanya berubah pada sumbu Direction Critter (x untuk `left`/`right`, y untuk `up`/`down`) dengan selisih tepat 1, kecuali pada grid selebar 1 (arah `left`/`right`) atau setinggi 1 (arah `up`/`down`), yang Position-nya tidak berubah.

**Validates: Requirements 7.7**

### Property 15: step menghasilkan State berikutnya yang valid

Untuk semua Valid_State dan semua Movement_Rule yang mengembalikan Position In_Bounds tanpa `-0`, sebuah Direction, dan `counters` yang tidak ada atau sah (termasuk `stubMovementRule`), `isValidState(createStep(rule)(state).state)` bernilai `true`.

**Validates: Requirements 8.9, 8.12**

### Property 16: notes sepadan dengan critter pada cell berwarna

Untuk semua Valid_State dan semua Movement_Rule (baik `stubMovementRule` maupun rule uji yang mengembalikan Position sembarang, termasuk yang tidak In_Bounds), `notes` hasil `createStep(rule)(state)` panjangnya sama dengan jumlah Critter di State berikutnya yang Position-nya In_Bounds dan berada pada Colored_Cell; Note_Event ke-`k` cocok dengan `id`, `type`, Position, dan `colorIndex` cell dari Critter ke-`k` di antara mereka, diurutkan mengikuti `state.critters`. Critter yang Position-nya tidak In_Bounds atau pada Empty_Cell tidak menghasilkan Note_Event, dan step tidak melempar.

**Validates: Requirements 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 8.10**

### Property 17: step deterministik dan tanpa state lintas-panggilan

Untuk semua Valid_State `s` (dan untuk semua pasangan Valid_State `a`, `b`), `createStep(stubMovementRule)(s)` menghasilkan Step_Result yang Deep_Equal pada dua panggilan berturut-turut dengan `s`, pada panggilan dengan `JSON.parse(JSON.stringify(s))`, dan tidak terpengaruh oleh panggilan lain (hasil untuk `a` sama baik dipanggil sebelum maupun sesudah dipanggil dengan `b`).

**Validates: Requirements 10.1, 10.9**

### Property 18: step bekerja pada input yang dibekukan

Untuk semua Valid_State `s`, memanggil `createStep(stubMovementRule)` dengan `s` yang semua objek dan array di dalamnya dibekukan rekursif dengan `Object.freeze` tidak melempar, dan hasilnya Deep_Equal dengan hasil untuk salinan `s` yang tidak dibekukan.

**Validates: Requirements 10.2**

### Property 19: Semua fungsi inti tidak mengubah argumennya

Untuk semua argumen yang sesuai tipe (ditambah nilai sembarang untuk `isValidState`), `cellAt`, `isInBounds`, `withCell`, `createInitialState`, `isValidState`, `allocateCritterId`, `createStep(rule)`, dan `stubMovementRule` membiarkan setiap argumen Deep_Equal dengan salinan dalam yang diambil sebelum panggilan, termasuk pada panggilan yang melempar `RangeError` atau meneruskan error dari `rule`.

**Validates: Requirements 5.9, 6.7, 8.11, 10.3, 13.5**

### Property 20: Rantai n step deterministik

Untuk semua Valid_State `s` dan jumlah beat `n` dari 1 sampai 50, menjalankan `createStep(stubMovementRule)` berantai `n` kali dari `s` (State hasil satu step menjadi masukan step berikutnya) menghasilkan urutan `n` daftar `notes` dan State akhir yang Deep_Equal setiap kali diulang.

**Validates: Requirements 10.8**

### Property 21: Generator State selalu menghasilkan State valid

Untuk semua nilai dari `stateArb(options)` dengan opsi valid apa pun, termasuk nilai hasil shrinking, `isValidState(value)` bernilai `true`.

**Validates: Requirements 11.3**

### Property 22: Dimensi grid mengikuti opsi

Untuk semua opsi `width` dan/atau `height` valid yang diisi di `gridArb` atau `stateArb`, Grid yang dihasilkan punya dimensi tepat sama dengan nilai opsi itu.

**Validates: Requirements 11.4**

### Property 23: Jumlah critter dalam rentang opsi

Untuk semua opsi `minCritters` dan/atau `maxCritters` valid yang diisi di `stateArb`, State yang dihasilkan punya jumlah Critter dari `minCritters` sampai `maxCritters` inklusif (termasuk 0 ketika `minCritters` 0).

**Validates: Requirements 11.5**

### Property 24: stretchFields false menghilangkan field stretch

Untuk semua nilai dari `cellArb`/`gridArb`/`critterArb`/`stateArb` dengan opsi `stretchFields: false`, setiap Cell tidak punya field `special` dan `portalPair`, dan setiap Critter tidak punya field `counters`.

**Validates: Requirements 11.6**

### Property 25: Dimensi default dalam rentang yang benar

Untuk semua nilai dari `gridArb()` atau `stateArb()` tanpa opsi `width`/`height`, `grid.width` dan `grid.height` berupa bilangan bulat dari `GRID_MIN_SIZE` sampai `DEFAULT_GRID_SIZE`.

**Validates: Requirements 11.7**

### Property 26: Komposisi generator menghasilkan State valid

Untuk semua Grid `g` dari `gridArb()` dan Critter `c` dari `critterArb(g)`, State hasil `createInitialState()` yang `grid`-nya diganti `g`, `critters`-nya diganti `[c]`, dan `nextCritterId`-nya diganti `c.id + 1` membuat `isValidState` bernilai `true`.

**Validates: Requirements 11.11**

### Property 27: Sampling generator deterministik

Untuk semua arbitrary dan opsi yang sama, dua panggilan `fc.sample(arb, { seed, numRuns })` dengan `seed` dan `numRuns` sama menghasilkan dua daftar nilai yang Deep_Equal.

**Validates: Requirements 11.13**

### Property 28: withCell menjaga State tetap valid dan hanya mengubah satu cell

Untuk semua Valid_State `s` dari `stateArb()`, koordinat (x, y) In_Bounds untuk `s.grid` (dari `positionArb(s.grid)`), dan Cell `c` yang valid untuk `s.grid` (dari `cellArb(s.grid.width, s.grid.height)`), dengan `g = withCell(s.grid, x, y, c)`: `g.width` dan `g.height` sama dengan `s.grid`, `g.cells` adalah array baru (bukan `s.grid.cells`), `isValidState({ ...s, grid: g })` bernilai `true`, `cellAt(g, x, y)` Deep_Equal dengan `c` tetapi bukan objek yang sama menurut `===` (dan `portalPair`-nya, bila ada, bukan objek yang sama dengan milik `c`), dan untuk setiap Position lain (x2, y2) yang In_Bounds, `cellAt(g, x2, y2)` identik menurut `===` dengan `cellAt(s.grid, x2, y2)`.

**Validates: Requirements 13.2, 13.3, 13.4, 13.8, 13.10**

### Property 29: withCell round-trip undo

Untuk semua Valid_State `s`, koordinat (x, y) In_Bounds untuk `s.grid`, dan Cell `c` yang valid untuk `s.grid`, dengan `old = cellAt(s.grid, x, y)`, `withCell(withCell(s.grid, x, y, c), x, y, old)` Deep_Equal dengan `s.grid`.

**Validates: Requirements 13.9**

### Property 30: Masukan withCell yang tidak valid melempar RangeError tanpa mengubah masukan

Untuk semua Valid_State `s` dari `stateArb()`, `withCell(s.grid, x, y, cell)` melempar `RangeError` dan membiarkan `s.grid` serta `cell` Deep_Equal dengan salinannya kapan pun (x, y) tidak In_Bounds untuk `s.grid` (koordinat negatif, `≥ width`/`≥ height`, pecahan, `NaN`, `Infinity`, atau `-Infinity`) atau `cell` bukan Cell yang valid untuk `s.grid` (`colorIndex` di luar rentang, `special` tak dikenal, `portalPair` tanpa `special: 'portal'` atau di luar grid, kunci asing, atau field opsional bernilai `undefined`); sebaliknya, koordinat In_Bounds yang memakai `-0` tidak melempar.

**Validates: Requirements 13.5, 13.6, 13.7**

## Error Handling

Core_Model membedakan tiga sikap terhadap masukan bermasalah: **melempar `RangeError`** untuk argumen pembuat yang di luar rentang, **mengembalikan `false`/`undefined`** untuk pembacaan atau validasi, dan **meneruskan** error yang berasal dari callback `MovementRule`.

- **`createInitialState(options)`** melempar `RangeError` bila `width`, `height`, `scaleId`, `tempo`, atau `seed` yang diisi tidak valid. Pesan memuat nama opsi; bila lebih dari satu buruk, disebut yang pertama menurut urutan `width`, `height`, `scaleId`, `tempo`, `seed` (Requirement 3 kriteria 4, 7). Tidak mengembalikan State.
- **`allocateCritterId(state)`** melempar `RangeError` yang menyebut `nextCritterId` bila `nextCritterId` bukan bilangan bulat `0..Number.MAX_SAFE_INTEGER − 1` (Requirement 5 kriteria 3). State masukan tidak berubah (kriteria 9).
- **`cellAt`** mengembalikan `undefined` (bukan melempar) untuk koordinat tidak In_Bounds, termasuk `NaN`/`Infinity`/pecahan/negatif/`x = width` (Requirement 2 kriteria 3). **`isInBounds`** mengembalikan `false` untuk nilai non-integer tanpa melempar (kriteria 4).
- **`withCell`** melempar `RangeError` yang menyebut koordinat bila (x, y) tidak In_Bounds (`-0` lolos sebagai 0), dan `RangeError` bila `cell` bukan Cell yang valid untuk grid (lewat helper internal `isValidCell`), tanpa mengembalikan Grid (Requirement 13 kriteria 6, 7). Pesan dibangun seperti `createInitialState`/`allocateCritterId`: menyebut koordinat atau menyatakan cell tidak valid, tanpa pernah mengubah objek argumen menjadi string. Pada kedua jalur lempar, `grid` dan `cell` tidak diubah (kriteria 5).
- **`isValidState(value)`** tidak pernah melempar untuk input apa pun; selalu mengembalikan boolean, bahkan untuk referensi melingkar, array bercelah, `bigint`, dan `symbol` (Requirement 4 kriteria 20). Dicapai dengan hanya menelusuri field dikenal berkedalaman berhingga, sehingga struktur asing tak pernah diikuti.
- **`stubMovementRule`** tidak melempar meski Position Critter masukan tidak In_Bounds (Requirement 7 kriteria 8).
- **`step`/`createStep(rule)`** tidak melempar sendiri untuk Position In_Bounds maupun tidak (Requirement 8 kriteria 10, Requirement 9 kriteria 7). Bila `rule` melempar, `step` meneruskan error yang persis sama ke pemanggil tanpa Step_Result, dan State masukan tetap Deep_Equal salinan sebelum panggilan (Requirement 6 kriteria 7, Requirement 8 kriteria 11). Tidak ada mutasi parsial karena `step` hanya membaca masukan dan membangun objek baru.
- **Generator arbitrary** (`cellArb`, `gridArb`, `stateArb`) melempar `RangeError` yang menyebut nama opsi saat fungsi dipanggil, sebelum nilai apa pun diambil, bila `width`/`height` bukan bilangan bulat `GRID_MIN_SIZE..GRID_MAX_SIZE`, `minCritters`/`maxCritters` bukan bilangan bulat `0..MAX_CRITTERS`, atau `minCritters > maxCritters` setelah default (Requirement 11 kriteria 12).

## Testing Strategy

### Pendekatan ganda

- **Property test (fast-check):** 30 properti di atas, masing-masing satu property test, minimal 100 iterasi, memakai generator bersama. Tag tiap test: `Feature: core-model, Property {n}: {teks properti}`. Library fast-check 4.11 sudah ada di `devDependencies`; tidak ada implementasi PBT dari nol.
- **Unit test (Vitest):** contoh konkret, kasus batas, dan kondisi error yang tidak cocok sebagai properti universal (default `createInitialState`, pesan `RangeError`, kasus terima/tolak validator per kriteria 4.2–4.19/4.21, perilaku stub maju/mundur/diam, `createStep` tak memanggil rule, rule melempar, `critters` kosong, cakupan generator 1000 sampel seed tetap, `RangeError` opsi generator, penggantian satu cell oleh `withCell` dengan penyalinan `portalPair` dan penghilangan field opsional yang absen, serta pesan `RangeError` `withCell` untuk koordinat di luar grid dan cell tak valid). Unit test dijaga seperlunya; cakupan input luas diserahkan ke property test.
- **Gerbang SMOKE/konfigurasi:** `npm run build` (tsc) menegakkan readonly dan tipe (Requirement 1 kriteria 5); `npm run lint` menegakkan larangan `three`/DOM/Web Audio/timer/`Math.random`/`Date`/`performance`/`crypto` (Requirement 10 kriteria 4, 5); Vitest berjalan di environment `node` (Requirement 10 kriteria 7).

### Lokasi dan penamaan file (Requirement 12 kriteria 2, 3, 7)

Test mirror sumber: untuk `src/core/model/<name>.ts` ada `tests/core/model/<name>.test.ts` (unit, bila file itu mengekspor fungsi) dan/atau `tests/core/model/<name>.prop.test.ts` (property). Generator di `tests/core/model/arbitraries.ts` dengan tesnya sendiri.

| Properti | Test file | Unit test file terkait |
| --- | --- | --- |
| P1 | `types.prop.test.ts` | — (`types.ts` hanya tipe) |
| P2, P3, P19 (grid, termasuk `withCell`), P28, P29, P30 | `grid.prop.test.ts` | `grid.test.ts` |
| P4, P5, P19 (state) | `state.prop.test.ts` | `state.test.ts` |
| P6, P19 (validate) | `validate.prop.test.ts` | `validate.test.ts` |
| P7, P8, P9, P10, P11, P19 (ids) | `ids.prop.test.ts` | `ids.test.ts` |
| P13, P14, P19 (stub) | `stubMovement.prop.test.ts` | `stubMovement.test.ts` |
| P15, P16, P17, P18, P19 (step), P20 | `step.prop.test.ts` | `step.test.ts` |
| P12 | `defaultStep.prop.test.ts` | `defaultStep.test.ts` |
| P21–P27 | `arbitraries.prop.test.ts` | `arbitraries.test.ts` |
| — | — | `constants.test.ts` (nilai konstanta & `SCALE_IDS`) |

Property 19 (tanpa-mutasi) diuji di tiap file `*.prop.test.ts` yang relevan terhadap fungsi yang dites di situ, memakai pembanding "salinan dalam sebelum panggilan" (`JSON.parse(JSON.stringify(arg))` atau `structuredClone`).

### Konfigurasi property test

- Minimal 100 iterasi per property (`fc.assert(fc.property(...), { numRuns: 100 })` atau lebih).
- Test cakupan generator (Requirement 11 kriteria 9) bukan property acak melainkan satu pemeriksaan deterministik: `fc.sample(stateArb(), { seed: SEED_TETAP, numRuns: 1000 })` lalu assert tiap kasus (width/height 1, dimensi berbeda, tanpa critter, critter menghadap keluar grid di tepi, pasangan critter tumpang tindih, tiap Color_Index, Empty_Cell, tiap Scale_Id, tiap Critter_Type, tiap Direction, Cell dengan `special`, Cell dengan `portalPair`, Critter dengan `counters`) muncul minimal sekali.

### Penghapusan smoke test

Saat file unit test core-model pertama ditambahkan, `tests/core/model/toolchain.test.ts` dihapus dalam commit yang sama (Requirement 12 kriteria 4). Penghapusan ini lewat shell (`git rm`), bukan tool file Kiro; `toolchain.test.ts` ada di `tests/core/model/` milik `nabotz`, jadi aman.

### Kriteria selesai

`npm test`, `npm run lint`, dan `npm run build` keluar dengan kode 0 pada checkout bersih branch `feature/core-model` setelah `npm ci`, dengan `npm test` memuat setiap file test di `tests/core/model/` dan tanpa test skipped/todo (Requirement 12 kriteria 6).

## Needs from other parts

Spec ini hanya mengubah path milik `nabotz` (`src/core/model/`, `tests/core/model/`, `.kiro/specs/core-model/`, `docs/kiro-log/nabotz.md`). Hal berikut dibutuhkan dari A dan B dan **tidak** dikerjakan di spec ini; semuanya diubah pemiliknya di branch masing-masing (Requirement 12 kriteria 8, 9).

### Dari A (`sendori`) — `src/core/scale.ts`

1. **`colorToNote` murni, tanpa variabel modul.** Ubah tanda tangan `colorToNote(colorIndex)` yang membaca `activeScaleId` tingkat modul menjadi murni:
   ```ts
   export function colorToNote(scaleId: ScaleId, colorIndex: ColorIndex): number | null;
   ```
   Hapus (atau pindahkan ke lapisan tak-murni) `activeScaleId`, `setScale`, `getActiveScale`, `getScaleName` yang menyimpan state modul, agar `src/core/scale.ts` tetap murni dan deterministik sesuai steering.
2. **Impor tipe dari Core_Model.** `ScaleId` (dan `ColorIndex`) diimpor dari `src/core/model/` alih-alih didefinisikan ulang di `scale.ts`. Nilai `ScaleId` sudah cocok dengan `SCALE_IDS` Core_Model. `NoteEvent` membawa `colorIndex`; A memetakan ke pitch lewat `colorToNote(state.scaleId, note.colorIndex)`.

### Dari A (`sendori`) — scheduler

3. **Pakai tipe Core_Model.** Scheduler sebaiknya beralih dari tipe sendiri (`GameState { cells }`, `StepResult { notes: string[] }`, `StepFn`) ke `State`, `StepResult` dengan `ReadonlyArray<NoteEvent>`, dan `StepFunction` dari Core_Model, serta membaca tempo dari `state.tempo` (bukan variabel modul `bpm`). Batas 20–300 sudah cocok dengan `TEMPO_MIN`/`TEMPO_MAX`.
4. **⚠️ Ketidakcocokan kepemilikan — perlu keputusan tim.** File scheduler ada di `src/scheduler/Scheduler.ts` (di `origin/feature/audio-engine`). Folder `src/scheduler/` **tidak ada di peta kepemilikan**, sehingga jatuh ke `defaultOwner` (`nabotz`), padahal isinya pekerjaan A. Perlu diputuskan tim (bukan oleh spec ini): pindahkan ke `src/audio/` (milik A) atau tambahkan entri `src/scheduler/` ke `.kiro/ownership.json` untuk A. `.kiro/ownership.json` hanya diubah `nabotz` lewat PR.

### Dari B (`zenquessence`) — `src/core/critters/`

5. **Satu fungsi gerak berbentuk `MovementRule`.** Sediakan fungsi persis berbentuk `(critter: Critter, grid: Grid) => CritterMove` (tipe dari desain ini), diekspor dari modul bernama tetap. Usulan: `src/core/critters/move.ts` mengekspor `moveCritter`, cocok dengan contoh path test `tests/core/critters/move.test.ts` di `structure.md`. (Draft B saat ini memakai `moveCritters(state)` untuk seluruh State di `movement.ts`; keputusan tim adalah bentuk per-critter agar `step` milik C yang menjaga `id`/`type`, membaca cell, dan membuat `NoteEvent`.)
6. **Pakai tipe bersama.** Ganti tipe sementara di `src/core/critters/types.ts` dengan impor dari `src/core/model/`: `Cell.color: string` (hex) → `colorIndex: ColorIndex | null`; `Grid.cells: Cell[][]` → array datar `cells[y * width + x]`; `Critter` mendapat `id`; `NoteEvent` memakai `critterId`, `critterType`, `x`, `y`, `colorIndex`.
7. **Penempatan pakai `allocateCritterId`.** Kode penempatan critter B memakai `allocateCritterId(state)` untuk id, bukan menghitung id sendiri.
8. **Aturan tepi: berbalik lalu mundur.** Draft B menjepit (clamp) posisi di tepi; keputusan tim yang dikunci adalah **berbalik arah lalu mundur satu cell di beat yang sama** (seperti `stubMovementRule` kriteria 2) dan, pada grid selebar/setinggi 1, tetap di tempat lalu berbalik (kriteria 3).
9. **Import aman.** Disarankan `move.ts` mengimpor dari file spesifik (`src/core/model/types`, `src/core/model/grid`) daripada dari `src/core/model/index.ts`, untuk memperkecil siklus impor. Desain `step` sudah aman walau B mengimpor dari `index.ts`.
10. **Property B pakai generator bersama.** Property B ("critter tetap di dalam grid", "determinisme aturan B") memakai `tests/core/model/arbitraries.ts`. Generator dirancang agar aman di-shrink dan lintas-bagian.

### Shared — `src/main.ts` (lewat PR, bukan task spec ini)

11. **Penyambungan.** Saat B di-merge, `defaultStep.ts` menukar impor `stubMovementRule` menjadi `moveCritter` dari `src/core/critters/move.ts` (satu baris, di dalam `src/core/model/`, milik C). Penyambungan `main.ts` (membuat State awal, memberi `step` ke scheduler, dsb.) adalah perubahan file shared yang diusulkan untuk PR bersama — bukan task spec ini — dan diumumkan ke tim.

### Dari A (`sendori`) — `src/render/scene/Canvas.ts`

(Dinomori 12 agar nomor Needs #1–#11 dan rujukannya tetap sama.)

12. **Pakai `withCell` dan `cellAt` di `Canvas.ts`.** Setelah PR #7 (core-model) dan PR `withCell` ini di-merge, `Canvas.ts` mengganti helper pembaruan dan pembacaan cell buatannya sendiri saat melukis dan meng-undo dengan `withCell(grid, x, y, cell)` dan `cellAt(grid, x, y)` dari Core_Model, sehingga logika pembaruan immutable tidak diduplikasi di lapisan render. Ini perubahan di path milik A (`sendori`), bukan task spec ini.

## Open Questions

Butuh keputusan user/tim; tidak diputuskan sepihak oleh spec ini:

1. **Lokasi scheduler A.** Pindah `src/scheduler/` ke `src/audio/` (milik A) atau tambah entri kepemilikan `src/scheduler/` → A di `.kiro/ownership.json`? (Lihat Needs #4.)
2. **`src/core/cellState.ts` milik A.** File ini (di `origin/feature/audio-engine`) juga tidak ada di peta kepemilikan (jatuh ke `nabotz`) dan tumpang tindih dengan `Grid`/`cellAt` Core_Model (grid datar 256 cell, index `row*16+col`, `CellId` string). Perlu diputuskan: apakah A melepas `cellState.ts` dan memakai `Grid`/`cellAt` Core_Model? Jika ya, A kehilangan helper pembaruan immutable `setCellColor`.
3. **Helper `withCell` (sudah diminta — Requirement 13).** A (`sendori`) meminta `withCell` di PR #7 untuk melukis dan meng-undo di `Canvas.ts`. Helper ini kini menjadi Requirement 13 dan ditambahkan oleh PR kecil terpisah di atas PR #7 (lihat bagian `withCell` di Components and Interfaces, Property 28–30, dan task 15–16). Tidak lagi menjadi pertanyaan terbuka.
4. **Nama modul/ekspor gerak B.** Konfirmasi dengan B bahwa `src/core/critters/move.ts` mengekspor `moveCritter` berbentuk `MovementRule` (bukan `movement.ts`/`moveCritters`). (Lihat Needs #5.)
5. **Tanda tangan `colorToNote` A.** Konfirmasi dengan A perubahan ke `colorToNote(scaleId, colorIndex)` yang murni. (Lihat Needs #1.)
