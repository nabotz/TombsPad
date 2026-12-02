# Implementation Plan: core-model

## Overview

Rencana ini membangun Core_Model di `src/core/model/` beserta tesnya di `tests/core/model/`, mengikuti design.md. Bahasa implementasinya TypeScript (strict). Tes memakai Vitest dan fast-check yang sudah ada di `devDependencies`, jadi tidak ada dependency baru.

Urutan task dibuat supaya A dan B cepat bisa memakai hasilnya. Tipe bersama, konstanta, dan `index.ts` dikerjakan lebih dulu sehingga bisa di-push awal. Setelah itu `grid.ts`, `validate.ts`, generator fast-check bersama, lalu `state.ts`, `ids.ts`, `stubMovement.ts`, `step.ts`, dan `defaultStep.ts`. Setiap modul langsung diikuti tes unit dan property test-nya.

Semua task hanya membuat, mengubah, atau menghapus file di `src/core/model/` dan `tests/core/model/` (Requirement 12 kriteria 8). Kebutuhan dari A dan B sudah tercatat di bagian "Needs from other parts" pada design.md dan tidak dijadikan task.

## Tasks

- [x] 1. Tipe bersama, konstanta, dan pintu masuk `index.ts`
  - [x] 1.1 Buat `types.ts`, `constants.ts`, dan `index.ts` di `src/core/model/`
    - `types.ts`: semua tipe di bagian Data Models design.md dengan bentuk persis sama, yaitu `ColorIndex`, `CellSpecial`, `Direction`, `CritterType`, `ScaleId`, `CritterId`, `Position`, `Cell`, `Grid`, `CritterCounters`, `Critter`, `NoteEvent`, `CritterMove`, `State`, `MovementRule`, `StepFunction`, dan `StepResult`. Semua field `readonly`, semua array `ReadonlyArray`, dan warna hanya ada di `Cell.colorIndex`.
    - `constants.ts`: konstanta dengan nilai persis dari design.md. `DEFAULT_SCALE_ID` bertipe `ScaleId`, dan `SCALE_IDS` memakai `as const satisfies ReadonlyArray<ScaleId>`. Semua variabel tingkat modul dideklarasikan `const`.
    - `index.ts`: re-export semua tipe dengan `export type { ... } from './types'` (wajib karena `verbatimModuleSyntax`) dan semua konstanta dari `./constants`. Modul berikutnya ditambahkan ke `index.ts` oleh task modulnya masing-masing.
    - Ketiga file hanya mengimpor file lain di `src/core/model/`.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.11, 1.12, 1.13, 6.1, 6.2, 8.1, 9.1, 10.6_

  - [x] 1.2 Tulis tes unit `tests/core/model/constants.test.ts` dan hapus smoke test toolchain
    - Impor dari `src/core/model/index.ts`. Cek nilai persis setiap konstanta, termasuk `SEED_MAX === 2 ** 32 - 1`.
    - Cek `SCALE_IDS` berisi tepat `'pentatonic_minor'`, `'harmonic_minor'`, dan `'phrygian'` dengan urutan itu tanpa duplikat, dan `DEFAULT_SCALE_ID` ada di dalamnya.
    - Ini file tes unit core-model pertama. Hapus `tests/core/model/toolchain.test.ts` di task yang sama lewat `git rm tests/core/model/toolchain.test.ts`, supaya user bisa meng-commit keduanya bersama.
    - _Requirements: 1.7, 1.8, 12.4_

  - [x] 1.3 Tulis pengecekan tipe di `tests/core/model/types.test.ts`
    - Impor ke-17 tipe dari Requirement 1 kriteria 1 dengan `import type` dari `src/core/model/index.ts`.
    - Pakai `expectTypeOf` dari Vitest untuk mengunci bentuk persis `State`, `Grid`, `Cell`, `Position`, `Critter`, `CritterCounters`, `NoteEvent`, `CritterMove`, `StepResult`, `MovementRule`, `StepFunction`, `CritterId`, dan union `ColorIndex`, `CellSpecial`, `Direction`, `CritterType`, `ScaleId`. Bentuk itu mencakup `readonly`, field opsional, dan `NoteEvent.colorIndex` yang tidak menerima `null`.
    - Tambahkan `// @ts-expect-error` untuk penugasan ke field inti dan untuk `push`, `pop`, `splice`, dan `sort` pada `cells`, `critters`, dan `SCALE_IDS`. Tulis pengecekan ini di dalam fungsi yang dirujuk tetapi tidak dipanggil, supaya tidak mengubah data saat runtime dan tetap lolos `noUnusedLocals`.
    - Pengecekan ini ditegakkan `tsc` di `npm run build`, karena `tsconfig.json` memasukkan `tests/`. Di Vitest, tes ini cukup berjalan dan lolos tanpa skip.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.11, 1.12, 1.13, 6.1, 6.2, 8.1, 9.1, 10.6_

  - [x] 1.4 Tulis pemeriksaan sumber di `tests/core/model/index.test.ts`
    - Baca file lewat `node:fs` dan `node:path`.
    - Setiap `src/core/model/*.ts` hanya mengimpor specifier berawalan `./`, termasuk `import type`, `export ... from`, dan `import()` dinamis. Satu-satunya pengecualian adalah `../critters/` di `defaultStep.ts`. File lain tidak boleh mengimpor dari `../critters/`.
    - Tidak ada `let` atau `var` di tingkat modul pada `src/core/model/*.ts`.
    - Setiap file di `tests/core/model/` bernama `<nama>.test.ts` atau `<nama>.prop.test.ts` untuk `src/core/model/<nama>.ts` yang ada, atau salah satu dari `arbitraries.ts`, `arbitraries.test.ts`, dan `arbitraries.prop.test.ts`.
    - Setiap file di `tests/core/model/` hanya mengimpor `vitest`, `fast-check`, modul berawalan `node:`, dan path relatif.
    - _Requirements: 1.9, 6.5, 10.6, 12.2, 12.5_

