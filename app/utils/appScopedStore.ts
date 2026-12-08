import { getCurrentInstance } from 'vue'

/** Keep reactive stores and pending requests within one Nuxt/Vue app instance. */
export function createAppScopedStore<T>(create: () => T): () => T {
  const stores = new WeakMap<object, T>()
  let standalone: T | undefined

  return () => {
    const app = import.meta.server || import.meta.client
      ? useNuxtApp().vueApp
      : getCurrentInstance()?.appContext.app
    if (!app) return standalone ??= create()
    if (!stores.has(app)) stores.set(app, create())
    return stores.get(app)!
  }
}
