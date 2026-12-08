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
    const rawQuery = getQuery(event) as Record<string, unknown>
    const query = parseRainfallQuery(rawQuery)
    if (query.tahun && (query.tahun < 2020 || query.tahun > 2025)) throw new ProductionApiError('INVALID_QUERY', 'Rainfall v2 hanya mendukung tahun 2020 sampai 2025.', { statusCode: 400 })
    const config = useRuntimeConfig(event).googleSheets
    // A scoped 2024/2025 request must not depend on historical configuration,
    // and a historical request must not contact the daily source configuration.
    const historicalSources = query.tahun && query.tahun >= 2024
      ? []
      : getRainfallHistoricalSourceConfig(config)
    const dailySources = query.tahun && query.tahun <= 2023
      ? []
      : getRainfallGoogleSourceConfig(config, {
          tahun: query.tahun && query.tahun >= 2024 ? query.tahun : undefined,
          years: [2024, 2025],
        }).sources
    return await readRainfallDashboardV2({ historicalSources, dailySources, accessTokenProvider: createGoogleSheetsAccessTokenProvider(config.accessToken), refreshSource: rawQuery.refresh === '1' }, query)
  } catch (error) {
    if (!(error instanceof ProductionApiError) || error.code === 'INTERNAL_ERROR') {
      console.error('[Rainfall v2 API] Unexpected dashboard error', error)
    }
    const known = error instanceof ProductionApiError ? error : new ProductionApiError('INTERNAL_ERROR', 'Terjadi kesalahan internal pada layanan Rainfall v2.', { statusCode: 500 })
    setResponseStatus(event, known.statusCode)
    return { apiVersion: 'v2', error: { code: known.code, message: known.message, retryable: known.retryable } }
  }
})