- [x] 2. Helper grid `cellAt` dan `isInBounds`
  - [x] 2.1 Implementasikan `src/core/model/grid.ts`
    - `isInBounds(grid, x, y)`: `Number.isInteger(x) && Number.isInteger(y)`, lalu `0 ≤ x < width` dan `0 ≤ y < height`. `-0` lolos sebagai 0.
    - `cellAt(grid, x, y)`: cek `isInBounds` lebih dulu, lalu kembalikan `grid.cells[y * grid.width + x]` apa adanya (bukan salinan). Selain itu kembalikan `undefined`.
    - Re-export `cellAt` dan `isInBounds` dari `index.ts`.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.6_

  - [x] 2.2 Tulis tes unit `tests/core/model/grid.test.ts`
    - Impor dari `src/core/model/index.ts`. Susun Grid kecil secara manual (misalnya 3×2) dengan Cell yang bisa dibedakan.
    - Cek urutan baris demi baris untuk indeks 0, `width − 1`, `width`, dan `width × height − 1`, dengan hasil `cellAt` identik `===` dengan elemen `cells`.
    - Cek `undefined` dan `false` tanpa melempar untuk koordinat negatif, pecahan, `NaN`, `Infinity`, `-Infinity`, `x = width`, `y = height`, dan kasus `x = width, y = 0`. Cek juga `-0` dihitung sebagai 0.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.6_

- [x] 3. Validator `isValidState`
  - [x] 3.1 Implementasikan `src/core/model/validate.ts`
    - Tulis helper `isStrictInteger(v)` sesuai design.md: `typeof v === 'number'`, `Number.isInteger(v)`, dan bukan `-0`. Ekspor dari `validate.ts` supaya bisa dipakai `state.ts`, tetapi jangan di-re-export dari `index.ts`.
    - Tulis `isValidState(value: unknown): value is State` mengikuti langkah 1 sampai 7 di design.md: whitelist kunci per tipe lewat `Object.keys`, field wajib harus own property yang bukan `undefined`, panjang `cells` dan jumlah `critters` dicek sebelum loop, loop memakai indeks sehingga celah array bercelah terbaca `undefined` lalu ditolak, In_Bounds memakai integer ketat, dan `id` harus unik serta lebih kecil dari `nextCritterId`.
    - Telusuri hanya field yang dikenal dan jangan rekursi ke struktur lain, supaya referensi melingkar serta nilai `bigint` dan `symbol` tidak membuatnya melempar atau berputar.
    - Re-export `isValidState` dari `index.ts`.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12, 4.13, 4.14, 4.15, 4.16, 4.17, 4.18, 4.19, 4.20, 4.21_

  - [x] 3.2 Tulis tes unit `tests/core/model/validate.test.ts` untuk State, Grid, dan field tingkat atas
    - `createInitialState` belum ada, jadi susun State valid dasar secara manual di file tes (misalnya grid 2×2 dengan satu Critter), lalu turunkan variasi yang ditolak darinya.
    - Cek State dasar diterima, dan `isValidState` mempersempit tipe ke `State` (cek dengan `expectTypeOf` di dalam cabang `if`).
    - Cek penolakan untuk: nilai bukan objek (primitif, `null`, `undefined`, array); field wajib yang hilang atau `undefined`; `version` `'1'` dan `2`; `width` atau `height` 0, 65, pecahan, `-0`, `'16'`, `new Number(16)`, `16n`, `NaN`, dan `Infinity`; panjang `cells` yang salah; `critters` bukan array; 65 Critter; `scaleId`, `tempo`, `seed`, dan `nextCritterId` di luar rentang atau bukan integer ketat; serta kunci asing di State dan Grid.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.10, 4.14, 4.15, 4.16, 4.17, 4.18, 4.21_

  - [x] 3.3 Tambahkan tes unit Cell dan Critter ke `tests/core/model/validate.test.ts`
    - Cek penolakan untuk: `colorIndex` 8, −1, pecahan, dan `-0`; `special` bernilai `null` atau `'Portal'`; `portalPair` tanpa `special: 'portal'` atau di luar grid; Critter dengan `type`, `direction`, atau `position` yang tidak valid, termasuk koordinat `-0`; `id` ganda atau `≥ nextCritterId`; `counters` bernilai `null`, array, atau berisi nilai negatif atau pecahan; kunci asing dan field opsional bernilai `undefined` di Cell, Position, Critter, dan Critter_Counters; serta celah di `cells` yang bercelah.
    - Cek kasus batas yang diterima: 64 Critter, dua Critter di Position yang sama, `critters` kosong, `id` yang tidak urut, Cell `'portal'` tanpa `portalPair`, dan `counters` berupa objek kosong.
    - Cek beberapa contoh referensi melingkar (di field yang dikenal dan di kunci asing) serta nilai `bigint` dan `symbol` mengembalikan boolean tanpa melempar.
    - _Requirements: 4.3, 4.7, 4.8, 4.9, 4.10, 4.11, 4.12, 4.13, 4.18, 4.19, 4.20_

