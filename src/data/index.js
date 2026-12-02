import curriculum from './curriculum/curriculum.json'
import examConfig from './exam-config/skd-2026.json'
import seed from './questions/seed.json'
import bankV1 from './questions/bank-v1.json'
import bankV2 from './questions/bank-v2.json'
import bankV3Induktif from './questions/bank-v3-induktif.json'
import bankV3Matriks from './questions/bank-v3-matriks.json'
import bankV42026 from './questions/bank-v4-2026.json'
import bankV4Matriks from './questions/bank-v4-matriks.json'
import bank_v5_numerik_a from './questions/bank-v5-numerik-a.json'
import bank_v5_numerik_b from './questions/bank-v5-numerik-b.json'
import bank_v5_logika from './questions/bank-v5-logika.json'
import bank_v5_figural from './questions/bank-v5-figural.json'
import bank_v5_matriks from './questions/bank-v5-matriks.json'
import bank_v5_twk from './questions/bank-v5-twk.json'
import bank_v5_tkp from './questions/bank-v5-tkp.json'
import bank_v5_induktif from './questions/bank-v5-induktif.json'
import materiTwk from './materi/twk.json'
import materiTiu from './materi/tiu.json'
import materiTkp from './materi/tkp.json'

// arsip-2024.json (soal analogi verbal dan ketidaksamaan gambar) sengaja tidak diimpor: bukan aspek TIU 2026.
const questions = [...seed, ...bankV1, ...bankV2, ...bankV3Induktif, ...bankV3Matriks, ...bankV42026, ...bankV4Matriks, ...bank_v5_numerik_a, ...bank_v5_numerik_b, ...bank_v5_logika, ...bank_v5_figural, ...bank_v5_matriks, ...bank_v5_twk, ...bank_v5_tkp, ...bank_v5_induktif]

// Materi per topik (kunci = id topik di curriculum.json). Isi per indikator mengikuti urutan `indicators`.
const materiAll = { ...materiTwk, ...materiTiu, ...materiTkp }

export { curriculum, examConfig, questions }

export const categories = curriculum.categories.filter((c) => c.topics.length > 0)

export const topics = curriculum.categories.flatMap((c) =>
  c.topics.map((t) => ({ ...t, category: c.id })),
)

export const topicById = Object.fromEntries(topics.map((t) => [t.id, t]))

export const sectionByCategory = Object.fromEntries(
  examConfig.sections.map((s) => [s.category, s]),
)

export function questionsForTopic(topicId) {
  return questions.filter((q) => q.topic_id === topicId)
}

/** Materi satu topik, atau null bila belum ditulis. */
export const materiFor = (topicId) => materiAll[topicId] ?? null

/** Soal untuk satu indikator kisi-kisi (indeks 0-based pada `indicators`). */
export const questionById = Object.fromEntries(questions.map((q) => [q.id, q]))

export const questionsForIndicator = (topicId, idx) =>
  questions.filter((q) => q.topic_id === topicId && q.indicator === idx)

/** Teks indikator sebuah soal, atau null. */
export const indicatorText = (q) => topicById[q.topic_id]?.indicators?.[q.indicator] ?? null

/** Jenis kebutuhan dan ambang batas dari Kepmenpan-RB 674/2026 (umum per subtes; khusus kumulatif + TIU). */
export const needTypes = examConfig.needs

export const targetSeconds = examConfig.internal_targets_not_official.seconds_per_question
export const masteredAccuracy = examConfig.internal_targets_not_official.mastered_accuracy

/** Poin maksimum satu soal: TWK/TIU = 5, TKP = opsi tertinggi (5). */
export function maxPoints(q) {
  const s = sectionByCategory[q.category]
  return s.scoring.type === 'right_wrong' ? s.scoring.correct : s.scoring.max_option
}

/** Poin yang didapat untuk jawaban `chosen` (key opsi atau null). */
export function pointsFor(q, chosen) {
  if (!chosen) return 0
  const s = sectionByCategory[q.category]
  if (s.scoring.type === 'right_wrong') {
    return chosen === q.answer ? s.scoring.correct : s.scoring.wrong
  }
  return q.options.find((o) => o.key === chosen)?.score ?? 0
}

export function isCorrect(q, chosen) {
  if (!chosen) return false
  if (q.answer) return chosen === q.answer
  return pointsFor(q, chosen) === maxPoints(q)
}
