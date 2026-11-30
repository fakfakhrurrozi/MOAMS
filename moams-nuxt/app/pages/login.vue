<script setup lang="ts">
const form = reactive({ username: '', password: '' })
const errorMessage = ref('')
const masuk = ref(false)
const { setUser } = useAuthSession()

async function login() {
  if (masuk.value) return
  errorMessage.value = ''
  masuk.value = true
  try {
    const user = await $fetch<any>('/api/auth/login', {
      method: 'POST',
      body: form
    })
    setUser(user)
    await navigateTo('/')
  } catch (error: any) {
    errorMessage.value = error?.statusMessage || 'Login gagal'
    form.password = ''
    masuk.value = false
  }
}
</script>

<template>
  <section class="login-panel">
    <div class="brand login-brand">
      <span class="brand-mark"><img src="/img/logo-bmkg.png" alt="BMKG" /></span>
      <span>
        <strong>MOAMS</strong>
        <small>Maritime Observation Asset Management System</small>
      </span>
    </div>
    <form autocomplete="off" @submit.prevent="login">
      <div v-if="errorMessage" class="alert">{{ errorMessage }}</div>
      <label>
        <span>Username</span>
        <input v-model.trim="form.username" autocomplete="off" autocapitalize="none" spellcheck="false" required />
      </label>
      <label>
        <span>Password</span>
        <input v-model="form.password" type="password" autocomplete="new-password" required />
      </label>
      <button class="button primary full" type="submit" :disabled="masuk" :aria-busy="masuk"><span v-if="masuk" class="putar" aria-hidden="true" />{{ masuk ? 'Memeriksa akun...' : 'Masuk' }}</button>
    </form>
  </section>
</template>
