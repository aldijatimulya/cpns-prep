# CPNS Prep — v3.5 (selaras Kepmenpan-RB 674/2026)

Alat bantu belajar pribadi untuk SKD CPNS. Bukan aplikasi resmi pemerintah.

## Menjalankan
```bash
npm install
cp .env.example .env   # isi URL dan anon key Supabase (opsional; tanpa ini hanya mode tamu)
npm run dev        # pengembangan
npm run build      # produksi (folder dist)
```

## Baru di v3.0
- Desain baru seragam di semua menu (sidebar teal, banner hero, kartu progres, tombol emas) mengikuti referensi
- Akun email (daftar, masuk, lupa password, ganti password) lewat Supabase; riwayat, catatan, penanda, dan rencana tersimpan per akun dan tersinkron antar perangkat
- Mode tamu tetap ada (data di browser)
- Halaman Bantuan, notifikasi pengingat, pintasan Ctrl+K untuk pencarian
- Setup akun online: `docs/05-panduan-update-dan-push-github.md` dan `docs/04-supabase-setup.sql`

## Yang sudah ada (v2.0)
- Dashboard: statistik, prioritas belajar, status per topik (Not Started / Learning / Needs Improvement / Mastered)
- Materi: 26 topik dari `src/data/curriculum/curriculum.json`, indikator, catatan pribadi
- Bank Soal: filter, tanda soal, pembahasan ringkas dan rinci
- Latihan: berwaktu (target detik per soal dari exam-config), navigasi soal, hasil dan pembahasan
- Simulasi CAT 110 soal (30 TWK / 35 TIU / 45 TKP, 100 menit, ragu-ragu, navigasi bebas, auto-selesai saat waktu habis; komposisi diboboti prioritas topik, set diperkecil dan ambang diskalakan bila bank kurang atau memakai filter terverifikasi)
- Rencana belajar: tanggal ujian + hitung mundur, target harian, aktivitas 7 hari, streak, daftar materi SKB buatan sendiri (isi SKB belum resmi, jadi kosong)
- Mode ulasan di Latihan: hanya soal yang terakhir salah, ragu-ragu, atau di-bookmark
- Impor cadangan JSON (menggabungkan tanpa menimpa) untuk pindah perangkat; PWA: bisa dipasang dan tetap terbuka saat offline; halaman dimuat per rute
- Desain v2: sidebar gelap, top bar dengan pencarian dan profil, hero dan grafik di Dashboard, kartu kategori di Materi, halaman masuk (profil lokal berbasis nama, tanpa akun online), tampilan ponsel dengan menu geser
- Tutor AI (opsional): tombol "Tanya Tutor AI" di pembahasan Latihan, Simulasi, dan Bank Soal; memakai kunci API Anthropic milik sendiri (Pengaturan), disimpan hanya di browser dan tidak ikut cadangan
- Heatmap kelemahan di Dashboard (topik × 8 sesi terakhir, pola garis untuk <60%) dan riwayat simulasi
- 193 soal draft (termasuk 32 soal figural SVG) (TWK, TIU numerik/verbal, TKP) dengan penanda "sudah saya verifikasi" dan opsi latihan hanya soal terverifikasi
- Label perkiraan prioritas per topik (bukan data resmi)
- Data tersimpan di localStorage, bisa diunduh sebagai JSON (Pengaturan)

## Menambah soal
Bank saat ini: `seed.json` (16 soal) + `bank-v1.json` (177 soal). Tambahkan file baru lalu impor dan gabungkan di `src/data/index.js`. Metodologi: `docs/02-question-bank-methodology.md`.
- TWK/TIU: isi `answer` dengan key opsi benar.
- TKP: `answer: null`, setiap opsi punya `score` 1–5 (bobot ilustrasi, bukan resmi).
- Semua soal baru: `status: "draft"`, `verified: false` sampai Anda periksa.
- Jangan menyalin soal asli CAT BKN.

## Konfigurasi ujian
`src/data/exam-config/skd-2026.json` mengikuti Kepmenpan-RB No. 674 Tahun 2026. `skd-ref-2024.json` dipertahankan sebagai arsip (tidak diimpor).

## Deploy GitHub Pages
Isi secrets `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` di GitHub (lihat panduan). Push ke `main`; workflow `.github/workflows/deploy.yml` membangun dan mempublikasikan. Di Settings → Pages pilih Source: GitHub Actions. Router memakai hash (`#/`) sehingga tidak perlu pengaturan base path.

