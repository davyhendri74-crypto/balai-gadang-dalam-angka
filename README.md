# Balai Gadang Dalam Angka

Portal statistik untuk Kelurahan Balai Gadang, Kecamatan Koto Tangah, Kota Padang.

## Isi paket
- `index.html` — dashboard web responsif.
- `config.js` — konfigurasi URL dan anon/publishable key Supabase.
- `supabase/schema.sql` — rancangan skema database, RLS, dan view agregat publik.

## Tata kelola indikator dan pemeriksaan kualitas data
- `data/indicator-registry.json` — kamus indikator, satuan, cakupan wilayah yang diizinkan, metadata sumber, dan kontrak rekaman.
- `scripts/validate-indicators.mjs` — pemeriksaan CSV sebelum data masuk ke proses impor.

Jalankan pemeriksaan dengan Node.js 18 atau lebih baru:

```bash
node scripts/validate-indicators.mjs path/to/indicators.csv
```

CSV harus mengikuti kolom wajib pada registry. Pemeriksaan ini mendeteksi masalah struktur, duplikasi kunci, satuan, cakupan wilayah, dan metadata. Status `verified` tetap memerlukan pemeriksaan sumber oleh petugas; lolos validator bukan sertifikasi kebenaran angka.

## Menjalankan lokal
Buka `index.html` melalui local web server (misalnya VS Code Live Server). Isi `config.js` setelah project Supabase baru dibuat.

## Menyiapkan Supabase
1. Buat project baru bernama `balai-gadang-dalam-angka`.
2. Buka SQL Editor, jalankan `supabase/schema.sql`.
3. Atur Authentication dan buat akun petugas/admin melalui proses aman.
4. Tambahkan URL Project dan anon/publishable key ke `config.js`.
5. Jangan pernah memasukkan `service_role` key ke file frontend atau GitHub.
6. Audit RLS sebelum membuka akses publik. View publik hanya boleh menampilkan data berstatus `verified`.

## Deploy GitHub Pages
Setelah repository `balai-gadang-dalam-angka` dibuat:
1. Upload seluruh isi folder ini ke root repository.
2. Buka Settings → Pages.
3. Pilih Deploy from a branch → `main` → `/ (root)`.
4. Simpan. Situs akan tersedia pada URL GitHub Pages repository tersebut.

## Integrasi aplikasi Android Balai Gadang Carbon
Aplikasi Android menggunakan Supabase project terpisah ini hanya jika memang disepakati pada tahap integrasi. Gunakan URL project dan anon/publishable key yang sama pada Android; semua operasi tetap tunduk pada RLS dan role. Jangan menyalin service-role key ke APK.
Modul lingkungan dapat mengirim data yang sudah disetujui ke tabel `lingkungan_tahunan` atau tabel inventaris lanjutan yang akan dibuat setelah struktur data Android diperiksa.

## Prinsip data
- Angka dashboard kosong sampai data resmi dimasukkan.
- Jangan memasukkan data simulasi seolah-olah data resmi.
- Data identitas pemilik/penghuni kost tidak dipublikasikan.
- Setiap indikator harus memiliki tahun, sumber, tanggal data, dan status verifikasi.

## Balai Gadang Data Observatory

Buat ringkasan cakupan observasi (JSON dan Markdown) dari CSV yang sudah disiapkan:

```bash
node scripts/validate-indicators.mjs path/to/indicators.csv
node scripts/build-observatory-report.mjs path/to/indicators.csv data/observatory
```

Laporan memuat jumlah rekaman, indikator yang memiliki observasi, tahun dan kode wilayah yang teramati, nilai terisi/kosong, status verifikasi, jenis data, serta sumber yang tercatat. File keluaran:
- `data/observatory/observatory-report.json`
- `data/observatory/observatory-report.md`

Laporan hanya menggambarkan isi berkas masukan. Indikator/tahun yang tidak muncul bukan otomatis bernilai nol atau bukti bahwa data wajib tersedia. Laporan tidak mengesahkan kebenaran sumber. GitHub Actions juga membangun laporan uji dan menyimpannya sebagai workflow artifact selama 30 hari.

## Public Evidence Registry

Bangun ledger bukti yang menghubungkan setiap rekaman indikator dengan kode indikator, periode, wilayah, sumber, tanggal ekstraksi, metode, status verifikasi, serta fingerprint SHA-256:

```bash
node scripts/build-evidence-registry.mjs path/to/indicators.csv data/observatory/evidence-registry.json
```

Ledger menyimpan hash berkas masukan dan fingerprint deterministik per rekaman. Fingerprint dapat membantu mendeteksi perubahan isi rekaman, tetapi bukan bukti bahwa sumber eksternal benar, dokumen asli, atau metode penelitian valid. Jangan memasukkan data pribadi atau data mikro sensitif ke berkas publik.

## Spatial Intelligence dan validasi GeoJSON

