<script setup lang="ts">
import { LABEL_PERAN, normalisasiPeran } from '~~/shared/peran'
import { KODE_PRODUK, NAMA_MENU } from '~~/shared/satelit'
import {
  Activity,
  BarChart3,
  Boxes,
  Briefcase,
  ChevronDown,
  Database,
  FileText,
  FolderOpen,
  LayoutDashboard,
  LogIn,
  LogOut,
  Map,
  Menu,
  Satellite,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Wrench,
  X
} from 'lucide-vue-next'

const route = useRoute()
// Kerangka (skeleton) selama halaman tujuan memuat datanya; lihat plugins/nav-memuat.client.ts.
const { memuat: navMemuat, kerangka: navKerangka } = useNavigasiMemuat()
const { user, loadUser, setUser } = useAuthSession()
const showAdminMenu = ref(false)
// Dropdown yang sedang terbuka, per menu (Performance, Reports). Satu penanda
// bersama dahulu membuat semua dropdown ikut terbuka bersamaan.
const menuTerbuka = ref<string | null>(null)
// Navigasi ponsel/tablet/laptop kecil (layar ≤ 1100px): satu panel berisi semua menu;
// menu bersub-halaman menjadi grup yang dibuka-tutup dengan ketukan.
const navPonsel = ref(false)
const grupPonsel = ref<string | null>(null)
// Menu ditutup begitu pengguna berpindah halaman.
watch(() => route.path, () => {
  menuTerbuka.value = null
  navPonsel.value = false
})
function bukaNavPonsel() {
  navPonsel.value = !navPonsel.value
  // Grup halaman yang sedang dibuka langsung terbuka.
  grupPonsel.value = nav.value.find(item => grupAktif(item))?.id || null
}
function cocok(to: string) {
  return route.path === to || (to !== '/' && route.path.startsWith(`${to}/`))
}
// Sub-halaman yang aktif: yang paling spesifik cocok dengan alamat sekarang, sehingga
// /satelit/sst tidak ikut menandai "Ringkasan Produk" (/satelit) dan /assets/ast-1 tetap
// menandai "Assets".
function anakAktif(item: NavItem): string | null {
  return item.children
    ?.filter(anak => cocok(anak.to))
    .sort((a, b) => b.to.length - a.to.length)[0]?.to || null
}
function grupAktif(item: NavItem) {
  return item.children ? !!anakAktif(item) : cocok(item.to)
}

// Menu terbuka saat kursor diarahkan, tanpa perlu diklik. Penutupannya diberi
// jeda singkat agar menu tidak hilang ketika kursor bergerak dari tombol ke
// daftar di bawahnya.
let jedaTutup: ReturnType<typeof setTimeout> | undefined
function bukaMenu(to: string) {
  clearTimeout(jedaTutup)
  menuTerbuka.value = to
}
// Menu sudah terbuka saat kursor diarahkan, sehingga klik pada tombol tidak
// lagi berarti "buka/tutup" — bila dipakai menutup, menu akan hilang tepat saat
// pengguna hendak memilih. Klik diartikan sebagai membuka halaman utamanya.
// Hover hanya untuk mouse. Ketukan layar sentuh juga memicu "hover" tiruan yang
// membuka menu tepat sebelum klik menutupnya lagi, jadi jenis pointer diperiksa.
/** Perangkat yang benar-benar punya hover (mouse/trackpad di laptop/PC). */
function bisaHover() {
  return import.meta.client && window.matchMedia('(hover: hover)').matches
}
function masukPointer(event: PointerEvent, to: string) {
  if (event.pointerType === 'mouse' && bisaHover()) bukaMenu(to)
}
function keluarPointer(event: PointerEvent) {
  if (event.pointerType === 'mouse' && bisaHover()) tutupMenu()
}
let pointerTerakhir = ''
// Klik mouse membuka halaman pertama (menu sudah terbuka karena hover). Ketukan
// layar sentuh, pena, atau keyboard membuka/menutup daftar halaman.
async function bukaHalamanPertama(item: NavItem) {
  // Perangkat tanpa hover (HP/tablet) selalu memakai ketukan buka/tutup, apa pun jenis
  // pointer yang dilaporkan browsernya.
  const mouse = pointerTerakhir === 'mouse' && bisaHover()
  pointerTerakhir = ''
  if (!mouse) {
    menuTerbuka.value = menuTerbuka.value === item.id ? null : item.id
    return
  }
  menuTerbuka.value = null
  await navigateTo(item.to)
}

// Ketukan di luar menu dan tombol Esc menutup semua menu yang terbuka.
function tutupSemua(event: Event) {
  const target = event.target as HTMLElement | null
  if (target?.closest('.nav-dropdown-shell, .admin-menu-shell, .nav-ponsel, .nav-ponsel-tombol')) return
  menuTerbuka.value = null
  showAdminMenu.value = false
  navPonsel.value = false
}
function tutupDenganEsc(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  menuTerbuka.value = null
  showAdminMenu.value = false
  navPonsel.value = false
}
onMounted(() => {
  document.addEventListener('pointerdown', tutupSemua)
  document.addEventListener('keydown', tutupDenganEsc)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', tutupSemua)
  document.removeEventListener('keydown', tutupDenganEsc)
})

