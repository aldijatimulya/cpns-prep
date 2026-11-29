// Formasi resmi yang dibaca dari PDF instansi pada saat build (scripts/build-formasi.mjs -> public/formasi/formasi.json).
// Berkas ini statis dan tidak disimpan di akun pengguna (ukurannya besar); dimuat ulang tiap sesi.
let cache = null

export async function loadOfficialFormasi() {
  if (cache) return cache
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}formasi/formasi.json`, { cache: 'no-cache' })
    if (!res.ok) throw new Error(String(res.status))
    const d = await res.json()
    const vacancies = Array.isArray(d.vacancies) ? d.vacancies.filter((v) => v && v.id && v.instansi && v.jabatan) : []
    cache = { status: vacancies.length ? 'ok' : 'empty', vacancies, sources: Array.isArray(d.sources) ? d.sources : [], generatedAt: d.generatedAt ?? '' }
  } catch {
    cache = { status: 'none', vacancies: [], sources: [], generatedAt: '' }
  }
  return cache
}
