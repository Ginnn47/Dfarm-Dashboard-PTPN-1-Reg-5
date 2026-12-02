import {
  INDONESIAN_MONTH_LABELS,
  REGIONAL5_RAINFALL_ESTATES,
  RainfallSchemaError,
  classifyDailyBmkg,
  daysInCalendarMonth,
  detectRainfallHeaderRow,
  mapRainfallSheetCore,
  normalizeRainfallCell,
  normalizeRainfallEstate,
  type CanonicalEstateDefinition,
  type RainfallEstateMeta,
  type RainfallSheetCell,
  type RainfallSheetInput,
  type RainfallSheetMappingResult,
} from '../../shared/rainfall/mapper.ts'
import { ProductionApiError } from './productionApiError.ts'

export {
  INDONESIAN_MONTH_LABELS,
  REGIONAL5_RAINFALL_ESTATES,
  RainfallSchemaError,
  classifyDailyBmkg,
  daysInCalendarMonth,
  detectRainfallHeaderRow,
  normalizeRainfallCell,
  normalizeRainfallEstate,
  type CanonicalEstateDefinition,
  type RainfallEstateMeta,
  type RainfallSheetCell,
  type RainfallSheetInput,
  type RainfallSheetMappingResult,
}

export function mapRainfallSheet(input: RainfallSheetInput): RainfallSheetMappingResult {
  try {
    return mapRainfallSheetCore(input)
  } catch (error) {
    if (error instanceof RainfallSchemaError) {
      throw new ProductionApiError('SCHEMA_INVALID', error.message, { statusCode: 422, cause: error })
    }
    throw error
  }
}
