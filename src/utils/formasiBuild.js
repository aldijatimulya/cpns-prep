// Mengubah hasil pembacaan tabel PDF (pdfGrid.js) menjadi daftar formasi baku + laporan pemeriksaan.
import { jenisKey, normalizeVacancy } from './vacancies.js'

export const KNOWN_INSTANSI = [
  [/\bBPKP\b|badan pengawasan keuangan dan pembangunan/i, 'Badan Pengawasan Keuangan dan Pembangunan'],
  [/badan pemeriksa keuangan|\bBPK\b/i, 'Badan Pemeriksa Keuangan'],
  [/badan siber dan sandi negara|\bBSSN\b/i, 'Badan Siber dan Sandi Negara'],
  [/kejaksaan/i, 'Kejaksaan Republik Indonesia'],
  [/kementerian hak asasi manusia/i, 'Kementerian Hak Asasi Manusia'],
  [/kementerian hukum/i, 'Kementerian Hukum'],
  [/kementerian kelautan dan perikanan/i, 'Kementerian Kelautan dan Perikanan'],
  [/kementerian koperasi/i, 'Kementerian Koperasi'],
  [/mahkamah agung/i, 'Mahkamah Agung Republik Indonesia'],
]
export function detectInstansi(text, fallback = '') {
  const head = String(text).slice(0, 1500)
  let best = null
  for (const [re, name] of KNOWN_INSTANSI) { const m = head.match(re); if (m && (best === null || m.index < best.i)) best = { i: m.index, name } } // yang paling awal muncul = judul
  return best ? best.name : fallback
}

const MONTHS = { januari: 1, februari: 2, maret: 3, april: 4, mei: 5, juni: 6, juli: 7, agustus: 8, september: 9, oktober: 10, november: 11, desember: 12 }
/**
 * Tanggal penutupan pendaftaran dari teks pengumuman. Penulisan bervariasi ("27 November s.d. 21 Desember 2026",
 * "ditutup pada tanggal 21 Desember 2026", dan baris jadwal yang terbungkus), jadi dicoba beberapa pola dan hasilnya
 * diterima hanya bila masuk akal (27 Nov 2026 - 28 Feb 2027). Mengembalikan ISO atau ''.
 */
