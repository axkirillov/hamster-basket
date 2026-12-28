<template>
  <footer
    v-if="bridge"
    class="w-full flex items-center justify-center gap-2 py-2 text-xs text-gray-500"
  >
    <span>v{{ version }}</span>
    <button
      type="button"
      class="underline hover:text-gray-700"
      @click="checkForUpdates"
    >
      Check for updates
    </button>
  </footer>
</template>

<script lang="ts">
import { defineComponent } from 'vue'

export default defineComponent({
  name: 'Footer',
  setup() {
    const bridge = window.HamsterBasket ?? null
    const version = bridge?.version?.() ?? ''

    function checkForUpdates() {
      bridge?.checkForUpdates()
    }

    return { bridge, version, checkForUpdates }
  },
})
</script>
