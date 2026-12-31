export const GULPA_ESTATES = [
  'Pasewaran',
  'Sungai Lembu',
  'Sumber Jambe',
  'Kalikempit Kalisepanjang Jatirono',
  'Kalirejo Kendenglembu',
  'Kalisanen Kotta Blater',
  'Kertowono',
] as const

export type GulpaEstate = typeof GULPA_ESTATES[number]

export const GULPA_ESTATE_SHORT: Record<GulpaEstate, string> = {
  Pasewaran: 'Pasewaran',
  'Sungai Lembu': 'Sungai Lembu',
  'Sumber Jambe': 'Sumber Jambe',
  'Kalikempit Kalisepanjang Jatirono': 'Kalikempit',
  'Kalirejo Kendenglembu': 'Kalirejo',
  'Kalisanen Kotta Blater': 'Kalisanen',
  Kertowono: 'Kertowono',
}

export const GULPA_NORMATIVE_YIELD = 0.15

export interface GulpaDailyRecord {
  date: string
  month: number
  day: number
  estate: GulpaEstate
  penderes: number
  pohon: number
  cukai: number
  petani: number
  note: string | null
}

export interface GulpaMonthlyRkap {
  month: number
  estate: GulpaEstate
  rkap: number
  effectiveDays: number
}

export interface GulpaEstateProfile {
  estate: GulpaEstate
  tbmArea: number
  tbmTrees: number
  tmArea: number
  tmIntercropArea: number
  tmDideres: number
  tmDibuahkan: number
  tmNonProd: number
  dapur: number
  realisasi2024: number
  areaNote: string | null
}

export interface GulpaWarning {
  code: string
  message: string
  count: number
}

export interface GulpaDataset {
  reportingYear: number
  latestInputDate: string | null
  retrievedAt: string
  estates: GulpaEstate[]
  records: GulpaDailyRecord[]
  rkapMonthly: GulpaMonthlyRkap[]
  profiles: GulpaEstateProfile[]
  warnings: GulpaWarning[]
}

export interface GulpaDashboardResponse {
  apiVersion: 'v1'
  data: GulpaDataset
}