export function detectDeadline(pageText) {
  const t = pageText.join(' ').replace(/\s+/g, ' ')
  const ok = (d, mo, y) => { const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`; return iso >= '2026-11-27' && iso <= '2027-02-28' ? iso : '' }
  const mon = (s) => MONTHS[String(s).toLowerCase()]
  let m = t.match(/ditutup\s+pada\s+tanggal\s+(\d{1,2})\s+([A-Za-z]+)\s+(20\d\d)/i)
  if (m && mon(m[2])) { const r = ok(m[1], mon(m[2]), m[3]); if (r) return r }
  m = t.match(/pendaftaran\s+seleksi(?:\s+online)?\s*\(?[^0-9]{0,6}(\d{1,2})\s+[A-Za-z]+(?:\s+20\d\d)?\s*(?:s\.?\s?d\.?|sampai(?:\s+dengan)?|-|–)\s*(\d{1,2})\s+([A-Za-z]+)\s+(20\d\d)/i)
  if (m && mon(m[3])) { const r = ok(m[2], mon(m[3]), m[4]); if (r) return r }
  // baris jadwal "Pendaftaran seleksi": ambil penanda "s.d. <tanggal>" yang PALING DEKAT dengan kata itu (baris jadwal sering terbungkus/bercampur)
  let best = null
  for (const w of t.matchAll(/pendaftaran\s+(?:seleksi|online)|pendaftaran\s+dilakukan/gi)) {
    for (const e of t.matchAll(/(?:s\.?\s?d\.?|sampai(?:\s+dengan)?)\s*(\d{1,2})\b(?!\s*(?:Januari|Februari|Maret))/gi)) {
      const dist = Math.abs(e.index - w.index)
      if (dist > 160 || (best && best.dist <= dist)) continue
      const dm = t.slice(e.index, e.index + 220).match(/\b(Desember|Januari|Februari)\s+(20\d\d)/i)
      if (!dm || !mon(dm[1])) continue
      const r = ok(e[1], mon(dm[1]), dm[2])
      if (r) best = { dist, r }
    }
  }
  if (best) return best.r
  return ''
}

/** Jumlah formasi yang tertulis di teks pengumuman ("sebanyak 4.430 formasi", "berjumlah 2.007"). */
export function detectStatedTotal(pageText) {
  const t = pageText.slice(0, 6).join(' ')
  const m = t.match(/(?:sebanyak|berjumlah|sejumlah)\s+([\d.]{2,8})\s*(?:\(|formasi|orang|kebutuhan)/i)
  return m ? Number(m[1].replace(/\./g, '')) : null
}

const SMALL = new Set(['dan', 'di', 'ke', 'dari', 'atau', 'yang', 'untuk', 'pada', 'dengan', 'serta', 'dalam'])
const ACR = new Set(['IPA', 'IPS', 'SLTA', 'SMA', 'SMK', 'SDM', 'APBN', 'APBD', 'DKI', 'IT', 'TIK', 'BSSN', 'BPK', 'BPKP', 'HAM', 'RI', 'MA', 'TNI', 'ASN', 'PNS', 'KDKMP', 'S1', 'S2', 'S3', 'D3', 'D4'])
/** "ANALIS HAK ASASI MANUSIA" -> "Analis Hak Asasi Manusia"; teks campuran huruf besar-kecil dibiarkan. */
export function titleCase(s) {
  const t = String(s).replace(/\s+/g, ' ').trim()
  if (!t || /[a-z]/.test(t)) return t
  return t.split(' ').map((w, i) => {
    const bare = w.replace(/[^A-Za-z0-9]/g, '')
    if (ACR.has(bare) || /^[IVX]+$/.test(bare) || /^[SD]-?\d$/.test(bare) || /^[SD]-?(IV|III|II|I)$/.test(bare)) return w
    const l = w.toLowerCase()
    if (i > 0 && SMALL.has(l)) return l
    return l.replace(/(^|[-/(])([a-z])/g, (_, a, b) => a + b.toUpperCase())
  }).join(' ')
}

const DEG_TOKEN = '(?:S\\s*-?\\s*[123]|D\\s*-?\\s*(?:IV|III|II|I|[1-4])|Profesi|Spesialis|SMA|SMK|SLTA|Madrasah|MA)'
/** Daftar baris sel pendidikan -> entri (satu per program studi), menyambung baris yang terbungkus. */
export function splitPendidikan(lines) {
  let t = lines.join(' ').replace(/\s+/g, ' ')
  t = t.replace(/(^|\s)[-•–]\s+(?=\S)/g, '$1')
  const parts = t.split(new RegExp(`\\s+(?=${DEG_TOKEN}\\b(?!\\s*[-/]\\s*\\d))`, 'i'))
  const out = []
  for (let p of parts) {
    p = p.replace(/[\s/;,]+$/g, '').replace(/^[\s/;,-]+/g, '').trim()
    if (p && !out.includes(p)) out.push(p)
  }
  return out
}

/** Jenjang dari awalan entri pendidikan. */
export function degreeOf(entry) {
  const t = entry.trim()
  let m = t.match(/^S\s*-?\s*([123])\b/i)
  if (m) return `S${m[1]}`
  m = t.match(/^D\s*-?\s*(IV|III|II|I|[1-4])\b/i)
  if (m) return `D${{ I: '1', II: '2', III: '3', IV: '4' }[m[1].toUpperCase()] ?? m[1]}`
  if (/^(SMA|SMK|SLTA|MA\b|Madrasah)/i.test(t)) return 'SMA'
  if (/^Profesi|^Spesialis/i.test(t)) return 'PROFESI'
  return ''
}

const JENIS_LABEL = { umum: 'Umum', cumlaude: 'Cum Laude', disabilitas: 'Disabilitas', papua: 'Putra/Putri Papua', diaspora: 'Diaspora', olahraga: 'Olahragawan Berprestasi' }
const cleanJabatan = (s) => titleCase(String(s).replace(/\s*\((JF|Japel)\)\s*/gi, ' ').replace(/^(JF|Japel|Jabatan Fungsional|Jabatan Pelaksana)\s+/i, '').replace(/\s*-\s+/g, ' - ').replace(/\s+/g, ' ').trim())
const cleanLokasi = (lines) => titleCase((lines ?? []).join(' ').replace(/\s*\/\s*/g, ', ').replace(/\s+/g, ' ').replace(/,\s*,/g, ',').replace(/^,|,$/g, '').trim())

/**
 * Tabel hasil extractFormasiTables -> lowongan baku.
 * opts: { instansi, pages:[...], lokasi, tutup, file }
 */
export function buildVacancies(table, opts) {
  const { instansi, file = '' } = opts
  const allowed = opts.pages ? new Set(opts.pages) : null
  const items = []
  const warnings = []
  let sum = 0
  for (const r of table.rows) {
    if (allowed && !allowed.has(r.page)) continue
    const ent = splitPendidikan(r.txt.pendidikan ?? [])
    const jenisText = (r.txt.jenisformasi ?? []).join(' ').trim()
    if (!r.jabatan || (!ent.length && !(jenisText && r.total > 0))) continue
    const jabatan = cleanJabatan(r.jabatan)
    const degrees = [...new Set(ent.map(degreeOf).filter(Boolean))]
    const jurusan = ent.map((e) => titleCase(e.replace(/\*+/g, '').replace(/\s+/g, ' ').trim()))
    const lokasi = cleanLokasi(r.txt.lokasi) || opts.lokasi || ''
    const kode = (r.txt.kode ?? []).join(' ').trim()
    const variants = []
    for (const [role, label] of Object.entries(JENIS_LABEL)) if (r.kuota[role] > 0) variants.push({ jenis: label, kuota: r.kuota[role] })
    if (!variants.length && r.total > 0) variants.push({ jenis: titleCase(jenisText) || 'Umum', kuota: r.total })
    if (!variants.length) continue
    const calc = variants.reduce((a, v) => a + v.kuota, 0)
    if (r.total != null && r.total !== calc) warnings.push(`${file} hlm ${r.page} "${jabatan}": jumlah ${r.total} != rincian ${calc}`)
    for (const v of variants) {
      const raw = {
        instansi, jabatan, lokasi, jenjang: degrees.join(';') || '', jurusan: jurusan.join(';'), kuota: v.kuota, jenis_formasi: v.jenis,
        tanggal_tutup: opts.tutup ?? '', catatan: kode ? `Kode formasi: ${kode}` : '',
      }
      const nv = normalizeVacancy(raw)
      if (!nv) continue
      nv.jenis_key = jenisKey(v.jenis)
      nv.id = `${nv.id}-${file.replace(/\W+/g, '').slice(0, 6)}-${r.page}-${r.no ?? 0}-${v.jenis.slice(0, 3)}`.toLowerCase()
      nv.sumber = file
      items.push(nv)
      sum += v.kuota
    }
  }
  return { items, sum, warnings }
}

/** Satu berkas: tabel + teks halaman -> { instansi, items, report }. */
export function processDocument(table, file, config = {}) {
  const instansi = config.instansi || detectInstansi(table.pageText.slice(0, 2).join(' '), file.replace(/\.pdf$/i, ''))
  const tutup = config.tutup || detectDeadline(table.pageText)
  const { items, sum, warnings } = buildVacancies(table, { instansi, pages: config.pages, lokasi: config.lokasi, tutup, file })
  const stated = detectStatedTotal(table.pageText)
  const candidates = [...new Set([stated, ...table.declared.map((d) => d.total)].filter((x) => x != null && x > 0))]
  const status = items.length === 0 ? 'tanpa-tabel' : candidates.includes(sum) ? 'cocok' : 'periksa'
  return { instansi, items, tutup, report: { file, pages: table.pages, formasi: items.length, kuota: sum, statedTotal: stated, declaredTotals: candidates, status, warnings: warnings.slice(0, 8), warningCount: warnings.length } }
}
