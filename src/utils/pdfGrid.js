// Pembaca tabel PDF berbasis GARIS TABEL (grid). Tabel pengumuman formasi instansi umumnya memiliki garis sel,
// jadi baris dan kolom ditentukan dari garis, bukan dari tebakan posisi teks. Murni (tanpa DOM): pdfjs diberikan pemanggil,
// sehingga bisa dipakai di Node (skrip folder) maupun browser.

const TOL = 1.6
const ROLE_PATTERNS = [
  ['no', /^(no\.?|nomor)$/i],
  ['kode', /^kode/i],
  ['jabatan', /jabatan/i],
  ['pendidikan', /kualifikasi|pendidikan|program studi|prodi/i],
  ['umum', /^umum$/i],
  ['cumlaude', /cum\s*laude|lulusan\s*terbaik|^terbaik$/i],
  ['disabilitas', /disabilitas/i],
  ['papua', /papua/i],
  ['diaspora', /diaspora/i],
  ['olahraga', /olahraga/i],
  ['total', /^(jumlah|total)/i],
  ['lokasi', /lokasi|penempatan|unit kerja/i],
  ['jenisformasi', /^(jenis )?formasi$/i],
]
export const JENIS_ROLES = ['umum', 'cumlaude', 'disabilitas', 'papua', 'diaspora', 'olahraga']
const roleOf = (s) => {
  const t = String(s).replace(/\s+/g, ' ').trim()
  if (/kebutuhan\/formasi|alokasi cpns|penetapan kebutuhan|jenis kebutuhan|jenis formasi\b.*khusus/i.test(t) && !/^(no|jumlah)/i.test(t)) return null
  for (const [r, re] of ROLE_PATTERNS) if (re.test(t)) return r
  return null
}

const num = (n) => Math.round(n * 10) / 10
const applyM = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]

