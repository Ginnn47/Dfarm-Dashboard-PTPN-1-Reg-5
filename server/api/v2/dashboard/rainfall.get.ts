import { getQuery, setResponseStatus } from 'h3'
import { useRuntimeConfig } from '#imports'
import { createGoogleSheetsAccessTokenProvider } from '../../../../server/utils/googleSheetsAccessToken.ts'
import { ProductionApiError } from '../../../../server/utils/productionApiError.ts'
import { parseRainfallQuery } from '../../../../server/utils/rainfallDashboardService.ts'
import { getRainfallHistoricalSourceConfig } from '../../../../server/utils/rainfallHistoricalSourceConfig.ts'
import { getRainfallGoogleSourceConfig } from '../../../../server/utils/rainfallSourceConfig.ts'
import { readRainfallDashboardV2 } from '../../../../server/utils/rainfallV2DashboardService.ts'

export default defineEventHandler(async (event) => {
  try {
    const query = parseRainfallQuery(getQuery(event) as Record<string, unknown>)
    if (query.tahun && (query.tahun < 2020 || query.tahun > 2025)) throw new ProductionApiError('INVALID_QUERY', 'Rainfall v2 hanya mendukung tahun 2020 sampai 2025.', { statusCode: 400 })
    const config = useRuntimeConfig(event).googleSheets
    const historicalSources = getRainfallHistoricalSourceConfig(config)
    const dailySources = getRainfallGoogleSourceConfig(config).sources.filter((source) => source.reportingYear === 2024 || source.reportingYear === 2025)
    return await readRainfallDashboardV2({ historicalSources, dailySources, accessTokenProvider: createGoogleSheetsAccessTokenProvider(config.accessToken) }, query)
  } catch (error) {
    const known = error instanceof ProductionApiError ? error : new ProductionApiError('INTERNAL_ERROR', 'Terjadi kesalahan internal pada layanan Rainfall v2.', { statusCode: 500 })
    setResponseStatus(event, known.statusCode)
    return { apiVersion: 'v2', error: { code: known.code, message: known.message, retryable: known.retryable } }
  }
})
