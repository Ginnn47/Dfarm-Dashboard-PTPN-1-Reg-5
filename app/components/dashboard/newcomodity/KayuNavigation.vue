<script setup lang="ts">
import { Tree04Icon, MilkCoconutIcon, ArrowRight01Icon } from '@hugeicons/core-free-icons'
</script>

<template>
  <section aria-label="Dashboard komoditas" class="grid items-center gap-5 rounded-2xl bg-emerald-950 p-5 text-white shadow-sm sm:p-6 lg:grid-cols-[minmax(200px,.8fr)_1.4fr]">
    <div>
      <p class="text-[11px] font-bold uppercase tracking-widest text-emerald-200">Dashboard komoditas</p>
      <h2 class="mt-2 text-xl font-bold">Lanjutkan monitoring</h2>
      <p class="mt-1 text-xs leading-relaxed text-emerald-100/80">Pilih dashboard produksi yang ingin dibuka.</p>
    </div>
    <div class="grid gap-3 sm:grid-cols-2">
      <NuxtLink to="/production/kayu" class="group flex min-w-0 items-center gap-3 rounded-xl bg-white p-4 text-slate-900 shadow-sm transition hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
        <span class="grid size-12 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700"><HugeiconsIcon :icon="Tree04Icon" :size="28" /></span>
        <span class="min-w-0 flex-1"><span class="block font-bold">Kayu</span><span class="block text-xs text-slate-500">Volume &amp; mutu tebangan</span></span>
        <HugeiconsIcon :icon="ArrowRight01Icon" class="size-5 shrink-0 text-emerald-700 transition-transform group-hover:translate-x-0.5" />
      </NuxtLink>
      <NuxtLink to="/production/gulpa" class="group flex min-w-0 items-center gap-3 rounded-xl bg-white p-4 text-slate-900 shadow-sm transition hover:bg-amber-50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
        <span class="grid size-12 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700"><HugeiconsIcon :icon="MilkCoconutIcon" :size="28" /></span>
        <span class="min-w-0 flex-1"><span class="block font-bold">Gulpa</span><span class="block text-xs text-slate-500">Bagi hasil &amp; detak LHP gula kelapa</span></span>
        <HugeiconsIcon :icon="ArrowRight01Icon" class="size-5 shrink-0 text-amber-700 transition-transform group-hover:translate-x-0.5" />
      </NuxtLink>
    </div>
  </section>
</template>
