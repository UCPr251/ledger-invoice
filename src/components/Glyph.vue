<script setup lang="ts">
const paths = {
  book: "M4 6a3 3 0 0 1 3-3h11v5H6a2 2 0 0 1-2-2Zm0 0v12a3 3 0 0 0 3 3h13V8h-2m2 5h-5v4h5",
  claims: "M9 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3M9 3h6v4H9zM8 14l3 3 5-6",
  copy: "M9 8h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Zm7-4V3H4a1 1 0 0 0-1 1v11h1",
  trips: "M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2M4 6h16a2 2 0 012 2v10a2 2 0 01-2 2H4a2 2 0 01-2-2V8a2 2 0 012-2zm3 0v14M17 6v14",
  month: "M4 13h6V4H4zm0 7h6v-3H4zm10 0h6v-9h-6zm0-13h6V4h-6z",
  bills: "M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21zM9 8h6m-6 5h4",
  invoices: "M4 5h16a1 1 0 0 1 1 1v4a2 2 0 0 0 0 4v4a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-4a2 2 0 0 0 0-4V6a1 1 0 0 1 1-1zm11 0v2m0 4v2m0 4v2m-8-9h4m-4 4h2",
  manage: "M4 7h5m4 0h7M4 17h9m4 0h3M9 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0m4 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  upload: "M5 9V3h10l4 4v14H5v-4m9-14v5h5M2 13h11m-4-4 4 4-4 4",
  plus: "M5 12h14M12 5v14", close: "m6 6 12 12M6 18 18 6", right: "m9 5 7 7-7 7",
  left: "m15 5-7 7 7 7", down: "m5 9 7 7 7-7", check: "m4 12 5 5L20 6",
  calendar: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2zm-2 5h18M8 3v4m8-4v4",
  edit: "m4 16 12-12q1-1 2 0l2 2q1 1 0 2L8 20l-5 1zM14 6l4 4",
  search: "M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0zm-1 5 5 5",
  export: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  alert: "M10.3 4a2 2 0 0 1 3.4 0L22 18a2 2 0 0 1-1.7 3H3.7A2 2 0 0 1 2 18L10.3 4ZM12 9v4m0 4v.1",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5m0-8v.2",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2",
  refresh: "M20 7v5h-5m5-1a8 8 0 1 0-2 7",
  trash: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  file: "M5 3h9l5 5v13H5zM14 3v6h5m-10 4h6m-6 4h4",
  link: "M9 14l6-6m-4 0 3-3a4 4 0 1 1 6 6l-3 3m-4 2-3 3a4 4 0 1 1-6-6l3-3",
  filter: "M3 5h18l-7 8v6l-4 2v-8z",
}
defineProps<{ name: keyof typeof paths }>()
</script>
<template>
  <svg class="li-glyph" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path :d="paths[name]" />
  </svg>
</template>
