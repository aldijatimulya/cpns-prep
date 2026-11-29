// Membaca tabel formasi dari PDF berteks (bukan hasil scan) di browser, tanpa mengunggah ke server.
// Cara kerja: kumpulkan potongan teks beserta posisinya, cari baris judul kolom, tetapkan tiap teks ke kolomnya
// berdasarkan posisi horizontal, lalu gabungkan baris lanjutan (teks yang terbungkus) ke baris datanya.
// Hasilnya hanya perkiraan: pengguna selalu meninjau dan memetakan kolom sebelum diimpor.
import { ALIASES, columnMap, extractDegrees, jenisKey, normalizeVacancy, stripDegree } from './vacancies.js'

export const MAX_PAGES = 300
const HEADER_WORDS = /jabatan|pendidikan|kualifikasi|formasi|kebutuhan|lokasi|penempatan|instansi|umum|disabilitas|jumlah|cum\s*laude|diaspora|papua|unit\s*kerja/i
const JENIS_COL = /umum|cum\s*laude|disabilitas|diaspora|papua|olahraga/i
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')

/** Satu halaman -> baris-baris {y, items:[{x, x2, str}]} (atas ke bawah), tanpa margin atas/bawah (header/footer halaman). */
async function pageLines(page) {
  const vp = page.getViewport({ scale: 1 })
  const tc = await page.getTextContent()
  const items = tc.items
    .filter((it) => typeof it.str === 'string' && it.str.trim())
    .map((it) => ({ x: it.transform[4], y: it.transform[5], x2: it.transform[4] + (it.width || 0), h: it.height || Math.abs(it.transform[3]) || 8, str: it.str.replace(/\s+/g, ' ').trim() }))
    .filter((it) => it.y > vp.height * 0.07 && it.y < vp.height * 0.95)
  items.sort((a, b) => b.y - a.y || a.x - b.x)
  const lines = []
  for (const it of items) {
    const last = lines[lines.length - 1]
    if (last && Math.abs(last.y - it.y) <= Math.max(2.5, it.h * 0.4)) last.items.push(it)
    else lines.push({ y: it.y, h: it.h, items: [it] })
  }
  for (const l of lines) l.items.sort((a, b) => a.x - b.x)
  return lines
}

/** Gabungkan potongan teks sebaris menjadi sel: celah lebar = batas kolom. */
function toCells(line) {
  const cells = []
  for (const it of line.items) {
    const c = cells[cells.length - 1]
    if (c && it.x - c.x2 <= Math.max(5, line.h * 0.9)) { c.text += `${it.x - c.x2 > 1 ? ' ' : ''}${it.str}`; c.x2 = it.x2 } else cells.push({ x: it.x, x2: it.x2, text: it.str })
  }
  return cells
}

const headerScore = (cells) => cells.filter((c) => HEADER_WORDS.test(c.text)).length

/**
 * Baca PDF. `pdfjs` = modul pdfjs-dist yang sudah dimuat (diberikan pemanggil agar mudah diuji).
 * Mengembalikan { headers, rows, pageCount, textChars, hasHeader }.
 */
