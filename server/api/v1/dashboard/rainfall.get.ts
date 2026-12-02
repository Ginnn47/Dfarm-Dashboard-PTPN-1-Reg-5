import { getQuery, setResponseStatus } from 'h3'
import { useRuntimeConfig } from '#imports'
import { createGoogleSheetsAccessTokenProvider } from '../../../../server/utils/googleSheetsAccessToken.ts'
import { ProductionApiError } from '../../../../server/utils/productionApiError.ts'
import {
  formatRainfallErrorResponse,
  parseRainfallQuery,
  readRainfallDashboard,
} from '../../../../server/utils/rainfallDashboardService.ts'
import { getRainfallGoogleSourceConfig } from '../../../../server/utils/rainfallSourceConfig.ts'

function requestId(): string {
  const randomPart = globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)
  return `req_rf_${Date.now().toString(36)}_${randomPart}`
}

export default defineEventHandler(async (event) => {
  const id = requestId()
  try {
    // Validate query strictly before reading runtime config or contacting Google Sheets
    const query = parseRainfallQuery(getQuery(event) as Record<string, unknown>)
    const runtimeConfig = useRuntimeConfig(event)
    const sourceConfig = getRainfallGoogleSourceConfig(runtimeConfig.googleSheets, {
      tahun: query.tahun,
    })
    const accessTokenProvider = createGoogleSheetsAccessTokenProvider(sourceConfig.accessToken)

    const result = await readRainfallDashboard(
      {
        sources: sourceConfig.sources,
        configuredYears: sourceConfig.configuredYears,
        accessTokenProvider,
      },
      query,
    )
    result.requestId = id
    return result
  } catch (error) {
    const body = formatRainfallErrorResponse(error, id)
    setResponseStatus(event, error instanceof ProductionApiError ? error.statusCode : 500)
    return body
  }
})
