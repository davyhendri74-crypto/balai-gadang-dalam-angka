# Blueprint Pengembangan Balai Gadang Dalam Angka — 2036

Dokumen ini menetapkan arsitektur target portal statistik, spasial, dan intelijen pembangunan tingkat kelurahan. Ini bukan klaim bahwa data atau layanan telah aktif. Seluruh modul baru harus melewati audit sumber, akses database, dan verifikasi.

## Prinsip desain
1. Evidence-first: setiap angka aktual memiliki sumber, tahun referensi, tanggal ekstraksi, cakupan geografi, satuan, metode, dan status verifikasi.
2. Actual ≠ estimate ≠ projection: observasi, estimasi statistik, dan proyeksi ditandai terpisah di database, API, grafik, dan peta.
3. RW sebagai unit analisis: data agregat memakai kode wilayah stabil; nama RW tidak boleh menjadi satu-satunya kunci.
4. Privacy by design: identitas pemilik usaha/kost dan koordinat sensitif tidak dipublikasikan. Peta publik memakai agregasi atau generalisasi lokasi.
5. Reproducibility: setiap hasil proyeksi menyimpan versi model, parameter, input snapshot, rentang ketidakpastian, dan waktu proses.
6. Fail closed: role, RLS, dan RPC harus menolak akses bila identitas atau otorisasi tidak dapat diverifikasi.

## Arsitektur empat superfitur

### 1. Data Governance & Official Statistics
Alur: sumber resmi → katalog indikator → staging/import → validasi format dan duplikasi → verifikasi petugas → publikasi → audit trail.

Setiap observasi minimal memerlukan: indicator_code, period_year, period_type, geography_code, geography_level (kelurahan/RW), value, unit, source_name, source_url, extracted_at, reference_date, method_note, verification_status, verified_by, verified_at, dataset_version, dan record_hash.

Sumber prioritas yang harus diperiksa per indikator:
- BPS Kota Padang: Kota Padang Dalam Angka dan Kecamatan Koto Tangah Dalam Angka.
- BPS: tabel statistik dan publikasi tematik yang mencakup wilayah terkait.
- Pemerintah Kota Padang / OPD: data sektoral dengan definisi dan tahun yang jelas.
- BIG / Ina-Geoportal: batas administrasi dan referensi geospasial.
- Sumber lingkungan dan kebencanaan resmi setelah metadata dan lisensinya diperiksa.

Jangan menganggap data tingkat kota/kecamatan sebagai angka khusus Kelurahan Balai Gadang. Jika hanya tersedia pada level lebih tinggi, tampilkan dengan label cakupan yang benar dan jangan menurunkannya ke RW.

### 2. GeoSpatial Intelligence
Lapisan inti: batas kelurahan dan RW yang tervalidasi; titik fasilitas dan infrastruktur; agregat demografi, UMKM, rumah kost, dan layanan; tutupan lahan, elevasi, hidrologi, area rawan; area program dan pemantauan lingkungan.

Setiap fitur spasial harus menyimpan geometry, SRID, source_id, valid_from, valid_to, accuracy_m, verification_status, dan sensitivity_level. Gunakan PostGIS setelah ekstensi diverifikasi. Jangan membuat poligon RW dari perkiraan atau digitasi tanpa rujukan.

Peta publik tidak menampilkan alamat privat, titik rumah tangga, atau lokasi sensitif. Terapkan generalisasi dan agregasi minimum untuk mengurangi risiko identifikasi.

### 3. Development Intelligence 2036
Horizon proyeksi: tahun dasar mengikuti observasi terbaru yang tervalidasi sampai 2036.

Paket model:
- Demografi: cohort-component jika data umur/jenis kelamin dan migrasi memadai; alternatif tren sederhana diberi label keterbatasan.
- Kebutuhan layanan: rasio fasilitas terhadap penduduk, kapasitas, jarak akses, dan standar pelayanan yang relevan.
- Ekonomi lokal: jumlah unit usaha, komposisi sektor, survival/pertumbuhan jika deret waktu memadai.
- Lingkungan: perubahan tutupan lahan, risiko, dan indikator karbon dengan metode terdokumentasi.
- Kesenjangan antar-RW: indeks komposit hanya setelah normalisasi, bobot, missingness, dan uji sensitivitas dipublikasikan.

Setiap skenario konservatif, moderat, dan akseleratif harus menyimpan asumsi eksplisit. Jangan mengeluarkan proyeksi numerik sebelum baseline dan input minimum tersedia. Sajikan interval/rentang, bukan hanya satu angka titik.

### 4. Governance & Public Services
Alur status: draft → submitted → pemeriksaan LPM → lpm_verified → persetujuan akhir → verified/published atau revision/rejected.

Publikasi harus melalui fungsi database terotorisasi yang memvalidasi kategori dan payload dengan allowlist kolom, mengunci transisi status, mencatat aktor/waktu/perubahan, mencegah publikasi ganda, dan menolak manipulasi nama tabel dari input klien.

Hak admin tidak boleh dapat dinaikkan sendiri oleh pengguna melalui update profil dari browser. Perubahan role dilakukan melalui jalur tepercaya.

## Model data target (konseptual)
| Domain | Entitas utama | Kunci relasi |
|---|---|---|
| Referensi wilayah | wilayah_administrasi | geography_code |
| Katalog | indikator_katalog | indicator_code |
| Statistik | observasi_indikator | indikator + periode + geografi + versi |
| Sumber | sumber_data | source_id |
| Spasial | fitur_spasial | feature id + geography code |
| Pengajuan RW | data_submissions | submission id + submitted_by |
| Audit | audit_events | event id + actor + entity |
| Skenario | skenario_pembangunan | scenario id |
| Hasil model | hasil_proyeksi | scenario + indicator + geography + year + model version |
| Model | model_registry | model version |