/** Satu halaman -> { width, height, items, hlines, vlines }. Garis = persegi panjang tipis yang diisi, atau segmen lurus yang digoreskan. */
export async function readPage(page, pdfjs) {
  const vp = page.getViewport({ scale: 1 })
  const tc = await page.getTextContent()
  const items = []
  for (const it of tc.items) {
    if (typeof it.str !== 'string' || !it.str.trim()) continue
    const [a, b, c, d, e, f] = it.transform
    const len = it.width || 0
    const hgt = it.height || Math.hypot(c, d) || 8
    const dl = Math.hypot(a, b) || 1
    const ux = a / dl, uy = b / dl // arah tulisan
    const vx = -uy, vy = ux // arah "atas" huruf
    const cx = e + ux * len / 2 + vx * hgt / 2
    const cy = f + uy * len / 2 + vy * hgt / 2
    items.push({ str: it.str.replace(/\s+/g, ' ').trim(), x: e, y: f, cx, cy, w: len, h: hgt, rot: Math.abs(uy) > 0.7 })
  }
  const OPS = pdfjs.OPS
  const ol = await page.getOperatorList()
  const FILL = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke].filter((x) => x != null))
  const STROKE = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke].filter((x) => x != null))
  const hl = []
  const vl = []
  let ctm = [1, 0, 0, 1, 0, 0]
  const stack = []
  const addRect = (x0, y0, x1, y1) => {
    const w = x1 - x0, h = y1 - y0
    if (Math.min(w, h) <= 1.6 && Math.max(w, h) >= 6) { if (w >= h) hl.push({ y: (y0 + y1) / 2, x0, x1 }); else vl.push({ x: (x0 + x1) / 2, y0, y1 }) }
  }
  for (let i = 0; i < ol.fnArray.length; i += 1) {
    const f = ol.fnArray[i], a = ol.argsArray[i]
    if (f === OPS.save) stack.push(ctm)
    else if (f === OPS.restore) ctm = stack.pop() ?? ctm
    else if (f === OPS.transform) ctm = mul(ctm, a)
    else if (f === OPS.constructPath) {
      const paint = a[0]
      const paintsLine = FILL.has(paint) || STROKE.has(paint)
      if (!paintsLine) continue
      const mm = a[2]
      const data = a[1]?.[0]
      if (data && typeof data === 'object') {
        const arr = Array.isArray(data) || ArrayBuffer.isView(data) ? Array.from(data) : Object.values(data)
        // jalur: 0 moveTo(x,y), 1 lineTo(x,y), 4 closePath. Persegi panjang = move + 3 line + close; garis = move + line.
        const pts = []
        let k = 0
        while (k < arr.length) {
          const op = arr[k]
          if (op === 0 || op === 1) { pts.push([arr[k + 1], arr[k + 2]]); k += 3 } else if (op === 2) k += 7; else if (op === 3) k += 5; else k += 1
        }
        if (STROKE.has(paint) && !FILL.has(paint) && pts.length === 2) {
          const [p, q] = pts.map(([x, y]) => applyM(ctm, x, y))
          if (Math.abs(p[1] - q[1]) <= 0.6) hl.push({ y: (p[1] + q[1]) / 2, x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]) })
          else if (Math.abs(p[0] - q[0]) <= 0.6) vl.push({ x: (p[0] + q[0]) / 2, y0: Math.min(p[1], q[1]), y1: Math.max(p[1], q[1]) })
          continue
        }
      }
      if (mm && FILL.has(paint)) {
        const c1 = applyM(ctm, mm[0], mm[1]), c2 = applyM(ctm, mm[2], mm[3])
        addRect(Math.min(c1[0], c2[0]), Math.min(c1[1], c2[1]), Math.max(c1[0], c2[0]), Math.max(c1[1], c2[1]))
      }
    }
  }
  // gabungkan garis sejajar yang berimpit/bersambung
  const mergeH = (lines) => {
    const out = []
    for (const l of lines.sort((p, q) => p.y - q.y || p.x0 - q.x0)) {
      const m = out.find((o) => Math.abs(o.y - l.y) <= TOL && l.x0 <= o.x1 + 2 && l.x1 >= o.x0 - 2)
      if (m) { m.x0 = Math.min(m.x0, l.x0); m.x1 = Math.max(m.x1, l.x1) } else out.push({ ...l })
    }
    return out
  }
  const mergeV = (lines) => {
    const out = []
    for (const l of lines.sort((p, q) => p.x - q.x || p.y0 - q.y0)) {
      const m = out.find((o) => Math.abs(o.x - l.x) <= TOL && l.y0 <= o.y1 + 2 && l.y1 >= o.y0 - 2)
      if (m) { m.y0 = Math.min(m.y0, l.y0); m.y1 = Math.max(m.y1, l.y1) } else out.push({ ...l })
    }
    return out
  }
  return { width: vp.width, height: vp.height, items, hlines: mergeH(hl), vlines: mergeV(vl) }
}

/**
 * Halaman -> baris tabel. Baris = pita antar garis mendatar YANG SELEBAR TABEL (garis pendek di dalam judul bertingkat
 * tidak memecah baris). Tiap pita punya batas kolom dari garis tegak yang memotongnya; pita tanpa garis tegak di dalam
 * ditandai `span` (judul bagian, mis. "TENAGA TEKNIS").
 */