## Catatan keamanan
SVG soal dirender dengan `dangerouslySetInnerHTML`; hanya isi file soal milik sendiri yang boleh memuat SVG.

## Belum ada
Bank soal SKB (menunggu isi SKB resmi). Login Google/Microsoft (bisa ditambah lewat Supabase Auth).

## v3.1: Materi terikat kisi-kisi
- Materi tertulis untuk 27 topik (`src/data/materi/`), disusun per indikator kisi-kisi.
- Tiap soal punya `indicator`; 234 soal, setiap indikator minimal 2 soal.
- Halaman topik menampilkan materi, contoh, jebakan, jumlah soal dan akurasi per indikator, dengan tombol "Latih indikator ini".
- Latihan dan Bank Soal bisa difilter per indikator; pembahasan soal menaut balik ke materi indikatornya.
- `npm run check:data` memeriksa konsistensi. Panduan: `docs/06-panduan-menambah-materi-dan-soal.md`.
- Semua materi dan soal masih draft; verifikasi dengan sumber resmi.

## v3.2: Tutor AI dan Agent AI
- `/tutor`: tanya jawab berbasis materi topik/indikator, identifikasi titik lemah.
- `/agent`: profil jurusan, unggah lowongan (CSV/JSON), kesiapan SKD, rekomendasi lowongan, strategi, analisis AI opsional.
- Penyedia AI: Gemini (tier gratis), kompatibel OpenAI (DeepSeek dll), Claude. Kunci milik pengguna, tersimpan di browser.
- Panduan: `docs/07-tutor-ai-dan-agent-ai.md`.

## v3.5: Selaras Kepmenpan-RB 674/2026
- Konfigurasi ujian, ambang umum dan khusus, kisi-kisi, materi, dan simulasi CAT diperbarui. Rincian dan tabel perubahan: `docs/09-pembaruan-kisi-2026.md`.
- Baru: Penalaran induktif dan Penalaran matriks (materi + soal). Soal analogi verbal dan ketidaksamaan gambar diarsipkan.
- Simulasi CAT: pilih jenis kebutuhan (umum, cum laude/diaspora, disabilitas/Papua) dan opsi durasi 130 menit untuk netra.

## v3.6: Formasi, SKB, dan Agent AI
- Impor formasi mengenali nama kolom SSCASN, memisahkan CPNS/PPPK, membaca jenjang dari nama pendidikan, dan memetakan jenis formasi ke ambang SKD.
- Agent AI: filter jenis formasi, kuota SKB (3x kebutuhan), kesiapan terhadap ambang jenis formasi, formasi target.
- Menu baru Simulasi SKB (format resmi, modul per jabatan, soal sendiri/draf AI). Rincian: `docs/10-formasi-dan-skb.md`.

## v3.7: Impor formasi dari PDF
- Agent AI menerima PDF berteks: dibaca di browser, tinjau dan petakan kolom, lalu impor. Rincian dan batasan: `docs/10-formasi-dan-skb.md`.
- Dependensi baru: `pdfjs-dist` (dimuat lazy). Jalankan `npm install` setelah menimpa file.

## v3.8: Formasi dari folder PDF
- Taruh PDF instansi di `formasi-pdf/`, jalankan `npm run formasi:build` (juga otomatis saat `npm run build`). Hasil: `public/formasi/formasi.json`, dimuat Agent AI.
- Pembaca tabel berbasis garis + pemeriksaan jumlah terhadap angka di dokumen. Rincian dan batasan: `docs/11-formasi-pdf-folder.md`.

## v3.9: Referensi kisi-kisi 2026 dan soal tambahan
- Halaman topik memuat "Arah 2026" (resmi vs perkiraan pengamat). 29 soal draf baru untuk topik yang masih tipis. Rincian dan sumber: `docs/12-referensi-kisi-2026.md`.

## v3.10: Bank soal diperluas ke 521 soal
- +254 soal draf mengikuti aspek SK 674/2026; soal hitungan, logika, dan figural dibangkitkan dengan jawaban terverifikasi program, TWK dan TKP ditulis tangan. Rincian dan batasan: `docs/13-bank-soal-v3.10.md`.

## v3.10.1: Penanda verifikasi
- 174 soal yang kuncinya dihitung program kini bertanda "kunci dihitung program" dan tidak lagi disebut draf. Soal TWK, TKP, dan induktif tetap draf sampai ditinjau.
- Bank Soal: tombol "Tandai yang tampil sudah saya tinjau" (berlaku di akun Anda saja) dan lembar tinjau CSV untuk memeriksa soal tulis tangan.