Nama di atas adalah rancangan target; jangan langsung membuat tabel produksi sebelum dibandingkan dengan skema aktual dan modul yang berjalan.

## Temuan audit repositori (11 Desember 2026)
- config.js menunjuk project ref txcbdjrrrfrzddezmcbf, tetapi project tersebut tidak muncul pada daftar project akun Supabase yang saat ini terhubung. Akses database belum dapat diverifikasi.
- supabase/schema.sql belum mencakup tabel yang dipanggil modul: berita_kelurahan, agenda_kelurahan, pengumuman_kelurahan, data_submissions, import_audit_log, dan admin_audit_log.
- Modul admin menggunakan peran lpm_verifier, tetapi constraint role app_profiles pada skema dasar hanya menerima admin, data_entry, verifikator, viewer.
- Modul UMKM membaca/menulis nama_usaha, pemilik, deskripsi, alamat, telepon, whatsapp, produk_unggulan, foto_url, dan updated_at; kolom tersebut belum didefinisikan dalam tabel umkm pada skema dasar.
- Modul verifikasi memanggil RPC lpm_verify_submission dan publish_verified_submission; definisi fungsi tersebut tidak ada dalam skema dasar yang diaudit.
- Peta utama menggunakan Leaflet dan mengambil batas kelurahan dari layanan geospasial eksternal; belum ditemukan integrasi lapisan RW yang diverifikasi.
- Dashboard statistik membaca view agregat; angka kosong ditampilkan sebagai tanda pisah, sesuai prinsip tidak mengarang data.

## Gerbang sebelum implementasi database
1. Pulihkan akses ke project Supabase yang benar dan cocokkan project ref.
2. Ambil snapshot daftar tabel, kolom, constraints, RLS policies, views, functions, extensions, dan migrations.
3. Buat matriks kontrak API untuk setiap modul frontend.
4. Siapkan migration additive di branch/staging; jangan mengeksekusi DDL produksi sebelum backup dan review.
5. Uji RLS untuk anon, authenticated, data_entry, lpm_verifier, verifikator, dan admin.
6. Uji impor, alur verifikasi, publikasi, dan audit pada data uji non-produksi.
7. Baru aktifkan sumber statistik resmi, batas RW yang valid, dan proyeksi.

## Kriteria penerimaan
- Tidak ada angka simulasi yang ditampilkan sebagai statistik resmi.
- Tidak ada publikasi data tanpa sumber dan status verifikasi.
- Tidak ada akses anon ke tabel mentah atau data sensitif.
- Setiap batas RW memiliki asal-usul, tanggal berlaku, dan status validasi.
- Setiap hasil proyeksi dapat direproduksi dari snapshot data dan versi model.
- Dashboard tetap informatif ketika sumber gagal diakses, tanpa mengganti missing value menjadi nol.


## Register sumber resmi awal (hasil penelusuran 11 Desember 2026)

| Dataset / publikasi | Cakupan yang terkonfirmasi | Pemanfaatan | Batas interpretasi |
|---|---|---|---|
| BPS, Kecamatan Koto Tangah Dalam Angka 2024 | Kecamatan Koto Tangah; abstrak menyebut data tahun 2023 dari statistik dasar dan sektoral | Baseline indikator kecamatan dan inventaris tabel yang mungkin memuat kelurahan | Periksa tabel dan unit observasi sebelum mengimpor; jangan menganggap seluruh tabel tersedia pada level kelurahan |
| BPS, Penduduk menurut kecamatan di Kota Padang 2025 | Kecamatan; Koto Tangah tercatat 213.854 jiwa pada tabel yang ditemukan | Konteks pembanding kecamatan | Bukan angka penduduk Kelurahan Balai Gadang |
| BPS, Jumlah kelurahan menurut kecamatan 2025 | Kecamatan; Koto Tangah tercatat 13 kelurahan | Validasi konteks administrasi tingkat kecamatan | Bukan daftar batas RW dan bukan statistik Balai Gadang |
| BPS, Luas wilayah per kecamatan 2025 | Kecamatan; Koto Tangah tercatat 232,25 km² | Konteks geografis kecamatan | Tidak boleh dipakai sebagai luas Kelurahan Balai Gadang |

Tautan sumber:
- Kecamatan Koto Tangah Dalam Angka 2024: https://padangkota.bps.go.id/id/publication/2024/09/26/2c3f283e436eda26cf2fb307/kecamatan-koto-tangah-dalam-angka-2024.html
- Penduduk menurut kecamatan 2025: https://padangkota.bps.go.id/id/statistics-table/3/V1ZSbFRUY3lTbFpEYTNsVWNGcDZjek53YkhsNFFUMDkjMw%3D%3D/jumlah-penduduk-laju-pertumbuhan-penduduk-distribusi-persentase-penduduk-kepadatan-penduduk-rasio-jenis-kelamin-penduduk-menurut-kecamatan-di-kota-padang.html
- Jumlah kelurahan menurut kecamatan 2025: https://padangkota.bps.go.id/id/statistics-table/3/YkVWWFUyNTJTVTloVGpCeFdFVTNaMk5wUzFaUFFUMDkjMw%3D%3D/jumlah-desa-kelurahan-menurut-kecamatan-di-kota-padang--2018.html
- Luas wilayah per kecamatan 2025: https://padangkota.bps.go.id/id/statistics-table/2/MzQjMg%3D%3D/luas-daerah.html

Catatan: register ini adalah inventaris sumber, bukan hasil impor data ke database. Nilai kecamatan hanya boleh disajikan sebagai pembanding dengan label cakupan kecamatan. Sebelum impor, unduh tabel/publikasi, simpan metadata, cek revisi, definisi, satuan, dan tahun referensi.