export function bandsOf(pg) {
  const lines = pg.hlines.filter((l) => l.x1 - l.x0 >= 120).sort((a, b) => b.y - a.y)
  if (lines.length < 2) return []
  // kelompokkan garis yang rentang x-nya sama (satu tabel)
  const groups = []
  for (const l of lines) {
    const g = groups.find((q) => Math.abs(q.x0 - l.x0) <= 3 && Math.abs(q.x1 - l.x1) <= 3)
    if (g) g.lines.push(l); else groups.push({ x0: l.x0, x1: l.x1, lines: [l] })
  }
  const widest = Math.max(...groups.map((g) => g.x1 - g.x0))
  const bands = []
  // kelompok yang lebih sempit tapi satu tepi kanan dan berada di dalam rentang vertikal kelompok lebar = garis antarbaris sel kiri yang digabung
  groups.sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0))
  const swallowed = new Set()
  for (const g of groups) {
    if (swallowed.has(g)) continue
    const top = g.lines[0].y, bot = g.lines[g.lines.length - 1].y
    for (const h of groups) if (h !== g && !swallowed.has(h) && h.x0 > g.x0 + 3 && h.x1 >= g.x1 - 3 && h.lines.every((l) => l.y <= top + 3 && l.y >= bot - 3)) swallowed.add(h)
  }
  for (const g of groups) {
    if (swallowed.has(g) || g.lines.length < 2 || g.x1 - g.x0 < widest * 0.6) continue
    const ys = g.lines.map((l) => l.y)
    // sel kiri yang digabung (mis. No dan Jabatan) membuat garis antarbaris hanya tampak di kolom kanan: garis yang mencapai tepi kanan tabel
    // dan menutupi >= 50% lebar juga dihitung sebagai pemisah baris
    const w = g.x1 - g.x0
    for (const l of pg.hlines) {
      if (l.x0 > g.x0 + 3 && l.x1 >= g.x1 - 3 && l.x1 - l.x0 >= w * 0.5 && l.y < g.lines[0].y - 3 && l.y > g.lines[g.lines.length - 1].y - 3 && !ys.some((y) => Math.abs(y - l.y) <= TOL)) ys.push(l.y)
    }
    ys.sort((a, b) => b - a)
    const lastY = ys[ys.length - 1]
    const openV = pg.vlines.filter((v) => v.x >= g.x0 - 2 && v.x <= g.x1 + 2 && v.y1 >= lastY - 1 && v.y0 < lastY - 8)
    if (openV.length >= 2) ys.push(Math.min(...openV.map((v) => v.y0))) // baris terakhir tanpa garis bawah: berlanjut ke halaman berikutnya
    for (let i = 0; i + 1 < ys.length; i += 1) {
      const top = ys[i], bot = ys[i + 1]
      if (top - bot < 5) continue
      const mid = (top + bot) / 2
      const xs = pg.vlines.filter((v) => v.y0 - 1 <= mid && v.y1 + 1 >= mid && v.x >= g.x0 - 2 && v.x <= g.x1 + 2).map((v) => v.x).sort((a, b) => a - b)
      const edges = [g.x0, ...xs.filter((x) => x > g.x0 + 2 && x < g.x1 - 2), g.x1]
      const its = pg.items.filter((t) => t.cy < top + 0.5 && t.cy > bot - 0.5 && t.cx > g.x0 - 2 && t.cx < g.x1 + 2)
      bands.push({ top, bot, x0: g.x0, x1: g.x1, edges, items: its, span: edges.length <= 2, vlines: pg.vlines })
    }
  }
  return bands.sort((a, b) => b.top - a.top)
}

const cellText = (items) => {
  // gabungkan item satu kolom: urut atas->bawah, lalu kiri->kanan; satu baris visual = satu elemen
  const lines = []
  for (const t of [...items].sort((p, q) => q.cy - p.cy || p.cx - q.cx)) {
    const l = lines[lines.length - 1]
    if (l && Math.abs(l.cy - t.cy) <= Math.max(2.2, t.h * 0.45) && !t.rot) { l.parts.push(t); } else lines.push({ cy: t.cy, parts: [t] })
  }
  return lines.map((l) => l.parts.sort((p, q) => p.cx - q.cx).map((p) => p.str).join(' ').replace(/\s+/g, ' ').trim()).filter(Boolean)
}

/** Tabel tanpa garis tegak dalam: tentukan batas kolom dari ruang kosong vertikal yang tidak pernah terisi teks. */
function inferEdges(bands) {
  if (bands.length < 3 || bands.filter((b) => b.span).length < bands.length * 0.7) return
  const body = bands.slice(1).flatMap((b) => b.items.filter((t) => !t.rot))
  if (body.length < 6) return
  const x0 = Math.floor(bands[0].x0), x1 = Math.ceil(bands[0].x1)
  const cov = new Array(x1 - x0 + 1).fill(0)
  const bandCount = bands.length - 1
  for (const b of bands.slice(1)) {
    const seen = new Set()
    for (const t of b.items) for (let x = Math.floor(t.x) - x0; x <= Math.ceil(t.x + t.w) - x0; x += 1) if (x >= 0 && x < cov.length) seen.add(x)
    for (const x of seen) cov[x] += 1
  }
  const thr = Math.max(1, Math.floor(bandCount * 0.05))
  const seps = []
  for (let x = 0; x < cov.length;) {
    if (cov[x] <= thr) { let e = x; while (e + 1 < cov.length && cov[e + 1] <= thr) e += 1; if (e - x + 1 >= 5 && x > 2 && e < cov.length - 3) seps.push(x0 + (x + e) / 2); x = e + 1 } else x += 1
  }
  if (!seps.length) return
  for (const b of bands) { b.edges = [b.x0, ...seps, b.x1]; b.span = false; b.inferred = true }
}

