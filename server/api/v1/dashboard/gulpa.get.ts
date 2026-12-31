import { getQuery, setResponseStatus } from 'h3'
import { useRuntimeConfig } from '#imports'
import { getGulpaSourceConfig } from '../../../utils/gulpaSourceConfig'
import { createGoogleSheetsAccessTokenProvider } from '../../../utils/googleSheetsAccessToken'
import { readGulpaDashboard } from '../../../utils/gulpaDashboardService'
import { ProductionApiError } from '../../../utils/productionApiError'
import type { GulpaDashboardResponse } from '../../../../shared/api/gulpa'

const adcProvider = createGoogleSheetsAccessTokenProvider()

export default defineEventHandler(async (event): Promise<GulpaDashboardResponse | { apiVersion: 'v1'; error: { code: string; message: string; retryable: boolean } }> => {
  try {
    if (getQuery(event).source !== 'google-sheets') {
      throw new ProductionApiError('INVALID_QUERY', 'Parameter source wajib google-sheets.', { statusCode: 400 })
    }
    const config = getGulpaSourceConfig(useRuntimeConfig(event).googleSheets)
    const provider = config.accessToken ? createGoogleSheetsAccessTokenProvider(config.accessToken) : adcProvider
    const data = await readGulpaDashboard(config.sources, provider)
    return { apiVersion: 'v1', data }
  } catch (error) {
    const known = error instanceof ProductionApiError
      ? error
      : new ProductionApiError('INTERNAL_ERROR', 'Data Gula Kelapa gagal diproses.', { statusCode: 500 })
    setResponseStatus(event, known.statusCode)
    return { apiVersion: 'v1', error: { code: known.code, message: known.message, retryable: known.retryable } }
  }
})