- [x] 4. Generator fast-check bersama di `tests/core/model/arbitraries.ts`
  - [x] 4.1 Implementasikan arbitrary dasar, Cell, Grid, Position, dan Critter
    - Tulis `colorIndexArb`, `scaleIdArb` (dari `SCALE_IDS`), `directionArb`, dan `critterTypeArb` lewat `fc.constantFrom`.
    - Tulis `cellArb(width, height, options?)`, `gridArb(options?)`, `positionArb(grid)`, `critterArb(grid, options?)`, dan tipe `GridArbOptions` sesuai strategi di design.md: field opsional dirakit lewat `map` sehingga tidak pernah bernilai `undefined`, `portalPair` hanya menyertai `special: 'portal'`, dimensi dibangkitkan lebih dulu lewat `fc.chain`, dimensi yang tidak diisi diambil dari `GRID_MIN_SIZE..DEFAULT_GRID_SIZE`, dan `stretchFields` default `true`.
    - Validasi `width` dan `height` (argumen `cellArb` dan opsi `gridArb`) sebagai integer ketat `GRID_MIN_SIZE..GRID_MAX_SIZE`. Kalau tidak valid, lempar `RangeError` yang menyebut nama opsinya saat fungsi dipanggil.
    - Impor hanya dari `fast-check` dan `src/core/model/index.ts`. Semua nilai acak berasal dari fast-check, tanpa `Math.random`, `Date`, atau `performance.now`.
    - _Requirements: 11.1, 11.2, 11.4, 11.6, 11.7, 11.8, 11.10, 11.12_

  - [x] 4.2 Implementasikan `stateArb` dan `StateArbOptions`
    - Ikuti design.md: `fc.chain` dari `gridArb(opts)`, jumlah Critter di `minCritters..maxCritters`, id unik lewat `fc.uniqueArray`, `nextCritterId = max(ids) + 1` (atau 0 kalau tidak ada Critter) dihitung di `map`, Position setiap Critter dibangkitkan terpisah tanpa syarat unik, `scaleId` dari `scaleIdArb`, `tempo` di `TEMPO_MIN..TEMPO_MAX`, `seed` di `0..SEED_MAX`, dan `version = FORMAT_VERSION`.
    - Default `minCritters = 0`, `maxCritters = 8`, dan `stretchFields = true`. Lempar `RangeError` yang menyebut nama opsinya kalau `minCritters` atau `maxCritters` bukan integer `0..MAX_CRITTERS`, atau kalau `minCritters > maxCritters` setelah default diterapkan.
    - _Requirements: 11.1, 11.2, 11.3, 11.5, 11.6, 11.8, 11.12_

  - [x] 4.3 Tulis tes unit dan cakupan `tests/core/model/arbitraries.test.ts`
    - Cek semua fungsi di Requirement 11 kriteria 2 diekspor. Tipe `GridArbOptions` dan `StateArbOptions` diimpor dengan `import type`.
    - Cakupan: `fc.sample(stateArb(), { seed: <seed tetap>, numRuns: 1000 })` memuat paling sedikit satu dari setiap kasus di Requirement 11 kriteria 9. Pakai `isInBounds` untuk kasus "Position satu cell ke arah Direction berada di luar grid". Kalau ada kasus yang tidak muncul, perbaiki bias generator, bukan seed-nya. Cek juga semua sampel default punya 0 sampai 8 Critter.
    - Cek `RangeError` yang menyebut nama opsi untuk `width` dan `height` di luar 1..64, pecahan, `-0`, dan `NaN`; `minCritters` dan `maxCritters` di luar 0..64; dan `{ minCritters: 9 }` yang lebih besar dari default `maxCritters`. Error harus dilempar saat fungsi arbitrary dipanggil, sebelum sampling.
    - Cek satu contoh reprodusibel: dua `fc.sample` dengan seed dan `numRuns` sama menghasilkan daftar yang Deep_Equal.
    - Baca teks `arbitraries.ts` lewat `node:fs` dan pastikan impornya hanya `fast-check` dan `src/core/model/`, tanpa `Math.random`, `Date`, atau `performance`.
    - _Requirements: 11.1, 11.2, 11.8, 11.9, 11.10, 11.12, 11.13_

  - [x] 4.4 Tulis property test Property 21 di `tests/core/model/arbitraries.prop.test.ts`
    - **Property 21: Generator State selalu menghasilkan State valid**
    - **Validates: Requirements 11.3**
    - Bangkitkan opsi `stateArb` yang valid secara acak (setiap opsi boleh tidak diisi), lalu cek `isValidState` untuk nilainya.
    - Untuk nilai hasil shrinking, jalankan juga `fc.check` dengan predikat yang selalu gagal, catat setiap nilai yang dicoba shrinker, dan pastikan semuanya valid.

  - [x] 4.5 Tulis property test Property 22 di `tests/core/model/arbitraries.prop.test.ts`
    - **Property 22: Dimensi grid mengikuti opsi**
    - **Validates: Requirements 11.4**
    - Uji `gridArb` dan `stateArb` dengan `width` saja, `height` saja, dan keduanya diisi.

  - [x] 4.6 Tulis property test Property 23 di `tests/core/model/arbitraries.prop.test.ts`
    - **Property 23: Jumlah critter dalam rentang opsi**
    - **Validates: Requirements 11.5**
    - Sertakan `minCritters = 0` dan `minCritters = maxCritters`.

  - [x] 4.7 Tulis property test Property 24 di `tests/core/model/arbitraries.prop.test.ts`
    - **Property 24: stretchFields false menghilangkan field stretch**
    - **Validates: Requirements 11.6**
    - Uji keempat arbitrary: `cellArb`, `gridArb`, `critterArb`, dan `stateArb`.

  - [x] 4.8 Tulis property test Property 25 di `tests/core/model/arbitraries.prop.test.ts`
    - **Property 25: Dimensi default dalam rentang yang benar**
    - **Validates: Requirements 11.7**
    - Uji `gridArb()` dan `stateArb()` tanpa opsi `width` dan `height`.

  - [x] 4.9 Tulis property test Property 26 di `tests/core/model/arbitraries.prop.test.ts`
    - **Property 26: Komposisi generator menghasilkan State valid**
    - **Validates: Requirements 11.11**

  - [x] 4.10 Tulis property test Property 27 di `tests/core/model/arbitraries.prop.test.ts`
    - **Property 27: Sampling generator deterministik**
    - **Validates: Requirements 11.13**
    - Pilih arbitrary dan opsi dari daftar tetap, seed dan `numRuns` dari fast-check, lalu bandingkan dua `fc.sample`.

- [x] 5. Property test tipe, grid, dan validator dengan generator bersama
  - [x] 5.1 Tulis property test Property 1 di `tests/core/model/types.prop.test.ts`
    - **Property 1: Round-trip JSON untuk State valid**
    - **Validates: Requirements 1.10**

  - [x] 5.2 Tulis property test Property 2 di `tests/core/model/grid.prop.test.ts`
    - **Property 2: cellAt sepadan dengan isInBounds**
    - **Validates: Requirements 2.4, 2.5**
    - Ambil x dari `fc.oneof` atas integer −1 sampai `width`, integer negatif, pecahan dari `fc.double`, dan konstanta `-0`, `NaN`, `Infinity`, dan `-Infinity`. Ambil y dengan cara yang sama. Pastikan tidak ada yang melempar.

  - [x] 5.3 Tulis property test Property 3 di `tests/core/model/grid.prop.test.ts`
    - **Property 3: Setiap cell terbaca lewat tepat satu posisi In_Bounds**
    - **Validates: Requirements 2.7**

  - [x] 5.4 Tulis property test Property 19 (bagian grid) di `tests/core/model/grid.prop.test.ts`
    - **Property 19: Semua fungsi inti tidak mengubah argumennya**
    - **Validates: Requirements 10.3**
    - Cek `cellAt` dan `isInBounds` membiarkan Grid Deep_Equal dengan salinan dalam yang diambil sebelum panggilan, untuk koordinat di dalam dan di luar grid.

  - [x] 5.5 Tulis property test Property 6 di `tests/core/model/validate.prop.test.ts`
    - **Property 6: Validator tidak pernah melempar**
    - **Validates: Requirements 4.20**
    - Sumber nilai: `fc.anything` dengan `withBigInt` dan `withSparseArray`, nilai `symbol` dan `undefined`, serta State dari `stateArb` yang satu field dikenalnya diganti nilai sembarang atau diberi referensi melingkar. Cek hasilnya bertipe `boolean`.

  - [x] 5.6 Tulis property test Property 19 (bagian validator) di `tests/core/model/validate.prop.test.ts`
    - **Property 19: Semua fungsi inti tidak mengubah argumennya**
    - **Validates: Requirements 10.3**
    - Buat salinan dalam dengan `structuredClone`, yang mendukung `bigint`, celah array, dan siklus. Karena `structuredClone` tidak mendukung `symbol`, nilai di property ini dibangkitkan tanpa `symbol`. Nilai `symbol` sudah dicakup Property 6.

