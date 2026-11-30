export const VAWS_VESSEL_MAP: Record<string, string> = {
  '300534060012500': '#01 - KM. Gunung Dempo',
  '300534060011470': '#02 - KM. Leuser',
  '300534060016810': '#03 - KM. Dharma Ferry VII',
  '300534060019820': '#04 - KM. Kirana',
  '300234067112510': '#05 - KM. Sinabung',
  '300234067800080': '#07 - KM. Dharma Rucitra VII',
  '300534060013830': '#08 - KM. Dharma Kencana IX',
  '300534060010830': '#09 - KMP. Labuhan Haji',
  '300234067116020': '#10 - KM. Dharma Kartika III',
  '300534060018810': '#11 - KM. Dharma Kartika IX',
  '300534060013840': '#12 - KM. Perdana Nusantara',
  '300234067014730': '#13 - KM. Kirana VII',
  '300534060018460': '#14 - KM. Wicitra Dharma I',
  '300534060011830': '#15 - KM. Kirana III',
  '300234065155230': '#16 - KMP. Dalente Woba',
  '300534060010820': '#17 - KM. Dharma Ferry 3',
  '300534060012830': '#18 - KM. Dharma Rucitra 9',
  '300534060011840': '#19 - KM. Awu',
  '300534060017810': '#20 - KMP. Bahtera Nusantara 02',
  '300534060014830': '#21 - KMP. Madani',
  '300534060012840': '#22 - KM. Dharma Ferry 2',
  '300534060017830': '#24 - KM. Dharma Kartika VII',
  '300234067018930': '#25 - KM. Dharma Kencana VII',
  '300534060012480': '#26 - KM. Legundi',
  '300534060018820': '#27 - KMP. Aceh Hebat 1',
  '300534060014840': '#28 - KM. Kelud',
  '300534060013820': '#29 - KM. Lambelu',
  '300534060019810': '#30 - KMP. Wayangan',
  '300534062474380': '#31 - KM. Pangrango',
  '300534062476610': '#32 - KM Sirimau',
  '300534062479620': '#33 - KM. Bukit Raya',
  '300534060908630': '#34 - KM. Dorolonda',
  '300534062472630': '#35 - KM. Wilis',
  '300234068479260': '#36 - KM. Sabuk Nusantara 48',
  '300234068472010': '#37 - KFC. Jetliner',
  '300234068375980': '#38 - KM. Egon',
  '300234068572060': '#39 - KM. Labobar',
  '300234068370410': '#40 - KM. Lawit'
}

export const VAWS_QC_PARAMETERS = [
  'wind_force',
  'wind_direction',
  'sea_temperature',
  'temperature',
  'relative_humidity_alti',
  'pressure'
] as const

export const VAWS_PARAM_LABELS: Record<string, string> = {
  wind_force: 'Wind Force',
  wind_direction: 'Wind Direction',
  sea_temperature: 'Sea Temperature',
  temperature: 'Air Temperature',
  relative_humidity_alti: 'Relative Humidity',
  pressure: 'Pressure'
}
