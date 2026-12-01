# Requirements Document

## Introduction

Spec ini mendefinisikan share link TombsPad di `src/core/share/`: dua fungsi murni yang mengubah satu State lengkap menjadi string aman-URL (`encodeState`) dan sebaliknya (`decodeState`), ditambah bentuk hasil decode dan batas keamanannya. Pemilik spec ini adalah `nabotz` (bagian C). Pengerjaannya di branch `feature/sharing`, yang bercabang dari `feature/core-model`. Modul ini memakai tipe `State`, validator `isValidState`, dan konstanta `FORMAT_VERSION` dari Core_Model (spec `core-model`, `src/core/model/`) tanpa mengubahnya.

Tujuan utama: sebuah kreasi bisa dibagikan sebagai link yang membuka kembali painting dan critter yang sama persis, tanpa server (steering `tech.md`). Encode mengubah seluruh kreasi (grid, critter, skala, tempo, dan nomor versi format) menjadi string yang dikompres lalu di-base64url, disimpan di URL hash. Decode menolak atau mengabaikan input rusak dari URL tanpa crash, karena input berasal dari URL yang bisa dibuat siapa saja.

**Cakupan:**

- API publik di `src/core/share/index.ts`: `encodeState(state)`, `decodeState(input)`, tipe `DecodeResult` dan `DecodeError`, serta konstanta batas.
- Penanda versi format yang terbaca sebelum dekompresi, sehingga versi tak dikenal ditolak dengan bersih.
- Alfabet base64url (`A–Z a–z 0–9 - _`) tanpa padding, sehingga string aman dipakai di URL tanpa percent-encoding.
- Batas keamanan di trust boundary: batas panjang input sebelum decoding, batas ukuran data hasil decode, dan keharusan lolos `isValidState` setelah decode.
- Kemurnian dan determinisme (`src/core/share/**` tunduk pada aturan lint `src/core/**`), tanpa mutasi argumen.
- Generator fast-check bersama dari `tests/core/model/arbitraries.ts` dipakai untuk property test round-trip dan tidak-pernah-crash milik C.

**Di luar cakupan:**

- Membaca atau menulis `location.hash`, tombol Share, dan salin-ke-clipboard. Itu milik B (`zenquessence`) di `src/ui/`, dan pembacaan hash saat load bisa di `src/main.ts` (shared, lewat pull request). Spec ini hanya menyediakan fungsi.
- Isi contoh painting siap-main. B menyimpannya sebagai string share link, memakai format dari spec ini.
- Penyambungan di `src/main.ts` dan `index.html` (shared).
- Penyimpanan di server dan kolaborasi live.
- Migrasi versi format lama ke baru. Saat ini hanya versi `FORMAT_VERSION` (1) yang diterima; versi lain ditolak. Design dirancang supaya versi berikutnya bisa menambah migrasi tanpa mengubah API.
- Definisi `State`, `isValidState`, dan konstanta batas. Semua itu milik spec `core-model` dan diimpor apa adanya.

**Keputusan yang sudah dikunci** (disetujui user saat review requirements; menggantikan asumsi bertanda ★ yang sesuai):

1. **API sinkron, tanpa Promise.** `encodeState(state: State): string` dan `decodeState(input: unknown): DecodeResult` berjalan sinkron, bukan mengembalikan `Promise`. Ini menjaga core tetap deterministik dan property test round-trip tetap sederhana. Konsekuensinya, kompresor bawaan browser `CompressionStream`/`DecompressionStream` (yang asinkron) tidak dipakai.
2. **Tanpa dependency baru.** Share_Payload memakai format biner custom yang ringkas, lalu di-base64url yang ditulis tangan sebagai TypeScript murni. `lz-string` atau package lain tidak ditambahkan.
3. **Hasil decode berupa discriminated union.** `DecodeResult` adalah `{ ok: true; state: State } | { ok: false; reason: DecodeError }`, bukan `State | null`, supaya UI bisa menampilkan pesan sesuai alasan. `DecodeError` adalah salah satu dari delapan kode: `empty`, `too_long`, `bad_prefix`, `unsupported_version`, `malformed_payload`, `too_large`, `invalid_state`, `not_a_string`.
4. **Penanda versi `v1.` sebelum payload.** Version_Prefix `v1.` (case-sensitive, huruf kecil `v`) mengawali Share_String dan terbaca sebelum payload didekode; hanya Format_Version 1 yang diterima, versi lain ditolak.