export async function extractPdfTable(data, pdfjs) {
  const doc = await pdfjs.getDocument({ data, useSystemFonts: true, isEvalSupported: false }).promise
  const pageCount = Math.min(doc.numPages, MAX_PAGES)
  const pages = []
  let textChars = 0
  for (let p = 1; p <= pageCount; p += 1) {
    const lines = await pageLines(await doc.getPage(p))
    for (const l of lines) textChars += l.items.reduce((a, i) => a + i.str.length, 0)
    pages.push(lines)
  }
  await doc.destroy?.()
  if (textChars < 40) return { headers: [], rows: [], pageCount, textChars, hasHeader: false }

  // 1) baris judul kolom: baris dengan paling banyak sel berkata kunci (minimal 3), dilanjutkan baris judul yang terbungkus.
  let header = null
  for (const lines of pages) {
    for (let i = 0; i < lines.length && !header; i += 1) {
      const cells = toCells(lines[i])
      if (cells.length >= 3 && headerScore(cells) >= 3) {
        const cols = cells.map((c) => ({ ...c }))
        let j = i + 1
        while (j < lines.length && j < i + 3) {
          const nx = toCells(lines[j])
          const firstIsNo = nx.length && /^\d{1,4}\.?$/.test(nx[0].text) && nx[0].x < cols[0].x2 + 5
          const within = nx.every((c) => cols.some((k) => c.x < k.x2 + 4 && c.x2 > k.x - 4))
          if (firstIsNo || !within || lines[j - 1].y - lines[j].y > lines[j].h * 2.2) break
          for (const c of nx) { const k = cols.reduce((b, k2) => (Math.abs((c.x + c.x2) / 2 - (k2.x + k2.x2) / 2) < Math.abs((c.x + c.x2) / 2 - (b.x + b.x2) / 2) ? k2 : b)); k.text = `${k.text} ${c.text}`; k.x = Math.min(k.x, c.x); k.x2 = Math.max(k.x2, c.x2) }
          j += 1
        }
        header = { cols, norm: cols.map((c) => slug(c.text)).join('|') }
      }
    }
    if (header) break
  }

  if (!header) {
    // Tanpa judul kolom: ambil baris yang punya >= 2 sel, kolom diberi nama generik.
    const rows = pages.flat().map((l) => toCells(l).map((c) => c.text)).filter((r) => r.length >= 2)
    const w = Math.max(0, ...rows.map((r) => r.length))
    return { headers: Array.from({ length: w }, (_, i) => `Kolom ${i + 1}`), rows: rows.map((r) => [...r, ...Array(w - r.length).fill('')]), pageCount, textChars, hasHeader: false }
  }

  // 2) baris isi tabel (setelah judul; judul yang diulang tiap halaman dibuang)
  const isHeaderLine = (cells) => cells.filter((c) => HEADER_WORDS.test(c.text)).length >= 3
  const cols = header.cols
  const hasNo = /^(no|nomor)\.?$/i.test(cols[0].text.trim())
  const body = []
  let started = false
  for (const lines of pages) {
    let hdrLine = null // baris judul terakhir; baris lanjutan judul (teks judul yang terbungkus) ikut dibuang
    let skipped = 0
    for (const line of lines) {
      const cells = toCells(line)
      const text = cells.map((c) => c.text).join(' ')
      if (isHeaderLine(cells)) {
        // potongan judul yang terbungkus bisa berada tepat DI ATAS baris judul utama (sel diratakan tengah): buang dari isi
        for (let n = 0; n < 2 && body.length; n += 1) {
          const last = body[body.length - 1]
          if (last.gap || last.y - line.y > line.h * 1.6) break
          const lc = toCells(last)
          if (!lc.every((c) => HEADER_WORDS.test(c.text) && cols.some((k) => c.x < k.x2 + 4 && c.x2 > k.x - 4))) break
          body.pop()
        }
        started = true; hdrLine = line; skipped = 0; body.push({ gap: true }); continue // judul (termasuk yang diulang)
      }
      if (hdrLine && hasNo && skipped < 2 && hdrLine.y - line.y < line.h * 2.4 && !/^\d{1,4}\.?$/.test(cells[0]?.text ?? '') && cells.every((c) => cols.some((k) => c.x < k.x2 + 4 && c.x2 > k.x - 4))) { hdrLine = line; skipped += 1; continue }
      hdrLine = null
      if (!started || /^(halaman|page|hal\.?)\s*\d+/i.test(text) || /^\d+\s*(\/|dari|of)\s*\d+$/i.test(text)) continue
      body.push(line)
    }
  }
  const dataLines = body.filter((l) => !l.gap)

  // 3) batas kolom dari ruang kosong vertikal yang tidak pernah terisi teks di isi tabel (profil proyeksi).
  const left = Math.floor(Math.min(cols[0].x, ...dataLines.flatMap((l) => l.items.map((i) => i.x))))
  const right = Math.ceil(Math.max(cols.at(-1).x2, ...dataLines.flatMap((l) => l.items.map((i) => i.x2))))
  const cov = new Array(Math.max(1, right - left + 1)).fill(0)
  for (const l of dataLines) {
    const seen = new Set()
    for (const it of l.items) for (let x = Math.floor(it.x) - left; x <= Math.ceil(it.x2) - left; x += 1) if (x >= 0 && x < cov.length) seen.add(x)
    for (const x of seen) cov[x] += 1
  }
  const thr = Math.max(1, Math.floor(dataLines.length * 0.03))
  const seps = []
  for (let x = 0; x < cov.length;) {
    if (cov[x] <= thr) { let e = x; while (e + 1 < cov.length && cov[e + 1] <= thr) e += 1; if (e - x + 1 >= 4 && x > 0 && e < cov.length - 1) seps.push(left + (x + e) / 2); x = e + 1 } else x += 1
  }
  const blockOf = (xc) => { let k = 0; while (k < seps.length && xc >= seps[k]) k += 1; return k }
  const blockRange = (k) => [k === 0 ? left : seps[k - 1], k === seps.length ? right : seps[k]]
  // tiap blok -> judul kolom dengan tumpang tindih terbesar (atau terdekat)
  const blockToCol = Array.from({ length: seps.length + 1 }, (_, k) => {
    const [a0, b0] = blockRange(k)
    let best = 0
    let bestOv = -1
    cols.forEach((c, i) => { const ov = Math.min(b0, c.x2) - Math.max(a0, c.x); const score = ov > 0 ? ov : -Math.abs((a0 + b0) / 2 - (c.x + c.x2) / 2); if (score > bestOv || bestOv < 0 && score > bestOv) { bestOv = score; best = i } })
    return best
  })
  const colOf = (it) => blockToCol[blockOf((it.x + it.x2) / 2)]

  // 4) tetapkan potongan teks ke kolom; baris data baru dimulai oleh nomor urut (bila ada kolom No) atau jarak vertikal.
  const rows = []
  let cur = null
  let prev = null
  for (const line of body) {
    if (line.gap) { prev = null; continue }
    const byCol = Array(cols.length).fill('')
    for (const it of line.items) { const k = colOf(it); byCol[k] = byCol[k] ? `${byCol[k]} ${it.str}` : it.str }
    const startsRow = hasNo ? /^\d{1,4}\.?$/.test(byCol[0].trim()) : !prev || !cur || prev.y - line.y > line.h * 1.9
    if (startsRow) { cur = byCol.map((t) => [t].filter(Boolean)); rows.push(cur) } else if (cur) byCol.forEach((t, k) => { if (t) cur[k].push(t) })
    prev = line
  }
  // sel -> teks; baris lanjutan digabung spasi, kecuali berawalan penanda butir/akhiran titik koma.
  const join = (parts) => parts.reduce((acc, t, i) => (i === 0 ? t : /^[-•*]|^\d+[.)]\s/.test(t) || /[;,]$/.test(parts[i - 1]) ? `${acc}\n${t}` : `${acc} ${t}`), '')
  return { headers: cols.map((c) => c.text.trim()), rows: rows.map((r) => r.map(join)), pageCount, textChars, hasHeader: true }
}

