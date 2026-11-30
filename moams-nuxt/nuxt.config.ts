export default defineNuxtConfig({
  compatibilityDate: '2026-07-23',
  srcDir: 'app',
  devtools: { enabled: false },
  css: ['@fontsource-variable/plus-jakarta-sans/wght.css', 'leaflet/dist/leaflet.css', '~/assets/css/main.css'],
  runtimeConfig: {
    sessionSecret: process.env.NUXT_SESSION_SECRET || 'moams-local-session-secret',
    documentUploadDir: process.env.NUXT_DOCUMENT_UPLOAD_DIR || './server/data/uploads',
    // Dokumen unggahan dikirim ke Google Drive (Shared Drive) bila keduanya diisi:
    // path berkas kunci JSON service account dan ID folder induk "MOAMS".
    // Foto maintenance tetap disimpan di server.
    gdriveCredentialsFile: process.env.NUXT_GDRIVE_CREDENTIALS_FILE || '',
    gdriveRootFolderId: process.env.NUXT_GDRIVE_ROOT_FOLDER_ID || '',
    monitoringApiUrl: process.env.NUXT_MONITORING_API_URL || 'http://202.90.199.148:8610',
    monitoringReportMode: process.env.NUXT_MONITORING_REPORT_MODE || 'daily',
    esPerformanceUrl: process.env.NUXT_ES_PERFORMANCE_URL || 'https://mms.bmkg.go.id/seecharts/api/console/proxy',
    esPerformanceUsername: process.env.NUXT_ES_PERFORMANCE_USERNAME || '',
    esPerformancePassword: process.env.NUXT_ES_PERFORMANCE_PASSWORD || '',
    // Trajectory VAWS disimpan 30 hari lalu dihapus otomatis, sama dengan batas
    // backdate monitoring di shared/monitoring-window.ts.
    vawsTrajectoryRetentionDays: Number(process.env.NUXT_VAWS_TRAJECTORY_RETENTION_DAYS || 30),
    vawsTrajectoryDir: process.env.NUXT_VAWS_TRAJECTORY_DIR || './server/data/vaws-trajectory',
    vawsTrajectorySyncOnStart: process.env.NUXT_VAWS_TRAJECTORY_SYNC_ON_START || 'true',
    xbandDir: process.env.NUXT_XBAND_DIR || './server/data/xband',
    awsMaritimDir: process.env.NUXT_AWS_MARITIM_DIR || './server/data/aws-maritim',
    // Laporan Kecelakaan Kapal: hasil analisis per run dan berkas DOCX disimpan
    // di folder ini; grafik dan DOCX dibuat oleh layanan analisis Python
    // (folder layanan-analisis) yang hanya mendengar di localhost.
    insidenDir: process.env.NUXT_INSIDEN_DIR || './server/data/insiden',
    insidenServiceUrl: process.env.NUXT_INSIDEN_SERVICE_URL || 'http://127.0.0.1:8095',
    // Pemeriksa Monitoring Radar (bagian layanan analisis). Kosong: sama dengan insidenServiceUrl.
    radarServiceUrl: process.env.NUXT_RADAR_SERVICE_URL || '',
    // Sinkronisasi laporan X-Band dan AWS Maritim saat server menyala.
    reportSyncOnStart: process.env.NUXT_REPORT_SYNC_ON_START || process.env.NUXT_XBAND_SYNC_ON_START || 'true',
    // Produk Satelit (produk-satelit/prd): berkas ditulis layanan-satelit (Python,
    // 127.0.0.1:8096) ke folder bersama; MOAMS hanya membaca. Kosongkan URL
    // layanan agar task terjadwal tidak berjalan (pengembangan tanpa layanan).
    satelitDir: process.env.NUXT_SATELIT_DIR || './server/data/satelit',
    satelitServiceUrl: process.env.NUXT_SATELIT_SERVICE_URL ?? 'http://127.0.0.1:8096',
    public: {
      appName: 'MOAMS',
      // Modul Produk Satelit aktif? Build produksi: nonaktif sampai layanan-satelit dan datanya terpasang di
      // server; aktifkan dengan NUXT_PUBLIC_SATELIT_AKTIF=true di .env.moams. Mode dev (lokal): aktif.
      satelitAktif: process.env.NUXT_PUBLIC_SATELIT_AKTIF || (process.env.NODE_ENV === 'production' ? 'false' : 'true'),
      // Halaman /satelit bisa dibuka tanpa login (keputusan K5, hanya baca).
      satelitPublic: process.env.NUXT_SATELIT_PUBLIC || 'true',
      // Produksi: /satelit-berkas (dilayani Nginx). Tanpa Nginx: /api/satelit/berkas.
      satelitBerkasBase: process.env.NUXT_SATELIT_BERKAS_BASE || '/api/satelit/berkas'
    }
  },
  nitro: {
    experimental: { tasks: true },
    scheduledTasks: {
      // Snapshot harian ditarik pukul 12.00 WIB. Bila gagal (API tidak merespons),
      // dicoba lagi tiap jam sampai 23.00; tarikan yang sudah berhasil hari itu
      // dilewati (lihat shared/monitoring-schedule.ts).
      '0 12-23 * * *': ['monitoring:sync'],
      // Tiap 5 menit. Satu putaran incremental hanya memeriksa ~140 laporan dan
      // selesai di bawah satu detik, sementara sumbernya sendiri sudah tertinggal
      // sekitar 9 menit; jadwal 15 menit sebelumnya menambah tertinggal lagi
      // sampai 15 menit tanpa alasan.
      // Dokumen yang belum terkirim ke Google Drive dikirim ulang, dan berkas
      // Drive yang dokumennya sudah dihapus dibuang ke Sampah.
      '*/5 * * * *': ['vaws:trajectory', 'drive:sync'],
      // Laporan hourly X-Band dan AWS Maritim terbit sekitar menit ke-5 tiap
      // jam. Diperiksa tiap 10 menit agar laporan baru tersimpan paling lambat
      // 10 menit setelah terbit; laporan yang sama cukup ditimpa.
      '*/10 * * * *': ['xband:sync', 'aws-maritim:sync'],
      // Monitoring Radar: hanya berkas baru yang dibuka, jadi satu putaran biasanya < 1 menit.
      '7,22,37,52 * * * *': ['radar:periksa'],
      // Produk satelit (PRD 04 §5). Layanan melewati produk yang sudah mutakhir,
      // jadi pemicu tiap jam murah; bulanan berhenti sendiri setelah bulan final.
      '0 10-22 * * *': ['satelit:harian'],
      '30 11 3-15 * *': ['satelit:bulanan'],
      '0 12 15 1 *': ['satelit:tahunan'],
      '30 23 * * *': ['satelit:retensi']
    },
    storage: {
      data: {
        driver: 'fs',
        base: './server/data'
      }
    }
  },
  app: {
    head: {
      title: 'MOAMS',
      htmlAttrs: { lang: 'id' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        {
          name: 'description',
          content: 'Maritime Observation Asset Management System berbasis Nuxt'
        }
      ],
      // Favicon: lambang BMKG tanpa tulisan (terbaca di tab kecil, terang/gelap).
      link: [
        { rel: 'icon', type: 'image/png', href: '/img/ikon-bmkg.png' },
        { rel: 'apple-touch-icon', href: '/img/ikon-bmkg.png' }
      ],
      // Pasang tema (cookie moams-tema: terang/gelap, bawaan terang) sebelum halaman
      // digambar, supaya tidak berkedip. Lihat composables/useTema.ts.
      script: [{
        tagPosition: 'head',
        innerHTML: "(function(){try{var m=document.cookie.match(/(?:^|; )moams-tema=([^;]*)/);document.documentElement.setAttribute('data-theme',m&&decodeURIComponent(m[1])==='gelap'?'dark':'light')}catch(e){}})()"
      }]
    }
  }
})
