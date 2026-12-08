import { createError, isError, getRouterParam } from 'h3'
import { useRuntimeConfig } from '#imports'
import { deleteDirectoryEntry } from '../../../../../server/utils/dataSourceDirectory.ts'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') || ''
  const runtimeConfig = useRuntimeConfig(event)
  try {
    const result = await deleteDirectoryEntry(id, runtimeConfig.googleSheets)
    return { data: result }
  } catch (error) {
    if (isError(error) && (error.statusCode === 400 || error.statusCode === 404)) throw error
    console.error('[Data Source Directory] Storage operation failed', error)
    throw createError({ statusCode: 500, statusMessage: 'Tautan workbook tidak dapat dihapus.' })
  }
})
