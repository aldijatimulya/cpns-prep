import { useEffect, useMemo, useState } from 'react'
import { FileText } from 'lucide-react'
import { extractPdfTable, pdfRowsToVacancies, suggestMapping } from '../utils/pdfFormasi'

const OPTIONS = [
  ['', 'Abaikan'], ['jabatan', 'Jabatan'], ['instansi', 'Instansi'], ['lokasi', 'Lokasi penempatan'], ['jurusan', 'Pendidikan / jurusan'],
  ['jenjang', 'Jenjang'], ['kuota', 'Kebutuhan (total)'], ['jenis', 'Jenis formasi (teks)'], ['jeniskuota', 'Kuota per jenis (judul kolom = jenis)'],
]
const MAX_BYTES = 25 * 1024 * 1024

/** Impor formasi dari PDF berteks: baca di browser, tinjau pemetaan kolom, lalu impor. */
export default function PdfImport({ file, onImport, onCancel }) {
  const [state, setState] = useState({ status: 'reading', error: '', table: null })
  const [mapping, setMapping] = useState([])
  const [instansi, setInstansi] = useState('')
  const [lokasi, setLokasi] = useState('')
  const [replace, setReplace] = useState(false)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        if (file.size > MAX_BYTES) throw new Error('Ukuran PDF lebih dari 25 MB. Pecah berkasnya per instansi lalu coba lagi.')
        const pdfjs = await import('pdfjs-dist')
        pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
        const table = await extractPdfTable(new Uint8Array(await file.arrayBuffer()), pdfjs)
        if (!alive) return
        if (table.textChars < 40) throw new Error('PDF ini tidak berisi teks yang bisa dibaca (kemungkinan hasil scan atau foto). Pembacaan gambar (OCR) belum didukung. Minta versi PDF berteks, atau salin datanya ke CSV.')
        if (!table.rows.length) throw new Error('Tidak ditemukan baris tabel di PDF ini.')
        setMapping(suggestMapping(table.headers))
        setState({ status: 'ready', error: '', table })
      } catch (e) {
        if (alive) setState({ status: 'error', error: /password|encrypted/i.test(e?.message ?? '') ? 'PDF dikunci dengan kata sandi.' : e.message || 'PDF tidak bisa dibaca.', table: null })
      }
    })()
    return () => { alive = false }
  }, [file])

  const built = useMemo(() => (state.table ? pdfRowsToVacancies(state.table.headers, state.table.rows, mapping, { instansi: instansi.trim(), lokasi: lokasi.trim() }) : null), [state.table, mapping, instansi, lokasi])
  const t = state.table

  return (
    <section className="card">
      <h2><FileText size={18} className="ico-teal" aria-hidden="true" /> Impor dari PDF: {file.name}</h2>
      {state.status === 'reading' && <p role="status">Membaca PDF di perangkat Anda…</p>}
      {state.status === 'error' && <><p role="alert" className="tutor-err">{state.error}</p><button className="btn ghost" onClick={onCancel}>Tutup</button></>}
      {t && (
        <>
          <p className="muted">
            {t.pageCount} halaman, {t.rows.length} baris terbaca{t.hasHeader ? '' : '. Judul kolom tidak ditemukan; tentukan fungsi tiap kolom sendiri'}.
            File dibaca di browser dan tidak diunggah ke server. Hasil pembacaan PDF hanya perkiraan: periksa pratinjau dan cocokkan dengan dokumen resmi.
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>{t.headers.map((h, i) => <th key={`${i}-${h}`}>{h}</th>)}</tr>
                <tr>{t.headers.map((h, i) => (
                  <th key={`m-${i}`}>
                    <select aria-label={`Fungsi kolom ${h}`} value={mapping[i] ?? ''} onChange={(e) => setMapping((m) => m.map((x, k) => (k === i ? e.target.value : x)))}>
                      {OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </th>
                ))}</tr>
              </thead>
              <tbody>{t.rows.slice(0, 5).map((r, ri) => <tr key={ri}>{r.map((c, ci) => <td key={ci}>{c}</td>)}</tr>)}</tbody>
            </table>
          </div>
          <div className="agent-form">
            {!mapping.includes('instansi') && <label>Instansi (PDF tidak punya kolom instansi)
              <input value={instansi} onChange={(e) => setInstansi(e.target.value.slice(0, 120))} placeholder="mis. Badan Siber dan Sandi Negara" />
            </label>}
            {!mapping.includes('lokasi') && <label>Lokasi (opsional)
              <input value={lokasi} onChange={(e) => setLokasi(e.target.value.slice(0, 100))} placeholder="mis. Jakarta" />
            </label>}
          </div>
          {built?.error && <p role="alert" className="tutor-err">{built.error}</p>}
          {built?.items.length > 0 && (
            <>
              <p role="status"><b>{built.items.length}</b> formasi siap diimpor{built.skipped ? `, ${built.skipped} baris dilewati` : ''}. Contoh:</p>
              <ul className="plain">
                {built.items.slice(0, 5).map((v) => (
                  <li key={v.id}>{v.jabatan} · {v.jenis}{v.kuota != null ? ` (${v.kuota})` : ''} · {v.jenjang.join('/') || 'jenjang ?'} · {v.jurusan.slice(0, 2).join(', ') || 'jurusan ?'}</li>
                ))}
              </ul>
            </>
          )}
          <label className="check"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Ganti seluruh daftar formasi yang ada (bila tidak, digabung)</label>
          <div className="row actions">
            <button className="btn" disabled={!built?.items.length} onClick={() => onImport(built.items, replace, built.skipped)}>Impor {built?.items.length ?? 0} formasi</button>
            <button className="btn ghost" onClick={onCancel}>Batal</button>
          </div>
        </>
      )}
    </section>
  )
}
