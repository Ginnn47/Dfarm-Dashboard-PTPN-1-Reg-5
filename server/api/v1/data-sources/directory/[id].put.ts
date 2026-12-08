import { createError, isError, getRouterParam, readBody } from 'h3'
import { useRuntimeConfig } from '#imports'
import type { DataSourceDirectoryEntryResponse } from '../../../../../shared/api/dataSourceDirectory.ts'
import { updateDirectoryEntry } from '../../../../../server/utils/dataSourceDirectory.ts'

export default defineEventHandler(async (event): Promise<DataSourceDirectoryEntryResponse> => {
  const id = getRouterParam(event, 'id') || ''
  const body = await readBody<Record<string, unknown>>(event)
  const runtimeConfig = useRuntimeConfig(event)
  try {
    const entry = await updateDirectoryEntry(id, body, runtimeConfig.googleSheets)
    return { data: { entry } }
  } catch (error) {
    if (isError(error) && (error.statusCode === 400 || error.statusCode === 404)) throw error
    console.error('[Data Source Directory] Storage operation failed', error)
    throw createError({ statusCode: 500, statusMessage: 'Tautan workbook tidak dapat diperbarui.' })
  }
})