function tutupMenu() {
  clearTimeout(jedaTutup)
  jedaTutup = setTimeout(() => { menuTerbuka.value = null }, 180)
}
onBeforeUnmount(() => clearTimeout(jedaTutup))
await loadUser()
const roleLabel = computed(() => user.value ? LABEL_PERAN[normalisasiPeran(user.value.role)] : '')

async function logout() {
  await $fetch('/api/auth/logout', { method: 'POST' })
  setUser(null)
  showAdminMenu.value = false
  await navigateTo('/')
}

// Performance berisi beberapa halaman terpisah yang dibuka lewat dropdown.
const performanceLinks = [
  { to: '/performance/terdekat', label: 'Aloptama Terdekat' },
  { to: '/performance/vaws', label: 'Monitoring VAWS' },
  { to: '/performance/maws', label: 'Monitoring MAWS' },
  { to: '/performance/aws-maritim', label: 'Monitoring AWS Maritim' },
  { to: '/performance/xband', label: 'Monitoring X-Band' },
  { to: '/performance/radar', label: 'Monitoring Radar (HF & X-Band)' }
]

// Produk Satelit: daftar statis agar menu tidak bergantung pada manifest (FE-01).
const satelitLinks = [
  { to: '/satelit', label: 'Ringkasan Produk' },
  ...KODE_PRODUK.map(kode => ({ to: `/satelit/${kode}`, label: NAMA_MENU[kode] }))
]

const reportLinks = [
  { to: '/reports/kecelakaan-kapal', label: 'Laporan Kecelakaan Kapal' }
]

// Dashboard: halaman dashboard tambahan cukup ditambahkan di daftar ini.
const dashboardLinks = [
  { to: '/', label: 'Jaringan Aloptama', icon: Map },
  { to: '/dashboard/aset', label: 'Visualisasi Aset', icon: BarChart3 }
]

// Aloptama: pengelolaan alat (registry, maintenance, kalibrasi, dokumen). Halaman
// aloptama baru cukup ditambahkan di daftar ini.
const aloptamaLinks = [
  { to: '/assets', label: 'Assets', icon: Database },
  { to: '/portable', label: 'Aloptama Portable', icon: Briefcase },
  { to: '/maintenance', label: 'Maintenance', icon: Wrench },
  { to: '/calibration', label: 'Calibration', icon: ShieldCheck },
  { to: '/suku-cadang', label: 'Suku Cadang', icon: Boxes },
  { to: '/documents', label: 'Documents', icon: FolderOpen }
]

type NavItem = { id: string, to: string, label: string, icon: any, children?: Array<{ to: string, label: string, icon?: any }> }

// Setiap menu utama berupa dropdown; `to` adalah halaman yang dibuka bila tombolnya diklik mouse.
const baseNav: NavItem[] = [
  { id: 'dashboard', to: '/', label: 'Dashboard', icon: LayoutDashboard, children: dashboardLinks },
  { id: 'performance', to: '/performance/terdekat', label: 'Performance', icon: Activity, children: performanceLinks },
  { id: 'satelit', to: '/satelit', label: 'Produk Satelit', icon: Satellite, children: satelitLinks },
  { id: 'aloptama', to: '/assets', label: 'Aloptama', icon: Database, children: aloptamaLinks },
  // Menu Reports lama diparkir pada 29 September 2026 (lihat parked/reports-page).
  // Kini berisi laporan analisis berbasis data observasi.
  { id: 'reports', to: '/reports/kecelakaan-kapal', label: 'Reports', icon: FileText, children: reportLinks }
]

// Pengunjung yang belum login hanya melihat menu Satelit, bila modul itu publik.
const satelitAktif = String(useRuntimeConfig().public.satelitAktif) === 'true'
const satelitPublik = satelitAktif && String(useRuntimeConfig().public.satelitPublic) === 'true'
const navAktif = satelitAktif ? baseNav : baseNav.filter(item => item.id !== 'satelit')
const nav = computed(() => user.value ? navAktif : (satelitPublik ? baseNav.filter(item => item.id === 'satelit') : []))
// Pengelolaan sistem ada di panel admin terpisah (/admin, layout admin).
const adminLinks = [
  { to: '/admin', label: 'Panel Admin', icon: LayoutDashboard },
  { to: '/admin/master-data', label: 'Master Data', icon: SlidersHorizontal },
  { to: '/admin/pengguna', label: 'Pengguna & Akses', icon: Users },
  { to: '/admin/satelit', label: 'Pipeline Satelit', icon: Satellite }
].filter(item => item.to !== '/admin/satelit' || satelitAktif)

watch(() => route.fullPath, () => {
  showAdminMenu.value = false
})
</script>

