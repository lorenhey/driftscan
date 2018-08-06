/**
 * DriftScan - Astronomical Catalog & Scenarios
 * Radio sources, observatories, and precomputed benchmark observations.
 */

const DriftCatalog = (() => {
  const TARGETS = [
    {
      id: 'cyg_a',
      name: 'Cygnus A (Cyg A)',
      type: 'Radiogalaxia (Jets Relativistas)',
      ra: 299.868, // degrees (19h 59m 28.3s)
      dec: 40.733, // degrees (+40° 44' 02")
      flux1420: 1600.0, // Jy
      description: 'Radiogalaxia clásica FR-II con lóbulos gigantescos y emisión de sincrotrón extremadamente potente.'
    },
    {
      id: 'cas_a',
      name: 'Cassiopeia A (Cas A)',
      type: 'Remanente de Supernova (SNR)',
      ra: 350.850, // degrees (23h 23m 24.0s)
      dec: 58.815, // degrees (+58° 48' 54")
      flux1420: 2700.0, // Jy
      description: 'El remanente de supernova más brillante del hemisferio norte, fuente de calibración astrofísica fundamental.'
    },
    {
      id: 'tau_a',
      name: 'Taurus A (Tau A / Nebulosa del Cangrejo)',
      type: 'Plerión / Nebulosa de Viento de Púlsar',
      ra: 83.633, // degrees (05h 34m 32.0s)
      dec: 22.014, // degrees (+22° 00' 52")
      flux1420: 900.0, // Jy
      description: 'Nebulosa remanente de la supernova histórica de 1054, alimentada por el púlsar del Cangrejo (PSR B0531+21).'
    },
    {
      id: 'vir_a',
      name: 'Virgo A (Vir A / M87)',
      type: 'Galaxia Elíptica Gigante (Jet AGN)',
      ra: 187.705, // degrees (12h 30m 49.4s)
      dec: 12.391, // degrees (+12° 23' 28")
      flux1420: 210.0, // Jy
      description: 'Monstruo elíptico en el centro del cúmulo de Virgo, hogar del agujero negro supermasivo fotografiado por el EHT.'
    },
    {
      id: 'sgr_a',
      name: 'Sagittarius A* (Sgr A*)',
      type: 'Centro Galáctico / Radiofuente Compacta',
      ra: 266.417, // degrees (17h 45m 40.0s)
      dec: -29.008, // degrees (-29° 00' 28")
      flux1420: 1000.0, // Jy (emisión compleja integrada)
      description: 'El corazón de la Vía Láctea, cruzando alto en los cielos del hemisferio sur.'
    },
    {
      id: 'sun_radio',
      name: 'Sol Radioeléctrico (Quiet Sun)',
      type: 'Estrella / Plasma Solar Térmico',
      ra: 180.0, // Referencia equinoccial representativa
      dec: 0.0,
      flux1420: 100000.0, // ~100 sfu
      description: 'Emisión radioeléctrica de la cromosfera y corona solar en ondas centimétricas (1.4 GHz).'
    }
  ];

  const OBSERVATORIES = [
    {
      id: 'iar',
      name: 'Instituto Argentino de Radioastronomía (IAR)',
      locationStr: 'Berazategui, Buenos Aires, Argentina',
      lat: -34.865,
      lon: -58.140,
      elevationM: 20,
      dishDiameterM: 30.0,
      typicalFwhmDeg: 2.5
    },
    {
      id: 'vla',
      name: 'Very Large Array (VLA)',
      locationStr: 'Plains of San Agustin, New Mexico, USA',
      lat: 34.078,
      lon: -107.618,
      elevationM: 2124,
      dishDiameterM: 25.0,
      typicalFwhmDeg: 0.5
    },
    {
      id: 'parkes',
      name: 'Parkes Radio Observatory ("The Dish")',
      locationStr: 'New South Wales, Australia',
      lat: -32.998,
      lon: 148.263,
      elevationM: 392,
      dishDiameterM: 64.0,
      typicalFwhmDeg: 0.25
    },
    {
      id: 'green_bank',
      name: 'Green Bank Observatory (GBO)',
      locationStr: 'West Virginia, USA',
      lat: 38.433,
      lon: -79.840,
      elevationM: 824,
      dishDiameterM: 100.0,
      typicalFwhmDeg: 0.15
    },
    {
      id: 'effelsberg',
      name: 'Effelsberg 100m Radio Telescope',
      locationStr: 'Bad Münstereifel, Alemania',
      lat: 50.525,
      lon: 6.883,
      elevationM: 319,
      dishDiameterM: 100.0,
      typicalFwhmDeg: 0.15
    }
  ];

  const BENCHMARKS = [
    {
      id: 'bench_cyg_iar',
      name: 'Tránsito de Cygnus A — IAR Antena 1 (30 m)',
      siteId: 'iar',
      targetId: 'cyg_a',
      fwhmDeg: 2.4,
      model: 'gaussian',
      tSysK: 48.0,
      tSrcK: 24.5,
      noiseRmsK: 0.4,
      durationMin: 45.0,
      description: 'Observación de meridiano de Cygnus A culminando a baja elevación norte (Alt 14.3° N) con antena parabólica de 30 metros.'
    },
    {
      id: 'bench_cas_vla',
      name: 'Tránsito de Cas A — VLA 25m',
      siteId: 'vla',
      targetId: 'cas_a',
      fwhmDeg: 1.8,
      model: 'gaussian',
      tSysK: 35.0,
      tSrcK: 38.0,
      noiseRmsK: 0.3,
      durationMin: 60.0,
      description: 'Cruce cenital de alta elevación de Cassiopeia A en Nuevo México, óptimo para calibración de ganancia y apuntamiento.'
    },
    {
      id: 'bench_tau_airy',
      name: 'Tránsito de Tau A — Patrón Difractivo de Airy',
      siteId: 'iar',
      targetId: 'tau_a',
      fwhmDeg: 2.0,
      model: 'airy',
      tSysK: 42.0,
      tSrcK: 18.0,
      noiseRmsK: 0.25,
      durationMin: 50.0,
      description: 'Tránsito con apertura circular nítida que exhibe el lóbulo principal y los primeros lóbulos secundarios de difracción de Airy.'
    },
    {
      id: 'bench_grazing',
      name: 'Tránsito Rasante (Grazing Beam Crossing)',
      siteId: 'iar',
      targetId: 'vir_a',
      fwhmDeg: 2.5,
      model: 'gaussian',
      tSysK: 45.0,
      tSrcK: 8.5,
      noiseRmsK: 0.35,
      durationMin: 40.0,
      description: 'La fuente cruza por el flanco del haz a 1.2° de distancia del eje óptico, ilustrando atenuación fuera de eje y ensanchamiento aparente.'
    },
    {
      id: 'bench_sun',
      name: 'Tránsito Solar de Alta Amplitud',
      siteId: 'iar',
      targetId: 'sun_radio',
      fwhmDeg: 2.5,
      model: 'gaussian',
      tSysK: 60.0,
      tSrcK: 120.0,
      noiseRmsK: 0.8,
      durationMin: 50.0,
      description: 'Cruce del disco solar a 1.4 GHz con fuerte aumento de temperatura de antena y deriva térmica simulada del receptor.'
    }
  ];

  return {
    TARGETS,
    OBSERVATORIES,
    BENCHMARKS
  };
})();