**Asumsi** (dipilih supaya spec bisa jalan, belum dikunci bersama user, dan bisa diubah saat review; poin bertanda ★ perlu keputusan user sebelum fase design):

- ★ **Masukan `decodeState`** adalah nilai `location.hash` mentah: satu karakter `#` di depan boleh ada atau tidak, dan spasi di awal/akhir diabaikan. Dengan begitu B atau `src/main.ts` bisa meneruskan `location.hash` langsung.
- ★ **Angka batas** (`SHARE_MAX_INPUT_LENGTH`, `SHARE_MAX_DECODED_BYTES`) dan target ukuran link (Requirement 10) adalah nilai awal yang bisa diperketat di design setelah format final dihitung. Nilainya dipilih agar tidak pernah menolak link dari State valid mana pun (lihat Requirement 7 dan 10).
- base64url memakai alfabet `A–Z a–z 0–9 - _` tanpa karakter padding `=`.
- State terbesar yang valid (grid 64×64, 64 critter, semua field stretch terisi) adalah acuan batas ukuran.

## Glossary

Istilah berikut diimpor dari Core_Model dan spec `core-model`, dipakai dengan arti yang sama tanpa didefinisikan ulang: **State**, **Valid_State**, **State_Validator** (`isValidState`), **Grid**, **Cell**, **Critter**, **Position**, **Format_Version** (field `version`, dengan `FORMAT_VERSION = 1`), **State_Generators** (arbitrary fast-check bersama di `tests/core/model/arbitraries.ts`), **TombsPad_Repository** (repository TombsPad beserta perintah `npm test`, `npm run lint`, dan `npm run build`), dan **Deep_Equal** (kesamaan struktur seperti `toStrictEqual` di Vitest).

Istilah khusus spec ini:

- **Share_Module**: kumpulan modul TypeScript murni di `src/core/share/` yang dibahas spec ini. Bagian lain mengimpornya lewat `src/core/share/index.ts`.
- **Share_Tests**: tes unit, property test, dan apa pun yang terkait di `tests/core/share/`.
- **Encode_Function**: fungsi `encodeState(state: State): string`.
- **Decode_Function**: fungsi `decodeState(input: unknown): DecodeResult`.
- **Share_String**: string hasil Encode_Function, yaitu Version_Prefix diikuti Share_Payload.
- **Version_Prefix**: awalan Share_String berbentuk huruf `v`, lalu angka versi desimal tanpa nol di depan, lalu titik. Untuk Format_Version 1, Version_Prefix-nya persis `'v1.'`.
- **Share_Payload**: bagian Share_String setelah Version_Prefix, berupa string Base64url yang menyandikan data kreasi yang sudah dikompres.
- **Base64url**: penyandian byte memakai alfabet `A–Z a–z 0–9 - _` tanpa padding, sesuai RFC 4648 §5.
- **DecodeResult**: tipe hasil Decode_Function, yaitu union `{ readonly ok: true; readonly state: State } | { readonly ok: false; readonly reason: DecodeError }`.
- **DecodeError**: union string kode alasan gagal decode, yaitu `'empty' | 'too_long' | 'bad_prefix' | 'unsupported_version' | 'malformed_payload' | 'too_large' | 'invalid_state' | 'not_a_string'`.
- **SHARE_MAX_INPUT_LENGTH**: batas atas panjang string masukan Decode_Function (dalam jumlah karakter UTF-16) yang diperiksa sebelum decoding apa pun.
- **SHARE_MAX_DECODED_BYTES**: batas atas ukuran data hasil dekompresi (dalam byte) sebelum di-parse menjadi State.
- **Largest_Valid_State**: Valid_State dengan `grid` 64×64, 64 Critter, dan setiap field opsional (`special`, `portalPair`, `counters`, `slowBeatCounter`, `zigzagStep`) terisi, yaitu State valid dengan serialisasi JSON terbesar.

## Requirements

### Requirement 1: API publik modul share

**User Story:** Sebagai pengembang B (UI) dan C, saya ingin satu titik masuk yang jelas untuk encode dan decode share link, supaya UI dan `src/main.ts` memakai fungsi dan tipe yang sama.

#### Acceptance Criteria