Sebelum layer spasial diproses atau dipublikasikan, jalankan:

```bash
node scripts/validate-geojson.mjs path/to/layer.geojson
```

Pemeriksaan meliputi struktur Feature/FeatureCollection/GeometryCollection, tipe geometri, rentang koordinat longitude-latitude WGS 84, penutupan ring Polygon, ID feature duplikat, dan format bbox. CI menguji satu fixture sintetis yang valid dan satu fixture yang sengaja rusak.

**Penting:** fixture pengujian bukan batas resmi Balai Gadang. Validator tidak membuktikan otoritas sumber, ketepatan batas administrasi, validitas topologi penuh, akurasi posisi, resolusi, atau lisensi. Setiap layer produksi tetap harus menyimpan metadata penerbit, tanggal, skala/resolusi, sistem referensi koordinat, metode, lisensi, dan status verifikasi. Jangan mengubah koordinat UTM menjadi longitude-latitude hanya dengan mengganti label CRS; lakukan transformasi koordinat yang benar.


## Spatial Provenance Registry dan Publication Gate

Setiap layer spasial produksi harus disertai sidecar metadata JSON. Jalankan pemeriksaan paket:

```bash
node scripts/validate-spatial-package.mjs path/to/layer.geojson path/to/layer.metadata.json
```

Kontrak metadata versi `1.0` mewajibkan identitas layer, tema, cakupan geografis dan level administrasi, tipe geometri, CRS `OGC:CRS84`, penerbit, sumber dan URL, tanggal ekstraksi, periode berlaku, skala/resolusi, lisensi, status verifikasi, status publikasi, sensitivitas, metode, serta nama file GeoJSON. Jika disediakan, SHA-256 juga dicocokkan dengan byte file aktual.

Aturan publikasi: layer berstatus `public` wajib berstatus `verified` dan tidak boleh berisi klasifikasi `confidential` atau `personal`. Status yang belum terverifikasi hanya menghasilkan peringatan jika masih privat/internal; ia tidak boleh dipromosikan sebagai fakta resmi. CI menguji paket sintetis yang berlabel bukan batas resmi.

Validator ini adalah quality gate dokumentasi dan konsistensi metadata, bukan sertifikasi kebenaran sumber, legalitas batas, topologi, akurasi posisi, atau lisensi. Untuk produksi, simpan bukti sumber resmi, dokumen izin, tanggal berlaku, riwayat revisi, dan hasil pemeriksaan geospasial independen.

## Spatial Data Catalog dan Readiness Intelligence

`data/spatial-layer-catalog.json` mencatat kebutuhan layer geospasial, cakupan target, status ketersediaan, status verifikasi, sensitivitas, aturan publikasi, serta bukti yang harus dikumpulkan. Status `planned` berarti layer belum diregistrasi sebagai data produksi; daftar ini bukan klaim bahwa layer sudah tersedia.

Bangun laporan kesiapan:

```bash
node scripts/build-spatial-readiness.mjs data/spatial-layer-catalog.json data/spatial-readiness
```

Laporan JSON dan Markdown memisahkan layer planned, registered, available, verified, dan publication-ready. Persentase readiness hanya mengukur pemenuhan syarat publikasi pada katalog, bukan persentase wilayah yang telah dipetakan atau kualitas data lapangan. CI menguji katalog utama dan fixture negatif yang mencoba memublikasikan layer belum terverifikasi/sensitif.

Gunakan laporan ini untuk mengarahkan akuisisi data resmi: batas administrasi, fasilitas publik, tutupan lahan, elevasi, hidrologi/risiko bencana, ekosistem-karbon, dan aksesibilitas. Sebelum menaikkan status layer, lampirkan file data, sidecar metadata, bukti penerbit, tanggal berlaku, lisensi, metode, serta hasil verifikasi. Jangan mengisi status `available` hanya untuk menaikkan skor.

## Official Source Discovery Registry

`data/source-registry.json` menginventarisasi portal sumber kandidat untuk statistik, geospasial, dan kebencanaan. Setiap entri mencatat penerbit, portal, tema, jenis produk yang perlu dicari, mode akses, batas cakupan geografis, serta status pemeriksaan.

Validasi registry:

```bash
node scripts/validate-source-registry.mjs data/source-registry.json
```

Status `candidate` hanya berarti portal telah dimasukkan ke daftar penelusuran. Status `dataset-identified`, `acquired`, dan `verified` memerlukan tanggal pemeriksaan dataset. Status `verified` juga mensyaratkan peninjauan lisensi selesai. Validator tidak melakukan ping URL atau mengesahkan isi dataset.

Sumber awal yang dicatat:

- BPS Kota Padang: https://padangkota.bps.go.id/id
- Geoportal Kota Padang: https://geoportal.padang.go.id/
- Portal Satu Data Bencana BNPB: https://data.bnpb.go.id/
- InaRISK Dashboard Kota Padang: https://inarisk.bnpb.go.id/v4/web-gis/dashboard-kota-padang

