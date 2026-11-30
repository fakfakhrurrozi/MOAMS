<script setup lang="ts">
import { ArrowLeft, LayoutDashboard, LogOut, Menu, PlugZap, Satellite, SlidersHorizontal, UserCog, Wrench, X } from 'lucide-vue-next'

/**
 * Layout area admin: terpisah dari aplikasi utama, dengan sidebar kiri dan
 * header sendiri, seperti panel admin pada umumnya. Hanya dipakai halaman
 * di bawah /admin (middleware superadmin).
 */
const route = useRoute()
const { memuat: navMemuat, kerangka: navKerangka } = useNavigasiMemuat()
const { user, setUser } = useAuthSession()
const sidebarOpen = ref(false)
watch(() => route.fullPath, () => { sidebarOpen.value = false })

const menu = [
  { to: '/admin', label: 'Ringkasan', icon: LayoutDashboard },
  { to: '/admin/master-data', label: 'Master Data', icon: SlidersHorizontal },
  { to: '/admin/template-maintenance', label: 'Template Maintenance', icon: Wrench },
  { to: '/admin/pengguna', label: 'Pengguna & Akses', icon: UserCog },
  { to: '/admin/mcp', label: 'MCP Connector', icon: PlugZap },
  { to: '/admin/satelit', label: 'Pipeline Satelit', icon: Satellite }
].filter(item => item.to !== '/admin/satelit' || String(useRuntimeConfig().public.satelitAktif) === 'true')
const isActive = (to: string) => to === '/admin' ? route.path === '/admin' : route.path.startsWith(to)
const pageTitle = computed(() => menu.find(item => isActive(item.to))?.label || 'Admin')

useHead({ title: () => `${pageTitle.value} · Admin MOAMS` })

async function logout() {
  await $fetch('/api/auth/logout', { method: 'POST' })
  setUser(null)
  await navigateTo('/login')
}
</script>

<template>
  <div class="admin-shell" :class="{ 'sidebar-open': sidebarOpen }">
    <aside class="admin-sidebar" aria-label="Navigasi admin">
      <NuxtLink class="admin-brand" to="/admin">
        <span class="brand-mark"><img src="/img/logo-bmkg.png" alt="BMKG" /></span>
        <span><strong>MOAMS</strong><small>Panel Admin</small></span>
      </NuxtLink>
      <nav class="admin-nav">
        <span class="admin-nav-title">Pengelolaan</span>
        <NuxtLink v-for="item in menu" :key="item.to" :to="item.to" :class="{ active: isActive(item.to) }">
          <component :is="item.icon" /><span>{{ item.label }}</span>
        </NuxtLink>
      </nav>
      <div class="admin-sidebar-footer">
        <NuxtLink to="/" class="admin-back-link"><ArrowLeft /><span>Kembali ke Aplikasi</span></NuxtLink>
        <button type="button" class="admin-logout" @click="logout"><LogOut /><span>Logout</span></button>
      </div>
    </aside>
    <div class="admin-backdrop" @click="sidebarOpen = false" />

    <div class="admin-main">
      <header class="admin-header">
        <button class="icon-button admin-menu-toggle" type="button" :title="sidebarOpen ? 'Tutup menu' : 'Buka menu'" @click="sidebarOpen = !sidebarOpen">
          <X v-if="sidebarOpen" /><Menu v-else />
        </button>
        <div class="admin-breadcrumb">
          <NuxtLink to="/admin">Admin</NuxtLink>
          <template v-if="route.path !== '/admin'"><span>/</span><strong>{{ pageTitle }}</strong></template>
        </div>
        <TemaPilih />
        <SystemAlertWatcher />
        <div v-if="user" class="user-chip">
          <span class="user-avatar">{{ user.name?.slice(0, 1) || user.username?.slice(0, 1) || 'A' }}</span>
          <span class="user-meta"><strong>{{ user.name || user.username }}</strong><small>Superadmin</small></span>
        </div>
      </header>
      <div v-if="navMemuat" class="nav-bilah" aria-hidden="true" />
      <main class="admin-content" :class="{ 'nav-memuat': navMemuat }" :aria-busy="navMemuat">
        <SkeletonHalaman v-if="navMemuat" class="nav-skeleton" :jenis="navKerangka.jenis" :label="navKerangka.label" />
        <slot />
      </main>
    </div>
  </div>
</template>
