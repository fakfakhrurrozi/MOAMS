/**
 * Daftar wilayah administratif Indonesia: 38 provinsi dan 514 kabupaten/kota.
 *
 * Penamaan sengaja memakai awalan "Kota " atau "Kabupaten " secara konsisten.
 * Tanpa awalan tersebut terjadi tabrakan nilai yang membuat hasil filter salah,
 * misalnya Kota Bandung dan Kabupaten Bandung yang sama-sama tertulis "Bandung",
 * atau "Jambi" yang sekaligus menjadi nama provinsi dan nama kota.
 *
 * Selain wilayah administratif, tersedia satu pseudo-provinsi "Lokasi Bergerak"
 * untuk aloptama yang dipasang pada kapal (VAWS) sehingga tidak menetap pada
 * satu kabupaten/kota mana pun.
 */

export const MOBILE_PROVINCE = 'Lokasi Bergerak'
export const MOBILE_REGENCY = 'Kapal/Vessel'
/** Pseudo-kabupaten kedua untuk pelampung hanyut (ocean float); di-seed terpisah agar ID katalog lama tidak bergeser. */
export const MOBILE_FLOAT_REGENCY = 'Pelampung/Float'
export const UNIDENTIFIED_REGENCY = 'Belum Teridentifikasi'

export const wilayahIndonesia: Record<string, string[]> = {
  Aceh: [
    'Kabupaten Aceh Barat', 'Kabupaten Aceh Barat Daya', 'Kabupaten Aceh Besar', 'Kabupaten Aceh Jaya',
    'Kabupaten Aceh Selatan', 'Kabupaten Aceh Singkil', 'Kabupaten Aceh Tamiang', 'Kabupaten Aceh Tengah',
    'Kabupaten Aceh Tenggara', 'Kabupaten Aceh Timur', 'Kabupaten Aceh Utara', 'Kabupaten Bener Meriah',
    'Kabupaten Bireuen', 'Kabupaten Gayo Lues', 'Kabupaten Nagan Raya', 'Kabupaten Pidie',
    'Kabupaten Pidie Jaya', 'Kabupaten Simeulue',
    'Kota Banda Aceh', 'Kota Langsa', 'Kota Lhokseumawe', 'Kota Sabang', 'Kota Subulussalam'
  ],
  'Sumatera Utara': [
    'Kabupaten Asahan', 'Kabupaten Batu Bara', 'Kabupaten Dairi', 'Kabupaten Deli Serdang',
    'Kabupaten Humbang Hasundutan', 'Kabupaten Karo', 'Kabupaten Labuhanbatu', 'Kabupaten Labuhanbatu Selatan',
    'Kabupaten Labuhanbatu Utara', 'Kabupaten Langkat', 'Kabupaten Mandailing Natal', 'Kabupaten Nias',
    'Kabupaten Nias Barat', 'Kabupaten Nias Selatan', 'Kabupaten Nias Utara', 'Kabupaten Padang Lawas',
    'Kabupaten Padang Lawas Utara', 'Kabupaten Pakpak Bharat', 'Kabupaten Samosir', 'Kabupaten Serdang Bedagai',
    'Kabupaten Simalungun', 'Kabupaten Tapanuli Selatan', 'Kabupaten Tapanuli Tengah', 'Kabupaten Tapanuli Utara',
    'Kabupaten Toba',
    'Kota Binjai', 'Kota Gunungsitoli', 'Kota Medan', 'Kota Padangsidimpuan', 'Kota Pematangsiantar',
    'Kota Sibolga', 'Kota Tanjungbalai', 'Kota Tebing Tinggi'
  ],
  'Sumatera Barat': [
    'Kabupaten Agam', 'Kabupaten Dharmasraya', 'Kabupaten Kepulauan Mentawai', 'Kabupaten Lima Puluh Kota',
    'Kabupaten Padang Pariaman', 'Kabupaten Pasaman', 'Kabupaten Pasaman Barat', 'Kabupaten Pesisir Selatan',
    'Kabupaten Sijunjung', 'Kabupaten Solok', 'Kabupaten Solok Selatan', 'Kabupaten Tanah Datar',
    'Kota Bukittinggi', 'Kota Padang', 'Kota Padang Panjang', 'Kota Pariaman', 'Kota Payakumbuh',
    'Kota Sawahlunto', 'Kota Solok'
  ],
  Riau: [
    'Kabupaten Bengkalis', 'Kabupaten Indragiri Hilir', 'Kabupaten Indragiri Hulu', 'Kabupaten Kampar',
    'Kabupaten Kepulauan Meranti', 'Kabupaten Kuantan Singingi', 'Kabupaten Pelalawan', 'Kabupaten Rokan Hilir',
    'Kabupaten Rokan Hulu', 'Kabupaten Siak',
    'Kota Dumai', 'Kota Pekanbaru'
  ],
  'Kepulauan Riau': [
    'Kabupaten Bintan', 'Kabupaten Karimun', 'Kabupaten Kepulauan Anambas', 'Kabupaten Lingga',
    'Kabupaten Natuna',
    'Kota Batam', 'Kota Tanjungpinang'
  ],
  Jambi: [
    'Kabupaten Batanghari', 'Kabupaten Bungo', 'Kabupaten Kerinci', 'Kabupaten Merangin',
    'Kabupaten Muaro Jambi', 'Kabupaten Sarolangun', 'Kabupaten Tanjung Jabung Barat',
    'Kabupaten Tanjung Jabung Timur', 'Kabupaten Tebo',
    'Kota Jambi', 'Kota Sungai Penuh'
  ],
  'Sumatera Selatan': [
    'Kabupaten Banyuasin', 'Kabupaten Empat Lawang', 'Kabupaten Lahat', 'Kabupaten Muara Enim',
    'Kabupaten Musi Banyuasin', 'Kabupaten Musi Rawas', 'Kabupaten Musi Rawas Utara', 'Kabupaten Ogan Ilir',
    'Kabupaten Ogan Komering Ilir', 'Kabupaten Ogan Komering Ulu', 'Kabupaten Ogan Komering Ulu Selatan',
    'Kabupaten Ogan Komering Ulu Timur', 'Kabupaten Penukal Abab Lematang Ilir',
    'Kota Lubuklinggau', 'Kota Pagar Alam', 'Kota Palembang', 'Kota Prabumulih'
  ],
  'Kepulauan Bangka Belitung': [
    'Kabupaten Bangka', 'Kabupaten Bangka Barat', 'Kabupaten Bangka Selatan', 'Kabupaten Bangka Tengah',
    'Kabupaten Belitung', 'Kabupaten Belitung Timur',
    'Kota Pangkalpinang'
  ],
  Bengkulu: [
    'Kabupaten Bengkulu Selatan', 'Kabupaten Bengkulu Tengah', 'Kabupaten Bengkulu Utara', 'Kabupaten Kaur',
    'Kabupaten Kepahiang', 'Kabupaten Lebong', 'Kabupaten Mukomuko', 'Kabupaten Rejang Lebong',
    'Kabupaten Seluma',
    'Kota Bengkulu'
  ],
  Lampung: [
    'Kabupaten Lampung Barat', 'Kabupaten Lampung Selatan', 'Kabupaten Lampung Tengah', 'Kabupaten Lampung Timur',
    'Kabupaten Lampung Utara', 'Kabupaten Mesuji', 'Kabupaten Pesawaran', 'Kabupaten Pesisir Barat',
    'Kabupaten Pringsewu', 'Kabupaten Tanggamus', 'Kabupaten Tulang Bawang', 'Kabupaten Tulang Bawang Barat',
    'Kabupaten Way Kanan',
    'Kota Bandar Lampung', 'Kota Metro'
  ],
  Banten: [
    'Kabupaten Lebak', 'Kabupaten Pandeglang', 'Kabupaten Serang', 'Kabupaten Tangerang',
    'Kota Cilegon', 'Kota Serang', 'Kota Tangerang', 'Kota Tangerang Selatan'
  ],
  'DKI Jakarta': [
    'Kabupaten Kepulauan Seribu',
    'Kota Jakarta Barat', 'Kota Jakarta Pusat', 'Kota Jakarta Selatan', 'Kota Jakarta Timur',
    'Kota Jakarta Utara'
  ],
  'Jawa Barat': [
    'Kabupaten Bandung', 'Kabupaten Bandung Barat', 'Kabupaten Bekasi', 'Kabupaten Bogor',
    'Kabupaten Ciamis', 'Kabupaten Cianjur', 'Kabupaten Cirebon', 'Kabupaten Garut',
    'Kabupaten Indramayu', 'Kabupaten Karawang', 'Kabupaten Kuningan', 'Kabupaten Majalengka',
    'Kabupaten Pangandaran', 'Kabupaten Purwakarta', 'Kabupaten Subang', 'Kabupaten Sukabumi',
    'Kabupaten Sumedang', 'Kabupaten Tasikmalaya',
    'Kota Bandung', 'Kota Banjar', 'Kota Bekasi', 'Kota Bogor', 'Kota Cimahi', 'Kota Cirebon',
    'Kota Depok', 'Kota Sukabumi', 'Kota Tasikmalaya'
  ],
  'Jawa Tengah': [
    'Kabupaten Banjarnegara', 'Kabupaten Banyumas', 'Kabupaten Batang', 'Kabupaten Blora',
    'Kabupaten Boyolali', 'Kabupaten Brebes', 'Kabupaten Cilacap', 'Kabupaten Demak',
    'Kabupaten Grobogan', 'Kabupaten Jepara', 'Kabupaten Karanganyar', 'Kabupaten Kebumen',
    'Kabupaten Kendal', 'Kabupaten Klaten', 'Kabupaten Kudus', 'Kabupaten Magelang',
    'Kabupaten Pati', 'Kabupaten Pekalongan', 'Kabupaten Pemalang', 'Kabupaten Purbalingga',
    'Kabupaten Purworejo', 'Kabupaten Rembang', 'Kabupaten Semarang', 'Kabupaten Sragen',
    'Kabupaten Sukoharjo', 'Kabupaten Tegal', 'Kabupaten Temanggung', 'Kabupaten Wonogiri',
    'Kabupaten Wonosobo',
    'Kota Magelang', 'Kota Pekalongan', 'Kota Salatiga', 'Kota Semarang', 'Kota Surakarta', 'Kota Tegal'
  ],
  'DI Yogyakarta': [
    'Kabupaten Bantul', 'Kabupaten Gunungkidul', 'Kabupaten Kulon Progo', 'Kabupaten Sleman',
    'Kota Yogyakarta'
  ],
  'Jawa Timur': [
    'Kabupaten Bangkalan', 'Kabupaten Banyuwangi', 'Kabupaten Blitar', 'Kabupaten Bojonegoro',
    'Kabupaten Bondowoso', 'Kabupaten Gresik', 'Kabupaten Jember', 'Kabupaten Jombang',
    'Kabupaten Kediri', 'Kabupaten Lamongan', 'Kabupaten Lumajang', 'Kabupaten Madiun',
    'Kabupaten Magetan', 'Kabupaten Malang', 'Kabupaten Mojokerto', 'Kabupaten Nganjuk',
    'Kabupaten Ngawi', 'Kabupaten Pacitan', 'Kabupaten Pamekasan', 'Kabupaten Pasuruan',
    'Kabupaten Ponorogo', 'Kabupaten Probolinggo', 'Kabupaten Sampang', 'Kabupaten Sidoarjo',
    'Kabupaten Situbondo', 'Kabupaten Sumenep', 'Kabupaten Trenggalek', 'Kabupaten Tuban',
    'Kabupaten Tulungagung',
    'Kota Batu', 'Kota Blitar', 'Kota Kediri', 'Kota Madiun', 'Kota Malang', 'Kota Mojokerto',
    'Kota Pasuruan', 'Kota Probolinggo', 'Kota Surabaya'
  ],
  Bali: [
    'Kabupaten Badung', 'Kabupaten Bangli', 'Kabupaten Buleleng', 'Kabupaten Gianyar',
    'Kabupaten Jembrana', 'Kabupaten Karangasem', 'Kabupaten Klungkung', 'Kabupaten Tabanan',
    'Kota Denpasar'
  ],
  'Nusa Tenggara Barat': [
    'Kabupaten Bima', 'Kabupaten Dompu', 'Kabupaten Lombok Barat', 'Kabupaten Lombok Tengah',
    'Kabupaten Lombok Timur', 'Kabupaten Lombok Utara', 'Kabupaten Sumbawa', 'Kabupaten Sumbawa Barat',
    'Kota Bima', 'Kota Mataram'
  ],
  'Nusa Tenggara Timur': [
    'Kabupaten Alor', 'Kabupaten Belu', 'Kabupaten Ende', 'Kabupaten Flores Timur',
    'Kabupaten Kupang', 'Kabupaten Lembata', 'Kabupaten Malaka', 'Kabupaten Manggarai',
    'Kabupaten Manggarai Barat', 'Kabupaten Manggarai Timur', 'Kabupaten Nagekeo', 'Kabupaten Ngada',
    'Kabupaten Rote Ndao', 'Kabupaten Sabu Raijua', 'Kabupaten Sikka', 'Kabupaten Sumba Barat',
    'Kabupaten Sumba Barat Daya', 'Kabupaten Sumba Tengah', 'Kabupaten Sumba Timur',
    'Kabupaten Timor Tengah Selatan', 'Kabupaten Timor Tengah Utara',
    'Kota Kupang'
  ],
  'Kalimantan Barat': [
    'Kabupaten Bengkayang', 'Kabupaten Kapuas Hulu', 'Kabupaten Kayong Utara', 'Kabupaten Ketapang',
    'Kabupaten Kubu Raya', 'Kabupaten Landak', 'Kabupaten Melawi', 'Kabupaten Mempawah',
    'Kabupaten Sambas', 'Kabupaten Sanggau', 'Kabupaten Sekadau', 'Kabupaten Sintang',
    'Kota Pontianak', 'Kota Singkawang'
  ],
  'Kalimantan Tengah': [
    'Kabupaten Barito Selatan', 'Kabupaten Barito Timur', 'Kabupaten Barito Utara', 'Kabupaten Gunung Mas',
    'Kabupaten Kapuas', 'Kabupaten Katingan', 'Kabupaten Kotawaringin Barat', 'Kabupaten Kotawaringin Timur',
    'Kabupaten Lamandau', 'Kabupaten Murung Raya', 'Kabupaten Pulang Pisau', 'Kabupaten Seruyan',
    'Kabupaten Sukamara',
    'Kota Palangka Raya'
  ],
  'Kalimantan Selatan': [
    'Kabupaten Balangan', 'Kabupaten Banjar', 'Kabupaten Barito Kuala', 'Kabupaten Hulu Sungai Selatan',
    'Kabupaten Hulu Sungai Tengah', 'Kabupaten Hulu Sungai Utara', 'Kabupaten Kotabaru', 'Kabupaten Tabalong',
    'Kabupaten Tanah Bumbu', 'Kabupaten Tanah Laut', 'Kabupaten Tapin',
    'Kota Banjarbaru', 'Kota Banjarmasin'
  ],
  'Kalimantan Timur': [
    'Kabupaten Berau', 'Kabupaten Kutai Barat', 'Kabupaten Kutai Kartanegara', 'Kabupaten Kutai Timur',
    'Kabupaten Mahakam Ulu', 'Kabupaten Paser', 'Kabupaten Penajam Paser Utara',
    'Kota Balikpapan', 'Kota Bontang', 'Kota Samarinda'
  ],
  'Kalimantan Utara': [
    'Kabupaten Bulungan', 'Kabupaten Malinau', 'Kabupaten Nunukan', 'Kabupaten Tana Tidung',
    'Kota Tarakan'
  ],
  'Sulawesi Utara': [
    'Kabupaten Bolaang Mongondow', 'Kabupaten Bolaang Mongondow Selatan', 'Kabupaten Bolaang Mongondow Timur',
    'Kabupaten Bolaang Mongondow Utara', 'Kabupaten Kepulauan Sangihe',
    'Kabupaten Kepulauan Siau Tagulandang Biaro', 'Kabupaten Kepulauan Talaud', 'Kabupaten Minahasa',
    'Kabupaten Minahasa Selatan', 'Kabupaten Minahasa Tenggara', 'Kabupaten Minahasa Utara',
    'Kota Bitung', 'Kota Kotamobagu', 'Kota Manado', 'Kota Tomohon'
  ],
  Gorontalo: [
    'Kabupaten Boalemo', 'Kabupaten Bone Bolango', 'Kabupaten Gorontalo', 'Kabupaten Gorontalo Utara',
    'Kabupaten Pohuwato',
    'Kota Gorontalo'
  ],
  'Sulawesi Tengah': [
    'Kabupaten Banggai', 'Kabupaten Banggai Kepulauan', 'Kabupaten Banggai Laut', 'Kabupaten Buol',
    'Kabupaten Donggala', 'Kabupaten Morowali', 'Kabupaten Morowali Utara', 'Kabupaten Parigi Moutong',
    'Kabupaten Poso', 'Kabupaten Sigi', 'Kabupaten Tojo Una-Una', 'Kabupaten Tolitoli',
    'Kota Palu'
  ],
  'Sulawesi Barat': [
    'Kabupaten Majene', 'Kabupaten Mamasa', 'Kabupaten Mamuju', 'Kabupaten Mamuju Tengah',
    'Kabupaten Pasangkayu', 'Kabupaten Polewali Mandar'
  ],
  'Sulawesi Selatan': [
    'Kabupaten Bantaeng', 'Kabupaten Barru', 'Kabupaten Bone', 'Kabupaten Bulukumba',
    'Kabupaten Enrekang', 'Kabupaten Gowa', 'Kabupaten Jeneponto', 'Kabupaten Kepulauan Selayar',
    'Kabupaten Luwu', 'Kabupaten Luwu Timur', 'Kabupaten Luwu Utara', 'Kabupaten Maros',
    'Kabupaten Pangkajene dan Kepulauan', 'Kabupaten Pinrang', 'Kabupaten Sidenreng Rappang',
    'Kabupaten Sinjai', 'Kabupaten Soppeng', 'Kabupaten Takalar', 'Kabupaten Tana Toraja',
    'Kabupaten Toraja Utara', 'Kabupaten Wajo',
    'Kota Makassar', 'Kota Palopo', 'Kota Parepare'
  ],
  'Sulawesi Tenggara': [
    'Kabupaten Bombana', 'Kabupaten Buton', 'Kabupaten Buton Selatan', 'Kabupaten Buton Tengah',
    'Kabupaten Buton Utara', 'Kabupaten Kolaka', 'Kabupaten Kolaka Timur', 'Kabupaten Kolaka Utara',
    'Kabupaten Konawe', 'Kabupaten Konawe Kepulauan', 'Kabupaten Konawe Selatan', 'Kabupaten Konawe Utara',
    'Kabupaten Muna', 'Kabupaten Muna Barat', 'Kabupaten Wakatobi',
    'Kota Baubau', 'Kota Kendari'
  ],
  Maluku: [
    'Kabupaten Buru', 'Kabupaten Buru Selatan', 'Kabupaten Kepulauan Aru', 'Kabupaten Kepulauan Tanimbar',
    'Kabupaten Maluku Barat Daya', 'Kabupaten Maluku Tengah', 'Kabupaten Maluku Tenggara',
    'Kabupaten Seram Bagian Barat', 'Kabupaten Seram Bagian Timur',
    'Kota Ambon', 'Kota Tual'
  ],
  'Maluku Utara': [
    'Kabupaten Halmahera Barat', 'Kabupaten Halmahera Selatan', 'Kabupaten Halmahera Tengah',
    'Kabupaten Halmahera Timur', 'Kabupaten Halmahera Utara', 'Kabupaten Kepulauan Sula',
    'Kabupaten Pulau Morotai', 'Kabupaten Pulau Taliabu',
    'Kota Ternate', 'Kota Tidore Kepulauan'
  ],
  Papua: [
    'Kabupaten Biak Numfor', 'Kabupaten Jayapura', 'Kabupaten Keerom', 'Kabupaten Kepulauan Yapen',
    'Kabupaten Mamberamo Raya', 'Kabupaten Sarmi', 'Kabupaten Supiori', 'Kabupaten Waropen',
    'Kota Jayapura'
  ],
  'Papua Barat': [
    'Kabupaten Fakfak', 'Kabupaten Kaimana', 'Kabupaten Manokwari', 'Kabupaten Manokwari Selatan',
    'Kabupaten Pegunungan Arfak', 'Kabupaten Teluk Bintuni', 'Kabupaten Teluk Wondama'
  ],
  'Papua Barat Daya': [
    'Kabupaten Maybrat', 'Kabupaten Raja Ampat', 'Kabupaten Sorong', 'Kabupaten Sorong Selatan',
    'Kabupaten Tambrauw',
    'Kota Sorong'
  ],
  'Papua Selatan': [
    'Kabupaten Asmat', 'Kabupaten Boven Digoel', 'Kabupaten Mappi', 'Kabupaten Merauke'
  ],
  'Papua Tengah': [
    'Kabupaten Deiyai', 'Kabupaten Dogiyai', 'Kabupaten Intan Jaya', 'Kabupaten Mimika',
    'Kabupaten Nabire', 'Kabupaten Paniai', 'Kabupaten Puncak', 'Kabupaten Puncak Jaya'
  ],
  'Papua Pegunungan': [
    'Kabupaten Jayawijaya', 'Kabupaten Lanny Jaya', 'Kabupaten Mamberamo Tengah', 'Kabupaten Nduga',
    'Kabupaten Pegunungan Bintang', 'Kabupaten Tolikara', 'Kabupaten Yahukimo', 'Kabupaten Yalimo'
  ],
  [MOBILE_PROVINCE]: [MOBILE_REGENCY]
}

