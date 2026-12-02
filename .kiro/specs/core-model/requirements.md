# Requirements Document

## Introduction

Spec ini mendefinisikan model data bersama TombsPad dan satu jam permainan (`step`) di `src/core/model/`. Model ini menjadi dasar kerja ketiga bagian: kanvas dan audio (A, `sendori`), critter dan UI (B, `zenquessence`), serta share link (C, `nabotz`). Pemilik spec ini adalah `nabotz` (bagian C). Pengerjaannya di branch `feature/core-model`, dengan target A dan B sudah bisa memakai tipe dan `step()` yang berjalan sebelum Senin, 30 November 2026.

**Cakupan:**

- Tipe data `State`, `Grid`, `Cell`, `Critter`, `NoteEvent`, dan konstanta batasnya di `src/core/model/`.
- Helper `cellAt(grid, x, y)` dan `isInBounds(grid, x, y)`.
- Pembuat State awal (`createInitialState`), validator State (`isValidState`), dan pemberi id critter (`allocateCritterId`).
- Fungsi murni `step(state) → { state, notes }` yang memanggil aturan gerak lewat tipe `MovementRule`. `step` bawaan memakai aturan gerak B (`moveCritter` dari `src/core/critters/move.ts`). Sebelum aturan itu di-merge, `step` memakai aturan sementara (stub) di `src/core/model/`, yang tetap diekspor.
- Generator fast-check bersama untuk State yang valid di `tests/core/model/`.

**Di luar cakupan:**

- Aturan gerak final, penempatan, dan penghapusan critter. Semuanya milik B di `src/core/critters/`.
- Skala dan `colorToNote`, milik A di `src/core/scale.ts`. `NoteEvent` hanya membawa `colorIndex`, lalu A mengubahnya menjadi pitch memakai `state.scaleId`.
- Scheduler audio, render, dan UI (A dan B).
- Encode dan decode share link. Bagian ini masuk spec `sharing` milik C, yang memakai `isValidState` dari spec ini.
- Perilaku stretch goal (cell khusus dan perilaku per makhluk). Spec ini hanya menyiapkan field opsional `special`, `portalPair`, dan `counters`.
- Property "critter tidak keluar grid" dan "determinisme" untuk aturan gerak B (milik B), serta property scale lock (milik A). Property di spec ini hanya menguji kode C, termasuk stub.

**Asumsi** (belum dikunci tim, dipilih supaya spec bisa jalan, dan bisa diubah saat review):

- `up` berarti y berkurang (baris 0 di atas), `down` berarti y bertambah, `left` berarti x berkurang, dan `right` berarti x bertambah.
- Ukuran grid yang valid 1 sampai 64 per sisi, dengan default 16×16.
- Tempo berupa bilangan bulat BPM 20 sampai 300, sama dengan batas di scheduler A. Default 120.
- Skala default `pentatonic_minor`. Nama `ScaleId` mengikuti draft `src/core/scale.ts` milik A, tetapi tipenya didefinisikan di `src/core/model/`. Dengan begitu core-model tidak bergantung pada kode A yang belum di-merge, dan A mengimpor `ScaleId` dari core-model.
- `seed` berupa bilangan bulat 0 sampai 2^32 − 1, dengan default 0. `step` belum memakai `seed` di MVP.
- Jumlah critter dalam satu State paling banyak 64.
- Pada grid selebar 1 (arah `left`/`right`) atau setinggi 1 (arah `up`/`down`), critter yang memantul tetap di cell-nya dan hanya berbalik arah. Critter itu tetap berbunyi kalau cell-nya berwarna.
- Urutan `NoteEvent` dalam satu beat mengikuti urutan critter di `state.critters`.
- `MovementRule` bekerja per critter: menerima satu critter dan grid, lalu mengembalikan posisi, arah, dan `counters` berikutnya. `step` sendiri yang menjaga `id` dan `type`, membaca cell, dan membuat `NoteEvent`. Dengan begitu aturan "nada hanya di cell berwarna" tetap dijaga kode C, apa pun aturan gerak B.
- Perbedaan perlakuan `-0` disengaja: `isInBounds` dan `cellAt` menghitung `-0` sama dengan 0 (Requirement 2 kriteria 4), sedangkan State_Validator menolak `-0` (Requirement 4 kriteria 21), sehingga Valid_State tidak pernah berisi `-0`.

**Perbedaan dengan draft anggota lain** (disesuaikan pemiliknya setelah spec ini disetujui):

- Draft B (`src/core/critters/types.ts` dan design `critters`):
  - `Cell.color` (hex) menjadi `colorIndex`.
  - `cells[y][x]` menjadi array datar `cells[y * width + x]`.
  - `Critter` mendapat field `id`.
  - `NoteEvent` memakai `critterId`, `x`, `y`, dan `colorIndex`.
  - `moveCritters(state)` untuk seluruh State menjadi `MovementRule` per critter.
  - Draft B menjepit (clamp) posisi di tepi grid, sedangkan keputusan tim adalah berbalik lalu langsung mundur satu cell di beat yang sama.
- Draft A (`src/scheduler/Scheduler.ts`): `GameState` menjadi `State`, `notes: string[]` menjadi `NoteEvent[]`, dan `StepFn` menjadi `StepFunction`.
- Draft A (`src/core/scale.ts`): `ScaleId` diimpor dari `src/core/model/`, dan `colorToNote(colorIndex)` menjadi `colorToNote(scaleId, colorIndex)` yang murni, tanpa variabel modul.

## Glossary

