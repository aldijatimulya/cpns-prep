import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Compass, Download, ExternalLink, Sparkles, Trash2, Upload } from 'lucide-react'
import PageHero from '../components/ui/PageHero'
import MiniMarkdown from '../components/MiniMarkdown'
import { useStore } from '../contexts/StoreContext'
import { examConfig, needTypes } from '../data'
import { askAI, loadTutorConfig, hasAI } from '../services/tutor'
import { AGENT_SYSTEM, agentBrief, recommend, strategy, untriedIndicators, weakIndicators } from '../utils/agent'
import { TEMPLATE_CSV, parseVacancyFile } from '../utils/vacancies'
import { moduleKey } from '../utils/skb'
import PdfImport from '../components/PdfImport'
import PdfFolderImport from '../components/PdfFolderImport'
import { loadOfficialFormasi } from '../services/formasi'

const DEGREES = ['SMA', 'D3', 'D4', 'S1', 'S2', 'S3', 'Profesi']
const summary = (items, skipped, pppk, truncated) => `${items.length} formasi CPNS dibaca${pppk ? `, ${pppk} formasi PPPK dilewati` : ''}${skipped ? `, ${skipped} baris dilewati (tidak lengkap atau ganda)` : ''}${truncated ? '. Hanya 2000 baris pertama yang dibaca; saring dulu datanya' : ''}.`

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  URL.revokeObjectURL(url)
}

