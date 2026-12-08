import { createError } from 'h3'
import { useRuntimeConfig } from '#imports'
import type { DataSourceDirectoryListResponse } from '../../../../shared/api/dataSourceDirectory.ts'
import { listDirectoryEntries } from '../../../../server/utils/dataSourceDirectory.ts'

export default defineEventHandler(async (event): Promise<DataSourceDirectoryListResponse> => {
  const runtimeConfig = useRuntimeConfig(event)
  try {
    const entries = await listDirectoryEntries(runtimeConfig.googleSheets)
    return { data: { entries, count: entries.length } }
  } catch (error) {
    console.error('[Data Source Directory] Storage read failed', error)
    throw createError({ statusCode: 500, statusMessage: 'Direktori workbook tidak dapat dimuat.' })
  }
})
