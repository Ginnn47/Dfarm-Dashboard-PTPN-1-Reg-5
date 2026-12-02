import { initRainfallStore } from '~/data/rainfall/rainfallStore'

export default defineNuxtPlugin(() => {
  // Restore persisted Rainfall development snapshot on client startup
  initRainfallStore()
})