1. THE Share_Module SHALL mengekspor dari `src/core/share/index.ts` fungsi `encodeState(state: State): string` dan `decodeState(input: unknown): DecodeResult`.
2. THE Share_Module SHALL mengekspor dari `src/core/share/index.ts` tipe `DecodeResult` dan `DecodeError` sesuai Glossary.
3. THE Share_Module SHALL mengekspor dari `src/core/share/index.ts` konstanta `SHARE_MAX_INPUT_LENGTH` dan `SHARE_MAX_DECODED_BYTES`, keduanya bilangan bulat positif.
4. THE Share_Module SHALL mendefinisikan `DecodeResult` sebagai discriminated union pada field `ok`, dengan varian sukses `{ ok: true; state: State }` dan varian gagal `{ ok: false; reason: DecodeError }`, dan mendeklarasikan setiap field union itu `readonly`.
5. THE Decode_Function SHALL mengembalikan nilai bertipe `DecodeResult` secara sinkron, tanpa mengembalikan `Promise`, dan THE Encode_Function SHALL mengembalikan `string` secara sinkron.

### Requirement 2: Encode State menjadi share string

**User Story:** Sebagai pengembang B, saya ingin mengubah State menjadi satu string aman-URL, supaya tombol Share bisa menyusun link dari string itu.

#### Acceptance Criteria

1. WHEN Encode_Function dipanggil dengan sebuah Valid_State, THE Encode_Function SHALL mengembalikan Share_String yang diawali Version_Prefix untuk Format_Version dan diikuti Share_Payload yang hanya berisi karakter dari alfabet Base64url.
2. THE Encode_Function SHALL menghasilkan Share_String yang setiap karakternya berasal dari gabungan alfabet Base64url dan karakter Version_Prefix (`v`, angka `0`–`9`, dan `.`), sehingga Share_String aman dipakai di URL hash tanpa percent-encoding.
3. IF Encode_Function dipanggil dengan nilai yang bukan Valid_State menurut State_Validator, THEN THE Encode_Function SHALL melempar `RangeError` tanpa mengembalikan string.
4. WHEN Encode_Function dipanggil, THE Encode_Function SHALL membiarkan argumen State-nya Deep_Equal dengan salinan dalam yang diambil sebelum panggilan, baik panggilan itu berhasil maupun melempar `RangeError`.
5. FOR ALL Valid_State `s`, THE Encode_Function SHALL mengembalikan Share_String yang sama (Deep_Equal) pada dua panggilan berturut-turut dengan `s` dan dengan salinan `JSON.parse(JSON.stringify(s))`-nya, pada runtime yang sama.

### Requirement 3: Penanda versi format

**User Story:** Sebagai pengembang C, saya ingin versi format terbaca di awal string sebelum dekompresi, supaya link dari versi lain ditolak dengan bersih dan versi berikutnya bisa menambah migrasi.

#### Acceptance Criteria

1. THE Encode_Function SHALL mengawali setiap Share_String dengan Version_Prefix yang angkanya sama dengan Format_Version, yaitu `'v1.'` untuk `FORMAT_VERSION = 1`.
2. WHEN Decode_Function memproses masukan, THE Decode_Function SHALL membaca angka versi dari Version_Prefix sebelum mendekode atau mendekompresi Share_Payload.
3. IF masukan yang sudah dinormalkan (Requirement 6 kriteria 1) tidak cocok dengan pola Version_Prefix, yaitu huruf `v`, lalu satu digit `1`–`9` diikuti nol atau lebih digit `0`–`9` tanpa nol di depan, lalu titik, THEN THE Decode_Function SHALL mengembalikan `{ ok: false, reason: 'bad_prefix' }`.
4. IF Version_Prefix cocok polanya tetapi angka versinya bukan Format_Version (misalnya `'v2.'`), THEN THE Decode_Function SHALL mengembalikan `{ ok: false, reason: 'unsupported_version' }` tanpa mendekode Share_Payload.

### Requirement 4: Round trip encode dan decode

**User Story:** Sebagai pengguna, saya ingin link yang dibagikan membuka kembali kreasi yang sama persis, supaya painting dan critter saya tidak berubah.

#### Acceptance Criteria

