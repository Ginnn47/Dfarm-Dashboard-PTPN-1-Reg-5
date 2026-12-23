import { createGoogleSheetsReader, type GoogleSheetsAccessTokenProvider } from './googleSheetsReader.ts'
import { mapKayuDataset } from './kayuMapper.ts'
import type { getKayuSourceConfig } from './kayuSourceConfig.ts'

export async function readKayuDashboard(sources: ReturnType<typeof getKayuSourceConfig>['sources'], provider: GoogleSheetsAccessTokenProvider) {
  let tokenRequest: Promise<string> | undefined
  const sharedProvider = { getAccessToken: () => tokenRequest ??= provider.getAccessToken() }
  // Keep batch responses bounded while sharing a single token acquisition.
  const batches = Array.from({ length: Math.ceil(sources.length / 4) }, (_, index) => sources.slice(index * 4, index * 4 + 4))
  const sheets = await Promise.all(batches.map(async batch => {
    const reader = createGoogleSheetsReader({ config: batch[0]!, accessTokenProvider: sharedProvider, timeoutMs: 20_000 })
    const results = await reader.readBatchValues(batch.map(source => source.range))
    return batch.map((source, index) => ({ sheetName: source.sheetName, values: results[index]!.values }))
  }))
  return mapKayuDataset(sheets.flat())
}