- **Core_Model**: kumpulan modul TypeScript murni di `src/core/model/` yang dibahas spec ini. Bagian lain mengimpornya lewat `src/core/model/index.ts`.
- **Core_Model_Tests**: tes unit, property test, dan generator bersama di `tests/core/model/`.
- **TombsPad_Repository**: repository TombsPad beserta perintah `npm test`, `npm run lint`, dan `npm run build`.
- **State**: data lengkap satu kreasi, berisi `version`, `grid`, `critters`, `scaleId`, `tempo`, `seed`, dan `nextCritterId`.
- **Valid_State**: State yang membuat State_Validator mengembalikan `true` (lihat Requirement 4).
- **Grid**: objek berisi `width`, `height`, dan `cells`, yaitu array datar berisi `width × height` Cell.
- **Cell**: satu kotak grid, berisi `colorIndex` serta field opsional `special` dan `portalPair`.
- **Color_Index**: bilangan bulat 0 sampai 7 yang menunjuk satu warna palet. Kode hex warna hanya ada di kode render.
- **Colored_Cell**: Cell yang `colorIndex`-nya berupa Color_Index.
- **Empty_Cell**: Cell yang `colorIndex`-nya `null`.
- **Cell_Special**: salah satu dari `'tombstone'`, `'web'`, `'candle'`, atau `'portal'` (stretch goal).
- **Position**: objek `{ x, y }` berisi bilangan, dimulai dari 0. x adalah kolom dan y adalah baris.
- **In_Bounds**: sifat Position yang x dan y-nya bilangan bulat dengan `0 ≤ x < width` dan `0 ≤ y < height` untuk Grid yang dimaksud.
- **Direction**: salah satu dari `'up'` (y − 1), `'down'` (y + 1), `'left'` (x − 1), atau `'right'` (x + 1).
- **Opposite_Direction**: arah kebalikan, yaitu pasangan `up` dan `down` serta pasangan `left` dan `right`.
- **Critter_Type**: salah satu dari `'ghost'`, `'pumpkin'`, `'bat'`, atau `'spider'`.
- **Critter**: makhluk di grid, berisi `id`, `type`, `position`, dan `direction`, serta field opsional `counters`.
- **Critter_Counters**: objek berisi field opsional `slowBeatCounter` dan `zigzagStep` untuk perilaku stretch goal.
- **Critter_Id**: bilangan bulat ≥ 0 yang unik di dalam satu State dan diambil dari `nextCritterId`.
- **Scale_Id**: salah satu dari `'pentatonic_minor'`, `'harmonic_minor'`, atau `'phrygian'`.
- **Tempo**: kecepatan permainan dalam BPM, berupa bilangan bulat.
- **Seed**: bilangan bulat untuk generator acak berbenih, disimpan di State.
- **Format_Version**: nomor versi bentuk State di field `version`. Nilainya saat ini `FORMAT_VERSION = 1`.
- **Note_Event**: objek `{ critterId, critterType, x, y, colorIndex }` yang dibuat saat sebuah Critter berada di Colored_Cell setelah satu step.
- **Critter_Move**: hasil Movement_Rule untuk satu Critter, berisi `position`, `direction`, dan field opsional `counters`.
- **Movement_Rule**: tipe fungsi `(critter: Critter, grid: Grid) => CritterMove` yang didefinisikan Core_Model. Implementasi finalnya ditulis B di `src/core/critters/`.
- **Stub_Movement_Rule**: Movement_Rule sementara di `src/core/model/` yang berjalan lurus dan memantul di tepi grid.
- **Step_Function**: fungsi murni `(state: State) => StepResult` yang memajukan semua Critter satu cell. Export `step` adalah Step_Function dengan Movement_Rule default.
- **createStep**: fungsi `createStep(rule)` yang mengembalikan Step_Function dengan `rule` sebagai Movement_Rule-nya.
- **Step_Result**: objek `{ state, notes }` berisi State berikutnya dan daftar Note_Event.
- **cellAt**: helper `cellAt(grid, x, y)` yang mengembalikan Cell pada koordinat itu.
- **isInBounds**: helper `isInBounds(grid, x, y)` yang memeriksa apakah koordinat itu In_Bounds.
- **Cell_Updater**: helper `withCell(grid, x, y, cell)` yang mengembalikan Grid baru dengan Cell pada (x, y) diganti, tanpa mengubah Grid masukan.
- **State_Validator**: fungsi `isValidState(value)`.
- **State_Factory**: fungsi `createInitialState(options?)`.
- **Id_Allocator**: fungsi `allocateCritterId(state)`.
- **State_Generators**: arbitrary fast-check bersama di `tests/core/model/arbitraries.ts`, dipakai tes A, B, dan C. Isinya fungsi `colorIndexArb`, `scaleIdArb`, `directionArb`, `critterTypeArb`, `cellArb`, `gridArb`, `positionArb`, `critterArb`, dan `stateArb` (lihat Requirement 11). `cellArb` dan `critterArb` menerima opsi `stretchFields`.
- **GridArbOptions**: tipe opsi `gridArb`, berisi field opsional `width`, `height`, dan `stretchFields`.
- **StateArbOptions**: tipe opsi `stateArb`, berisi semua field GridArbOptions ditambah field opsional `minCritters` dan `maxCritters`.
- **Deep_Equal**: kesamaan struktur seperti `toStrictEqual` di Vitest.

## Requirements

### Requirement 1: Tipe data bersama

**User Story:** Sebagai anggota tim (A, B, C), saya ingin satu set tipe data bersama di `src/core/model/`, supaya kanvas, audio, critter, dan share link memakai bentuk data yang sama.

#### Acceptance Criteria

1. THE Core_Model SHALL mengekspor tipe `State`, `Grid`, `Cell`, `ColorIndex`, `CellSpecial`, `Position`, `Direction`, `CritterType`, `CritterId`, `CritterCounters`, `Critter`, `ScaleId`, `NoteEvent`, `CritterMove`, `MovementRule`, `StepResult`, dan `StepFunction` dari `src/core/model/index.ts`.
2. THE Core_Model SHALL mendefinisikan State dengan tepat tujuh field wajib dan tanpa field lain: `version` bertipe `number`, `grid` bertipe `Grid`, `critters` bertipe `ReadonlyArray<Critter>`, `scaleId` bertipe `ScaleId`, `tempo` bertipe `number`, `seed` bertipe `number`, dan `nextCritterId` bertipe `number`.
3. THE Core_Model SHALL mendefinisikan Cell dengan tepat satu field wajib, yaitu `colorIndex` bertipe `ColorIndex | null`, dan dua field opsional, yaitu `special` bertipe `CellSpecial` dan `portalPair` bertipe `Position`, tanpa field lain.
4. THE Core_Model SHALL mendefinisikan Critter dengan tepat empat field wajib, yaitu `id` bertipe `CritterId`, `type` bertipe `CritterType`, `position` bertipe `Position`, dan `direction` bertipe `Direction`, serta satu field opsional `counters` bertipe `CritterCounters`, tanpa field lain.
5. THE Core_Model SHALL mendeklarasikan semua field State, Grid, Cell, Position, Critter, Critter_Counters, dan Note_Event sebagai `readonly` dan semua array di dalamnya sebagai `ReadonlyArray`, sehingga `tsc` pada `npm run build` gagal untuk kode yang menugaskan nilai ke field itu atau memanggil `push`, `pop`, `splice`, atau `sort` pada array itu.
6. THE Core_Model SHALL menyimpan warna cell hanya di field `colorIndex` milik Cell, berupa Color_Index atau `null`, tanpa field di State, Grid, atau Cell yang berisi kode hex, nama warna, atau komponen RGB.
7. THE Core_Model SHALL mendefinisikan `ScaleId` sebagai union `'pentatonic_minor' | 'harmonic_minor' | 'phrygian'` dan mengekspor `SCALE_IDS` dari `src/core/model/index.ts` sebagai `ReadonlyArray<ScaleId>` yang berisi tepat tiga nilai itu tanpa duplikat, dengan urutan `'pentatonic_minor'`, `'harmonic_minor'`, lalu `'phrygian'`.
8. THE Core_Model SHALL mengekspor dari `src/core/model/index.ts` konstanta dengan nilai persis berikut: `FORMAT_VERSION = 1`, `COLOR_COUNT = 8`, `GRID_MIN_SIZE = 1`, `GRID_MAX_SIZE = 64`, `DEFAULT_GRID_SIZE = 16`, `TEMPO_MIN = 20`, `TEMPO_MAX = 300`, `DEFAULT_TEMPO = 120`, `DEFAULT_SCALE_ID = 'pentatonic_minor'` bertipe `ScaleId`, `SEED_MAX = 4294967295` (2^32 − 1), dan `MAX_CRITTERS = 64`.
9. THE Core_Model SHALL mengimpor, termasuk lewat `import type`, hanya dari file lain di dalam `src/core/model/`, tanpa impor dari package npm, modul bawaan Node, `src/core/scale.ts`, atau path lain di `src/`. Satu-satunya pengecualian adalah satu impor Movement_Rule dari `src/core/critters/` di tempat Movement_Rule default (Requirement 6 kriteria 5), yang ditambahkan setelah modul itu di-merge ke `main`.
10. FOR ALL Valid_State `s` yang tidak berisi bilangan `-0` di field mana pun, THE Core_Model SHALL menjamin `JSON.parse(JSON.stringify(s))` Deep_Equal dengan `s` (property round-trip JSON).
11. THE Core_Model SHALL mendefinisikan Grid dengan tepat tiga field wajib, yaitu `width` dan `height` bertipe `number` serta `cells` bertipe `ReadonlyArray<Cell>`, dan Position dengan tepat dua field wajib, yaitu `x` dan `y` bertipe `number`, keduanya tanpa field lain.
12. THE Core_Model SHALL mendefinisikan `CritterId` sebagai alias tipe `number`, dan Critter_Counters dengan tepat dua field opsional, yaitu `slowBeatCounter` dan `zigzagStep` bertipe `number`, tanpa field wajib dan tanpa field lain.
13. THE Core_Model SHALL mendefinisikan `ColorIndex` sebagai union `0 | 1 | 2 | 3 | 4 | 5 | 6 | 7` (sebanyak `COLOR_COUNT` nilai), `CellSpecial` sebagai union `'tombstone' | 'web' | 'candle' | 'portal'`, `Direction` sebagai union `'up' | 'down' | 'left' | 'right'`, dan `CritterType` sebagai union `'ghost' | 'pumpkin' | 'bat' | 'spider'`.

