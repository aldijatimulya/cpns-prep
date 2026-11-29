// Membaca semua PDF pengumuman formasi di folder `formasi-pdf/` dan menulis public/formasi/formasi.json.
// Pakai: npm run formasi:build   (dijalankan juga otomatis sebelum `npm run build`)
// Opsi: node scripts/build-formasi.mjs [folder] [--strict]
//   folder   default: formasi-pdf
//   --strict keluar dengan kode 1 bila ada berkas yang jumlahnya tidak cocok dengan angka di dokumen
// Pengaturan per berkas (opsional) di formasi-pdf/config.json: { "nama-berkas.pdf": { "instansi": "...", "pages": [1,2], "lokasi": "...", "skip": true } }
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { extractFormasiTables } from '../src/utils/pdfGrid.js'
import { processDocument } from '../src/utils/formasiBuild.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const strict = args.includes('--strict')
const dir = path.resolve(root, args.find((a) => !a.startsWith('--')) ?? 'formasi-pdf')
const outFile = path.join(root, 'public', 'formasi', 'formasi.json')

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.pdf$/i.test(e.name) ? [path.join(d, e.name)] : []))

if (!fs.existsSync(dir)) { console.log(`Folder ${path.relative(root, dir)} tidak ada; formasi.json dibiarkan seperti semula.`); process.exit(0) }
const files = walk(dir).sort()
if (!files.length) { console.log(`Tidak ada PDF di ${path.relative(root, dir)}; formasi.json dibiarkan seperti semula.`); process.exit(0) }
let config = {}
const cfgPath = path.join(dir, 'config.json')
if (fs.existsSync(cfgPath)) { try { config = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) } catch (e) { console.error(`config.json tidak valid: ${e.message}`); process.exit(1) } }

const sources = []
const byInstansi = new Map()
for (const file of files) {
  const name = path.basename(file)
  const cfg = config[name] ?? {}
  if (cfg.skip) { sources.push({ file: name, status: 'dilewati', formasi: 0, kuota: 0 }); continue }
  try {
    const table = await extractFormasiTables(new Uint8Array(fs.readFileSync(file)), pdfjs)
    const r = processDocument(table, name, cfg)
    sources.push({ instansi: r.instansi, tutup: r.tutup, ...r.report })
    const g = byInstansi.get(r.instansi) ?? { items: [], tutup: '' }
    g.items.push(...r.items)
    g.tutup = g.tutup || r.tutup
    byInstansi.set(r.instansi, g)
  } catch (e) {
    sources.push({ file: name, status: 'gagal', error: String(e.message ?? e), formasi: 0, kuota: 0 })
  }
}
const vacancies = []
for (const [, g] of byInstansi) for (const v of g.items) { if (!v.tutup && g.tutup) v.tutup = g.tutup; vacancies.push(v) }

fs.mkdirSync(path.dirname(outFile), { recursive: true })
fs.writeFileSync(outFile, JSON.stringify({ generatedAt: new Date().toISOString(), sources, vacancies }))

console.log(`\nFormasi dibaca dari ${files.length} PDF -> ${vacancies.length} formasi (${path.relative(root, outFile)})\n`)
console.log('Instansi'.padEnd(44), 'Formasi'.padStart(8), 'Kuota'.padStart(7), 'Tertulis'.padStart(9), ' Status')
for (const s of sources) console.log(String(s.instansi ?? s.file).slice(0, 43).padEnd(44), String(s.formasi).padStart(8), String(s.kuota).padStart(7), String(s.status === 'cocok' ? s.kuota : (s.declaredTotals ?? []).slice(-1)[0] ?? '-').padStart(9), ' ', s.status + (s.error ? ` (${s.error})` : ''))
const bad = sources.filter((s) => s.status === 'periksa' || s.status === 'gagal')
for (const s of sources) for (const w of s.warnings ?? []) console.log('  peringatan:', w)
if (bad.length) { console.log(`\n${bad.length} berkas perlu dicek: jumlah hasil baca tidak sama dengan angka yang tertulis di dokumen.`); if (strict) process.exit(1) }
else console.log('\nSemua berkas yang punya tabel formasi cocok dengan jumlah yang tertulis di dokumennya.')