/** Header: pita-pita teratas yang berisi kata judul. Mengembalikan peta peran -> rentang x [x0,x1] (sel terkecil yang memuat judulnya). */
function findHeader(bands) {
  let last = -1
  const startsData = (b) => b.items.some((t) => /^\d{1,4}\.?$/.test(t.str) && t.cx < b.x0 + (b.x1 - b.x0) * 0.15 && !t.rot)
  for (let i = 0; i < Math.min(bands.length, 5); i += 1) {
    if (i > 0 && startsData(bands[i])) break // pita pertama yang memuat nomor urut = baris data pertama
    const hasRole = bands[i].items.some((t) => roleOf(t.str))
    if (hasRole) last = i
    else if (last >= 0) break
  }
  if (last < 0) return null
  const roles = {}
  const ranges = []
  for (let i = 0; i <= last; i += 1) {
    const b = bands[i]
    for (const t of b.items) {
      const r = roleOf(t.str)
      if (!r) continue
      // rentang kolom = jarak antar garis tegak terdekat yang memotong tinggi teks judul (mengikuti sel gabungan)
      const cross = b.inferred ? b.edges : b.vlines.filter((v) => v.y0 - 1 <= t.cy && v.y1 + 1 >= t.cy && v.x >= b.x0 - 2 && v.x <= b.x1 + 2).map((v) => v.x)
      const left = cross.filter((x) => x <= t.cx).sort((p, q) => q - p)[0] ?? b.x0
      const right = cross.filter((x) => x >= t.cx).sort((p, q) => p - q)[0] ?? b.x1
      const lo = left, hi = right
      if (b.span && r !== 'jabatan') continue
      ranges.push({ role: r, lo, hi })
    }
  }
  for (const { role, lo, hi } of ranges) {
    const cur = roles[role]
    if (!cur || hi - lo < cur[1] - cur[0]) roles[role] = [lo, hi]
  }
  // peran 'jenisformasi' yang melebar menutupi kolom jenis (judul kelompok) dibuang
  if (roles.jenisformasi && JENIS_ROLES.some((r) => roles[r])) delete roles.jenisformasi
  if (!roles.jabatan) return null
  let bottom = Infinity
  for (let i = 0; i <= last; i += 1) for (const t of bands[i].items) if (roleOf(t.str)) bottom = Math.min(bottom, t.cy - (t.rot ? t.w : t.h) / 2)
  return { roles, last, bottom: bottom - 1 }
}

const NUM = /^\d{1,3}(?:[.,]\d{3})*$|^-$|^–$/
const toInt = (s) => { const t = String(s ?? '').trim(); if (!t || /^[-–]+$/.test(t)) return 0; const m = t.match(/\d[\d.]*/); return m ? Number(m[0].replace(/\./g, '')) : null }

/**
 * Baca semua tabel formasi dari PDF.
 * Mengembalikan { rows, pages } dengan rows = [{ page, no, jabatan, pendidikan:[...], kuota:{umum,...}, total, lokasi, jenisText, section, raw }].
 * Baris lanjutan (tanpa jabatan dan angka, mis. sambungan daftar pendidikan di halaman berikutnya) digabung ke baris sebelumnya.
 */