1. FOR ALL Valid_State `s`, THE Decode_Function SHALL mengembalikan hasil `{ ok: true, state }` yang `state`-nya Deep_Equal dengan `s` ketika dipanggil dengan `encodeState(s)` (property round-trip).
2. FOR ALL Valid_State `s`, termasuk yang `seed`-nya `SEED_MAX` (2^32 − 1), `nextCritterId`-nya `Number.MAX_SAFE_INTEGER`, dan yang Cell serta Critter-nya mengisi field opsional `special`, `portalPair`, dan `counters`, THE Decode_Function SHALL mengembalikan `state` yang Deep_Equal dengan `s` untuk masukan `encodeState(s)`, sehingga field stretch dan nilai besar ikut round-trip.
3. FOR ALL Valid_State `s`, THE Decode_Function SHALL mengembalikan `state` yang membuat State_Validator mengembalikan `true` untuk masukan `encodeState(s)`.
4. WHEN Decode_Function dipanggil dengan Share_String dari Largest_Valid_State, THE Decode_Function SHALL mengembalikan `{ ok: true, state }` yang `state`-nya Deep_Equal dengan Largest_Valid_State itu, tanpa menolaknya sebagai `'too_long'` atau `'too_large'`.

### Requirement 5: Bentuk hasil decode dan kode alasan

**User Story:** Sebagai pengembang B, saya ingin hasil decode yang membedakan sukses dari tiap jenis kegagalan, supaya UI bisa membuka kreasi atau menampilkan pesan yang tepat.

#### Acceptance Criteria

1. WHEN Decode_Function berhasil menghasilkan Valid_State, THE Decode_Function SHALL mengembalikan objek dengan `ok` bernilai `true` dan field `state` berisi State itu, tanpa field `reason`.
2. WHEN Decode_Function gagal, THE Decode_Function SHALL mengembalikan objek dengan `ok` bernilai `false` dan field `reason` berisi satu nilai DecodeError, tanpa field `state`.
3. IF masukan yang sudah dinormalkan kosong, THEN THE Decode_Function SHALL mengembalikan `reason` `'empty'`.
4. IF panjang masukan melebihi `SHARE_MAX_INPUT_LENGTH`, THEN THE Decode_Function SHALL mengembalikan `reason` `'too_long'`.
5. IF Version_Prefix tidak valid atau versinya tak didukung, THEN THE Decode_Function SHALL mengembalikan `reason` `'bad_prefix'` atau `'unsupported_version'` sesuai Requirement 3.
6. IF Share_Payload berisi karakter di luar alfabet Base64url, kosong, bukan Base64url yang sah, atau byte hasil dekodenya tidak membentuk payload biner format v1 yang sah (termasuk bentuk non-kanonik), THEN THE Decode_Function SHALL mengembalikan `reason` `'malformed_payload'`.
7. IF data hasil dekompresi melebihi `SHARE_MAX_DECODED_BYTES`, THEN THE Decode_Function SHALL mengembalikan `reason` `'too_large'` tanpa mem-parse data itu menjadi State.
8. IF Decode_Function berhasil menyusun kandidat State dari byte payload tetapi kandidat itu bukan Valid_State menurut State_Validator (termasuk `version` yang tidak sama dengan Format_Version, panjang `grid.cells` yang tidak cocok dengan `width × height`, atau field yang di luar rentang), THEN THE Decode_Function SHALL mengembalikan `reason` `'invalid_state'`.
9. IF argumen Decode_Function bukan bertipe `string` saat dijalankan (karena pemanggil JavaScript bisa mengirim nilai apa pun), THEN THE Decode_Function SHALL mengembalikan `reason` `'not_a_string'`.

### Requirement 6: Decode yang tahan banting

**User Story:** Sebagai pengembang C, saya ingin decode tidak pernah crash untuk input URL apa pun, supaya halaman tetap bisa dibuka walau link rusak atau jahat.

#### Acceptance Criteria

1. WHEN Decode_Function menormalkan masukan, THE Decode_Function SHALL membuang paling banyak satu karakter `#` di depan dan membuang spasi (ASCII whitespace) di awal dan akhir, lalu memakai hasilnya untuk langkah berikutnya.
2. FOR ALL nilai `string`, termasuk string kosong, `'#'`, string dengan Version_Prefix tetapi payload rusak, Base64url sah dari byte acak, dan JSON sah yang bukan State, THE Decode_Function SHALL mengembalikan sebuah DecodeResult tanpa melempar error.
3. FOR ALL nilai `string`, THE Decode_Function SHALL tidak pernah mengembalikan `{ ok: true, state }` yang `state`-nya membuat State_Validator mengembalikan `false`.
4. WHEN Decode_Function dipanggil, THE Decode_Function SHALL menghitung hasil hanya dari argumennya dan konstanta Share_Module, tanpa mengubah objek atau variabel apa pun di luar nilai kembaliannya.
5. FOR ALL nilai `string` yang panjangnya tidak melebihi `SHARE_MAX_INPUT_LENGTH`, THE Decode_Function SHALL mengembalikan DecodeResult yang sama (Deep_Equal) pada dua panggilan berturut-turut dengan nilai itu.

