export type DataSourceDirectoryModule =
  | 'production'
  | 'finance'
  | 'investment-on-farm'
  | 'investment-off-farm'
  | 'other'

export type DataSourceDirectoryStatus = 'configured' | 'pending'

export interface DataSourceDirectorySheetTab {
  sheetName: string
  range: string
}

export interface DataSourceDirectoryEntry {
  id: string
  name: string
  spreadsheetId: string | null
  url: string
  module: DataSourceDirectoryModule
  dashboardLabel: string
  dashboardRoute: string
  sheetCount: number | null
  sampleRange: string
  sheets?: DataSourceDirectorySheetTab[]
  status: DataSourceDirectoryStatus
  origin: 'env-seed' | 'custom'
  updatedAt: string
  notes?: string
}

export interface DataSourceDirectoryUpsertPayload {
  name: string
  url: string
  spreadsheetId?: string | null
  module: DataSourceDirectoryModule
  dashboardLabel?: string
  dashboardRoute?: string
  sheetCount?: number | null
  sampleRange?: string
  status?: DataSourceDirectoryStatus
  notes?: string
}

export interface DataSourceDirectoryListResponse {
  data: {
    entries: DataSourceDirectoryEntry[]
    count: number
  }
}

export interface DataSourceDirectoryEntryResponse {
  data: {
    entry: DataSourceDirectoryEntry
  }
}