### Requirement 2: Grid dan pembacaan cell

**User Story:** Sebagai pengembang A dan B, saya ingin membaca cell lewat koordinat x dan y, supaya saya tidak perlu menghitung indeks array datar sendiri.

#### Acceptance Criteria

1. THE Core_Model SHALL menyimpan Cell untuk Position (x, y) di indeks `y * width + x` dari `grid.cells`, baris demi baris. Dengan urutan ini, indeks 0 berisi Cell (0, 0), indeks `width − 1` berisi Cell (`width − 1`, 0), indeks `width` berisi Cell (0, 1), dan indeks `width × height − 1` berisi Cell (`width − 1`, `height − 1`).
2. WHEN `cellAt(grid, x, y)` dipanggil dengan koordinat yang In_Bounds, THE cellAt SHALL mengembalikan objek yang identik menurut `===` dengan `grid.cells[y * width + x]`, bukan salinannya.
3. IF `cellAt(grid, x, y)` dipanggil dengan koordinat yang tidak In_Bounds (x atau y negatif, pecahan, `NaN`, `Infinity`, atau `-Infinity`, atau `x ≥ width`, atau `y ≥ height`), THEN THE cellAt SHALL mengembalikan `undefined` tanpa melempar error. Ini juga berlaku ketika `y * width + x` masih lebih kecil dari panjang `grid.cells` (misalnya x = `width` dan y = 0), sehingga cellAt tidak pernah mengembalikan Cell dari baris lain.
4. WHEN `isInBounds(grid, x, y)` dipanggil, THE isInBounds SHALL mengembalikan `true` tepat ketika x dan y bilangan bulat berhingga dengan `0 ≤ x < width` dan `0 ≤ y < height`, dengan `-0` dihitung sama dengan 0. Untuk nilai lain, termasuk pecahan, `NaN`, `Infinity`, dan `-Infinity`, isInBounds SHALL mengembalikan `false` tanpa melempar error.
5. FOR ALL Grid dari Valid_State dan semua bilangan x dan y, THE cellAt SHALL mengembalikan objek yang identik menurut `===` dengan `grid.cells[y * width + x]` tepat ketika `isInBounds(grid, x, y)` bernilai `true`, dan `undefined` dalam kasus lain. Nilai uji x dan y mencakup bilangan bulat dari −1 sampai `width` (untuk x) dan dari −1 sampai `height` (untuk y), yaitu tepat di dalam dan tepat di luar tepi grid, serta bilangan negatif, pecahan, `-0`, `NaN`, `Infinity`, dan `-Infinity`.
6. THE Core_Model SHALL mengekspor `cellAt(grid: Grid, x: number, y: number): Cell | undefined` dan `isInBounds(grid: Grid, x: number, y: number): boolean` dari `src/core/model/index.ts`.
7. FOR ALL Grid dari Valid_State dan setiap indeks i dari 0 sampai `width × height − 1`, THE cellAt SHALL mengembalikan objek yang identik menurut `===` dengan `grid.cells[i]` untuk x = `i mod width` dan y = `⌊i / width⌋`, sehingga setiap Cell di `grid.cells` bisa dibaca lewat tepat satu Position In_Bounds.

### Requirement 3: State awal

**User Story:** Sebagai pengembang A, B, dan C, saya ingin membuat State awal yang valid dengan satu panggilan, supaya aplikasi, contoh lukisan, dan tes punya titik mulai yang sama.

#### Acceptance Criteria

1. WHEN `createInitialState()` dipanggil tanpa argumen, dengan argumen `undefined`, atau dengan objek opsi kosong `{}`, THE State_Factory SHALL mengembalikan State dengan `grid.width` dan `grid.height` sama dengan `DEFAULT_GRID_SIZE` (16), `critters` berupa array kosong, `scaleId` sama dengan `DEFAULT_SCALE_ID` (`'pentatonic_minor'`), `tempo` sama dengan `DEFAULT_TEMPO` (120), `seed` 0, `nextCritterId` 0, dan `version` sama dengan `FORMAT_VERSION`.
2. WHEN State_Factory membuat Grid berukuran `width × height`, THE State_Factory SHALL mengisi `grid.cells` dengan tepat `width × height` Cell yang masing-masing Deep_Equal dengan `{ colorIndex: null }`, tanpa field `special` dan `portalPair`.
3. WHEN `createInitialState(options)` dipanggil dengan satu atau lebih opsi `width`, `height`, `scaleId`, `tempo`, dan `seed` yang valid, THE State_Factory SHALL memakai nilai setiap opsi yang diisi, dan nilai default dari kriteria 1 untuk setiap opsi yang tidak diisi atau bernilai `undefined`.
4. IF opsi `width` atau `height` bukan bilangan bulat dari `GRID_MIN_SIZE` sampai `GRID_MAX_SIZE`, opsi `scaleId` tidak ada di `SCALE_IDS`, opsi `tempo` bukan bilangan bulat dari `TEMPO_MIN` sampai `TEMPO_MAX`, atau opsi `seed` bukan bilangan bulat dari 0 sampai `SEED_MAX` (termasuk `NaN`, `Infinity`, pecahan, `-0`, dan nilai bertipe lain selain `undefined`), THEN THE State_Factory SHALL melempar `RangeError` yang pesannya memuat nama opsi itu, tanpa mengembalikan State.
5. FOR ALL kombinasi opsi yang valid, dengan setiap opsi `width`, `height`, `scaleId`, `tempo`, dan `seed` diisi nilai valid, tidak diisi, atau bernilai `undefined`, THE State_Factory SHALL mengembalikan State yang membuat State_Validator mengembalikan `true`.
6. FOR ALL kombinasi opsi yang valid, THE State_Factory SHALL mengembalikan State yang `grid.width`, `grid.height`, `scaleId`, `tempo`, dan `seed`-nya sama dengan nilai opsi yang diisi, dan sama dengan nilai default dari kriteria 1 untuk opsi yang tidak diisi atau bernilai `undefined`.
7. IF lebih dari satu opsi `createInitialState` tidak valid menurut kriteria 4, THEN THE State_Factory SHALL menyebut di pesan `RangeError` opsi tidak valid yang pertama menurut urutan `width`, `height`, `scaleId`, `tempo`, `seed`.

### Requirement 4: Validasi State

**User Story:** Sebagai pengembang C (share link) dan B, saya ingin satu definisi State yang valid, supaya decoder share link, generator, dan tes memakai aturan yang sama.

#### Acceptance Criteria

