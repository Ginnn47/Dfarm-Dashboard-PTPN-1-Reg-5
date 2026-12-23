import { getQuery, setResponseStatus } from 'h3'
import { useRuntimeConfig } from '#imports'
import { getKayuSourceConfig } from '../../../utils/kayuSourceConfig'
import { createGoogleSheetsAccessTokenProvider } from '../../../utils/googleSheetsAccessToken'
import { readKayuDashboard } from '../../../utils/kayuDashboardService'
import { ProductionApiError } from '../../../utils/productionApiError'
import type { KayuDashboardResponse } from '../../../../shared/api/kayu'

const adcProvider = createGoogleSheetsAccessTokenProvider()

export default defineEventHandler(async (event): Promise<KayuDashboardResponse | { apiVersion: 'v1'; error: { code: string; message: string; retryable: boolean } }> => {
  try {
    if (getQuery(event).source !== 'google-sheets') throw new ProductionApiError('INVALID_QUERY', 'Parameter source wajib google-sheets.', { statusCode: 400 })
    const config = getKayuSourceConfig(useRuntimeConfig(event).googleSheets)
    const provider = config.accessToken ? createGoogleSheetsAccessTokenProvider(config.accessToken) : adcProvider
    const data = await readKayuDashboard(config.sources, provider)
    return { apiVersion: 'v1', data }
  } catch (error) {
    const known = error instanceof ProductionApiError ? error : new ProductionApiError('INTERNAL_ERROR', 'Data Kayu gagal diproses.', { statusCode: 500 })
    setResponseStatus(event, known.statusCode)
    return { apiVersion: 'v1', error: { code: known.code, message: known.message, retryable: known.retryable } }
  }
})
