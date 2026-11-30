<script setup lang="ts">
import { AlertTriangle, HelpCircle, Trash2 } from 'lucide-vue-next'

const { confirmState: state, answerConfirm } = useConfirmDialog()
const tombolBatal = ref<HTMLButtonElement | null>(null)
const isianKetik = ref('')
const bolehSetuju = computed(() => !state.value.ketik || isianKetik.value.trim() === state.value.ketik)

// Fokus awal ke tombol Batal agar Enter tidak langsung menyetujui tindakan berbahaya.
watch(() => state.value.open, (open) => { if (open) { isianKetik.value = ''; nextTick(() => tombolBatal.value?.focus()) } })

function tombol(event: KeyboardEvent) {
  if (state.value.open && event.key === 'Escape') answerConfirm(false)
}
onMounted(() => window.addEventListener('keydown', tombol))
onBeforeUnmount(() => window.removeEventListener('keydown', tombol))
</script>

<template>
  <Teleport to="body">
    <div v-if="state.open" class="alert-modal-backdrop confirm-backdrop" @click.self="answerConfirm(false)">
      <section class="alert-modal confirm-dialog" :class="`tone-${state.tone}`" role="alertdialog" aria-modal="true" :aria-label="state.title">
        <header>
          <Trash2 v-if="state.tone === 'danger'" />
          <AlertTriangle v-else-if="state.tone === 'warning'" />
          <HelpCircle v-else />
          <div><h2>{{ state.title }}</h2></div>
        </header>
        <div class="alert-modal-body">
          <p v-if="state.message">{{ state.message }}</p>
          <ul v-if="state.details?.length" class="confirm-details">
            <li v-for="item in state.details" :key="item">{{ item }}</li>
          </ul>
          <label v-if="state.ketik" class="confirm-ketik">
            <span>Ketik <b>{{ state.ketik }}</b> untuk melanjutkan</span>
            <input v-model="isianKetik" type="text" autocomplete="off" spellcheck="false" :placeholder="state.ketik" @keydown.enter.prevent="bolehSetuju && answerConfirm(true)" />
          </label>
        </div>
        <footer>
          <button ref="tombolBatal" class="button ghost" type="button" @click="answerConfirm(false)">{{ state.cancelLabel }}</button>
          <button class="button" :class="state.tone === 'danger' ? 'danger' : 'primary'" type="button" :disabled="!bolehSetuju" @click="answerConfirm(true)">{{ state.confirmLabel }}</button>
        </footer>
      </section>
    </div>
  </Teleport>
</template>