- [x] 6. Checkpoint: validator dan generator
  - Pastikan semua tes lolos dengan `npm test`, lalu jalankan `npm run lint` dan `npm run build` sampai keduanya lolos. Tanyakan ke user kalau ada pertanyaan.
  - _Requirements: 10.4, 10.5_

- [x] 7. Pembuat State awal `createInitialState`
  - [x] 7.1 Implementasikan `src/core/model/state.ts`
    - Tulis `CreateInitialStateOptions` dan `createInitialState(options?)` sesuai design.md. Opsi yang tidak diisi atau bernilai `undefined` memakai default.
    - Validasi opsi dengan urutan `width`, `height`, `scaleId`, `tempo`, `seed`, memakai `isStrictInteger` dari `./validate` dan rentang dari konstanta. Opsi tidak valid yang pertama melempar `RangeError` yang pesannya memuat nama opsi itu.
    - `cells` berisi `width × height` objek `{ colorIndex: null }` tanpa field lain. `critters` kosong, `nextCritterId` 0, dan `version` sama dengan `FORMAT_VERSION`.
    - Re-export `createInitialState` dan tipe `CreateInitialStateOptions` dari `index.ts`.
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.7_

  - [x] 7.2 Tulis tes unit `tests/core/model/state.test.ts`
    - Cek `createInitialState()`, `createInitialState(undefined)`, dan `createInitialState({})` memberi State default yang sama dan lolos `isValidState`.
    - Cek isi `cells` Deep_Equal dengan `{ colorIndex: null }` dan panjangnya `width × height`, termasuk untuk grid 1×1 dan 64×64.
    - Cek opsi yang diisi sebagian memakai default untuk sisanya.
    - Cek `RangeError` dengan nama opsi untuk setiap opsi yang bernilai `NaN`, `Infinity`, pecahan, `-0`, string angka, `null`, di bawah minimum, atau di atas maksimum, serta `scaleId` yang tidak ada di `SCALE_IDS`. Pakai cast untuk nilai yang tidak sesuai tipe.
    - Cek kalau beberapa opsi tidak valid sekaligus, pesannya menyebut opsi pertama menurut urutan `width`, `height`, `scaleId`, `tempo`, `seed`.
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.7_

  - [x] 7.3 Tulis property test Property 4 di `tests/core/model/state.prop.test.ts`
    - **Property 4: State awal selalu valid**
    - **Validates: Requirements 3.5**
    - Bangkitkan opsi dengan setiap field berupa nilai valid, tidak diisi, atau `undefined`.

  - [x] 7.4 Tulis property test Property 5 di `tests/core/model/state.prop.test.ts`
    - **Property 5: State awal mencerminkan opsi atau default**
    - **Validates: Requirements 3.6**

  - [x] 7.5 Tulis property test Property 19 (bagian State awal) di `tests/core/model/state.prop.test.ts`
    - **Property 19: Semua fungsi inti tidak mengubah argumennya**
    - **Validates: Requirements 10.3**
    - Cek objek opsi tetap Deep_Equal dengan salinannya, baik untuk opsi valid maupun opsi tidak valid yang membuat `createInitialState` melempar `RangeError`.

- [x] 8. Alokasi id `allocateCritterId`
  - [x] 8.1 Implementasikan `src/core/model/ids.ts`
    - Tulis `AllocateCritterIdResult` dan `allocateCritterId(state)` sesuai design.md. Cek `nextCritterId` dengan `Number.isInteger` dan rentang `0..Number.MAX_SAFE_INTEGER − 1` sebelum membuat apa pun. Kalau gagal, lempar `RangeError` yang menyebut `nextCritterId`.
    - Kembalikan objek dengan tepat dua field, `id` dan `state`, dengan `state` berupa objek baru `{ ...state, nextCritterId: state.nextCritterId + 1 }`. Jangan ubah masukan.
    - Re-export `allocateCritterId` dan tipe `AllocateCritterIdResult` dari `index.ts`.
    - _Requirements: 5.1, 5.2, 5.3, 5.9_

  - [x] 8.2 Tulis tes unit `tests/core/model/ids.test.ts`
    - Pakai `createInitialState` untuk State dasar. Untuk State dengan 0 Critter dan dengan `MAX_CRITTERS` Critter, cek `id` sama dengan `nextCritterId`, `state` adalah objek baru dengan `nextCritterId + 1`, hasil punya tepat dua kunci, dan field lain Deep_Equal dengan masukan.
    - Cek `RangeError` yang menyebut `nextCritterId` untuk −1, 0.5, `NaN`, `Number.MAX_SAFE_INTEGER`, dan `Number.MAX_SAFE_INTEGER + 2`.
    - Cek State masukan tetap Deep_Equal dengan salinannya setelah panggilan yang berhasil dan yang melempar.
    - _Requirements: 5.1, 5.2, 5.3, 5.9_

  - [x] 8.3 Tulis property test Property 7 di `tests/core/model/ids.prop.test.ts`
    - **Property 7: Id yang dialokasikan selalu baru**
    - **Validates: Requirements 5.4**
    - Selain State dari `stateArb()`, naikkan `nextCritterId` secara acak sampai di bawah `Number.MAX_SAFE_INTEGER` supaya nilai besar ikut teruji. Menaikkan `nextCritterId` tetap menghasilkan Valid_State.

  - [x] 8.4 Tulis property test Property 8 di `tests/core/model/ids.prop.test.ts`
    - **Property 8: Rantai alokasi menaikkan id berurutan**
    - **Validates: Requirements 5.5**
    - Ambil n dari 1 sampai 100, dan atur `nextCritterId` awal paling besar `Number.MAX_SAFE_INTEGER − n`, termasuk tepat di batas itu.

  - [x] 8.5 Tulis property test Property 9 di `tests/core/model/ids.prop.test.ts`
    - **Property 9: Menambahkan critter hasil alokasi tetap valid**
    - **Validates: Requirements 5.6**
    - Batasi State ke kurang dari `MAX_CRITTERS` Critter. Bangun Critter baru dari `critterTypeArb`, `directionArb`, `positionArb(grid)`, dan `counters` sah yang boleh tidak ada, lalu tambahkan ke akhir `critters`.

  - [x] 8.6 Tulis property test Property 10 di `tests/core/model/ids.prop.test.ts`
    - **Property 10: State hasil alokasi selalu valid**
    - **Validates: Requirements 5.1, 5.2, 5.7**

  - [x] 8.7 Tulis property test Property 11 di `tests/core/model/ids.prop.test.ts`
    - **Property 11: Alokasi deterministik**
    - **Validates: Requirements 5.8**

  - [x] 8.8 Tulis property test Property 19 (bagian alokasi id) di `tests/core/model/ids.prop.test.ts`
    - **Property 19: Semua fungsi inti tidak mengubah argumennya**
    - **Validates: Requirements 5.9, 10.3**
    - Sertakan State valid dengan `nextCritterId = Number.MAX_SAFE_INTEGER`, yang membuat alokasi melempar `RangeError`.

