# Formasi dari folder PDF (v3.8.0)

## Cara pakai
1. Taruh PDF pengumuman formasi instansi di folder `formasi-pdf/` (boleh bersubfolder).
2. Jalankan `npm run formasi:build`. Skrip membaca semua PDF dan menulis `public/formasi/formasi.json`, lalu mencetak laporan per instansi.
3. Commit `formasi-pdf/` dan `public/formasi/formasi.json`, lalu push. GitHub Actions menjalankan skrip yang sama otomatis sebelum build (`prebuild`), jadi menambah PDF baru ke repo sudah cukup untuk memperbarui situs.
4. Di aplikasi, halaman Agent AI memuat `formasi.json` otomatis: ada kotak info "Formasi resmi dari PDF instansi", filter instansi dan jenis formasi, serta tombol "Jadikan formasi target".

Perintah lain: `npm run formasi:check` (gagal dengan kode 1 bila ada berkas yang jumlahnya tidak cocok), `node scripts/build-formasi.mjs <folder lain>`.

## Cara pembacaan
- Tabel dibaca dari GARIS tabel di PDF (pdf.js): baris = pita antar garis mendatar, kolom = jarak antar garis tegak. Ini mengatasi sel yang berisi daftar program studi panjang, sel gabungan (jabatan yang punya banyak penempatan), dan baris yang berlanjut ke halaman berikutnya.
- Tabel tanpa garis tegak (mis. lampiran BPKP) dibaca dengan menebak batas kolom dari ruang kosong.
- Judul kolom dikenali dari kata kunci (jabatan, kualifikasi pendidikan, umum, cum laude/lulusan terbaik, disabilitas, Papua, jumlah, lokasi/unit penempatan, kode formasi). Satu baris dengan beberapa jenis formasi menjadi beberapa formasi (satu per jenis dengan kuota di atas 0).
- **Pemeriksaan otomatis**: jumlah kuota hasil baca per berkas dibandingkan dengan jumlah yang tertulis di dokumen (baris JUMLAH/TOTAL atau kalimat "sebanyak ... formasi"). Status "cocok" berarti sama persis.
- Tanggal penutupan pendaftaran dibaca dari jadwal pengumuman (hanya diterima bila masuk akal).

## Hasil pada 9 berkas yang diunggah (28-29 November 2026)
| Instansi | Formasi | Kuota | Status |
|---|---|---|---|
| Badan Pemeriksa Keuangan | 17 | 952 | cocok |
| Badan Siber dan Sandi Negara | 2 | 200 | cocok |
| Kejaksaan Republik Indonesia | 30 | 1.660 | cocok |
| Kementerian Hak Asasi Manusia | 15 | 1.000 | cocok |
| Mahkamah Agung | 22 | 4.430 | cocok |
| Kementerian Koperasi | 274 | 986 | cocok |
| Badan Pengawasan Keuangan dan Pembangunan | 554 | 2.007 | cocok (hanya penempatan, lihat catatan) |
| Kementerian Hukum | 45 | 1.297 | cocok |

## Catatan dan keterbatasan
- **Kementerian Kelautan dan Perikanan belum ada**: tidak ada PDF-nya di berkas yang diunggah.
- **BPKP**: berkas yang diunggah hanya Lampiran II (penempatan) dan batang tubuh pengumuman. Lampiran I (kualifikasi pendidikan per jabatan) tidak ada, jadi formasi BPKP tampil tanpa syarat jurusan ("Syarat jurusan tidak dicantumkan"). Tambahkan PDF Lampiran I untuk melengkapi.
- **BPK**: dipakai tabel utama (hlm 1-2, `config.json`); lokasi ditulis "Kantor BPK di seluruh Indonesia". Rincian per kantor perwakilan (matriks lampiran 2) belum dibaca.
- **Kejaksaan, MA**: kolom lokasi tidak tersedia di tabel utama (kosong).
- **Koperasi**: lokasi berupa unit kerja (Deputi, Biro, dst.), bukan kota.
- Kelinearan jurusan dibuat dari pencocokan teks nama program studi; entri seperti "SLTA Sederajat" atau "Dokter Subspesialis ..." mungkin tidak ikut pencocokan dengan baik.
- Bila format PDF instansi lain berbeda, status akan "perlu dicek" atau tabel tidak terbaca. Kirim PDF-nya untuk disetel, atau atur `formasi-pdf/config.json` per berkas: `{"nama.pdf": {"instansi": "...", "pages": [1,2], "lokasi": "...", "skip": true}}`.
- PDF hasil scan (gambar) tidak terbaca; OCR belum tersedia.
- Skrip butuh Node 20 atau lebih baru (workflow memakai Node 22).

## Impor lewat browser
Di Agent AI, "Impor beberapa PDF sekaligus" memakai pembaca yang sama (tanpa konfigurasi `config.json`) dan menyimpan hasilnya di akun Anda. Cocok untuk mencoba cepat; untuk data tetap, gunakan folder `formasi-pdf/`.

## Aturan pencocokan jurusan (v3.8.1)
- Hanya formasi yang SESUAI dengan jurusan dan jenjang yang Anda isi yang ditampilkan: linear (nama program studi sama), mungkin linear (kata kunci sebagian sama), atau terbuka (syarat "semua jurusan" / "SLTA sederajat").
- Kata umum seperti "Teknik", "Sistem", "Pendidikan" tidak lagi dihitung cocok sendirian ("Teknik Informatika" tidak cocok dengan "Teknik Sipil"). "Akuntansi" di dalam "Sistem Informasi Akuntansi" hanya dihitung "mungkin", bukan linear.
- Formasi yang tidak mencantumkan syarat jurusan (mis. BPKP karena Lampiran I belum diunggah) disembunyikan; jumlahnya ditampilkan dengan tombol "Tampilkan juga".
- Filter "Hanya yang linear" tersedia untuk persiapan yang lebih ketat.
- Jenjang dicocokkan persis (SMA, D3, D4, S1, S2, S3, Profesi; D4 dianggap setara S1 secara kasar). Pilih S1 untuk lulusan sarjana; jenjang SMA hanya cocok dengan formasi SMA/SLTA.