### Requirement 7: Batas keamanan di trust boundary

**User Story:** Sebagai pengembang C, saya ingin decode membatasi ukuran kerja sebelum mempercayai isinya, supaya link jahat tidak bisa memicu alokasi besar atau decompression bomb.

#### Acceptance Criteria

1. WHEN Decode_Function dipanggil, THE Decode_Function SHALL memeriksa panjang masukan terhadap `SHARE_MAX_INPUT_LENGTH` dan menolak dengan `'too_long'` sebelum mendekode Base64url atau mendekompresi.
2. WHILE mendekompresi Share_Payload, THE Decode_Function SHALL berhenti dan menolak dengan `'too_large'` begitu data keluaran melebihi `SHARE_MAX_DECODED_BYTES`, tanpa mengalokasikan data lebih besar dari batas itu di memori.
3. WHEN Decode_Function sudah menyusun sebuah kandidat State dari byte payload, THE Decode_Function SHALL meloloskannya sebagai `{ ok: true, state }` hanya jika State_Validator mengembalikan `true`, dan menolaknya dengan `'invalid_state'` dalam kasus lain.
4. THE Share_Module SHALL mendekode isi Share_Payload hanya dengan membaca byte lewat parser biner buatan sendiri pada data yang panjangnya sudah dibatasi `SHARE_MAX_DECODED_BYTES`, tanpa memakai `eval`, konstruktor `Function`, atau cara lain yang mengeksekusi string sebagai kode.
5. THE Share_Module SHALL menetapkan `SHARE_MAX_INPUT_LENGTH` dan `SHARE_MAX_DECODED_BYTES` cukup besar sehingga untuk setiap Valid_State `s`, panjang `encodeState(s)` tidak melebihi `SHARE_MAX_INPUT_LENGTH` dan ukuran data hasil dekompresinya tidak melebihi `SHARE_MAX_DECODED_BYTES`, sehingga tidak ada link dari State valid yang ditolak sebagai `'too_long'` atau `'too_large'`.
6. FOR ALL Valid_State `s`, THE Encode_Function SHALL mengembalikan Share_String yang panjangnya tidak melebihi `SHARE_MAX_INPUT_LENGTH`.

### Requirement 8: Alfabet base64url

**User Story:** Sebagai pengembang B, saya ingin string share hanya berisi karakter aman-URL, supaya link tidak perlu percent-encoding dan tidak putus saat disalin.

#### Acceptance Criteria

1. THE Encode_Function SHALL menyandikan Share_Payload hanya dengan karakter dari alfabet Base64url (`A`–`Z`, `a`–`z`, `0`–`9`, `-`, `_`), tanpa karakter padding `=`.
2. IF Share_Payload berisi karakter di luar alfabet Base64url (termasuk `+`, `/`, `=`, spasi, atau karakter non-ASCII), THEN THE Decode_Function SHALL mengembalikan `reason` `'malformed_payload'` tanpa melempar error.
3. FOR ALL urutan byte `b`, THE Share_Module SHALL menghasilkan string Base64url yang, ketika didekode kembali, menghasilkan urutan byte yang sama dengan `b` (round-trip base64url), dan string itu hanya berisi karakter alfabet Base64url.

### Requirement 9: Kemurnian dan determinisme

**User Story:** Sebagai anggota tim, saya ingin modul share murni dan deterministik, supaya bisa dites di Node, lolos pengecekan `src/core/**`, dan menghasilkan link yang sama untuk kreasi yang sama.

#### Acceptance Criteria

