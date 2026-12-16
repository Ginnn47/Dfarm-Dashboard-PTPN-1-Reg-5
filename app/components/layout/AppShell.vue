<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { useMediaQuery, useScrollLock } from '@vueuse/core'
import AppHeader from './AppHeader.vue'
import AppSidebar from './AppSidebar.vue'
import PresentationSetupModal from '../presentation/PresentationSetupModal.vue'
import PresentationToolbar from '../presentation/PresentationToolbar.vue'
import { useSidebar } from '~/composables/useSidebar'
import { usePresentationMode } from '~/composables/usePresentationMode'

const navigationOpen = ref(false)
const isDesktop = useMediaQuery('(min-width: 1024px)')
const body = ref<HTMLElement | null>(null)
const shellHostRef = ref<HTMLElement | null>(null)
const scrollLocked = useScrollLock(body)
const { isCollapsed } = useSidebar()
const {
  isActive: isPresentationActive,
  isStageSpotlightActive,
  isFilterPanelOpen,
  bindAppContext,
} = usePresentationMode()
const route = useRoute()
const router = useRouter()

bindAppContext({ router })

onMounted(() => {
  body.value = document.body
  bindAppContext({ hostEl: shellHostRef.value, router })
})

watch([navigationOpen, isDesktop], ([open, desktop]) => {
  scrollLocked.value = open && !desktop
  if (desktop) navigationOpen.value = false
})

watch(isPresentationActive, (active) => {
  if (typeof document === 'undefined') return
  if (active) {
    navigationOpen.value = false
    document.documentElement.dataset.presentationActive = 'true'
  } else {
    delete document.documentElement.dataset.presentationActive
  }
}, { immediate: true })

onUnmounted(() => {
  scrollLocked.value = false
  bindAppContext({ hostEl: null })
  if (typeof document !== 'undefined') {
    delete document.documentElement.dataset.presentationActive
  }
})

function closeNavigation() {
  navigationOpen.value = false
}
</script>

<template>
  <div
    ref="shellHostRef"
    class="app-canvas min-h-screen text-slate-900 transition-colors duration-200"
    :class="{
      'presentation-active': isPresentationActive,
      'presentation-stage-active': isStageSpotlightActive,
      'presentation-fixed': isStageSpotlightActive && !isFilterPanelOpen,
      'app-home-canvas': route.path === '/',
      'app-finance-canvas': route.path === '/finance',
      'app-onfarm-canvas': route.path.startsWith('/investment/on-farm'),
      'app-dashboard-canvas': route.path !== '/' && route.path !== '/finance' && !route.path.startsWith('/investment/on-farm'),
    }"
  >
    <AppSidebar v-if="!isPresentationActive" :mobile-open="navigationOpen" @close="closeNavigation" />

    <div
      class="min-h-screen min-w-0 flex flex-col transition-all duration-200"
      :class="isPresentationActive ? 'pl-0' : isCollapsed ? 'lg:pl-20' : 'lg:pl-72'"
    >
      <AppHeader
        v-if="!isPresentationActive"
        :navigation-open="navigationOpen"
        class="shrink-0"
        @toggle-navigation="navigationOpen = true"
      />
      <main
        class="app-content-width mx-auto min-w-0"
        :class="route.path === '/' ? 'flex flex-1 flex-col min-h-0' : isPresentationActive ? 'py-5 pb-24 lg:py-6 lg:pb-24' : 'py-6 lg:py-8'"
      >
        <slot />
      </main>
    </div>

    <PresentationSetupModal />
    <PresentationToolbar />
  </div>
</template>

<style scoped>
.app-canvas:fullscreen {
  width: 100vw;
  height: 100vh;
  overflow-y: auto;
  overflow-x: hidden;
  scroll-behavior: smooth;
}

.app-canvas.presentation-fixed {
  height: 100dvh;
  overflow: clip;
  overflow-anchor: none;
}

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