1. THE State_Validator SHALL menerima nilai bertipe `unknown` dan berfungsi sebagai type guard `value is State`.
2. WHEN State_Validator dipanggil dengan nilai yang tidak memenuhi satu pun kondisi penolakan di kriteria 3 sampai 18, dengan arti "bilangan bulat" menurut kriteria 21, THE State_Validator SHALL mengembalikan `true`.
3. IF salah satu dari nilai berikut bukan objek: nilai itu sendiri, `grid`, setiap elemen `grid.cells`, setiap elemen `critters`, `position` setiap Critter, atau `portalPair` setiap Cell, THEN THE State_Validator SHALL mengembalikan `false`. Yang dihitung bukan objek adalah nilai primitif, `null`, `undefined`, celah kosong di array bercelah, dan array. Kondisi penolakan yang sama berlaku kalau salah satu field wajib State, Grid, Cell, Position, atau Critter menurut Glossary tidak ada sebagai own property, atau ada tetapi bernilai `undefined`.
4. IF `version` tidak sama persis (`===`) dengan `FORMAT_VERSION`, termasuk saat nilainya berupa string `'1'`, THEN THE State_Validator SHALL mengembalikan `false`.
5. IF `grid.width` atau `grid.height` bukan bilangan bulat dari `GRID_MIN_SIZE` sampai `GRID_MAX_SIZE`, THEN THE State_Validator SHALL mengembalikan `false`.
6. IF `grid.cells` bukan array atau panjangnya tidak sama dengan `width × height`, THEN THE State_Validator SHALL mengembalikan `false`.
7. IF `colorIndex` sebuah Cell bukan `null` dan bukan bilangan bulat dari 0 sampai `COLOR_COUNT − 1`, THEN THE State_Validator SHALL mengembalikan `false`.
8. IF sebuah Cell punya field `special` yang nilainya bukan salah satu string Cell_Special yang sama persis huruf per huruf (sehingga `null` dan `'Portal'` ditolak), THEN THE State_Validator SHALL mengembalikan `false`.
9. IF sebuah Cell punya field `portalPair` sementara Cell itu tidak punya `special` atau `special`-nya bukan `'portal'`, atau `portalPair` itu bukan Position yang In_Bounds untuk Grid State yang sama, THEN THE State_Validator SHALL mengembalikan `false`.
10. IF `critters` bukan array atau berisi lebih dari `MAX_CRITTERS` Critter (64 Critter diterima, 65 Critter ditolak), THEN THE State_Validator SHALL mengembalikan `false`.
11. IF sebuah Critter punya `type` di luar Critter_Type, `direction` di luar Direction, atau `position` yang tidak In_Bounds, THEN THE State_Validator SHALL mengembalikan `false`.
12. IF dua Critter punya `id` yang sama, atau `id` sebuah Critter bukan bilangan bulat dari 0 sampai `nextCritterId − 1`, THEN THE State_Validator SHALL mengembalikan `false`.
13. IF sebuah Critter punya field `counters` yang bukan objek (termasuk `null` dan array), atau `slowBeatCounter` atau `zigzagStep` di dalamnya bukan bilangan bulat dari 0 sampai `Number.MAX_SAFE_INTEGER`, THEN THE State_Validator SHALL mengembalikan `false`.
14. IF `scaleId` tidak ada di `SCALE_IDS`, THEN THE State_Validator SHALL mengembalikan `false`.
15. IF `tempo` bukan bilangan bulat dari `TEMPO_MIN` sampai `TEMPO_MAX`, THEN THE State_Validator SHALL mengembalikan `false`.
16. IF `seed` bukan bilangan bulat dari 0 sampai `SEED_MAX`, THEN THE State_Validator SHALL mengembalikan `false`.
17. IF `nextCritterId` bukan bilangan bulat dari 0 sampai `Number.MAX_SAFE_INTEGER`, THEN THE State_Validator SHALL mengembalikan `false`.
18. IF sebuah objek State, Grid, Cell, Position (termasuk `portalPair`), Critter, atau Critter_Counters di dalam nilai punya own property yang namanya tidak ada di daftar field tipe itu di Glossary, atau punya field opsional (`special`, `portalPair`, `counters`, `slowBeatCounter`, atau `zigzagStep`) yang bernilai `undefined`, THEN THE State_Validator SHALL mengembalikan `false`.
19. THE State_Validator SHALL mengembalikan `true` untuk nilai yang lolos kriteria 3 sampai 18, juga kalau nilai itu berisi salah satu kasus batas berikut: dua Critter atau lebih pada Position yang sama, daftar `critters` yang kosong, `id` Critter yang tidak berurutan atau tidak urut naik, Cell `'portal'` tanpa `portalPair`, atau `counters` berupa objek kosong.
20. WHEN State_Validator dipanggil dengan nilai apa pun yang tersusun dari objek biasa (hanya data property, tanpa getter, setter, atau Proxy), array (termasuk array bercelah), dan nilai primitif (termasuk `undefined`, `bigint`, dan `symbol`), termasuk struktur dengan referensi melingkar, THE State_Validator SHALL mengembalikan nilai boolean `true` atau `false` tanpa melempar error.
21. THE State_Validator SHALL menghitung sebuah nilai sebagai bilangan bulat, di kriteria 5, 7, 12, 13, 15, 16, dan 17 serta untuk x dan y pada pengecekan In_Bounds di kriteria 9 dan 11, hanya kalau nilai itu bertipe primitif `number`, berhingga, tanpa bagian pecahan, dan bukan `-0`. Dengan aturan ini, string angka seperti `'16'`, objek `Number`, `bigint`, `NaN`, `Infinity`, dan `-0` ditolak.

### Requirement 5: Id critter dari penghitung

**User Story:** Sebagai pengembang B, saya ingin id critter dibuat dari penghitung di State, supaya id selalu unik dan sama setiap kali State yang sama dibuka ulang.

#### Acceptance Criteria

1. WHEN `allocateCritterId(state)` dipanggil dengan Valid_State yang `nextCritterId`-nya kurang dari `Number.MAX_SAFE_INTEGER`, berapa pun jumlah Critter-nya (termasuk 0 dan `MAX_CRITTERS`), THE Id_Allocator SHALL mengembalikan objek dengan tepat dua field, `id` dan `state`. Nilai `id` sama dengan `nextCritterId` State masukan. Nilai `state` berupa objek State baru (bukan referensi State masukan) yang `nextCritterId`-nya sama dengan `nextCritterId` State masukan ditambah 1.
2. WHEN `allocateCritterId(state)` dipanggil dengan Valid_State yang `nextCritterId`-nya kurang dari `Number.MAX_SAFE_INTEGER`, THE Id_Allocator SHALL mengembalikan `state` yang field `version`, `grid`, `critters`, `scaleId`, `tempo`, dan `seed`-nya Deep_Equal dengan field yang sama di State masukan.
3. IF `nextCritterId` State masukan bukan bilangan bulat dari 0 sampai `Number.MAX_SAFE_INTEGER − 1` (misalnya negatif, pecahan, `NaN`, atau sama dengan atau lebih besar dari `Number.MAX_SAFE_INTEGER`), THEN THE Id_Allocator SHALL melempar `RangeError` yang pesannya menyebut `nextCritterId`, tanpa mengembalikan `id` maupun `state`.
4. FOR ALL Valid_State dengan `nextCritterId` kurang dari `Number.MAX_SAFE_INTEGER`, THE Id_Allocator SHALL mengembalikan `id` yang berbeda dari `id` semua Critter di State masukan.
5. FOR ALL n dari 1 sampai 100 dan Valid_State dengan `nextCritterId` paling besar `Number.MAX_SAFE_INTEGER − n`, dengan n panggilan berantai yang masing-masing memakai `state` hasil panggilan sebelumnya, THE Id_Allocator SHALL mengembalikan id ke-k yang sama dengan `nextCritterId` awal ditambah (k − 1) untuk setiap k dari 1 sampai n.
6. FOR ALL Valid_State dengan kurang dari `MAX_CRITTERS` Critter dan `nextCritterId` kurang dari `Number.MAX_SAFE_INTEGER`, THE Id_Allocator SHALL menghasilkan `state` yang tetap Valid_State setelah satu Critter ditambahkan ke akhir daftar `critters`-nya. Critter itu memakai `id` hasil alokasi, Critter_Type apa pun, Direction apa pun, dan Position In_Bounds apa pun tanpa koordinat `-0`. Critter itu boleh punya field `counters` yang memenuhi Requirement 4 kriteria 13, boleh juga tidak.
7. FOR ALL Valid_State dengan `nextCritterId` kurang dari `Number.MAX_SAFE_INTEGER`, THE Id_Allocator SHALL mengembalikan `state` yang membuat State_Validator mengembalikan `true`.
8. FOR ALL Valid_State dengan `nextCritterId` kurang dari `Number.MAX_SAFE_INTEGER`, THE Id_Allocator SHALL mengembalikan hasil yang Deep_Equal setiap kali dipanggil dengan State yang Deep_Equal.
9. FOR ALL Valid_State, THE Id_Allocator SHALL membiarkan State masukan Deep_Equal dengan salinan yang diambil sebelum panggilan, baik panggilan itu berhasil maupun melempar `RangeError`.