1. THE Share_Module SHALL tidak mengimpor modul `three` dan tidak merujuk DOM API (`window`, `document`, `navigator`) maupun Web Audio API (`AudioContext`, `OfflineAudioContext`), sesuai pemeriksaan `npm run lint` untuk `src/core/share/`.
2. THE Share_Module SHALL menghitung setiap hasil hanya dari argumen fungsi dan konstanta tingkat modul, tanpa merujuk `Math.random`, `crypto`, `Date`, `performance`, `setTimeout`, `setInterval`, atau `requestAnimationFrame`, sesuai pemeriksaan `npm run lint` untuk `src/core/share/`.
3. THE Share_Module SHALL mendeklarasikan setiap variabel tingkat modul dengan `const`, dan setiap konstanta array atau objek dengan tipe `readonly`, sehingga tidak ada state yang tersimpan di luar argumen dan nilai kembalian fungsi.
4. THE Share_Module SHALL mengimpor, termasuk lewat `import type`, hanya dari `src/core/model/` (lewat `src/core/model/index.ts` atau file di dalamnya), tanpa impor dari package npm, modul bawaan Node, atau path lain di `src/`.
5. FOR ALL Valid_State `s`, THE Encode_Function dan Decode_Function SHALL menghasilkan `decodeState(encodeState(s))` yang Deep_Equal setiap kali alur itu dijalankan dengan `s` yang Deep_Equal pada runtime yang sama.

### Requirement 10: Ukuran share string

**User Story:** Sebagai pengguna, saya ingin link kreasi biasa cukup pendek untuk ditempel di chat, supaya berbagi terasa ringan.

#### Acceptance Criteria

1. WHEN Encode_Function dipanggil dengan Valid_State yang `grid`-nya 16×16, punya paling banyak 8 Critter, dan tidak ada Cell dengan field `special` atau `portalPair`, THE Encode_Function SHALL mengembalikan Share_String yang panjangnya tidak melebihi 2000 karakter.
2. WHEN Encode_Function dipanggil dengan Largest_Valid_State, THE Encode_Function SHALL mengembalikan Share_String yang panjangnya tidak melebihi `SHARE_MAX_INPUT_LENGTH`.

> Angka 2000 pada kriteria 1 adalah target awal (asumsi) yang bisa diubah di design setelah kompresor dipilih; kriteria tetap menjadikannya terukur.

### Requirement 11: Batas kepemilikan dan pengecekan

**User Story:** Sebagai `nabotz` (bagian C), saya ingin pekerjaan spec ini hanya menyentuh path milik C dan lolos semua pengecekan, supaya pekerjaan A dan B tidak terganggu.

#### Acceptance Criteria

1. THE Share_Module SHALL menempatkan semua file sumbernya di `src/core/share/`.
2. THE Share_Tests SHALL menempatkan semua file tesnya di `tests/core/share/`, dengan setiap file tes bernama `<nama>.test.ts` untuk tes unit dan `<nama>.prop.test.ts` untuk property test dari file `src/core/share/<nama>.ts` yang sesuai.
3. THE Share_Tests SHALL mengimpor package luar hanya `vitest` dan `fast-check` (sudah ada di `devDependencies`), ditambah modul bawaan Node berawalan `node:` dan modul di dalam `src/`, dan SHALL memakai State_Generators dari `tests/core/model/arbitraries.ts` untuk menghasilkan Valid_State.
4. THE Share_Tests SHALL menyediakan satu property test untuk property round-trip (Requirement 4 kriteria 1) dan satu property test untuk property decode-tahan-banting (Requirement 6 kriteria 2 dan 3), masing-masing berjalan paling sedikit 100 iterasi.
5. THE Share_Tests SHALL menyediakan tes unit untuk kasus batas berikut: string kosong, `'#'` saja, prefix salah, versi tak didukung, karakter di luar Base64url, payload Base64url yang terpotong, Base64url sah dari byte acak (memicu `'malformed_payload'`), payload biner yang terdekode menjadi State tidak valid (memicu `'invalid_state'`), dan masukan yang melebihi `SHARE_MAX_INPUT_LENGTH`.
6. IF sebuah task spec ini membutuhkan perubahan pada file di luar `src/core/share/`, `tests/core/share/`, `.kiro/specs/sharing/`, dan `docs/kiro-log/nabotz.md`, THEN THE Share_Module SHALL memuat perubahan yang dibutuhkan itu, beserta nama file dan pemiliknya (`sendori`, `zenquessence`, atau `shared`), di bagian "Needs from other parts" pada design, tanpa mengubah file itu di spec ini.
7. WHEN semua task spec ini ditandai selesai, THE TombsPad_Repository SHALL menyelesaikan `npm test`, `npm run lint`, dan `npm run build` dengan exit code 0, dengan perubahan branch `feature/sharing` (file yang dibuat, diubah, dipindah, atau dihapus) hanya di `src/core/share/`, `tests/core/share/`, `.kiro/specs/sharing/`, dan `docs/kiro-log/nabotz.md`.
