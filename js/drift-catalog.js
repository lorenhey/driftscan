/**
 * DriftScan — Catálogo de radiofuentes, observatorios y escenarios de referencia /
 * Catalog of radio sources, observatories, and reference scenarios.
 * Coordenadas ecuatoriales en época J2000.0 (ICRS aproximado para planificación rápida en navegador).
 * Equatorial coordinates in epoch J2000.0 (approximate ICRS for quick browser planning).
 */

const DriftCatalog = (() => {
  const TARGETS = [
    {
      id: 'cyg_a',
      name: 'Cygnus A (3C 405)',
      shortName: 'Cyg A',
      type: 'Radiogalaxia FR-II',
      typeEn: 'FR-II radio galaxy',
      ra: 299.8681, // 19h 59m 28.35s
      dec: 40.7339, // +40° 44' 02.1"
      flux1420: '1600 Jy',
      notes: 'Radiogalaxia clásica con lóbulos de sincrotrón; calibrador principal del hemisferio norte.',
      notesEn: 'Classic synchrotron-lobe radio galaxy; primary northern-hemisphere calibrator.'
    },
    {
      id: 'cas_a',
      name: 'Cassiopeia A (3C 461)',
      shortName: 'Cas A',
      type: 'Remanente de supernova',
      typeEn: 'Supernova remnant',
      ra: 350.8500, // 23h 23m 24.0s
      dec: 58.8150, // +58° 48' 54"
      flux1420: '~2400 Jy (secular)',
      flux1420En: '~2400 Jy (secular)',
      notes: 'Remanente de supernova brillante en el norte; su densidad de flujo disminuye lentamente con el tiempo.',
      notesEn: 'Bright northern supernova remnant; its flux density declines slowly over time.'
    },
    {
      id: 'tau_a',
      name: 'Taurus A (M1 / 3C 144)',
      shortName: 'Tau A',
      type: 'Nebulosa de viento de púlsar',
      typeEn: 'Pulsar wind nebula',
      ra: 83.6331, // 05h 34m 31.9s
      dec: 22.0145, // +22° 00' 52.2"
      flux1420: '900 Jy',
      notes: 'Nebulosa del Cangrejo (SN 1054), visible desde ambos hemisferios; calibrador de flujo y polarización.',
      notesEn: 'Crab Nebula (SN 1054), visible from both hemispheres; flux and polarization calibrator.'
    },
    {
      id: 'vir_a',
      name: 'Virgo A (M87 / 3C 274)',
      shortName: 'Vir A',
      type: 'Galaxia elíptica / AGN',
      typeEn: 'Elliptical galaxy / AGN',
      ra: 187.7059, // 12h 30m 49.4s
      dec: 12.3911, // +12° 23' 28.0"
      flux1420: '210 Jy',
      notes: 'Radiofuente ecuatorial de referencia, útil para ensayos de tránsito desde latitudes medias norte y sur.',
      notesEn: 'Equatorial reference radio source, useful for transit tests from northern and southern mid-latitudes.'
    },
    {
      id: 'sgr_a',
      name: 'Sagittarius A* (región central)',
      nameEn: 'Sagittarius A* (central region)',
      shortName: 'Sgr A*',
      type: 'Centro galáctico',
      typeEn: 'Galactic center',
      ra: 266.4168, // 17h 45m 40.0s
      dec: -29.0078, // -29° 00' 28.1"
      flux1420: '~1000 Jy (integrada)',
      flux1420En: '~1000 Jy (integrated)',
      notes: 'Complejo del centro galáctico; culmina cerca del cenit en latitudes australes medias.',
      notesEn: 'Galactic center complex; culminates near zenith at southern mid-latitudes.'
    },
    {
      id: 'cen_a',
      name: 'Centaurus A (NGC 5128)',
      shortName: 'Cen A',
      type: 'Radiogalaxia activa',
      typeEn: 'Active radio galaxy',
      ra: 201.3651, // 13h 25m 27.6s
      dec: -43.0191, // -43° 01' 08.8"
      flux1420: '~1330 Jy (integrada)',
      flux1420En: '~1330 Jy (integrated)',
      notes: 'Radiofuente austral extensa de alta declinación sur; culminación favorable en Argentina y Australia.',
      notesEn: 'Extended southern radio source at high southern declination; favorable culmination from Argentina and Australia.'
    },
    {
      id: 'sun_radio',
      name: 'Sol en calma (ref. equinoccial)',
      nameEn: 'Quiet Sun (equinox ref.)',
      shortName: 'Sol (ref.)',
      shortNameEn: 'Sun (ref.)',
      type: 'Emisión solar térmica',
      typeEn: 'Thermal solar emission',
      ra: 180.0,
      dec: 0.0,
      flux1420: '~10⁵ Jy (variable)',
      flux1420En: '~10⁵ Jy (variable)',
      notes: 'Posición equinoccial de referencia (α = 12h, δ = 0°); para fechas reales usar efemérides solares en Python/Astropy.',
      notesEn: 'Equinox reference position (α = 12h, δ = 0°); for actual dates use solar ephemerides in Python/Astropy.'
    }
  ];

  const OBSERVATORIES = [
    {
      id: 'iar',
      name: 'Instituto Argentino de Radioastronomía (IAR)',
      nameEn: 'Argentine Institute of Radio Astronomy (IAR)',
      shortName: 'IAR (30 m)',
      locationStr: 'Berazategui, Buenos Aires, Argentina',
      locationStrEn: 'Berazategui, Buenos Aires, Argentina',
      lat: -34.865,
      lon: -58.140,
      elevationM: 20,
      dishDiameterM: 30.0,
      typicalFwhmDeg: 0.5
    },
    {
      id: 'vla',
      name: 'Very Large Array (VLA)',
      nameEn: 'Very Large Array (VLA)',
      shortName: 'VLA (25 m)',
      locationStr: 'Socorro, Nuevo México, EE. UU.',
      locationStrEn: 'Socorro, New Mexico, USA',
      lat: 34.078,
      lon: -107.618,
      elevationM: 2124,
      dishDiameterM: 25.0,
      typicalFwhmDeg: 0.5
    },
    {
      id: 'parkes',
      name: 'Observatorio de Parkes (Murriyang)',
      nameEn: 'Parkes Observatory (Murriyang)',
      shortName: 'Parkes (64 m)',
      locationStr: 'Nueva Gales del Sur, Australia',
      locationStrEn: 'New South Wales, Australia',
      lat: -32.998,
      lon: 148.263,
      elevationM: 392,
      dishDiameterM: 64.0,
      typicalFwhmDeg: 0.24
    },
    {
      id: 'green_bank',
      name: 'Green Bank Observatory (GBT)',
      nameEn: 'Green Bank Observatory (GBT)',
      shortName: 'GBT (100 m)',
      locationStr: 'Virginia Occidental, EE. UU.',
      locationStrEn: 'West Virginia, USA',
      lat: 38.433,
      lon: -79.840,
      elevationM: 824,
      dishDiameterM: 100.0,
      typicalFwhmDeg: 0.15
    },
    {
      id: 'effelsberg',
      name: 'Radiotelescopio de Effelsberg',
      nameEn: 'Effelsberg Radio Telescope',
      shortName: 'Effelsberg (100 m)',
      locationStr: 'Bad Münstereifel, Alemania',
      locationStrEn: 'Bad Münstereifel, Germany',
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
      name: 'Cygnus A en meridiano norte — IAR (haz 2.4°)',
      nameEn: 'Cygnus A at northern meridian — IAR (2.4° beam)',
      siteId: 'iar',
      targetId: 'cyg_a',
      fwhmDeg: 2.4,
      elevOffsetDeg: 0.0,
      model: 'gaussian',
      tSysK: 48.0,
      tSrcK: 24.5,
      noiseRmsK: 0.4,
      durationMin: 45.0,
      description: 'Cruce por el meridiano norte a baja elevación (Alt 14.4°) desde Berazategui.',
      descriptionEn: 'Low-elevation northern meridian crossing (Alt 14.4°) from Berazategui.'
    },
    {
      id: 'bench_sgr_iar',
      name: 'Sagittarius A* cerca del cenit — IAR (haz 2.4°)',
      nameEn: 'Sagittarius A* near zenith — IAR (2.4° beam)',
      siteId: 'iar',
      targetId: 'sgr_a',
      fwhmDeg: 2.4,
      elevOffsetDeg: 0.0,
      model: 'gaussian',
      tSysK: 52.0,
      tSrcK: 31.0,
      noiseRmsK: 0.35,
      durationMin: 45.0,
      description: 'Tránsito alto sobre el meridiano norte en latitudes medias australes (Alt 84.1°).',
      descriptionEn: 'High-elevation northern meridian transit at southern mid-latitudes (Alt 84.1°).'
    },
    {
      id: 'bench_cas_vla',
      name: 'Cassiopeia A en meridiano norte — VLA (haz 1.8°)',
      nameEn: 'Cassiopeia A at northern meridian — VLA (1.8° beam)',
      siteId: 'vla',
      targetId: 'cas_a',
      fwhmDeg: 1.8,
      elevOffsetDeg: 0.0,
      model: 'gaussian',
      tSysK: 35.0,
      tSrcK: 38.0,
      noiseRmsK: 0.3,
      durationMin: 60.0,
      description: 'Declinación alta (+58.8°): la velocidad de barrido en cielo se reduce por el factor cos(δ).',
      descriptionEn: 'High declination (+58.8°): sky drift rate slows down by the cos(δ) factor.'
    },
    {
      id: 'bench_tau_airy',
      name: 'Taurus A con patrón difractivo de Airy — IAR',
      nameEn: 'Taurus A with Airy diffraction pattern — IAR',
      siteId: 'iar',
      targetId: 'tau_a',
      fwhmDeg: 2.0,
      elevOffsetDeg: 0.0,
      model: 'airy',
      tSysK: 42.0,
      tSrcK: 18.0,
      noiseRmsK: 0.25,
      durationMin: 50.0,
      description: 'Modelo [2 J1(u)/u]² de apertura circular uniforme con lóbulos secundarios visibles.',
      descriptionEn: 'Uniform circular aperture [2 J1(u)/u]² model with visible sidelobes.'
    },
    {
      id: 'bench_grazing',
      name: 'Tránsito rasante de Virgo A (ΔAlt = +1.2°) — IAR',
      nameEn: 'Grazing transit of Virgo A (ΔAlt = +1.2°) — IAR',
      siteId: 'iar',
      targetId: 'vir_a',
      fwhmDeg: 2.5,
      elevOffsetDeg: 1.2,
      model: 'gaussian',
      tSysK: 45.0,
      tSrcK: 18.0,
      noiseRmsK: 0.3,
      durationMin: 40.0,
      description: 'La antena apunta 1.2° desplazada en elevación respecto a la culminación: cae la amplitud medida.',
      descriptionEn: 'Antenna pointed 1.2° off culmination in elevation: measured peak amplitude drops.'
    },
    {
      id: 'bench_sun',
      name: 'Tránsito solar de alta amplitud — IAR',
      nameEn: 'High-amplitude solar transit — IAR',
      siteId: 'iar',
      targetId: 'sun_radio',
      fwhmDeg: 2.5,
      elevOffsetDeg: 0.0,
      model: 'gaussian',
      tSysK: 60.0,
      tSrcK: 120.0,
      noiseRmsK: 0.8,
      durationMin: 50.0,
      description: 'Cruce ecuatorial con señal intensa sobre deriva térmica lineal del receptor.',
      descriptionEn: 'Equatorial crossing with strong signal over linear receiver thermal drift.'
    }
  ];

  function localize(item, field, lang = 'es') {
    if (!item) return '';
    if (lang === 'en') {
      const enKey = `${field}En`;
      if (item[enKey] !== undefined && item[enKey] !== null) return item[enKey];
    }
    return item[field] !== undefined && item[field] !== null ? item[field] : '';
  }

  function formatRA(raDeg) {
    const totalSec = (((raDeg % 360) + 360) % 360) * 240.0;
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${s.toFixed(1).padStart(4, '0')}s`;
  }

  function formatDec(decDeg) {
    const sign = decDeg >= 0 ? '+' : '−';
    const abs = Math.abs(decDeg);
    const d = Math.floor(abs);
    const mFloat = (abs - d) * 60;
    const m = Math.floor(mFloat);
    const s = (mFloat - m) * 60;
    return `${sign}${String(d).padStart(2, '0')}° ${String(m).padStart(2, '0')}′ ${s.toFixed(0).padStart(2, '0')}″`;
  }

  function formatHoursHMS(hours) {
    const wrapped = ((hours % 24) + 24) % 24;
    const totalSec = wrapped * 3600.0;
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${s.toFixed(1).padStart(4, '0')}s`;
  }

  return {
    TARGETS,
    OBSERVATORIES,
    BENCHMARKS,
    localize,
    formatRA,
    formatDec,
    formatHoursHMS
  };
})();