/**
 * Pemetaan nilai lama yang tidak lagi sesuai penamaan baku.
 *
 * Berisi tiga jenis kasus yang tidak dapat dipecahkan secara otomatis:
 * ejaan yang keliru, nama kecamatan/pelabuhan yang dicatat sebagai
 * kabupaten/kota, dan nama yang dimiliki sekaligus oleh sebuah kota dan sebuah
 * kabupaten. Untuk kasus ketiga, pilihan ditetapkan dari koordinat aloptama
 * yang bersangkutan.
 */
export const legacyRegencyAliases: Record<string, Record<string, string>> = {
  Aceh: { Sabang: 'Kota Sabang' },
  'Sumatera Utara': {
    // Belawan adalah kecamatan pelabuhan di dalam Kota Medan.
    'Medan Belawan': 'Kota Medan'
  },
  'Sumatera Barat': {
    // Bungus Teluk Kabung adalah kecamatan di dalam Kota Padang.
    'Bungus Teluk Kabung': 'Kota Padang'
  },
  Banten: {
    // Merak adalah pelabuhan di dalam Kota Cilegon.
    Merak: 'Kota Cilegon'
  },
  'Jawa Tengah': {
    // AWS Maritim Semarang berada di Pelabuhan Tanjung Emas, Kota Semarang.
    Semarang: 'Kota Semarang'
  },
  'Jawa Timur': {
    // MAWS Malang berada di pesisir selatan, wilayah Kabupaten Malang.
    Malang: 'Kabupaten Malang',
    // AWS Maritim Probolinggo berada di pelabuhan dalam Kota Probolinggo.
    Probolinggo: 'Kota Probolinggo'
  },
  'Nusa Tenggara Timur': {
    // AWS Maritim Kupang berada di Kota Kupang.
    Kupang: 'Kota Kupang'
  },
  'Sulawesi Barat': {
    // Ejaan lama keliru: "Mammuju".
    Mammuju: 'Kabupaten Mamuju'
  },
  Maluku: {
    Tanimbar: 'Kabupaten Kepulauan Tanimbar'
  },
  'Maluku Utara': {
    // Ejaan lama memakai spasi ganda dan urutan kata terbalik.
    'Kepulauan  Tidore': 'Kota Tidore Kepulauan',
    'Kepulauan Tidore': 'Kota Tidore Kepulauan'
  },
  Papua: {
    // AWS Maritim Jayapura berada di Kota Jayapura.
    Jayapura: 'Kota Jayapura'
  },
  'Papua Barat Daya': {
    // AWS Maritim Sorong berada di Kota Sorong.
    Sorong: 'Kota Sorong'
  }
}

