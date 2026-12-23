<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
defineProps({ label: String, wide: Boolean })
const emit = defineEmits(['close'])
const box = ref()
const from = document.activeElement
const key = (e) => {
  if (e.key === 'Escape') { e.stopPropagation(); emit('close') }
  if (e.key === 'Tab') {
    const f = [...box.value.querySelectorAll('button,input,a[href],summary,[tabindex="0"]')].filter((x) => !x.disabled && x.offsetParent)
    const i = f.indexOf(document.activeElement)
    if (e.shiftKey && i <= 0) { e.preventDefault(); f.at(-1)?.focus() } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0]?.focus() }
  }
}
onMounted(() => { box.value.focus(); document.documentElement.classList.add('lock') })
onBeforeUnmount(() => { document.documentElement.classList.remove('lock'); from?.focus?.({ preventScroll: true }) })
</script>

<template>
  <Teleport to="body">
    <div class="veil" @pointerdown.self="emit('close')" @keydown="key">
      <section ref="box" class="dialog" :class="{ wide }" role="dialog" aria-modal="true" :aria-label="label" tabindex="-1">
        <button class="x" aria-label="关闭" @click="emit('close')"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        <slot />
      </section>
    </div>
  </Teleport>
</template>