**Prinsip cakupan:** data tingkat kota/kecamatan tidak boleh dipresentasikan sebagai data kelurahan/RW/RT. Data risiko atau raster tingkat kota tidak boleh di-downscale ke Balai Gadang tanpa metode, data pendukung, dan validasi yang dapat diaudit.


## Data Acquisition Intelligence

The official-source registry is complemented by `data/acquisition-backlog.json`, a controlled work queue for locating and acquiring individual datasets. Each task specifies its source candidate, target theme, required period, original geographic level, priority, expected format, required evidence, output location, and geographic safeguards.

Generate the priority report:

```bash
node scripts/build-acquisition-priorities.mjs data/acquisition-backlog.json data/acquisition-report
```

Outputs:
- `acquisition-priorities.json` — machine-readable task ledger and status counts.
- `acquisition-priorities.md` — ranked operational work list.

Initial tasks cover BPS population and social tables, city-level economic context, authoritative administrative boundaries, public facilities, BNPB disaster events, InaRISK hazard/risk layers, and land-cover baselines. They are deliberately marked `discovery_pending`; these entries are not claims that files have been found, downloaded, or verified.

Promotion controls:
- `dataset_identified` requires an exact dataset URL or identifier.
- `acquired` should include the downloaded file checksum.
- `verified` requires an extraction date, passed license review, and file SHA-256, in addition to a human-reviewed source.
- Preserve original geographic granularity. City or kecamatan values must not be relabeled as Balai Gadang.
- Keep raw files immutable; transform into curated datasets with reproducible scripts and retained provenance.
- A successful structural validation does not prove source accuracy or publication permission.

CI builds the report and rejects duplicate task IDs, invalid priority/status values, malformed year ranges, insecure URLs, and unsupported promotion states.


## Public Data Transparency & Trust Center

The portal includes a public-facing `#kepercayaan-data` section powered by `data-trust-center.js`. It reads the source discovery registry and acquisition backlog directly from the repository and displays:
- registered source candidates and geographic cautions;
- acquisition workload and priority counts;
- dataset target, source geography, required period and evidence requirements;
- search and priority filters, plus manual registry refresh.

The module uses text-safe DOM rendering for registry values and opens source portals with `noopener noreferrer`. It does not expose credentials, infer missing statistics, or treat candidate/discovery statuses as verified data. The interface requires the static JSON files to be served from the same site origin; open the portal through a web server rather than a local `file://` URL.

CI checks JavaScript syntax and confirms the interface is connected to the expected source and acquisition contracts.


## Dataset Evidence Manifest — file-level chain of custody

data/dataset-evidence-manifest.json is the canonical inventory of acquired source files. It intentionally starts with an empty datasets array: no real dataset is claimed until a specific file has been acquired and registered.

Validate it against the official-source registry:

```bash
node scripts/validate-dataset-manifest.mjs data/dataset-evidence-manifest.json data/source-registry.json
```

Each registered file must carry a stable dataset ID, exact title and HTTPS source URL, known source ID, original geographic granularity, reference period, repository-relative file path, format, UTC extraction timestamp, SHA-256, license-review status, and acquisition/verification state. A record promoted to verified additionally requires verification date, reviewer, source evidence, and a passed license review. Unsafe paths, unknown sources, duplicate IDs, malformed hashes and unsupported statuses are rejected.

CI includes a synthetic positive fixture and a deliberately invalid negative fixture. The synthetic fixture is test-only and is not an official dataset. SHA-256 confirms file identity/integrity after acquisition; it does not establish the truth of a statistic, authority of a publisher, or permission to republish. Preserve raw files and never silently overwrite an acquired source.


## RT/RW Source Reconciliation — Balai Gadang

The portal now includes a provisional comparison panel backed by `data/rt-rw-source-comparison.json` and `rt-rw-intelligence.js`.

Two public local-government systems have been identified:
- DLH Padang Rancak Award: its Balai Gadang page lists 14 RW and 59 registered RT, with RW-level RT counts of 3, 4, 3, 4, 4, 5, 5, 6, 6, 3, 4, 4, 4, 4.
- TP-PKK Dasawisma: its indexed Balai Gadang profile lists 5 RW and 25 RT; household and resident counters are zero in that snapshot.

These figures conflict. The dashboard therefore displays both sources, labels the DLH row counts as provisional, and explicitly warns that the operational Padang Rancak registration and Dasawisma data-entry coverage may not be the legal administrative master. The observation date is the date the snapshot was reviewed, not a source publication/update date. No household or population totals are imported from these pages.

Before treating the structure as authoritative, request a signed/current RT-RW register from Kelurahan Balai Gadang or Kecamatan Koto Tangah and reconcile each RW/RT identifier. Do not publish household-level or personally identifying information. CI checks the 14/59 and 5/25 source snapshot arithmetic and the frontend module contract.