- [x] 9. Aturan gerak sementara `stubMovementRule`
  - [x] 9.1 Implementasikan `src/core/model/stubMovement.ts`
    - Tulis `stubMovementRule: MovementRule` sesuai design.md. Hitung Position maju satu cell (`up` y − 1, `down` y + 1, `left` x − 1, `right` x + 1). Kalau Position itu lolos `isInBounds`, kembalikan Position itu dan Direction yang sama. Kalau tidak, coba Position mundur satu cell dengan Opposite_Direction. Kalau Position mundur juga keluar grid, kembalikan salinan `{ x, y }` Position sekarang dan Opposite_Direction.
    - Sertakan `counters` yang Deep_Equal dengan milik Critter hanya kalau Critter punya field itu. Kalau tidak, hasilnya hanya punya `position` dan `direction`.
    - Hasil `position` dan `direction` hanya bergantung pada `position`, `direction`, `grid.width`, dan `grid.height`. Jangan ubah masukan, dan jangan melempar untuk Position yang tidak In_Bounds.
    - Re-export `stubMovementRule` dari `index.ts`.
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.8, 7.9_

  - [x] 9.2 Tulis tes unit `tests/core/model/stubMovement.test.ts`
    - Cek gerak maju satu cell di tengah grid untuk keempat Direction.
    - Cek pantulan di keempat tepi, termasuk contoh grid selebar 16: Critter di (15, y) yang menghadap `right` mendapat (14, y) dan `left`.
    - Cek grid 1×N dan N×1: Critter tetap di cell-nya dan berbalik arah. Cek juga grid 1×1 untuk keempat Direction.
    - Cek hasil punya tepat tiga kunci kalau `counters` ada, dan tepat dua kunci kalau tidak ada.
    - Cek Position masukan negatif, pecahan, `NaN`, dan `Infinity` tidak melempar, dan hasilnya mengikuti kriteria 1 sampai 5.
    - Cek Critter dan Grid masukan tetap Deep_Equal dengan salinannya.
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.8, 7.9_

  - [x] 9.3 Tulis property test Property 13 di `tests/core/model/stubMovement.prop.test.ts`
    - **Property 13: Gerak stub hanya bergantung pada posisi, arah, dan dimensi**
    - **Validates: Requirements 7.6**
    - Bangkitkan dimensi, lalu dua Grid lewat `gridArb({ width, height })`, satu Position dan satu Direction, serta dua set `id`, `type`, dan `counters` yang berbeda.

  - [x] 9.4 Tulis property test Property 14 di `tests/core/model/stubMovement.prop.test.ts`
    - **Property 14: Gerak stub tetap In_Bounds dan hanya berubah di sumbu arah**
    - **Validates: Requirements 7.7**

  - [x] 9.5 Tulis property test Property 19 (bagian stub) di `tests/core/model/stubMovement.prop.test.ts`
    - **Property 19: Semua fungsi inti tidak mengubah argumennya**
    - **Validates: Requirements 7.9, 10.3**

