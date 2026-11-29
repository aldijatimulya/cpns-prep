import { useRef, useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { extractFormasiTables } from '../utils/pdfGrid'
import { processDocument } from '../utils/formasiBuild'

/** Impor beberapa PDF (atau satu folder) sekaligus di browser dengan pembaca tabel berbasis garis. */
export default function PdfFolderImport({ onImport }) {
  const ref = useRef(null)
  const [state, setState] = useState({ busy: false, done: 0, total: 0, results: [], error: '' })

  const run = async (files) => {
    const pdfs = [...files].filter((f) => /\.pdf$/i.test(f.name))
    if (!pdfs.length) { setState((s) => ({ ...s, error: 'Tidak ada berkas PDF di pilihan Anda.' })); return }
    setState({ busy: true, done: 0, total: pdfs.length, results: [], error: '' })
    try {
      const pdfjs = await import('pdfjs-dist')
      pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
      const results = []
      for (const [i, f] of pdfs.entries()) {
        try {
          if (f.size > 40 * 1024 * 1024) throw new Error('lebih dari 40 MB')
          const table = await extractFormasiTables(new Uint8Array(await f.arrayBuffer()), pdfjs)
          results.push(processDocument(table, f.name))
        } catch (e) {
          results.push({ instansi: f.name, items: [], report: { file: f.name, formasi: 0, kuota: 0, status: 'gagal', declaredTotals: [], error: e.message } })
        }
        setState((s) => ({ ...s, done: i + 1, results: [...results] }))
      }
      setState((s) => ({ ...s, busy: false }))
    } catch (e) {
      setState((s) => ({ ...s, busy: false, error: `Pembaca PDF tidak bisa dimuat: ${e.message}` }))
    }
  }

  const items = state.results.flatMap((r) => r.items)
  return (
    <div className="pdf-folder">
      <input ref={ref} type="file" accept=".pdf,application/pdf" multiple className="sr-only" aria-label="Pilih PDF formasi" onChange={(e) => { const f = e.target.files; if (f?.length) run(f); e.target.value = '' }} />
      <button className="btn" disabled={state.busy} onClick={() => ref.current?.click()}><FolderOpen size={16} aria-hidden="true" /> Pilih beberapa PDF instansi</button>
      {state.busy && <p role="status">Membaca PDF {state.done} dari {state.total}…</p>}
      {state.error && <p role="alert" className="tutor-err">{state.error}</p>}
      {state.results.length > 0 && (
        <>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Berkas</th><th>Instansi</th><th>Formasi</th><th>Kuota</th><th>Tertulis di dokumen</th><th>Status</th></tr></thead>
              <tbody>{state.results.map((r) => (
                <tr key={r.report.file}>
                  <td>{r.report.file.slice(0, 40)}</td><td>{r.instansi}</td><td>{r.report.formasi}</td><td>{r.report.kuota}</td>
                  <td>{r.report.status === 'cocok' ? r.report.kuota : r.report.declaredTotals.slice(-1)[0] ?? '-'}</td>
                  <td>{r.report.status === 'cocok' ? 'Cocok' : r.report.status === 'tanpa-tabel' ? 'Tanpa tabel formasi' : r.report.status === 'gagal' ? `Gagal: ${r.report.error}` : 'Perlu dicek'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <p className="muted">"Cocok" berarti jumlah kuota hasil baca sama dengan jumlah yang tertulis di dokumen. "Perlu dicek" berarti ada yang meleset: periksa dokumen aslinya.</p>
          <button className="btn" disabled={state.busy || !items.length} onClick={() => onImport(items)}>Impor {items.length} formasi</button>
        </>
      )}
    </div>
  )
}
