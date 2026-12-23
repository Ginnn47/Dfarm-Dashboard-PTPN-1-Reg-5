export const KAYU_SPECIES = ['Sengon', 'Jabon', 'Balsa', 'Gmelina', 'Mahoni', 'Jati', 'Mindi', 'Suren', 'Kayu Lainnya'] as const
export const KAYU_GRADES = ['A0', 'A1', 'A2.1', 'A2.2', 'A3', '> A3', 'Kayu Bakar'] as const
export type KayuSpecies = typeof KAYU_SPECIES[number]
export type KayuTarget = 'rkap' | 'rko'

export interface KayuRecord {
  date: string
  estate: string
  species: KayuSpecies
  actual: number | null
  rkap: number | null
  rko: number | null
  trees: number | null
  harvestedArea: number | null
  grades: (number | null)[]
}

export interface KayuDataset {
  reportingYear: number
  reportDate: string
  latestInputDate: string | null
  retrievedAt: string
  estates: string[]
  species: KayuSpecies[]
  records: KayuRecord[]
  warnings: { code: string; message: string; count: number }[]
}

export interface KayuDashboardResponse {
  apiVersion: 'v1'
  data: KayuDataset
}