- [x] 10. Mesin step `stepWith` dan `createStep`
  - [x] 10.1 Implementasikan `src/core/model/step.ts`
    - Tulis `stepWith(rule, state)` mengikuti flowchart di design.md. Kalau `critters` kosong, kembalikan `{ state, notes: [] }` tanpa memanggil `rule`.
    - Untuk setiap Critter sesuai urutan daftar, panggil `rule(critter, state.grid)` tepat sekali. Susun Critter berikutnya dengan `id` dan `type` dari masukan, `position` dan `direction` dari Critter_Move, dan `counters` hanya kalau Critter_Move punya `counters` yang bukan `undefined`. Jangan tambahkan field lain.
    - Kalau Position baru lolos `isInBounds` dan Cell di grid masukan punya `colorIndex !== null`, tambahkan NoteEvent dengan tepat lima field: `critterId`, `critterType`, `x`, `y`, dan `colorIndex`.
    - State berikutnya mengambil `version`, `grid`, `scaleId`, `tempo`, `seed`, dan `nextCritterId` dari masukan, dengan `critters` berupa daftar baru. Error dari `rule` dibiarkan naik apa adanya tanpa `try/catch`, dan masukan tidak pernah diubah.
    - Tulis `createStep(rule)` yang mengembalikan `(state) => stepWith(rule, state)` tanpa memanggil `rule`.
    - Re-export `createStep` dan `stepWith` dari `index.ts`.
    - _Requirements: 6.3, 6.6, 6.7, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.10, 8.11, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.9_

  - [x] 10.2 Tulis tes unit `tests/core/model/step.test.ts` untuk pemanggilan rule dan State berikutnya
    - Cek `createStep(rule)` tidak memanggil `rule` saat dibuat (pakai `vi.fn`), dan Step_Function hasilnya memakai `rule` uji itu, bukan stub.
    - Cek `rule` dipanggil tepat sekali per Critter sesuai urutan, dengan `critter` dan `grid` yang Deep_Equal dengan masukan, termasuk untuk Critter kedua dan seterusnya.
    - Cek State berikutnya: panjang daftar dan `id` per indeks sama; `id` dan `type` dari masukan; `position`, `direction`, dan `counters` dari Critter_Move tanpa kunci lain; `counters` dihilangkan kalau Critter_Move tidak punya atau bernilai `undefined`; dan `version`, `grid`, `scaleId`, `tempo`, `seed`, serta `nextCritterId` Deep_Equal dengan masukan.
    - Cek `critters` kosong: State Deep_Equal dengan masukan, `notes` kosong, dan `rule` tidak dipanggil.
    - Cek `rule` yang melempar: error yang sama (`toBe`) diteruskan, dan masukan tetap Deep_Equal dengan salinannya.
    - Cek `rule` yang mengembalikan Position tidak In_Bounds: Critter itu tetap disusun, Critter berikutnya tetap diproses, dan tidak ada yang melempar.
    - _Requirements: 6.3, 6.6, 6.7, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.8, 8.10, 8.11_

  - [x] 10.3 Tambahkan tes unit NoteEvent ke `tests/core/model/step.test.ts`
    - Cek Critter yang berakhir di Colored_Cell, termasuk `colorIndex` 0, menghasilkan satu NoteEvent dengan tepat lima kunci, dan `special` serta `portalPair` Cell tidak memengaruhi isinya.
    - Cek Empty_Cell, termasuk yang punya `special`, tidak menghasilkan note, juga ketika Critter berangkat dari Colored_Cell.
    - Cek dua Critter bertipe sama di Colored_Cell yang sama menghasilkan dua NoteEvent.
    - Cek Critter yang berbalik di tempat (grid 1×1) di Colored_Cell tetap menghasilkan note.
    - Cek urutan `notes` mengikuti indeks Critter.
    - Cek Position tidak In_Bounds (negatif, pecahan, `NaN`, `Infinity`, dan `x = width`) tidak menghasilkan note dan tidak melempar.
    - Cek `notes` kosong kalau tidak ada Critter di Colored_Cell.
    - _Requirements: 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.9_

  - [x] 10.4 Tulis property test Property 15 di `tests/core/model/step.prop.test.ts`
    - **Property 15: step menghasilkan State berikutnya yang valid**
    - **Validates: Requirements 8.9, 8.12**
    - Uji `stubMovementRule` dan rule uji yang membaca hasilnya dari tabel per `critter.id` yang dibangkitkan fast-check: Position dari `positionArb(grid)`, Direction dari `directionArb`, dan `counters` sah yang boleh tidak ada.

  - [x] 10.5 Tulis property test Property 16 di `tests/core/model/step.prop.test.ts`
    - **Property 16: notes sepadan dengan critter pada cell berwarna**
    - **Validates: Requirements 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 8.10**
    - Uji `stubMovementRule` dan rule uji yang mengembalikan Position sembarang dari tabel per `critter.id`, termasuk negatif, pecahan, `NaN`, `Infinity`, dan tepat di luar tepi. Hitung `notes` yang diharapkan dari State berikutnya dan grid masukan.

  - [x] 10.6 Tulis property test Property 17 di `tests/core/model/step.prop.test.ts`
    - **Property 17: step deterministik dan tanpa state lintas-panggilan**
    - **Validates: Requirements 10.1, 10.9**
    - Bandingkan dua panggilan berturut-turut, panggilan dengan salinan `JSON.parse(JSON.stringify(s))`, dan hasil untuk `a` sebelum serta sesudah memanggil dengan `b`.

  - [x] 10.7 Tulis property test Property 18 di `tests/core/model/step.prop.test.ts`
    - **Property 18: step bekerja pada input yang dibekukan**
    - **Validates: Requirements 10.2**
    - Tulis helper `deepFreeze` di file tes yang membekukan semua objek dan array secara rekursif.

  - [x] 10.8 Tulis property test Property 19 (bagian step) di `tests/core/model/step.prop.test.ts`
    - **Property 19: Semua fungsi inti tidak mengubah argumennya**
    - **Validates: Requirements 6.7, 8.11, 10.3**
    - Uji `createStep(stubMovementRule)` dan `createStep` dengan rule uji yang melempar di Critter ke-k. Pastikan error yang sama diteruskan dan State masukan tetap Deep_Equal dengan salinannya.

  - [x] 10.9 Tulis property test Property 20 di `tests/core/model/step.prop.test.ts`
    - **Property 20: Rantai n step deterministik**
    - **Validates: Requirements 10.8**

- [x] 11. Export `step` dengan Movement_Rule default
  - [x] 11.1 Implementasikan `src/core/model/defaultStep.ts`
    - Tulis `step` sebagai deklarasi fungsi, persis seperti design.md: `export function step(state: State): StepResult { return stepWith(stubMovementRule, state); }`. Dengan begitu aturan gerak dibaca saat `step` dipanggil, bukan saat modul dievaluasi. Jangan memakai `export const step = createStep(...)`.
    - Beri komentar bahwa file ini satu-satunya file di `src/core/model/` yang nanti mengimpor dari `src/core/critters/`, dan bahwa penggantian stub dengan aturan B hanya mengubah baris impor dan argumen `stepWith` di file ini.
    - Re-export `step` dari `index.ts`.
    - _Requirements: 6.4, 6.5, 6.8, 8.1_

  - [x] 11.2 Tulis tes unit `tests/core/model/defaultStep.test.ts`
    - Cek `step` memenuhi `StepFunction` dengan `expectTypeOf`. Untuk satu State contoh dengan Critter yang berakhir di Colored_Cell, cek hasil `step(s)` Deep_Equal dengan `createStep(stubMovementRule)(s)`.
    - Cek urutan impor dengan `vi.resetModules()` dan `import()` dinamis: impor `defaultStep.ts` lebih dulu lalu `index.ts`, lalu ulangi dengan urutan sebaliknya. Di kedua urutan, `step` dan `createStep` dari `index.ts` sudah bertipe `function` begitu impor selesai.
    - _Requirements: 6.4, 6.8, 8.1_

  - [x] 11.3 Tulis property test Property 12 di `tests/core/model/defaultStep.prop.test.ts`
    - **Property 12: step setara createStep(moveCritter)**
    - **Validates: Requirements 6.4**

- [x] 12. Checkpoint: step dan defaultStep
  - Pastikan semua tes lolos dengan `npm test`, lalu jalankan `npm run lint` dan `npm run build` sampai keduanya lolos. Tanyakan ke user kalau ada pertanyaan.
  - _Requirements: 10.4, 10.5_

- [x] 13. Satukan API publik `index.ts`
  - [x] 13.1 Kunci daftar ekspor publik di `tests/core/model/index.test.ts`
    - Tambahkan tes bahwa `index.ts` mengekspor tepat daftar runtime ini: 11 konstanta dari Requirement 1 kriteria 8, `SCALE_IDS`, `cellAt`, `isInBounds`, `createInitialState`, `isValidState`, `allocateCritterId`, `stubMovementRule`, `createStep`, `stepWith`, dan `step`. Setiap fungsi bertipe `function` dan identik `===` dengan ekspor modul asalnya. `isStrictInteger` tidak ikut diekspor.
    - Tambahkan `import type` untuk `CreateInitialStateOptions` dan `AllocateCritterIdResult` dari `index.ts`, yang dicek `tsc` di `npm run build`.
    - Kalau ada ekspor yang terlewat, tambahkan re-export-nya di `src/core/model/index.ts`.
    - _Requirements: 1.1, 2.6, 3.1, 5.1, 6.3, 8.1, 12.1_