function comparisonKey(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

/** Nama wilayah tanpa awalan "Kota"/"Kabupaten", untuk pencocokan nilai lama. */
function bareName(value: string) {
  return comparisonKey(value.replace(/^(kabupaten|kota)\s+/i, ''))
}

/**
 * Mencari nama baku kabupaten/kota untuk sebuah nilai lama dalam satu provinsi.
 * Mengembalikan undefined bila nilai tidak dikenali, agar data yang memang belum
 * jelas tidak dipaksakan menjadi wilayah tertentu.
 */
export function canonicalRegency(province: string, regency: string): string | undefined {
  if (!province || !regency) return undefined
  if (regency === UNIDENTIFIED_REGENCY || regency === MOBILE_REGENCY) return regency

  const alias = legacyRegencyAliases[province]?.[regency]
  if (alias) return alias

  const options = wilayahIndonesia[province]
  if (!options) return undefined

  const exact = options.find(item => item === regency)
  if (exact) return exact

  const sameKey = options.find(item => comparisonKey(item) === comparisonKey(regency))
  if (sameKey) return sameKey

  // Nilai lama umumnya tanpa awalan. Hanya diterima bila padanannya tunggal,
  // sehingga "Bandung" yang bisa berarti kota maupun kabupaten tidak ditebak.
  const bare = bareName(regency)
  const matches = options.filter(item => bareName(item) === bare)
  return matches.length === 1 ? matches[0] : undefined
}

export const provinceNames = Object.keys(wilayahIndonesia)
export const regencyTotal = Object.values(wilayahIndonesia)
  .reduce((total, list) => total + list.length, 0) - 1 // tanpa pseudo "Kapal/Vessel"
