<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { useMediaQuery, useScrollLock } from '@vueuse/core'
import AppHeader from './AppHeader.vue'
import AppSidebar from './AppSidebar.vue'
import { useSidebar } from '~/composables/useSidebar'

const navigationOpen = ref(false)
const isDesktop = useMediaQuery('(min-width: 1024px)')
const body = ref<HTMLElement | null>(null)
const scrollLocked = useScrollLock(body)
onMounted(() => { body.value = document.body })
watch([navigationOpen, isDesktop], ([open, desktop]) => {
  scrollLocked.value = open && !desktop
  if (desktop) navigationOpen.value = false
})
onUnmounted(() => { scrollLocked.value = false })
const { isCollapsed } = useSidebar()
const route = useRoute()

function closeNavigation() {
  navigationOpen.value = false
}
</script>

<template>
  <div
    class="app-canvas min-h-screen text-slate-900 transition-colors duration-200"
    :class="{
      'app-home-canvas': route.path === '/',
      'app-finance-canvas': route.path === '/finance',
      'app-onfarm-canvas': route.path.startsWith('/investment/on-farm'),
      'app-dashboard-canvas': route.path !== '/' && route.path !== '/finance' && !route.path.startsWith('/investment/on-farm'),
    }"
  >
    <AppSidebar :mobile-open="navigationOpen" @close="closeNavigation" />

    <div
      class="min-h-screen min-w-0 flex flex-col transition-all duration-200"
      :class="isCollapsed ? 'lg:pl-20' : 'lg:pl-72'"
    >
      <AppHeader :navigation-open="navigationOpen" class="shrink-0" @toggle-navigation="navigationOpen = true" />
      <main class="app-content-width mx-auto min-w-0" :class="route.path === '/' ? 'flex flex-1 flex-col min-h-0' : 'py-6 lg:py-8'">
        <slot />
      </main>
    </div>
  </div>
</template>

<style scoped>
.app-home-canvas {
  background: #ffffff;
}

.app-dashboard-canvas {
  background: linear-gradient(135deg, #edf7f1 0%, #eef5f7 54%, #f8f6ef 100%);
}

.app-onfarm-canvas {
  background: #F4FAFF
}

.app-finance-canvas {
  background: #f9e9e3;
}
</style>
