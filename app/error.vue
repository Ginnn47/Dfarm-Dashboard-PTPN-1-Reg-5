<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const notFound = computed(() => props.error.statusCode === 404)
</script>

<template>
  <main class="flex min-h-screen items-center justify-center bg-slate-50 p-4 text-slate-900">
    <section class="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" aria-labelledby="error-heading">
      <p class="text-sm font-semibold text-emerald-700">DFARM · {{ error.statusCode || 500 }}</p>
      <h1 id="error-heading" class="mt-2 text-xl font-bold">
        {{ notFound ? 'Halaman tidak ditemukan' : 'Dashboard belum dapat dibuka' }}
      </h1>
      <p class="mt-2 text-sm text-slate-600">Kembali ke beranda untuk membuka dashboard lain atau mencoba lagi.</p>
      <button type="button" class="mt-5 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700" @click="clearError({ redirect: '/' })">
        Kembali ke beranda
      </button>
    </section>
  </main>
</template>