<template>
  <div class="app-frame" :class="{ 'dashboard-frame': route.path === '/' }">
    <header v-if="route.path !== '/login'" class="topbar">
      <NuxtLink class="brand" to="/">
        <span class="brand-mark"><img src="/img/logo-bmkg.png" alt="BMKG" /></span>
        <span>
          <strong>MOAMS</strong>
          <small>Maritime Observation Asset Management System</small>
        </span>
      </NuxtLink>

      <button
        v-if="nav.length" type="button" class="nav-ponsel-tombol"
        :aria-expanded="navPonsel" aria-controls="nav-ponsel" @click="bukaNavPonsel"
      >
        <component :is="navPonsel ? X : Menu" />
        <span>Menu</span>
      </button>

      <nav class="nav-links" aria-label="Navigasi utama">
        <template v-for="item in nav" :key="item.id">
          <div
            v-if="item.children" class="nav-dropdown-shell"
            @pointerenter="masukPointer($event, item.id)" @pointerleave="keluarPointer"
          >
            <button
              type="button" class="nav-dropdown-trigger"
              :class="{ active: grupAktif(item) }"
              :aria-expanded="menuTerbuka === item.id"
              @pointerdown="pointerTerakhir = $event.pointerType"
              @click="bukaHalamanPertama(item)"
            >
              <component :is="item.icon" />
              <span>{{ item.label }}</span>
              <ChevronDown class="nav-caret" />
            </button>
            <div v-if="menuTerbuka === item.id" class="nav-dropdown">
              <NuxtLink
                v-for="anak in item.children" :key="anak.to" :to="anak.to"
                class="nav-dropdown-link" :class="{ active: anakAktif(item) === anak.to }"
                @click="menuTerbuka = null"
              ><component :is="anak.icon" v-if="anak.icon" /><span>{{ anak.label }}</span></NuxtLink>
            </div>
          </div>
          <NuxtLink
            v-else :to="item.to"
            :class="{ active: grupAktif(item) }"
          >
            <component :is="item.icon" />
            <span>{{ item.label }}</span>
          </NuxtLink>
        </template>
      </nav>

      <nav v-if="navPonsel" id="nav-ponsel" class="nav-ponsel" aria-label="Navigasi utama (ponsel)">
        <template v-for="item in nav" :key="item.id">
          <div v-if="item.children" class="nav-ponsel-grup" :class="{ terbuka: grupPonsel === item.id }">
            <button
              type="button" class="nav-ponsel-item" :class="{ active: grupAktif(item) }"
              :aria-expanded="grupPonsel === item.id" @click="grupPonsel = grupPonsel === item.id ? null : item.id"
            >
              <component :is="item.icon" />
              <span>{{ item.label }}</span>
              <ChevronDown class="nav-caret" />
            </button>
            <div v-if="grupPonsel === item.id" class="nav-ponsel-anak">
              <NuxtLink
                v-for="anak in item.children" :key="anak.to" :to="anak.to"
                :class="{ active: anakAktif(item) === anak.to }"
              ><component :is="anak.icon" v-if="anak.icon" /><span>{{ anak.label }}</span></NuxtLink>
            </div>
          </div>
          <NuxtLink v-else :to="item.to" class="nav-ponsel-item" :class="{ active: grupAktif(item) }">
            <component :is="item.icon" />
            <span>{{ item.label }}</span>
          </NuxtLink>
        </template>
      </nav>

      <div v-if="user" class="user-menu">
        <TemaPilih />
        <SystemAlertWatcher />
        <div class="user-chip">
          <span class="user-avatar">{{ user.name?.slice(0, 1) || user.username?.slice(0, 1) || 'U' }}</span>
          <span class="user-meta">
            <strong>{{ user?.name || user?.username || 'guest' }}</strong>
            <small>{{ roleLabel }}</small>
          </span>
        </div>

        <div v-if="user.role === 'SUPERADMIN'" class="admin-menu-shell">
          <button class="icon-button" type="button" title="Panel Admin dan akun" @click="showAdminMenu = !showAdminMenu">
            <Settings2 />
          </button>
          <div v-if="showAdminMenu" class="admin-dropdown">
            <NuxtLink v-for="item in adminLinks" :key="item.label" class="admin-dropdown-link" :to="item.to">
              <component :is="item.icon" />
              <span>{{ item.label }}</span>
            </NuxtLink>
            <button class="admin-dropdown-link danger-link" type="button" @click="logout">
              <LogOut />
              <span>Logout</span>
            </button>
          </div>
        </div>

        <button v-else class="icon-button" type="button" title="Keluar" @click="logout">
          <LogOut />
        </button>
      </div>
      <div v-else class="user-menu">
        <TemaPilih />
        <NuxtLink class="button primary public-login-button" to="/login"><LogIn />Masuk</NuxtLink>
      </div>
    </header>

    <div v-if="route.path === '/login'" class="login-tema"><TemaPilih /></div>
    <div v-if="navMemuat" class="nav-bilah" aria-hidden="true" />
    <main :class="[route.path === '/login' ? 'login-shell' : route.path === '/' ? 'dashboard-page-shell' : 'page-shell', { 'nav-memuat': navMemuat && route.path !== '/login' }]" :aria-busy="navMemuat">
      <SkeletonHalaman v-if="navMemuat && route.path !== '/login'" class="nav-skeleton" :jenis="navKerangka.jenis" :label="navKerangka.label" />
      <slot />
    </main>
  </div>
</template>