export async function extractFormasiTables(data, pdfjs, { maxPages = 400 } = {}) {
  const doc = await pdfjs.getDocument({ data, useSystemFonts: true, isEvalSupported: false, verbosity: 0 }).promise
  const n = Math.min(doc.numPages, maxPages)
  const rows = []
  const declared = [] // baris "JUMLAH" yang tertulis di dokumen (untuk pemeriksaan)
  const tables = [] // ringkasan per halaman (untuk laporan)
  const pageText = [] // teks tiap halaman (deteksi instansi dan tanggal)
  let roles = null
  let sig = null
  let section = ''
  let cur = null
  let lastJab = null
  for (let p = 1; p <= n; p += 1) {
    const pg = await readPage(await doc.getPage(p), pdfjs)
    pageText.push([...pg.items].sort((a, b) => b.cy - a.cy || a.cx - b.cx).map((i) => i.str).join(' '))
    const bands = bandsOf(pg)
    if (!bands.length) continue
    inferEdges(bands)
    const hdr = findHeader(bands)
    const pageSig = `${Math.round(bands[0].x0 / 4)}-${Math.round(bands[0].x1 / 4)}`
    let start = 0
    if (hdr) {
      roles = hdr.roles; sig = pageSig; start = hdr.last + 1
      // teks isi (mis. sambungan daftar pendidikan) bisa berada di pita yang sama dengan judul: pisahkan di bawah teks judul terendah
      const hb = hdr.bottom
      const hb_band = bands[hdr.last]
      const body = hb_band.items.filter((t) => t.cy + (t.rot ? t.w : t.h) / 2 <= hb + 0.5 && !roleOf(t.str))
      if (body.length) { bands.splice(hdr.last + 1, 0, { ...hb_band, top: hb, items: body, span: false }); }
    } else if (!roles || sig !== pageSig) { tables.push({ page: p, skipped: true }); continue }
    tables.push({ page: p, roles: Object.keys(roles).join(',') })
    for (let i = start; i < bands.length; i += 1) {
      const b = bands[i]
      if (!b.items.length) continue
      if (b.span) { section = cellText(b.items).join(' '); continue }
      const cells = {}
      for (const t of b.items) {
        let best = null
        for (const [role, [lo, hi]] of Object.entries(roles)) if (t.cx >= lo - 1 && t.cx <= hi + 1 && (!best || hi - lo < best[1])) best = [role, hi - lo]
        if (!best) continue
        ;(cells[best[0]] ??= []).push(t)
      }
      const txt = Object.fromEntries(Object.entries(cells).map(([r, v]) => [r, cellText(v)]))
      const get = (r) => (txt[r] ?? []).join(' ').trim()
      const no = get('no')
      const jabatan = (txt.jabatan ?? []).join(' ').replace(/\s+/g, ' ').trim()
      const kuota = {}
      let hasNum = false
      for (const r of JENIS_ROLES) if (txt[r]) { const v = toInt(get(r)); if (v != null) { kuota[r] = v; hasNum = true } }
      const total = txt.total ? toInt(get('total')) : null
      if (total != null) hasNum = true
      const anyText = Object.values(txt).flat().join(' ')
      if (/^(jumlah|total)\b/i.test(jabatan) || (!jabatan && !/^\d{1,4}\.?$/.test(no) && /(^|\s)(jumlah|total)\b/i.test(anyText))) { declared.push({ page: p, total, kuota, text: anyText.slice(0, 80), section }); continue }
      const isStart = !!jabatan || /^\d{1,4}\.?$/.test(no) || hasNum
      let inherited = false
      if (!isStart) {
        // baris lanjutan: tambahkan sel teks ke baris sebelumnya
        if (cur) { for (const r of ['pendidikan', 'lokasi', 'jenisformasi']) if (txt[r]) cur.txt[r] = [...(cur.txt[r] ?? []), ...txt[r]] }
        continue
      }
      let jab = jabatan
      if (!jab && !/^\d{1,4}\.?$/.test(no) && hasNum && lastJab) { // sel jabatan digabung: baris penempatan berikutnya mewarisi jabatan di atasnya
        jab = lastJab.jabatan; inherited = true
        if (!txt.pendidikan?.length && lastJab.txt.pendidikan) txt.pendidikan = lastJab.txt.pendidikan
      }
      cur = { page: p, no: /^\d{1,4}\.?$/.test(no) ? Number(no.replace('.', '')) : null, jabatan: jab, txt, kuota, total, section, inherited }
      if (jabatan) lastJab = cur
      rows.push(cur)
    }
  }
  await doc.destroy?.()
  return { rows, declared, tables, pages: n, pageText }
}