- [x] 14. Checkpoint akhir: semua pengecekan dan batas kepemilikan
  - Pada checkout bersih branch `feature/core-model` setelah `npm ci`, jalankan `npm test`, `npm run lint`, dan `npm run build`, dan pastikan ketiganya keluar dengan exit code 0. `npm ci` tidak mengubah `package.json` maupun `package-lock.json`.
  - Pastikan laporan `npm test` mencantumkan setiap file di `tests/core/model/`, tanpa tes yang berstatus skipped atau todo. Pastikan juga setiap `src/core/model/<nama>.ts` yang mengekspor fungsi punya `<nama>.test.ts`, dan setiap kriteria FOR ALL di Requirement 1 sampai 11 punya property test.
  - Pastikan `node --version` memenuhi field `engines` di `package.json`, dan Vitest berjalan di environment `node`.
  - Setelah semua perubahan di-commit, pastikan `git status` bersih dan `git diff --name-only main...HEAD` hanya menampilkan path di `src/core/model/`, `tests/core/model/`, `.kiro/specs/core-model/`, dan `docs/kiro-log/nabotz.md`. Kalau ternyata ada perubahan di luar path itu yang dibutuhkan, jangan buat perubahannya. Minta user mencatatnya, beserta nama file dan pemiliknya, di bagian "Needs from other parts" pada design.md.
  - Tanyakan ke user kalau ada pertanyaan.
  - _Requirements: 10.4, 10.5, 10.7, 12.1, 12.2, 12.3, 12.6, 12.7, 12.8, 12.9_

- [x] 15. Helper `withCell`
  - [x] 15.1 Ekspor `isValidCell` dari `validate.ts` dan pakai di `isValidState` tanpa ubah perilaku
    - Tambahkan kata kunci `export` pada helper internal `isValidCell(value, width, height)` di `src/core/model/validate.ts`. Biarkan `isValidState`/`isValidGrid` tetap memakainya; perilaku validator tidak berubah, jadi semua tes validator yang ada (`tests/core/model/validate.test.ts` dan `validate.prop.test.ts`) tetap lolos.
    - Jangan re-export `isValidCell` dari `index.ts`; helper ini tetap internal, seperti `isStrictInteger`.
    - _Requirements: 13.7_

  - [x] 15.2 Implementasikan `withCell` di `grid.ts` dan re-export dari `index.ts`
    - Tulis `withCell(grid, x, y, cell): Grid` sesuai design.md. Cek `isInBounds(grid, x, y)` lebih dulu; kalau gagal, lempar `RangeError` yang menyebut `x`, `y`, dan ukuran grid, dengan gaya pesan `createInitialState`/`allocateCritterId` dan tanpa mengubah objek argumen menjadi string. `-0` lolos sebagai 0.
    - Lalu cek `isValidCell(cell, grid.width, grid.height)` (impor dari `./validate`); kalau gagal, lempar `RangeError` tanpa mengembalikan Grid.
    - Bangun `cells` baru dari `grid.cells.slice()`, lalu ganti indeks `y * grid.width + x` dengan salinan segar `cell`: salin `colorIndex`; sertakan `special` dan `portalPair` hanya kalau ada pada `cell`; salin `portalPair` sebagai objek `{ x, y }` baru supaya tidak ada aliasing. Kembalikan `{ width, height, cells }` baru. Jangan ubah `grid` maupun `cell`.
    - Re-export `withCell` dari `src/core/model/index.ts`.
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.10_

  - [x] 15.3 Tulis tes unit `withCell` di `tests/core/model/grid.test.ts`
    - Susun Grid kecil (misalnya 3×2). Cek penggantian satu cell: `width`/`height` sama, `cells` array baru, cell target Deep_Equal dengan argumen tetapi bukan objek yang sama (`===`), `portalPair` (bila ada) objek baru, field opsional yang absen tidak muncul, dan setiap cell lain identik `===` dengan masukan.
    - Cek `-0` sebagai koordinat tidak melempar dan menulis di (0, y) atau (x, 0).
    - Cek `RangeError` untuk koordinat di luar grid (negatif, `≥ width`/`≥ height`, pecahan, `NaN`, `Infinity`) dan untuk cell tak valid (`colorIndex` 8/−1/pecahan, `special` `'Portal'`, `portalPair` tanpa `special: 'portal'` atau di luar grid, kunci asing, field opsional bernilai `undefined`). Cek `grid` dan `cell` tetap Deep_Equal dengan salinannya pada panggilan yang melempar.
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7_

  - [x] 15.4 Tulis property test Property 28 di `tests/core/model/grid.prop.test.ts`
    - **Property 28: withCell menjaga State tetap valid dan hanya mengubah satu cell**
    - **Validates: Requirements 13.2, 13.3, 13.4, 13.8, 13.10**
    - Bangkitkan `s` dari `stateArb()`, `(x, y)` dari `positionArb(s.grid)`, dan `c` dari `cellArb(s.grid.width, s.grid.height)`. Cek `isValidState({ ...s, grid: g })`, `cellAt(g, x, y)` Deep_Equal `c` tetapi bukan objek yang sama, dan setiap cell lain identik `===`.

  - [x] 15.5 Tulis property test Property 29 di `tests/core/model/grid.prop.test.ts`
    - **Property 29: withCell round-trip undo**
    - **Validates: Requirements 13.9**
    - Simpan `old = cellAt(s.grid, x, y)`, lalu cek `withCell(withCell(s.grid, x, y, c), x, y, old)` Deep_Equal dengan `s.grid`.

  - [x] 15.6 Tulis property test Property 30 di `tests/core/model/grid.prop.test.ts` dan perluas Property 19 ke `withCell`
    - **Property 30: Masukan withCell yang tidak valid melempar RangeError tanpa mengubah masukan**
    - **Validates: Requirements 13.5, 13.6, 13.7**
    - Bangkitkan koordinat di luar grid dan cell tak valid; cek `RangeError` dan masukan (`grid`, `cell`) tetap Deep_Equal dengan `structuredClone`-nya; cek koordinat In_Bounds ber-`-0` tidak melempar.
    - **Property 19: Semua fungsi inti tidak mengubah argumennya (tambahan `withCell`)**
    - **Validates: Requirements 13.5, 10.3**
    - Perluas Property 19 (bagian grid) yang sudah ada agar juga memanggil `withCell(grid, x, y, cell)` dengan argumen valid dan memastikan `grid` serta `cell` tetap Deep_Equal dengan salinannya, termasuk pada grid yang dibekukan rekursif.

  - [x] 15.7 Perbarui daftar ekspor terkunci di `tests/core/model/index.test.ts`
    - Tambahkan `withCell` ke daftar `FUNCTION_EXPORTS` dari `gridModule` (menjadi `['cellAt', 'isInBounds', 'withCell']`), sehingga tes "exports exactly the listed runtime names" mengharapkan `withCell` dan memastikannya identik `===` dengan ekspor `grid.ts`.
    - Tambahkan pemeriksaan bahwa `isValidCell` tidak di-re-export dari `index.ts`, meniru pemeriksaan `isStrictInteger`: `typeof validateModule.isValidCell === 'function'`, tetapi `'isValidCell'` tidak ada di `Object.keys(indexModule)`.
    - _Requirements: 13.1_

