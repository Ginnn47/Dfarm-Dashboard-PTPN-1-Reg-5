import { getQuery, setResponseStatus } from 'h3'
import { useRuntimeConfig } from '#imports'
import { createGoogleSheetsAccessTokenProvider } from '../../../../../server/utils/googleSheetsAccessToken.ts'
import { ProductionApiError } from '../../../../../server/utils/productionApiError.ts'
import { getFinanceGoogleSourceConfig } from '../../../../../server/utils/financeSourceConfig.ts'
import {
  parseFinanceQuery,
  formatFinanceErrorResponse,
  getFinanceCashCostDashboard,
} from '../../../../../server/utils/financeDashboardService.ts'

function requestId(): string {
  const randomPart = globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)
  return `req_fin_cc_${Date.now().toString(36)}_${randomPart}`
}

export default defineEventHandler(async (event) => {
  const id = requestId()
  try {
    const rawQuery = getQuery(event)
    const params = parseFinanceQuery(rawQuery)

    const runtimeConfig = useRuntimeConfig(event)
    const googleSheetsConfig = (runtimeConfig as any)?.googleSheets || runtimeConfig
    const sourceConfig = getFinanceGoogleSourceConfig(googleSheetsConfig)
    const tokenProvider = createGoogleSheetsAccessTokenProvider(
      typeof googleSheetsConfig.accessToken === 'string' && googleSheetsConfig.accessToken
        ? googleSheetsConfig.accessToken
        : (typeof (runtimeConfig as any)?.googleSheetsAccessToken === 'string'
            ? (runtimeConfig as any).googleSheetsAccessToken
            : undefined)
    )

    const result = await getFinanceCashCostDashboard(
      { config: sourceConfig, accessTokenProvider: tokenProvider },
      params,
      id
    )
    return result
  } catch (error) {
    const body = formatFinanceErrorResponse(error, id)
    setResponseStatus(event, error instanceof ProductionApiError ? error.statusCode : 500)
    return body
  }
})
