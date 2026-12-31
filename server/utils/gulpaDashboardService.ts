import { createGoogleSheetsReader, type GoogleSheetsAccessTokenProvider } from './googleSheetsReader.ts'
import { mapGulpaDataset } from './gulpaMapper.ts'
import type { getGulpaSourceConfig } from './gulpaSourceConfig.ts'

export async function readGulpaDashboard(
  sources: ReturnType<typeof getGulpaSourceConfig>['sources'],
  provider: GoogleSheetsAccessTokenProvider,
) {
  let tokenRequest: Promise<string> | undefined
  const sharedProvider = { getAccessToken: () => tokenRequest ??= provider.getAccessToken() }
  const batches = Array.from({ length: Math.ceil(sources.length / 4) }, (_, index) => sources.slice(index * 4, index * 4 + 4))
  const sheets = await Promise.all(batches.map(async (batch) => {
    const reader = createGoogleSheetsReader({ config: batch[0]!, accessTokenProvider: sharedProvider, timeoutMs: 20_000 })
    const results = await reader.readBatchValues(batch.map(source => source.range))
    return batch.map((source, index) => ({ sheetName: source.sheetName, values: results[index]!.values }))
  }))
  return mapGulpaDataset(sheets.flat())
}
