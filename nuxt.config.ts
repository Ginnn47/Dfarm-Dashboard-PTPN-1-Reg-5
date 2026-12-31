// https://nuxt.com/docs/api/configuration/nuxt-config
const runtimeEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {}

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  css: ['~/assets/css/main.css', 'vue-echarts/style.css'],

  // Private server configuration. Values are supplied by deployment environment variables.
  runtimeConfig: {
    googleSheets: {
      accessToken: '',
      production2025SpreadsheetId: '',
      production2025SheetsJson: '',
      production2026SpreadsheetId: '',
      production2026SheetsJson: '',
      kayu2026SpreadsheetId: runtimeEnv.NUXT_GOOGLE_SHEETS_KAYU2026_SPREADSHEET_ID || '',
      kayu2026SheetsJson: runtimeEnv.NUXT_GOOGLE_SHEETS_KAYU2026_SHEETS_JSON || '',
      gulpa2026SpreadsheetId: runtimeEnv.NUXT_GOOGLE_SHEETS_GULPA2026_SPREADSHEET_ID || '',
      gulpa2026SheetsJson: runtimeEnv.NUXT_GOOGLE_SHEETS_GULPA2026_SHEETS_JSON || '',
      leadMeasure2026SpreadsheetId: '',
      leadMeasure2026SheetsJson: '',
      leadMeasure2026MasterSheetsJson: '',
      investmentOnFarmSpreadsheetId: '',
      investmentOnFarmSheetsJson: '',
      financeEvaSpreadsheetId: '',
      financeEvaSheetsJson: '',
      financeLm13SpreadsheetId: '',
      financeLm13SheetsJson: '',
      rainfall2024SpreadsheetId: '',
      rainfall2024SheetsJson: '',
      rainfall2025SpreadsheetId: '',
      rainfall2025SheetsJson: '',
      rainfall2026SpreadsheetId: '',
      rainfall2026SheetsJson: '',
      // The established environment names omit the camel-case separator,
      // so provide their server-side defaults explicitly for Nuxt runtime config.
      rainfallHistSpreadsheetId: runtimeEnv.NUXT_GOOGLE_SHEETS_RAINFALLHIST_SPREADSHEET_ID || '',
      rainfallHistSheetsJson: runtimeEnv.NUXT_GOOGLE_SHEETS_RAINFALLHIST_SHEETS_JSON || '',
    },
  },

  nitro: {
    storage: {
      leadMeasureNotes: {
        driver: 'fs',
        base: './.data/lead-measure-notes',
      },
      dataSourceDirectory: {
        driver: 'fs',
        base: './.data/data-source-directory',
      },
    },
  },

  app: {
    head: {
      title: 'DFARM Dashboard',
      link: [
        { rel: 'icon', type: 'image/png', href: '/images/logo.png' },
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Playfair+Display:ital,wght@0,400;0,500;0,600;1,400;1,500;1,600&display=swap' }
      ]
    }
  },

  modules: [
    '@nuxt/ui',
    '@pinia/nuxt',
    '@pinia-orm/nuxt',
    'nuxt-echarts',
    '@vueuse/nuxt',
    '@vesp/nuxt-fontawesome'
  ],

  // Shared ECharts registration for direct vue-echarts imports on client and server.
  echarts: {
    // Nuxt renders charts as SVG on the server, then the browser uses Canvas.
    renderer: ['canvas', 'svg'],
    charts: ['BarChart', 'LineChart', 'PieChart', 'ScatterChart', 'CustomChart', 'GaugeChart', 'TreemapChart', 'SunburstChart', 'HeatmapChart'],
    components: ['GridComponent', 'TooltipComponent', 'LegendComponent', 'TitleComponent', 'DataZoomComponent', 'MarkLineComponent', 'MarkPointComponent', 'MarkAreaComponent', 'GraphicComponent', 'PolarComponent', 'VisualMapComponent']
  },

  vite: {
    // Nitro resolves shared modules after the SSR build. Keep their absolute
    // paths so relocated SSR chunks in Nuxt's cache can still resolve them.
    build: {
      rolldownOptions: {
        makeAbsoluteExternalsRelative: false,
      },
    },
    plugins: [
      {
        name: 'vite-plugin-app-manifest-fallback',
        enforce: 'pre',
        resolveId(id) {
          if (id === '#app-manifest') {
            return '\0virtual:#app-manifest'
          }
        },
        load(id) {
          if (id === '\0virtual:#app-manifest') {
            return 'export default {}'
          }
        }
      }
    ]
  }
})