/** Saran pemetaan kolom dari teks judulnya. Nilai: '', instansi, jabatan, lokasi, jurusan, jenjang, kuota, jenis, jeniskuota. */
export function suggestMapping(headers) {
  const used = new Set()
  const out = headers.map((h) => {
    const s = slug(h)
    if (!s || /^(no|nomor)$/.test(s)) return ''
    for (const [std, al] of Object.entries(ALIASES)) {
      if (!['instansi', 'jabatan', 'lokasi', 'jurusan', 'jenjang', 'kuota', 'jenis'].includes(std)) continue
      if (al.includes(s) && !used.has(std)) { used.add(std); return std }
    }
    if (/jabatan/.test(s) && !used.has('jabatan')) { used.add('jabatan'); return 'jabatan' }
    if (/pendidikan|kualifikasi|jurusan|prodi/.test(s) && !used.has('jurusan')) { used.add('jurusan'); return 'jurusan' }
    if (/lokasi|penempatan|unit_kerja/.test(s) && !used.has('lokasi')) { used.add('lokasi'); return 'lokasi' }
    if (JENIS_COL.test(h)) return 'jeniskuota'
    if (/jumlah|total|kebutuhan|formasi/.test(s) && !used.has('kuota')) { used.add('kuota'); return 'kuota' }
    return ''
  })
  // bila ada kolom kuota per jenis, kolom jumlah total tidak dipakai agar tidak dobel
  if (out.includes('jeniskuota') && out.includes('kuota')) out[out.indexOf('kuota')] = ''
  return out
}