- [x] 16. Checkpoint: `withCell` dan batas kepemilikan
  - Jalankan `npm test`, lalu `npm run lint` dan `npm run build` sampai ketiganya lolos dengan exit code 0. Pastikan `grid.prop.test.ts`, `grid.test.ts`, dan `index.test.ts` tidak punya tes yang skipped atau todo.
  - Pastikan `git diff --name-only feature/core-model...HEAD` hanya menampilkan path di `src/core/model/`, `tests/core/model/`, dan `.kiro/specs/core-model/`. Kalau ada perubahan di luar path itu, jangan buat perubahannya; catat di bagian "Needs from other parts" pada design.md.
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 10.4, 10.5, 12.8, 13.1_

## Notes

- Semua task wajib dan tidak ada yang ditandai opsional. Requirement 12 kriteria 7 mewajibkan property test untuk setiap kriteria FOR ALL, dan kriteria 6 mewajibkan `npm test` tanpa tes skipped atau todo.
- Setiap property test memakai fast-check dengan minimal `numRuns: 100`, dan nama tesnya memuat tag `Feature: core-model, Property {n}: {judul}` sesuai design.md.
- Property 19 diuji terpisah di setiap file `*.prop.test.ts` untuk fungsi yang diuji di file itu (task 5.4, 5.6, 7.5, 8.8, 9.5, 10.8, dan 15.6 untuk `withCell`).
- Tes mengimpor fungsi Core_Model dari `src/core/model/index.ts`, sehingga re-export ikut teruji, dan mengambil data uji dari `tests/core/model/arbitraries.ts`. Salinan dalam untuk pengecekan "tidak mengubah argumen" memakai `structuredClone` atau `JSON.parse(JSON.stringify(...))`.
- `isStrictInteger` ditempatkan di `validate.ts` dan diimpor `state.ts`. Ini menambah satu garis `state → validate` pada diagram ketergantungan di design.md, tanpa membuat siklus.
- `types.test.ts` dan `index.test.ts` tidak ada di tabel tes design.md, tetapi mengikuti pola nama yang diizinkan Requirement 12 kriteria 2. Keduanya menjadi tempat pengecekan tipe (ditegakkan `tsc`) dan pemeriksaan sumber.
- Requirement 10 kriteria 4 dan 5 sudah ditegakkan `eslint.config.js` untuk `src/core/**/*.ts`, jadi cukup diperiksa lewat `npm run lint` di checkpoint.
- Untuk menjalankan satu file tes, pakai `npx vitest run tests/core/model/<nama>.test.ts`. Jangan memakai mode watch.
- Penggantian `stubMovementRule` dengan aturan gerak B di `defaultStep.ts` baru dilakukan setelah modul B di-merge ke `main`, jadi tidak termasuk task di spec ini.
- Task 15–16 (helper `withCell`, Requirement 13) adalah tambahan yang diminta A (`sendori`) di PR #7, dikerjakan sebagai PR kecil terpisah di atas branch `feature/core-model`. Task ini hanya menyentuh `src/core/model/grid.ts`, `src/core/model/validate.ts`, `src/core/model/index.ts`, `tests/core/model/grid.test.ts`, `tests/core/model/grid.prop.test.ts`, dan `tests/core/model/index.test.ts` — semuanya milik `nabotz` — jadi batas kepemilikan tetap terjaga. Pemakaian `withCell`/`cellAt` di `Canvas.ts` milik A dicatat di "Needs from other parts" #12 pada design.md, bukan task di sini.
- Ekspor `isValidCell` dari `validate.ts` (task 15.1) hanya menambah kata kunci `export` tanpa mengubah perilaku, dan dipakai `grid.ts` untuk `withCell`. Ini menambah satu garis `grid → validate` pada diagram ketergantungan di design.md tanpa membuat siklus, karena `validate.ts` hanya mengimpor `constants.ts` dan `types.ts`. `isValidCell` tidak di-re-export dari `index.ts`, jadi API publik hanya bertambah `withCell`.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "2.1"] },
    { "id": 2, "tasks": ["1.4", "2.2", "3.1"] },
    { "id": 3, "tasks": ["3.2", "4.1"] },
    { "id": 4, "tasks": ["3.3", "4.2"] },
    { "id": 5, "tasks": ["4.3", "4.4", "5.1", "5.2", "5.5"] },
    { "id": 6, "tasks": ["4.5", "5.3", "5.6"] },
    { "id": 7, "tasks": ["4.6", "5.4"] },
    { "id": 8, "tasks": ["4.7"] },
    { "id": 9, "tasks": ["4.8"] },
    { "id": 10, "tasks": ["4.9"] },
    { "id": 11, "tasks": ["4.10"] },
    { "id": 12, "tasks": ["7.1"] },
    { "id": 13, "tasks": ["7.2", "7.3", "8.1"] },
    { "id": 14, "tasks": ["7.4", "8.2", "8.3", "9.1"] },
    { "id": 15, "tasks": ["7.5", "8.4", "9.2", "9.3", "10.1"] },
    { "id": 16, "tasks": ["8.5", "9.4", "10.2", "10.4", "11.1"] },
    { "id": 17, "tasks": ["8.6", "9.5", "10.3", "10.5", "11.2", "11.3"] },
    { "id": 18, "tasks": ["8.7", "10.6"] },
    { "id": 19, "tasks": ["8.8", "10.7"] },
    { "id": 20, "tasks": ["10.8"] },
    { "id": 21, "tasks": ["10.9"] },
    { "id": 22, "tasks": ["13.1"] },
    { "id": 23, "tasks": ["15.1"] },
    { "id": 24, "tasks": ["15.2"] },
    { "id": 25, "tasks": ["15.3", "15.4", "15.7"] },
    { "id": 26, "tasks": ["15.5"] },
    { "id": 27, "tasks": ["15.6"] }
  ]
}
```