export default function Agent() {
  const { state, setAgent, importVacancies, removeVacancy, clearVacancies, setSkbTarget } = useStore()
  const agent = state.agent ?? { major: '', degree: 'S1', location: '' }
  const own = state.vacancies ?? []
  const [official, setOfficial] = useState({ status: 'loading', vacancies: [], sources: [], generatedAt: '' })
  const [useOfficial, setUseOfficial] = useState(true)
  const [instFilter, setInstFilter] = useState('semua')
  const [matchFilter, setMatchFilter] = useState('semua')
  const [showUnknown, setShowUnknown] = useState(false)
  useEffect(() => { let alive = true; loadOfficialFormasi().then((o) => { if (alive) setOfficial(o) }); return () => { alive = false } }, [])
  const vacancies = useMemo(() => {
    if (!useOfficial || !official.vacancies.length) return own
    const ids = new Set(official.vacancies.map((v) => v.id))
    return [...official.vacancies, ...own.filter((v) => !ids.has(v.id))]
  }, [own, official, useOfficial])
  const ownIds = useMemo(() => new Set(own.map((v) => v.id)), [own])
  const instansiList = useMemo(() => [...new Set(vacancies.map((v) => v.instansi))].sort((a, b) => a.localeCompare(b, 'id')), [vacancies])
  const fileRef = useRef(null)
  const [msg, setMsg] = useState('')
  const [ai, setAi] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [showEx, setShowEx] = useState(false)
  const [jenisFilter, setJenisFilter] = useState('semua')
  const [q, setQ] = useState('')
  const [url, setUrl] = useState('')
  const [loadingUrl, setLoadingUrl] = useState(false)
  const target = state.skbTarget
  const [pdfFile, setPdfFile] = useState(null)

  const weak = useMemo(() => weakIndicators(state.attempts), [state.attempts])
  const untried = useMemo(() => untriedIndicators(state.attempts), [state.attempts])
  const result = useMemo(() => recommend(vacancies, { ...agent, includeUnknown: showUnknown }, state.attempts), [vacancies, agent, showUnknown, state.attempts])
  const { rd, excluded } = result
  const eligible = useMemo(() => result.eligible.filter((e) => (jenisFilter === 'semua' || (e.v.jenis_key ?? 'umum') === jenisFilter) && (instFilter === 'semua' || e.v.instansi === instFilter) && (matchFilter === 'semua' || e.lin.level === 'linear') && (!q.trim() || `${e.v.jabatan} ${e.v.instansi} ${e.v.lokasi}`.toLowerCase().includes(q.trim().toLowerCase()))), [result.eligible, jenisFilter, instFilter, matchFilter, q])
  const steps = useMemo(() => strategy({ rd, weak, untried, plan: state.plan, top: eligible[0] }), [rd, weak, untried, state.plan, eligible])
  const hasKey = hasAI()

  const onFile = async (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') { setMsg(''); setPdfFile(f); return }
    try {
      const { items, skipped, pppk, truncated } = parseVacancyFile(await f.text(), f.name)
      if (!items.length) throw new Error('Tidak ada baris lowongan yang valid (instansi dan jabatan wajib).')
      const replace = own.length > 0 && window.confirm(`Sudah ada ${own.length} lowongan buatan Anda. OK = ganti semuanya dengan isi file ini. Batal = gabungkan (lowongan yang sama dilewati).`)
      importVacancies(items, replace)
      setMsg(summary(items, skipped, pppk, truncated))
    } catch (er) { setMsg(er.message) }
  }

  const onUrl = async () => {
    if (!/^https:\/\//i.test(url.trim())) { setMsg('Alamat harus diawali https://'); return }
    setLoadingUrl(true); setMsg('')
    try {
      let res
      try { res = await fetch(url.trim(), { headers: { accept: 'application/json, text/csv, text/plain' } }) } catch { throw new Error('Tidak bisa mengambil alamat itu. Kemungkinan situs tujuan memblokir akses dari browser (CORS). Gunakan berkas yang Anda unduh sendiri, atau alamat berkas JSON/CSV di repo Anda (GitHub raw).') }
      if (!res.ok) throw new Error(`Alamat mengembalikan kode ${res.status}.`)
      const { items, skipped, pppk, truncated } = parseVacancyFile(await res.text(), url.split('?')[0])
      if (!items.length) throw new Error('Tidak ada baris formasi yang valid (instansi dan jabatan wajib).')
      importVacancies(items, true)
      setMsg(`${summary(items, skipped, pppk, truncated)} Daftar sebelumnya diganti.`)
    } catch (er) { setMsg(er.message) } finally { setLoadingUrl(false) }
  }

  const pickTarget = (v) => setSkbTarget({ key: moduleKey(v.jabatan), vacancyId: v.id, jabatan: v.jabatan, instansi: v.instansi, lokasi: v.lokasi, kuota: v.kuota, jenis: v.jenis, jenis_key: v.jenis_key ?? 'umum', dominanHitung: false, netra: false })

  const ask = async () => {
    setBusy(true); setErr(''); setAi('')
    try {
      const brief = agentBrief({ agent, rd, weak, untried, plan: state.plan, eligible, excluded })
      setAi(await askAI({ config: loadTutorConfig(), system: AGENT_SYSTEM, messages: [{ role: 'user', content: `Ringkasan data pengguna:\n${brief}\n\nBuat analisis dan strategi.` }], maxTokens: 2000 }))
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  const cls = { linear: 'ok', mungkin: 'warn', terbuka: 'warn', unknown: 'warn' }

  return (
    <>
      <PageHero
        art="monitor"
        kicker={<><Compass size={16} aria-hidden="true" /> Agent AI</>}
        title="Agent AI: Analisis dan Rekomendasi Lowongan"
        text="Menghitung kecocokan jurusan, perkiraan persaingan, dan kesiapan SKD Anda, lalu menyusun strategi. Hasil dihitung dari data Anda di aplikasi dan file lowongan yang Anda unggah."
      />

      <div className="banner" role="note">
        <p>Aplikasi ini belum tersambung otomatis ke SSCASN. Formasi berasal dari berkas atau alamat JSON/CSV yang Anda muat, jadi data bisa tertinggal dari daftar resmi yang terus diperbarui; cek ulang di sscasn.bkn.go.id sebelum memilih. Kelinearan jurusan di sini adalah pencocokan teks; keputusan akhir ada pada daftar resmi di pengumuman formasi.</p>
      </div>

      <section className="card form">
        <h2>1. Profil Anda</h2>
        <div className="agent-form">
          <label>Jurusan / program studi
            <input value={agent.major} placeholder="mis. Teknik Informatika" onChange={(e) => setAgent({ major: e.target.value.slice(0, 80) })} />
          </label>
          <label>Jenjang
            <select value={agent.degree} onChange={(e) => setAgent({ degree: e.target.value })}>{DEGREES.map((d) => <option key={d}>{d}</option>)}</select>
          </label>
          <label>Preferensi lokasi (opsional)
            <input value={agent.location} placeholder="mis. Palembang" onChange={(e) => setAgent({ location: e.target.value.slice(0, 60) })} />
          </label>
        </div>
      </section>

      <section className="card">
        <h2>2. Data lowongan ({vacancies.length})</h2>
        {official.status === 'ok' && (
          <div className="banner" role="note">
            <p>
              <b>Formasi resmi dari PDF instansi: {official.vacancies.length} formasi dari {new Set(official.vacancies.map((v) => v.instansi)).size} instansi</b>, dibaca {official.generatedAt ? new Date(official.generatedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : ''}.{' '}
              Instansi: {[...new Set(official.vacancies.map((v) => v.instansi))].join('; ')}. Hasil baca PDF dicek terhadap jumlah yang tertulis di dokumen; tetap cocokkan dengan pengumuman resmi dan SSCASN.
            </p>
            <label className="check"><input type="checkbox" checked={useOfficial} onChange={(e) => setUseOfficial(e.target.checked)} /> Pakai formasi resmi ini</label>
          </div>
        )}
        <p className="muted">Unggah PDF formasi (berteks, bukan hasil scan), CSV, atau JSON. Untuk PDF, Anda meninjau dan memetakan kolom sebelum impor. Nama kolom SSCASN dikenali: nama jabatan, instansi, lokasi formasi, jenis formasi, nama pendidikan (jenjang diambil otomatis dari "S-1 ...", "D-IV ..."), kebutuhan. Pisahkan beberapa jurusan dengan titik koma. Formasi PPPK dilewati. Jenis formasi (umum, cum laude, disabilitas, Papua, diaspora) menentukan ambang batas SKD yang dipakai.</p>
        <div className="row actions">
          <input ref={fileRef} type="file" accept=".pdf,.csv,.json,application/pdf,text/csv,application/json" className="sr-only" aria-label="Unggah file formasi" onChange={onFile} />
          <button className="btn" onClick={() => fileRef.current?.click()}><Upload size={16} aria-hidden="true" /> Unggah PDF / CSV / JSON</button>
          <button className="btn ghost" onClick={() => download('templat-lowongan.csv', TEMPLATE_CSV, 'text/csv')}><Download size={16} aria-hidden="true" /> Unduh templat CSV</button>
          {own.length > 0 && <button className="btn ghost" onClick={() => window.confirm('Hapus semua lowongan buatan/impor Anda? (Formasi resmi dari folder tidak ikut terhapus.)') && clearVacancies()}><Trash2 size={16} aria-hidden="true" /> Hapus semua</button>}
        </div>
        <div className="row actions">
          <label className="grow">Atau muat dari alamat (JSON/CSV)
            <input value={url} placeholder="https://raw.githubusercontent.com/.../formasi.json" onChange={(e) => setUrl(e.target.value)} />
          </label>
          <button className="btn ghost" disabled={loadingUrl || !url.trim()} onClick={onUrl}>{loadingUrl ? 'Memuat…' : 'Muat dari alamat'}</button>
        </div>
        {msg && <p role="status">{msg}</p>}
      </section>
      <section className="card">
        <h3>Impor beberapa PDF sekaligus</h3>
        <p className="muted">Pilih semua PDF pengumuman instansi sekaligus (di jendela pilih berkas, tekan Ctrl+A). PDF dibaca di browser Anda, tidak diunggah. Untuk formasi yang tetap tersedia untuk semua pengguna situs, taruh PDF di folder <code>formasi-pdf/</code> proyek lalu build ulang.</p>
        <PdfFolderImport onImport={(items) => { importVacancies(items, false); setMsg(`${items.length} formasi dari PDF diimpor.`) }} />
      </section>
      {pdfFile && (
        <PdfImport
          file={pdfFile}
          onCancel={() => setPdfFile(null)}
          onImport={(items, replace, skipped) => { importVacancies(items, replace); setMsg(`${items.length} formasi dari PDF diimpor${skipped ? `, ${skipped} baris dilewati` : ''}.`); setPdfFile(null) }}
        />
      )}

      <section className="card">
        <h2>3. Kesiapan SKD Anda</h2>
        {rd.level === 'none' ? (
          <p className="muted">Belum ada jawaban. Kerjakan <Link to="/cat">Simulasi CAT</Link> atau <Link to="/practice">Latihan</Link> dulu agar kemampuan terukur.</p>
        ) : (
          <>
            <p className="muted">Sumber: {rd.source}. Ambang: {examConfig.label}.</p>
            <div className="ready">
              {rd.sections.map((s) => (
                <div key={s.category} className="ready-row">
                  <b>{s.category}</b>
                  <div className="bar" role="img" aria-label={`${s.category}: perkiraan ${s.estimate ?? 'belum ada'} dari ambang ${s.threshold}`}>
                    <i style={{ width: `${s.estimate == null ? 0 : Math.min(100, (s.estimate / s.max) * 100)}%` }} className={s.gap != null && s.gap >= 0 ? 'ok' : 'bad'} />
                    <u style={{ left: `${(s.threshold / s.max) * 100}%` }} />
                  </div>
                  <span>{s.estimate ?? '–'} / ambang {s.threshold}{s.estimate != null && !s.reliable ? ' · data sedikit' : ''}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="card">
        <h2>4. Rekomendasi lowongan</h2>
        {vacancies.length === 0 ? <p className="muted">Unggah data lowongan untuk melihat rekomendasi.</p>
          : !agent.major.trim() ? <p className="muted">Isi jurusan Anda di langkah 1.</p>
            : result.eligible.length === 0 ? <p className="muted">Tidak ada formasi yang sesuai dengan jurusan "{agent.major}" dan jenjang {agent.degree} dari {vacancies.length} formasi{result.unknown.length ? ` (${result.unknown.length} formasi lain tidak mencantumkan syarat jurusan)` : ''}. Coba tulis nama program studi lain, atau ubah jenjang.</p>
              : (
                <>
                  <div className="agent-form">
                    <label>Jenis formasi
                      <select value={jenisFilter} onChange={(e) => setJenisFilter(e.target.value)}>
                        <option value="semua">Semua</option>
                        {Object.entries(needTypes).map(([k, n]) => <option key={k} value={k}>{n.label.replace(/^Khusus: /, '')}</option>)}
                      </select>
                    </label>
                    <label>Instansi
                      <select value={instFilter} onChange={(e) => setInstFilter(e.target.value)}>
                        <option value="semua">Semua instansi</option>
                        {instansiList.map((i) => <option key={i} value={i}>{i}</option>)}
                      </select>
                    </label>
                    <label>Kecocokan jurusan
                      <select value={matchFilter} onChange={(e) => setMatchFilter(e.target.value)}>
                        <option value="semua">Semua yang sesuai (linear, mungkin linear, terbuka)</option>
                        <option value="linear">Hanya yang linear</option>
                      </select>
                    </label>
                    <label>Cari jabatan / instansi / lokasi
                      <input value={q} onChange={(e) => setQ(e.target.value.slice(0, 60))} placeholder="mis. analis, BSSN, Palembang" />
                    </label>
                  </div>
                  <p className="muted">
                    Menampilkan {eligible.length} formasi yang sesuai dengan jurusan "{agent.major}" ({agent.degree}), dari {vacancies.length} formasi.
                    {excluded.length > 0 && ` ${excluded.length} formasi disembunyikan karena jenjang atau jurusannya tidak cocok.`}
                  </p>
                  {result.unknown.length > 0 && !showUnknown && (
                    <p className="muted">
                      {result.unknown.length} formasi disembunyikan karena syarat jurusannya tidak tercantum di data (mis. lampiran kualifikasi belum diunggah).{' '}
                      <button className="link-btn" onClick={() => setShowUnknown(true)}>Tampilkan juga</button>
                    </p>
                  )}
                  {showUnknown && <p className="muted"><button className="link-btn" onClick={() => setShowUnknown(false)}>Sembunyikan formasi tanpa syarat jurusan</button></p>}
                <ol className="vac-list">
                  {eligible.map((e, i) => (
                    <li key={e.v.id} className="vac">
                      <div className="vac-head">
                        <span className="rank">{i + 1}</span>
                        <div>
                          <strong>{e.v.jabatan}</strong>
                          <small>{e.v.instansi}{e.v.lokasi ? ` · ${e.v.lokasi}` : ''}{e.v.jenis ? ` · ${e.v.jenis}` : ''}</small>
                        </div>
                        <span className={`pill ${cls[e.lin.level] ?? ''}`}>{e.tier}</span>
                        <b className="vscore" title="Nilai gabungan internal (jurusan 45%, persaingan 30%, kesiapan 25%)">{e.score}</b>
                      </div>
                      <ul className="plain">{e.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                      <small className="muted">{[e.v.tutup && `Tutup: ${e.v.tutup}`, e.v.catatan].filter(Boolean).join(' · ')}</small>
                      <div className="row actions">
                        {e.v.tautan && <a className="btn small ghost" href={e.v.tautan} target="_blank" rel="noreferrer noopener"><ExternalLink size={14} aria-hidden="true" /> Pengumuman</a>}
                        <button className={target?.vacancyId === e.v.id ? 'btn small' : 'btn small ghost'} onClick={() => pickTarget(e.v)}>{target?.vacancyId === e.v.id ? 'Formasi target ✓' : 'Jadikan formasi target'}</button>
                        {ownIds.has(e.v.id) && <button className="btn small ghost" onClick={() => window.confirm('Hapus lowongan ini dari daftar?') && removeVacancy(e.v.id)}>Hapus</button>}
                      </div>
                    </li>
                  ))}
                </ol>
                </>
              )}
        {target && <p role="status">Formasi target: <b>{target.jabatan}</b> ({target.instansi}). Siapkan materinya di <Link to="/skb">Simulasi SKB</Link>.</p>}
        {excluded.length > 0 && agent.major.trim() && (
          <>
            <button className="link-btn" onClick={() => setShowEx(!showEx)}>{showEx ? 'Sembunyikan' : 'Lihat'} {excluded.length} lowongan yang tidak cocok</button>
            {showEx && <ul className="plain">{excluded.map((x) => <li key={x.v.id}>{x.v.jabatan} ({x.v.instansi}): {x.reason}</li>)}</ul>}
          </>
        )}
        <small className="muted">Nilai gabungan dan kategori peluang adalah perkiraan internal untuk membandingkan pilihan, bukan peluang kelulusan yang sebenarnya.</small>
      </section>

      <section className="card">
        <h2>5. Strategi untuk Anda</h2>
        <ol className="plain steps">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
        {weak.length > 0 && <Link className="btn small" to={`/tutor?topic=${weak[0].topicId}&ind=${weak[0].indicator}`}>Bahas titik terlemah dengan Tutor AI</Link>}
      </section>

      <section className="card">
        <h2><Sparkles size={18} className="ico-teal" aria-hidden="true" /> 6. Analisis lengkap dari AI</h2>
        {!hasKey && <p className="muted">Masuk dengan akun, atau isi kunci API sendiri, di <Link to="/settings">Pengaturan</Link>. Langkah 1 sampai 5 tetap berjalan tanpa AI.</p>}
        <p className="muted">Yang dikirim ke penyedia AI: jurusan, jenjang, ringkasan skor, titik lemah, dan daftar lowongan teratas. Nama dan email tidak dikirim.</p>
        <button className="btn" disabled={busy || !hasKey || !agent.major.trim()} onClick={ask}>{busy ? 'Menganalisis…' : 'Minta analisis AI'}</button>
        {err && <p role="alert" className="tutor-err">{err}</p>}
        {ai && <div className="ai-out"><MiniMarkdown text={ai} /><small className="muted">Dibuat AI dari data di atas. Bisa keliru; cek pengumuman resmi sebelum memutuskan.</small></div>}
      </section>
    </>
  )
}