const numOf = (t) => { const m = String(t ?? '').match(/\d[\d.]*/); return m ? Number(m[0].replace(/\./g, '')) : null }
const SPLIT_DEGREE = /(?=\b(?:S\s*-?\s*[123]|D\s*-?\s*(?:IV|III|II|I|[1-4]))\b[\s.:-])/i

/** Ubah baris tabel + pemetaan kolom menjadi lowongan baku. defaults: { instansi, lokasi }. */
export function pdfRowsToVacancies(headers, rows, mapping, defaults = {}) {
  const idx = (m) => mapping.indexOf(m)
  const jabCol = idx('jabatan')
  if (jabCol < 0) return { items: [], skipped: rows.length, error: 'Tentukan kolom Jabatan.' }
  const jenisCols = mapping.map((m, i) => (m === 'jeniskuota' ? i : -1)).filter((i) => i >= 0)
  const items = []
  const seen = new Set()
  let skipped = 0
  for (const r of rows) {
    const jabatan = String(r[jabCol] ?? '').replace(/\s+/g, ' ').trim()
    if (!jabatan || /^(jumlah|total)\b/i.test(jabatan) || /^\d+$/.test(jabatan)) { skipped += 1; continue }
    let pend = idx('jurusan') >= 0 ? String(r[idx('jurusan')] ?? '') : ''
    pend = pend.split('\n').flatMap((p) => (p.split(SPLIT_DEGREE).length > 1 ? p.split(SPLIT_DEGREE) : [p])).map((p) => p.replace(/\s+/g, ' ').trim().replace(/[;,]$/, '')).filter(Boolean)
    const base = {
      instansi: (idx('instansi') >= 0 ? r[idx('instansi')] : '') || defaults.instansi || '',
      jabatan,
      lokasi: (idx('lokasi') >= 0 ? r[idx('lokasi')] : '') || defaults.lokasi || '',
      jurusan: pend.join(';'),
      jenjang: idx('jenjang') >= 0 ? r[idx('jenjang')] : '',
    }
    const variants = jenisCols.length
      ? jenisCols.map((c) => ({ jenis_formasi: headers[c], kuota: numOf(r[c]) })).filter((v) => v.kuota > 0)
      : [{ jenis_formasi: idx('jenis') >= 0 ? r[idx('jenis')] : 'Umum', kuota: idx('kuota') >= 0 ? numOf(r[idx('kuota')]) : null }]
    if (!variants.length) { skipped += 1; continue }
    for (const v of variants) {
      const nv = normalizeVacancy({ ...base, ...v })
      if (!nv || seen.has(nv.id)) { skipped += 1; continue }
      seen.add(nv.id)
      items.push(nv)
    }
  }
  return { items, skipped, error: items.length ? '' : 'Tidak ada baris formasi yang valid. Periksa pemetaan kolom, dan isi Instansi bila PDF tidak punya kolom instansi.' }
}

export { extractDegrees, jenisKey, stripDegree, columnMap }