### Requirement 6: Antarmuka aturan gerak

**User Story:** Sebagai pengembang B, saya ingin bentuk fungsi gerak yang jelas di core-model, supaya aturan gerak saya di `src/core/critters/` bisa dipanggil `step` dan dites lewat `step` sebelum disambungkan oleh C.

#### Acceptance Criteria

1. THE Core_Model SHALL mendefinisikan `MovementRule` sebagai tipe fungsi `(critter: Critter, grid: Grid) => CritterMove`.
2. THE Core_Model SHALL mendefinisikan CritterMove dengan tepat dua field wajib, yaitu `position` bertipe Position dan `direction` bertipe Direction, serta satu field opsional `counters` bertipe Critter_Counters, dengan ketiga field itu dideklarasikan `readonly`.
3. THE Core_Model SHALL mengekspor dari `src/core/model/index.ts` fungsi `createStep(rule: MovementRule): StepFunction` yang mengembalikan Step_Function tanpa memanggil `rule`.
4. THE Core_Model SHALL mengekspor `step` yang, untuk setiap Valid_State `s`, mengembalikan Step_Result yang Deep_Equal dengan hasil `createStep(moveCritter)(s)`, dengan `moveCritter` adalah Movement_Rule milik B dari `src/core/critters/move.ts`. Sebelum aturan B disambungkan (PR #20), Movement_Rule default-nya Stub_Movement_Rule.
5. THE Core_Model SHALL menentukan Movement_Rule default untuk export `step` di tepat satu file di `src/core/model/`, dan file itu menjadi satu-satunya file di `src/core/model/` yang mengimpor dari `src/core/critters/`. Dengan begitu, penggantian Stub_Movement_Rule dengan aturan B hanya mengubah file itu, tanpa mengubah file di `src/core/critters/`, tanpa mengubah tipe `MovementRule`, `CritterMove`, dan `StepFunction`, dan tanpa mengubah signature `step` dan `createStep`.
6. WHEN Step_Function hasil `createStep(rule)` dipanggil, THE Step_Function SHALL memakai `rule` sebagai satu-satunya Movement_Rule dan menyusun Step_Result dari nilai kembalian `rule` sesuai Requirement 8 dan Requirement 9.
7. IF `rule` melempar error saat dipanggil oleh Step_Function, THEN THE Step_Function SHALL melempar ulang error yang sama ke pemanggil tanpa mengembalikan Step_Result, dan State masukan tetap Deep_Equal dengan salinan yang diambil sebelum panggilan.
8. WHEN Movement_Rule default disambungkan ke modul di `src/core/critters/` yang mengimpor fungsi atau konstanta dari `src/core/model/index.ts`, THE Core_Model SHALL tetap bisa diimpor di Node tanpa error, dengan `step` dan `createStep` sudah berupa fungsi begitu impor selesai, apa pun modul yang diimpor lebih dulu (`src/core/model/index.ts` atau modul aturan gerak itu).

### Requirement 7: Aturan gerak sementara (stub)

**User Story:** Sebagai anggota tim, saya ingin aturan gerak sementara yang sudah berjalan, supaya alur end-to-end paling sederhana (lukis satu cell, satu critter berjalan, nada berbunyi) bisa dicoba sebelum aturan gerak B di-merge.

#### Acceptance Criteria

1. WHEN Stub_Movement_Rule dipanggil dengan Critter pada Position (x, y) dan Position satu cell ke arah Direction Critter itu In_Bounds, THE Stub_Movement_Rule SHALL mengembalikan Position itu dan Direction Critter tanpa perubahan. Position satu cell ke arah Direction adalah (x, y − 1) untuk `up`, (x, y + 1) untuk `down`, (x − 1, y) untuk `left`, dan (x + 1, y) untuk `right`.
2. WHEN Stub_Movement_Rule dipanggil, Position satu cell ke arah Direction Critter berada di luar grid, dan Position satu cell ke arah Opposite_Direction-nya In_Bounds, THE Stub_Movement_Rule SHALL mengembalikan Opposite_Direction dan Position satu cell ke arah Opposite_Direction itu dalam panggilan yang sama, sehingga Critter berbalik dan mundur satu cell dalam satu beat. Contoh: pada Grid selebar 16, Critter di (15, y) yang menghadap `right` mendapat Position (14, y) dan Direction `left`.
3. WHEN Stub_Movement_Rule dipanggil, dan Position satu cell ke arah Direction Critter serta Position satu cell ke arah Opposite_Direction-nya sama-sama berada di luar grid, THE Stub_Movement_Rule SHALL mengembalikan Position yang Deep_Equal dengan Position Critter saat ini, dan Opposite_Direction. Untuk Critter yang In_Bounds, kasus ini hanya terjadi kalau `width` Grid 1 dan Direction-nya `left` atau `right`, atau kalau `height` Grid 1 dan Direction-nya `up` atau `down`.
4. WHEN Critter masukan punya field `counters`, THE Stub_Movement_Rule SHALL mengembalikan Critter_Move dengan tepat tiga field, yaitu `position`, `direction`, dan `counters`, dengan `counters` yang Deep_Equal dengan milik Critter itu.
5. WHEN Critter masukan tidak punya field `counters`, THE Stub_Movement_Rule SHALL mengembalikan Critter_Move dengan tepat dua field, yaitu `position` dan `direction`.
6. FOR ALL dua pasang (Critter, Grid) yang `position`, `direction`, `width`, dan `height`-nya sama, THE Stub_Movement_Rule SHALL mengembalikan `position` dan `direction` yang Deep_Equal untuk kedua pasang, berapa pun nilai `id`, `type`, dan `counters` Critter, dan apa pun isi `cells` Grid, termasuk `colorIndex`, Cell_Special, dan `portalPair`.
7. FOR ALL Valid_State dan setiap Critter di dalamnya, THE Stub_Movement_Rule SHALL mengembalikan Position In_Bounds yang hanya berubah pada sumbu Direction Critter (x untuk `left` dan `right`, y untuk `up` dan `down`) dengan selisih tepat 1. Pada kasus kriteria 3, Position-nya tidak berubah.
8. IF Position Critter masukan tidak In_Bounds, termasuk koordinat negatif, pecahan, `NaN`, atau `Infinity`, THEN THE Stub_Movement_Rule SHALL mengembalikan Critter_Move menurut kriteria 1 sampai 5 tanpa melempar error.
9. WHEN Stub_Movement_Rule dipanggil, THE Stub_Movement_Rule SHALL membiarkan Critter dan Grid masukan Deep_Equal dengan salinan yang diambil sebelum panggilan.

### Requirement 8: Fungsi step dan State berikutnya

**User Story:** Sebagai pengembang A (scheduler), saya ingin satu fungsi `step(state)` yang memajukan semua critter satu cell per beat, supaya audio dan render mengikuti satu jam yang sama.

#### Acceptance Criteria

1. THE Core_Model SHALL mengekspor `step` bertipe `StepFunction`, yaitu `(state: State) => StepResult`, dengan `StepResult` berisi tepat dua field: `state` bertipe State dan `notes` bertipe `ReadonlyArray<NoteEvent>`.
2. WHEN Step_Function dipanggil, THE Step_Function SHALL memanggil Movement_Rule tepat satu kali untuk setiap Critter di `state.critters` sesuai urutan daftar, dengan argumen `critter` yang Deep_Equal dengan Critter pada indeks yang sama di State masukan.
3. WHEN Step_Function memanggil Movement_Rule, THE Step_Function SHALL memberikan argumen `grid` yang Deep_Equal dengan `grid` State masukan pada setiap panggilan, termasuk panggilan untuk Critter kedua dan seterusnya.
4. WHEN Step_Function dipanggil, THE Step_Function SHALL mengembalikan State berikutnya yang daftar critter-nya sama panjang dengan daftar critter State masukan, dan Critter pada indeks i di State berikutnya punya `id` yang sama dengan Critter pada indeks i di State masukan.
5. WHEN Step_Function menyusun Critter berikutnya pada indeks i, THE Step_Function SHALL mengisi `id` dan `type` dari Critter masukan pada indeks i, mengisi `position`, `direction`, dan `counters` dengan nilai yang Deep_Equal dengan Critter_Move dari panggilan Movement_Rule ke-i, dan tidak menambahkan field lain.
6. WHEN Step_Function menyusun Critter berikutnya dari Critter_Move yang tidak punya field `counters` atau yang field `counters`-nya bernilai `undefined`, THE Step_Function SHALL menyusun Critter berikutnya tanpa field `counters`.
7. WHEN Step_Function dipanggil, THE Step_Function SHALL mengisi `version`, `grid`, `scaleId`, `tempo`, `seed`, dan `nextCritterId` State berikutnya dengan nilai yang Deep_Equal dengan field yang sama di State masukan.
8. WHEN Step_Function dipanggil dengan State yang daftar critter-nya kosong, THE Step_Function SHALL mengembalikan State berikutnya yang Deep_Equal dengan State masukan dan `notes` berupa array kosong, tanpa memanggil Movement_Rule.
9. FOR ALL Valid_State, THE Step_Function dengan Stub_Movement_Rule SHALL mengembalikan State berikutnya yang membuat State_Validator mengembalikan `true`.
10. IF Movement_Rule mengembalikan Critter_Move dengan Position yang tidak In_Bounds, THEN THE Step_Function SHALL tetap menyusun Critter berikutnya dari Critter_Move itu sesuai kriteria 5 dan 6, lalu melanjutkan ke Critter berikutnya tanpa melempar error.
11. IF Movement_Rule melempar error, THEN THE Step_Function SHALL meneruskan error yang sama ke pemanggil tanpa mengembalikan Step_Result, dan State masukan tetap Deep_Equal dengan salinan yang diambil sebelum panggilan.
12. FOR ALL Valid_State dan Movement_Rule yang untuk setiap Critter mengembalikan Position In_Bounds tanpa koordinat `-0`, sebuah Direction, dan `counters` yang tidak ada atau memenuhi Requirement 4 kriteria 13 dan 18, THE Step_Function dari `createStep(rule)` SHALL mengembalikan State berikutnya yang membuat State_Validator mengembalikan `true`.

### Requirement 9: Note event

**User Story:** Sebagai pengembang A (audio), saya ingin event nada yang membawa data critter dan warna cell, supaya scheduler bisa memilih instrumen dan pitch tanpa membaca grid lagi.

#### Acceptance Criteria

1. THE Core_Model SHALL mendefinisikan tipe `NoteEvent` dengan tepat lima field: `critterId` bertipe `CritterId`, `critterType` bertipe `CritterType`, `x` dan `y` bertipe `number`, serta `colorIndex` bertipe `ColorIndex` yang tidak menerima `null`.
2. WHEN Position sebuah Critter di State berikutnya In_Bounds dan Cell pada Position itu di Grid State masukan adalah Colored_Cell (termasuk `colorIndex` 0), THE Step_Function SHALL menambahkan tepat satu Note_Event untuk Critter itu. Note_Event itu berupa objek dengan tepat lima property dari kriteria 1. `critterId` dan `critterType` sama dengan `id` dan `type` Critter itu, `x` dan `y` sama dengan Position itu, dan `colorIndex` sama dengan `colorIndex` Cell itu. Nilai field `special` dan `portalPair` Cell itu tidak memengaruhi isinya.
3. WHEN Position sebuah Critter di State berikutnya berada pada Empty_Cell, termasuk Empty_Cell yang punya field `special` dan termasuk ketika Position awal Critter itu Colored_Cell, THE Step_Function SHALL melewati Critter itu tanpa menambahkan Note_Event.
4. WHEN dua Critter atau lebih berakhir pada Colored_Cell yang sama, THE Step_Function SHALL menambahkan satu Note_Event untuk setiap Critter itu, tanpa menggabungkan atau membuang event walaupun `type` Critter-Critter itu sama.
5. WHEN Critter_Move berisi Position yang sama dengan Position awal Critter dan Cell di Position itu Colored_Cell, termasuk Critter yang berbalik di tempat menurut Requirement 7 kriteria 3, THE Step_Function SHALL tetap menambahkan Note_Event untuk Critter itu.
6. THE Step_Function SHALL mengurutkan `notes` sesuai indeks Critter di `state.critters`: untuk Critter di indeks i dan j dengan i < j yang sama-sama menghasilkan Note_Event, Note_Event Critter i berada sebelum Note_Event Critter j.
7. IF Movement_Rule mengembalikan Position yang tidak In_Bounds (termasuk koordinat negatif, pecahan, `NaN`, atau `Infinity`), THEN THE Step_Function SHALL tidak menambahkan Note_Event untuk Critter itu, tetap menyusun Critter berikutnya sesuai Requirement 8, dan melanjutkan ke Critter berikutnya tanpa melempar error.
8. FOR ALL Valid_State, baik dengan Stub_Movement_Rule maupun dengan Movement_Rule uji yang mengembalikan Position sembarang (termasuk yang tidak In_Bounds), THE Step_Function SHALL menghasilkan `notes` yang panjangnya sama dengan jumlah Critter di State berikutnya yang Position-nya In_Bounds dan berada pada Colored_Cell. Note_Event ke-k cocok dengan `id`, `type`, Position, dan `colorIndex` Cell dari Critter ke-k di antara Critter-Critter itu, diurutkan sesuai `state.critters`.
9. WHEN tidak ada Critter di State berikutnya yang Position-nya In_Bounds dan berada pada Colored_Cell, THE Step_Function SHALL mengembalikan `notes` berupa array kosong.

### Requirement 10: Kemurnian dan determinisme

**User Story:** Sebagai anggota tim, saya ingin logika inti yang murni dan deterministik, supaya share link membuka karya yang sama persis dan property test bisa ditulis.

#### Acceptance Criteria

1. FOR ALL Valid_State `s`, THE Step_Function hasil `createStep(Stub_Movement_Rule)` SHALL mengembalikan Step_Result yang Deep_Equal pada dua panggilan berturut-turut dengan `s` dan pada panggilan dengan salinan `JSON.parse(JSON.stringify(s))` (determinisme `step` dengan Movement_Rule final B diuji oleh B).
2. FOR ALL Valid_State `s`, WHEN Step_Function hasil `createStep(Stub_Movement_Rule)` dipanggil dengan `s` yang semua objek dan array di dalamnya dibekukan secara rekursif dengan `Object.freeze`, THE Step_Function SHALL mengembalikan Step_Result tanpa melempar error, dan Step_Result itu Deep_Equal dengan hasil untuk salinan `s` yang tidak dibekukan.
3. FOR ALL argumen yang sesuai tipe parameternya, ditambah nilai sembarang yang tersusun dari objek biasa, array, dan nilai primitif untuk State_Validator, WHEN cellAt, isInBounds, State_Factory, State_Validator, Id_Allocator, Step_Function, atau Stub_Movement_Rule dipanggil, THE Core_Model SHALL membiarkan setiap argumen Deep_Equal dengan salinan dalam yang diambil sebelum panggilan, termasuk pada panggilan yang melempar `RangeError`.
4. THE Core_Model SHALL tidak mengimpor modul `three` dan tidak merujuk DOM API (`window`, `document`, `navigator`) maupun Web Audio API (`AudioContext`, `OfflineAudioContext`), sesuai pemeriksaan `npm run lint` untuk `src/core/model/`.
5. THE Core_Model SHALL menghitung setiap hasil hanya dari argumen fungsi dan konstanta tingkat modul Core_Model, tanpa merujuk `Math.random`, `crypto`, `Date`, `performance`, `setTimeout`, `setInterval`, atau `requestAnimationFrame`, sesuai pemeriksaan `npm run lint` untuk `src/core/model/`.
6. THE Core_Model SHALL mendeklarasikan setiap variabel tingkat modul dengan `const`, dan setiap konstanta tingkat modul berupa array atau objek (termasuk `SCALE_IDS`) dengan tipe `readonly`, sehingga tidak ada state yang tersimpan di luar argumen dan nilai kembalian fungsi.
7. THE Core_Model_Tests SHALL menjalankan semua tes Core_Model di environment `node` Vitest, pada versi Node yang memenuhi field `engines` di `package.json`.
8. FOR ALL Valid_State `s` dan jumlah beat n dari 1 sampai 50, THE Step_Function hasil `createStep(Stub_Movement_Rule)` SHALL menghasilkan urutan n daftar `notes` dan State akhir yang Deep_Equal setiap kali n step dijalankan berantai dari `s`, dengan State hasil satu step menjadi masukan step berikutnya.
9. FOR ALL pasangan Valid_State `a` dan `b`, THE Step_Function hasil `createStep(Stub_Movement_Rule)` SHALL mengembalikan Step_Result untuk `a` yang Deep_Equal, baik dipanggil sebelum maupun sesudah Step_Function dipanggil dengan `b`.

### Requirement 11: Generator fast-check bersama

**User Story:** Sebagai pengembang A, B, dan C, saya ingin generator fast-check bersama untuk State yang valid, supaya property test semua bagian memakai data uji yang sama.

#### Acceptance Criteria

1. THE State_Generators SHALL diekspor dari `tests/core/model/arbitraries.ts` sebagai fungsi yang masing-masing mengembalikan `fc.Arbitrary<T>`, dengan `T` tipe Core_Model yang sesuai (misalnya `fc.Arbitrary<State>` untuk `stateArb`).
2. THE State_Generators SHALL menyediakan `colorIndexArb()` untuk Color_Index, `scaleIdArb()` untuk Scale_Id, `directionArb()` untuk Direction, `critterTypeArb()` untuk Critter_Type, `cellArb(width, height, options?)` untuk Cell yang `portalPair`-nya In_Bounds pada ukuran itu, `gridArb(options?)` untuk Grid, `positionArb(grid)` untuk Position In_Bounds pada `grid`, `critterArb(grid, options?)` untuk Critter In_Bounds pada `grid`, dan `stateArb(options?)` untuk State. THE State_Generators SHALL juga mengekspor tipe opsinya, yaitu `GridArbOptions` (`width`, `height`, `stretchFields`) dan `StateArbOptions` (`GridArbOptions` ditambah `minCritters` dan `maxCritters`).
3. FOR ALL nilai dari `stateArb` dengan opsi valid apa pun, termasuk nilai hasil shrinking, THE State_Validator SHALL mengembalikan `true`.
4. WHERE pemanggil mengisi opsi `width`, `height`, atau keduanya di `gridArb` atau `stateArb`, THE State_Generators SHALL menghasilkan Grid yang dimensinya tepat sama dengan nilai opsi itu.
5. WHERE pemanggil mengisi opsi `minCritters`, `maxCritters`, atau keduanya di `stateArb`, THE State_Generators SHALL menghasilkan State dengan jumlah Critter dari `minCritters` sampai `maxCritters` (inklusif), termasuk 0 kalau `minCritters` bernilai 0.
6. WHERE pemanggil mengisi opsi `stretchFields` dengan `false` di `cellArb`, `gridArb`, `critterArb`, atau `stateArb`, THE State_Generators SHALL menghasilkan nilai yang setiap Cell-nya tanpa field `special` dan `portalPair`, dan setiap Critter-nya tanpa field `counters`.
7. WHERE pemanggil tidak mengisi opsi `width` atau `height` di `gridArb` atau `stateArb`, THE State_Generators SHALL memilih nilai dimensi itu dari `GRID_MIN_SIZE` sampai `DEFAULT_GRID_SIZE`, terpisah untuk `width` dan `height`.
8. WHERE pemanggil tidak mengisi opsi `stretchFields`, `minCritters`, atau `maxCritters`, THE State_Generators SHALL memakai `true` untuk `stretchFields`, 0 untuk `minCritters`, dan 8 untuk `maxCritters`.
9. WHEN 1000 nilai diambil dari `stateArb()` dengan opsi default dan seed tetap yang ditulis di tes, THE State_Generators SHALL menghasilkan paling sedikit satu dari setiap kasus berikut: Grid dengan `width` 1 atau `height` 1, Grid yang `width` dan `height`-nya berbeda, State tanpa Critter, Critter yang Position satu cell ke arah Direction-nya berada di luar grid, sepasang Critter pada Position yang sama, Cell untuk setiap Color_Index, Empty_Cell, setiap Scale_Id, setiap Critter_Type, setiap Direction, Cell dengan field `special`, Cell dengan field `portalPair`, dan Critter dengan field `counters`.
10. THE State_Generators SHALL mengimpor hanya dari `fast-check` dan `src/core/model/`, dan mengambil semua nilai acak hanya dari fast-check, tanpa `Math.random`, `Date`, atau `performance.now`.
11. FOR ALL Grid `g` dari `gridArb` dan Critter `c` dari `critterArb(g)`, THE State_Validator SHALL mengembalikan `true` untuk State hasil `createInitialState()` yang `grid`-nya diganti `g`, `critters`-nya diganti `[c]`, dan `nextCritterId`-nya diganti `c.id + 1`.
12. IF pemanggil mengisi `width` atau `height` (sebagai opsi atau argumen `cellArb`) yang bukan bilangan bulat dari `GRID_MIN_SIZE` sampai `GRID_MAX_SIZE`, `minCritters` atau `maxCritters` yang bukan bilangan bulat dari 0 sampai `MAX_CRITTERS`, atau `minCritters` yang lebih besar dari `maxCritters` setelah nilai default diterapkan, THEN THE State_Generators SHALL melempar `RangeError` yang menyebut nama opsi itu saat fungsi arbitrary dipanggil, sebelum ada nilai yang diambil.
13. WHEN arbitrary yang sama dengan opsi yang sama di-sample dua kali dengan seed dan jumlah nilai yang sama, THE State_Generators SHALL menghasilkan dua daftar nilai yang Deep_Equal.

### Requirement 12: Batas kepemilikan dan pengecekan

**User Story:** Sebagai `nabotz` (bagian C), saya ingin pekerjaan spec ini hanya menyentuh path milik C dan lolos semua pengecekan, supaya pekerjaan A dan B tidak terganggu.

#### Acceptance Criteria

1. THE Core_Model SHALL menempatkan semua file sumbernya di `src/core/model/`, termasuk Stub_Movement_Rule dan satu tempat penentuan Movement_Rule default untuk export `step` (Requirement 6 kriteria 5).
2. THE Core_Model_Tests SHALL menempatkan semua file tes dan State_Generators di `tests/core/model/`, dengan setiap file tes bernama `<nama>.test.ts` atau `<nama>.prop.test.ts` untuk file `src/core/model/<nama>.ts` yang ada. Selain nama-nama itu, folder ini juga boleh berisi State_Generators di `tests/core/model/arbitraries.ts` beserta tesnya sendiri, yaitu `tests/core/model/arbitraries.test.ts` dan `tests/core/model/arbitraries.prop.test.ts`.
3. THE Core_Model_Tests SHALL menyediakan tes unit di `tests/core/model/<nama>.test.ts` untuk setiap file `src/core/model/<nama>.ts` yang mengekspor paling sedikit satu fungsi.
4. WHEN file tes unit core-model pertama ditambahkan ke `tests/core/model/`, THE Core_Model_Tests SHALL menghapus smoke test `tests/core/model/toolchain.test.ts` dalam commit yang sama.
5. THE Core_Model_Tests SHALL mengimpor package luar hanya `vitest` dan `fast-check`, yang sudah ada di `devDependencies` `package.json`, ditambah modul bawaan Node berawalan `node:`.
6. WHEN semua task di daftar task spec core-model ditandai selesai, THE TombsPad_Repository SHALL menyelesaikan `npm test`, `npm run lint`, dan `npm run build` dengan exit code 0 pada checkout bersih branch `feature/core-model` setelah `npm ci`, dengan laporan `npm test` mencantumkan setiap file tes di `tests/core/model/` dan tidak ada tes di file itu yang berstatus skipped atau todo.
7. THE Core_Model_Tests SHALL menempatkan property test untuk setiap kriteria FOR ALL di Requirement 1 sampai 11 di `tests/core/model/<nama>.prop.test.ts`, dengan `<nama>` adalah file `src/core/model/<nama>.ts` yang berisi fungsi atau tipe yang diuji property itu. Property kriteria FOR ALL di Requirement 11 yang menguji State_Generators sendiri ditempatkan di `tests/core/model/arbitraries.prop.test.ts`.
8. WHEN pull request branch `feature/core-model` ke `main` siap di-merge, THE TombsPad_Repository SHALL berisi perubahan branch itu (file yang dibuat, diubah, dipindah, atau dihapus) hanya di `src/core/model/`, `tests/core/model/`, `.kiro/specs/core-model/`, dan `docs/kiro-log/nabotz.md`, sehingga file shared (`src/main.ts`, `index.html`, `package.json`, `package-lock.json`) serta semua path milik `sendori` dan `zenquessence` menurut peta kepemilikan tidak berubah.
9. IF sebuah task core-model membutuhkan perubahan pada file di luar path yang diizinkan di kriteria 8, THEN THE TombsPad_Repository SHALL memuat perubahan yang dibutuhkan itu, beserta nama file dan pemiliknya (`sendori`, `zenquessence`, atau `shared` untuk file shared), di bagian "Needs from other parts" pada design core-model.

### Requirement 13: Mengganti satu cell (`withCell`)

**User Story:** Sebagai pengembang A (`sendori`), saya ingin helper murni untuk mengganti satu Cell di sebuah Grid, supaya `src/render/scene/Canvas.ts` bisa melukis dan meng-undo tanpa menulis sendiri logika pembaruan immutable.

#### Acceptance Criteria

1. THE Core_Model SHALL mengekspor `withCell(grid: Grid, x: number, y: number, cell: Cell): Grid` dari `src/core/model/index.ts`, sehingga daftar ekspor runtime publik (Requirement 1 kriteria 1, 7, dan 8) bertambah tepat satu nama, yaitu `withCell`, tanpa mengubah ekspor lain.
2. WHEN `withCell(grid, x, y, cell)` dipanggil dengan koordinat (x, y) yang In_Bounds dan `cell` yang valid, THE Cell_Updater SHALL mengembalikan objek Grid baru yang `width` dan `height`-nya sama dengan `grid` dan yang `cells`-nya array baru, bukan `grid.cells`.
3. WHEN Cell_Updater mengembalikan Grid, THE Cell_Updater SHALL menempatkan pada indeks `y * width + x` sebuah Cell baru yang Deep_Equal dengan `cell`, tidak identik menurut `===` dengan `cell`, tidak berbagi objek `portalPair` dengan `cell`, dan tanpa field opsional (`special`, `portalPair`) yang tidak ada pada `cell`.
4. WHEN Cell_Updater mengembalikan Grid, THE Cell_Updater SHALL membuat setiap elemen `cells` selain pada indeks `y * width + x` identik menurut `===` dengan elemen pada indeks yang sama di `grid.cells`.
5. WHEN `withCell` dipanggil, THE Cell_Updater SHALL membiarkan `grid` dan `cell` masukan Deep_Equal dengan salinan yang diambil sebelum panggilan, termasuk pada panggilan yang melempar `RangeError`.
6. IF koordinat (x, y) tidak In_Bounds menurut aturan yang sama dengan `isInBounds` (dengan `-0` dihitung sama dengan 0), THEN THE Cell_Updater SHALL melempar `RangeError` yang pesannya menyebut koordinat itu, tanpa mengembalikan Grid.
7. IF `cell` bukan Cell yang valid untuk `grid` menurut aturan yang sama dengan yang dipakai State_Validator untuk Cell (Requirement 4 kriteria 3, 7, 8, 9, 18, dan 21: `colorIndex`, `special`, `portalPair` yang In_Bounds untuk Grid ini, tanpa kunci asing, dan tanpa field opsional bernilai `undefined`), THEN THE Cell_Updater SHALL melempar `RangeError` tanpa mengembalikan Grid, sehingga Valid_State tetap valid.
8. FOR ALL Valid_State `s`, koordinat (x, y) In_Bounds untuk `s.grid`, dan Cell `c` yang valid untuk `s.grid`, THE Cell_Updater SHALL menghasilkan Grid `g = withCell(s.grid, x, y, c)` yang membuat `isValidState({ ...s, grid: g })` bernilai `true`, dengan `cellAt(g, x, y)` Deep_Equal dengan `c` dan `cellAt(g, x2, y2)` Deep_Equal dengan `cellAt(s.grid, x2, y2)` untuk setiap Position lain (x2, y2) yang In_Bounds.
9. FOR ALL Valid_State `s`, koordinat (x, y) In_Bounds untuk `s.grid`, dan Cell `c` yang valid untuk `s.grid`, dengan `old` sama dengan `cellAt(s.grid, x, y)`, THE Cell_Updater SHALL menghasilkan `withCell(withCell(s.grid, x, y, c), x, y, old)` yang Deep_Equal dengan `s.grid` (round-trip undo).
10. THE Cell_Updater SHALL menghitung hasilnya hanya dari argumen dan konstanta tingkat modul Core_Model, secara murni dan deterministik, mengikuti aturan Requirement 10.
