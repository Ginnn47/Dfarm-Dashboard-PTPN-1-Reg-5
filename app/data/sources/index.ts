import type { DataSourceId, ProductionDataSource } from '../production/types.ts'
import { useGoogleSheetsSource } from './googleSheetsSource.ts'

export * from './domains.ts'

export function getDataSource(_id: DataSourceId): ProductionDataSource {
  return useGoogleSheetsSource()
}
