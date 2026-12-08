import { createError, isError, readBody } from 'h3'
import type { DataSourceDirectoryEntryResponse } from '../../../../shared/api/dataSourceDirectory.ts'
import { createDirectoryEntry } from '../../../../server/utils/dataSourceDirectory.ts'

export default defineEventHandler(async (event): Promise<DataSourceDirectoryEntryResponse> => {
  const body = await readBody<Record<string, unknown>>(event)
  try {
    const entry = await createDirectoryEntry(body)
    return { data: { entry } }
  } catch (error) {
    if (isError(error) && (error.statusCode === 400 || error.statusCode === 404)) throw error
    console.error('[Data Source Directory] Storage operation failed', error)
    throw createError({ statusCode: 500, statusMessage: 'Tautan workbook tidak dapat disimpan.' })
  }
})
