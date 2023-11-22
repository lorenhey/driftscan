/**
 * DriftScan — Controlador de interfaz web.
 * Coordina simulador de tránsitos, visualizador dual SVG, ajuste de línea base/gaussiana,
 * carga/exportación CSV y selección desde catálogo.
 */

document.addEventListener('DOMContentLoaded', () => {
  const appState = {
    currentSite: DriftCatalog.OBSERVATORIES[0],
    currentTarget: DriftCatalog.TARGETS[0],
    beamFwhmDeg: 2.4,
    elevOffsetDeg: 0.0,
    beamModel: 'gaussian',
    tSysK: 48.0,
    tSrcK: 24.5,
    durationMin: 45.0,
    currentAxis: 'elapsed',
    currentObservation: null,
    baseline: null,
    baselineInfo: null,
    fitResult: null,
    roi: null
  };

  // Controles principales
  const benchmarkSelect = document.getElementById('benchmark-select');
  const siteSelect = document.getElementById('site-select');
  const targetSelect = document.getElementById('target-select');
  const axisSelect = document.getElementById('axis-select');
  const beamModelSelect = document.getElementById('beam-model-select');

  const inputFwhm = document.getElementById('input-fwhm-deg');
  const labelFwhm = document.getElementById('label-fwhm-val');
  const inputElevOffset = document.getElementById('input-elev-offset');
  const labelElevOffset = document.getElementById('label-elev-offset-val');
  const inputTsys = document.getElementById('input-tsys-k');
  const labelTsys = document.getElementById('label-tsys-val');
  const inputTsrc = document.getElementById('input-tsrc-k');
  const labelTsrc = document.getElementById('label-tsrc-val');
  const inputDuration = document.getElementById('input-duration-min');

  const btnSimulate = document.getElementById('btn-simulate');
  const btnResetZoom = document.getElementById('btn-reset-zoom');
  const btnExportCsv = document.getElementById('btn-export-csv');
  const btnPrint = document.getElementById('btn-print');

  const polyOrderSelect = document.getElementById('baseline-poly-order');
  const btnFitBaseline = document.getElementById('btn-fit-baseline');
  const btnResetBaseline = document.getElementById('btn-reset-baseline');
  const btnFitGaussian = document.getElementById('btn-fit-gaussian');

  const obsMetaList = document.getElementById('obs-meta-list');
  const statusNotice = document.getElementById('status-notice');
  const roiIndicator = document.getElementById('roi-indicator');
  const measurementsTable = document.getElementById('measurements-table-body');
  const fitSummaryNote = document.getElementById('fit-summary-note');
  const mainPlotContainer = document.getElementById('main-plot-container');
  const skyPlotContainer = document.getElementById('sky-plot-container');

  const catalogTargetsBody = document.getElementById('catalog-targets-body');
  const catalogSitesBody = document.getElementById('catalog-sites-body');

  const dropZone = document.getElementById('drift-drop-zone');
  const fileInput = document.getElementById('drift-file-input');

  function populateSelects() {
    DriftCatalog.OBSERVATORIES.forEach(s => {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = `${s.name} (${s.lat >= 0 ? '+' : ''}${s.lat.toFixed(2)}°, ${s.lon >= 0 ? '+' : ''}${s.lon.toFixed(2)}°)`;
      siteSelect.appendChild(opt);
    });

    DriftCatalog.TARGETS.forEach(t => {
      const opt = document.createElement('option');
      opt.value = t.id;
      opt.textContent = `${t.name} [δ ${t.dec >= 0 ? '+' : ''}${t.dec.toFixed(1)}°]`;
      targetSelect.appendChild(opt);
    });

    DriftCatalog.BENCHMARKS.forEach(b => {
      const opt = document.createElement('option');
      opt.value = b.id;
      opt.textContent = b.name;
      benchmarkSelect.appendChild(opt);
    });
  }

  function populateCatalogTables() {
    if (catalogTargetsBody) {
      catalogTargetsBody.innerHTML = DriftCatalog.TARGETS.map(t => `
        <tr>
          <td><strong>${t.name}</strong><div class="cell-sub">${t.notes}</div></td>
          <td>${t.type}</td>
          <td class="num">${DriftCatalog.formatRA(t.ra)}<div class="cell-sub">${t.ra.toFixed(3)}°</div></td>
          <td class="num">${DriftCatalog.formatDec(t.dec)}<div class="cell-sub">${t.dec >= 0 ? '+' : ''}${t.dec.toFixed(3)}°</div></td>
          <td class="num">${t.flux1420}</td>
          <td class="action-col"><button type="button" class="btn-small" data-select-target="${t.id}">Cargar</button></td>
        </tr>
      `).join('');

      catalogTargetsBody.querySelectorAll('[data-select-target]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-select-target');
          const found = DriftCatalog.TARGETS.find(t => t.id === id);
          if (!found) return;
          appState.currentTarget = found;
          targetSelect.value = found.id;
          appState.elevOffsetDeg = 0.0;
          syncInputsFromState();
          runSimulation();
          document.getElementById('observacion').scrollIntoView({ behavior: 'smooth' });
        });
      });
    }

    if (catalogSitesBody) {
      catalogSitesBody.innerHTML = DriftCatalog.OBSERVATORIES.map(s => `
        <tr>
          <td><strong>${s.name}</strong><div class="cell-sub">${s.locationStr}</div></td>
          <td class="num">${s.lat >= 0 ? '+' : ''}${s.lat.toFixed(3)}°</td>
          <td class="num">${s.lon >= 0 ? '+' : ''}${s.lon.toFixed(3)}°</td>
          <td class="num">${s.elevationM} m</td>
          <td class="num">${s.dishDiameterM.toFixed(0)} m</td>
          <td class="action-col"><button type="button" class="btn-small" data-select-site="${s.id}">Usar sitio</button></td>
        </tr>
      `).join('');

      catalogSitesBody.querySelectorAll('[data-select-site]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-select-site');
          const found = DriftCatalog.OBSERVATORIES.find(s => s.id === id);
          if (!found) return;
          appState.currentSite = found;
          siteSelect.value = found.id;
          runSimulation();
          document.getElementById('observacion').scrollIntoView({ behavior: 'smooth' });
        });
      });
    }
  }

  function syncInputsFromState() {
    siteSelect.value = appState.currentSite.id;
    targetSelect.value = appState.currentTarget.id;
    beamModelSelect.value = appState.beamModel;
    inputFwhm.value = appState.beamFwhmDeg;
    labelFwhm.textContent = `${appState.beamFwhmDeg.toFixed(1)}°`;
    inputElevOffset.value = appState.elevOffsetDeg;
    labelElevOffset.textContent = `${appState.elevOffsetDeg >= 0 ? '+' : ''}${appState.elevOffsetDeg.toFixed(1)}°`;
    inputTsys.value = appState.tSysK;
    labelTsys.textContent = `${appState.tSysK.toFixed(0)} K`;
    inputTsrc.value = appState.tSrcK;
    labelTsrc.textContent = `${appState.tSrcK.toFixed(1)} K`;
    inputDuration.value = appState.durationMin;
  }

  function setStatusNotice(message, isWarning = false) {
    if (!statusNotice) return;
    if (!message) {
      statusNotice.hidden = true;
      statusNotice.textContent = '';
      statusNotice.className = 'status-notice';
      return;
    }
    statusNotice.hidden = false;
    statusNotice.textContent = message;
    statusNotice.className = isWarning ? 'status-notice status-warn' : 'status-notice';
  }

  function updateAxisOptionsAvailability(hasGeometry) {
    Array.from(axisSelect.options).forEach(opt => {
      if (opt.value !== 'elapsed') {
        opt.disabled = !hasGeometry;
      }
    });
    if (!hasGeometry) {
      appState.currentAxis = 'elapsed';
      axisSelect.value = 'elapsed';
    }
  }

  function getActiveXArray() {
    const obs = appState.currentObservation;
    if (!obs) return [];
    if (!obs.hasCelestialGeometry) return obs.elapsedSeconds;
    if (appState.currentAxis === 'elapsed') return obs.elapsedSeconds;
    if (appState.currentAxis === 'lst') return obs.lstHours;
    if (appState.currentAxis === 'ha') return obs.hourAnglesDeg;
    if (appState.currentAxis === 'offset') return obs.angularOffsetsDeg;
    if (appState.currentAxis === 'sep') return obs.totalSeparationDeg;
    return obs.elapsedSeconds;
  }

  function getAxisUnit() {
    const obs = appState.currentObservation;
    if (!obs || !obs.hasCelestialGeometry) return '';
    if (appState.currentAxis === 'elapsed') return ' s';
    if (appState.currentAxis === 'lst') return ' h';
    return '°';
  }

  function updateSidebarMeta(obs) {
    if (!obsMetaList) return;
    if (!obs.hasCelestialGeometry) {
      obsMetaList.innerHTML = `
        <dt>Origen</dt><dd>${obs.target.name}</dd>
        <dt>Sitio</dt><dd>DESCONOCIDO</dd>
        <dt>Geometría</dt><dd>DESCONOCIDA (CSV externo)</dd>
        <dt>Muestras</dt><dd class="num">${obs.antennaTempK.length}</dd>
        <dt>Rango eje X</dt><dd class="num">${obs.elapsedSeconds[0].toFixed(2)} – ${obs.elapsedSeconds[obs.elapsedSeconds.length - 1].toFixed(2)}</dd>
      `;
      return;
    }

    const dirLabel = obs.pointing.az === 0 ? 'Norte (Az 0°)' : 'Sur (Az 180°)';
    const utcStr = obs.transitDate.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
    const lmstStr = DriftCatalog.formatHoursHMS(obs.target.ra / 15.0);

    obsMetaList.innerHTML = `
      <dt>Observatorio</dt>
      <dd>${obs.site.shortName}<br><span class="meta-sub">${obs.site.lat >= 0 ? '+' : ''}${obs.site.lat.toFixed(3)}°, ${obs.site.lon >= 0 ? '+' : ''}${obs.site.lon.toFixed(3)}°</span></dd>
      <dt>Fuente</dt>
      <dd>${obs.target.shortName}<br><span class="meta-sub">α ${DriftCatalog.formatRA(obs.target.ra)}<br>δ ${DriftCatalog.formatDec(obs.target.dec)}</span></dd>
      <dt>Culminación</dt>
      <dd class="num">${obs.culmination.alt.toFixed(2)}° ${obs.isVisible ? '' : '(bajo horizonte)'}</dd>
      <dt>Apuntamiento fijo</dt>
      <dd class="num">Alt ${obs.pointing.alt.toFixed(2)}°, ${dirLabel}</dd>
      <dt>Tránsito esperado</dt>
      <dd class="num">${utcStr}</dd>
      <dt>LMST de cruce</dt>
      <dd class="num">${lmstStr}</dd>
      <dt>Tasa celeste</dt>
      <dd class="num">${(obs.skyRateDegPerMin).toFixed(4)}°/min</dd>
      <dt>Cruce FWHM / Ventana</dt>
      <dd class="num">${obs.transitDurationMin !== null ? obs.transitDurationMin.toFixed(1) + ' min' : 'N/D'} / ${obs.suggestedWindowMin !== null ? obs.suggestedWindowMin.toFixed(0) + ' min' : 'N/D'}</dd>
      <dt>Muestras</dt>
      <dd class="num">${obs.antennaTempK.length} (Δt = ${obs.cadenceSec.toFixed(1)} s)</dd>
    `;
  }

  function updateRoiIndicator() {
    if (!roiIndicator) return;
    if (!appState.roi) {
      roiIndicator.textContent = 'Sin ROI manual (baseline en extremos 18 % / 18 %; ajuste gaussiano en todo el intervalo).';
    } else {
      const unit = getAxisUnit();
      const lo = Math.min(appState.roi[0], appState.roi[1]);
      const hi = Math.max(appState.roi[0], appState.roi[1]);
      roiIndicator.textContent = `ROI activa: [${lo.toFixed(2)}${unit}, ${hi.toFixed(2)}${unit}] — usada como máscara de línea base y dominio de ajuste gaussiano.`;
    }
  }

  function updateMeasurements() {
    const obs = appState.currentObservation;
    if (!obs || !measurementsTable) return;

    const xArr = getActiveXArray();
    const yArr = obs.antennaTempK;
    const unit = getAxisUnit();

    let maxIdx = 0;
    for (let i = 1; i < yArr.length; i++) {
      if (yArr[i] > yArr[maxIdx]) maxIdx = i;
    }

    const peakTa = yArr[maxIdx];
    const peakX = xArr[maxIdx];
    const baseVal = appState.baseline ? appState.baseline[maxIdx] : (obs.isSynthetic ? obs.tSysK : Math.min(...yArr));
    const netPeak = peakTa - baseVal;

    const halfLevel = baseVal + netPeak * 0.5;
    let leftIdx = maxIdx;
    while (leftIdx > 0 && yArr[leftIdx] > halfLevel) leftIdx--;
    let rightIdx = maxIdx;
    while (rightIdx < yArr.length - 1 && yArr[rightIdx] > halfLevel) rightIdx++;
    const empiricalFwhm = Math.abs(xArr[rightIdx] - xArr[leftIdx]);

    const signalUnit = obs.hasCelestialGeometry ? ' K' : '';
    const rows = [
      ['Temperatura / señal pico observada (T<sub>A,máx</sub>)', `${peakTa.toFixed(2)}${signalUnit}`],
      [appState.baseline ? 'Línea base ajustada en el pico' : 'Referencia de fondo (sin ajuste de baseline)', `${baseVal.toFixed(2)}${signalUnit}`],
      ['Exceso neto sobre fondo (T<sub>src,obs</sub>)', `${netPeak >= 0 ? '+' : ''}${netPeak.toFixed(2)}${signalUnit}`],
      ['Posición del pico en el eje activo', `${peakX.toFixed(3)}${unit}`],
      ['Ancho empírico a mitad de altura (HPBW)', `${empiricalFwhm.toFixed(3)}${unit}`]
    ];

    if (obs.hasCelestialGeometry) {
      rows.push(['Separación angular mínima (geometría fija)', `${obs.minSeparationDeg.toFixed(3)}°`]);
    }

    if (appState.fitResult) {
      const f = appState.fitResult;
      rows.push(['Ajuste LM — Amplitud gaussiana (A)', `${f.amplitude.toFixed(2)}${signalUnit}`]);
      rows.push(['Ajuste LM — Centro (μ)', `${f.center.toFixed(3)}${unit}`]);
      rows.push(['Ajuste LM — Dispersión (σ)', `${f.sigma.toFixed(3)}${unit}`]);
      rows.push(['Ajuste LM — FWHM en eje activo', `${f.fwhm.toFixed(3)}${unit}`]);

      // Conversión angular explícita y rigurosa (solo cuando el eje y la geometría lo permiten)
      if (obs.hasCelestialGeometry && appState.currentAxis !== 'sep') {
        let fwhmAngularDeg = null;
        let expectedCenter = null;
        if (appState.currentAxis === 'elapsed') {
          fwhmAngularDeg = f.fwhm * obs.skyRateDegPerSec;
          expectedCenter = obs.transitElapsedSec;
        } else if (appState.currentAxis === 'lst') {
          fwhmAngularDeg = f.fwhm * 15.0 * Math.cos(obs.target.dec * DriftEngine.DEG2RAD);
          expectedCenter = obs.target.ra / 15.0;
          if (Math.abs(f.center - (expectedCenter + 24)) < Math.abs(f.center - expectedCenter)) {
            expectedCenter += 24;
          }
        } else if (appState.currentAxis === 'ha') {
          fwhmAngularDeg = f.fwhm * Math.cos(obs.target.dec * DriftEngine.DEG2RAD);
          expectedCenter = 0.0;
        } else if (appState.currentAxis === 'offset') {
          fwhmAngularDeg = f.fwhm;
          expectedCenter = 0.0;
        }

        if (fwhmAngularDeg !== null) {
          const noteOff = Math.abs(obs.elevOffsetDeg) > 1e-3 ? ' (cuerda desplazada)' : '';
          rows.push(['FWHM angular proyectado (ω<sub>⊕</sub> cos δ)', `${fwhmAngularDeg.toFixed(3)}°${noteOff}`]);
        }

        if (expectedCenter !== null) {
          const deltaAxis = f.center - expectedCenter;
          let deltaSec = null;
          if (appState.currentAxis === 'elapsed') deltaSec = deltaAxis;
          else if (appState.currentAxis === 'lst') deltaSec = deltaAxis * (DriftEngine.SIDEREAL_DAY_SEC / 24.0);
          else if (appState.currentAxis === 'ha') deltaSec = deltaAxis / DriftEngine.SIDEREAL_RATE_DEG_PER_SEC;
          else if (appState.currentAxis === 'offset' && obs.skyRateDegPerSec > 1e-6) deltaSec = deltaAxis / obs.skyRateDegPerSec;

          if (deltaSec !== null) {
            const deltaArcsec = deltaSec * obs.skyRateDegPerSec * 3600.0;
            rows.push([
              'Residuo de apuntamiento (Δt / Δθ)',
              `${deltaSec >= 0 ? '+' : ''}${deltaSec.toFixed(2)} s (${deltaArcsec >= 0 ? '+' : ''}${deltaArcsec.toFixed(1)}″)`
            ]);
          }
        }
      }

      rows.push(['RMS de residuos del ajuste', `${f.rmsResidual.toFixed(3)}${signalUnit}`]);
      rows.push(['Coeficiente de determinación (R²)', `${(f.rSquared * 100).toFixed(2)} % (${f.iterations} iter.)`]);
    }

    measurementsTable.innerHTML = rows.map(([label, val]) => `
      <tr>
        <td>${label}</td>
        <td class="num">${val}</td>
      </tr>
    `).join('');
  }

  function loadBenchmark(benchId) {
    const b = DriftCatalog.BENCHMARKS.find(x => x.id === benchId);
    if (!b) return;

    appState.currentSite = DriftCatalog.OBSERVATORIES.find(s => s.id === b.siteId) || appState.currentSite;
    appState.currentTarget = DriftCatalog.TARGETS.find(t => t.id === b.targetId) || appState.currentTarget;
    appState.beamFwhmDeg = b.fwhmDeg;
    appState.elevOffsetDeg = b.elevOffsetDeg || 0.0;
    appState.beamModel = b.model;
    appState.tSysK = b.tSysK;
    appState.tSrcK = b.tSrcK;
    appState.durationMin = b.durationMin;

    syncInputsFromState();
    runSimulation(b.noiseRmsK);
  }

  function runSimulation(noiseRmsK = 0.35) {
    const obs = DriftEngine.simulateDriftScan({
      site: appState.currentSite,
      target: appState.currentTarget,
      elevOffsetDeg: appState.elevOffsetDeg,
      beamFwhmDeg: appState.beamFwhmDeg,
      beamModel: appState.beamModel,
      tSysK: appState.tSysK,
      tSrcK: appState.tSrcK,
      noiseRmsK,
      durationMinutes: appState.durationMin,
      cadenceSec: 2.0
    });

    appState.currentObservation = obs;
    appState.baseline = null;
    appState.baselineInfo = null;
    appState.fitResult = null;
    appState.roi = null;

    updateAxisOptionsAvailability(true);
    DriftPlotter.setData(obs, appState.currentAxis);
    updateSidebarMeta(obs);
    updateRoiIndicator();
    updateMeasurements();
    if (fitSummaryNote) fitSummaryNote.textContent = '';

    if (!obs.isVisible) {
      setStatusNotice(
        `Aviso geométrico: ${obs.target.shortName} (δ = ${DriftCatalog.formatDec(obs.target.dec)}) culmina a ${obs.culmination.alt.toFixed(1)}° desde ${obs.site.shortName} (latitud ${obs.site.lat.toFixed(2)}°). La fuente permanece bajo el horizonte y solo se registra ruido térmico de sistema.`,
        true
      );
    } else if (Math.abs(obs.elevOffsetDeg) > 1e-3) {
      const peakAtten = DriftEngine.beamPattern(obs.minSeparationDeg, obs.beamFwhmDeg, obs.beamModel) * 100.0;
      setStatusNotice(
        `Tránsito desplazado: ΔAlt = ${obs.elevOffsetDeg >= 0 ? '+' : ''}${obs.elevOffsetDeg.toFixed(1)}° respecto a la culminación. La separación mínima es ${obs.minSeparationDeg.toFixed(2)}°, atenuando la ganancia pico al ${peakAtten.toFixed(1)} % del máximo en eje.`,
        false
      );
    } else {
      setStatusNotice('', false);
    }
  }

  function parseCustomFile(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target.result;
      const lines = text.split(/\r?\n/);
      const xs = [];
      const ys = [];
      let baseEpochMs = null;

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line || line.startsWith('#') || line.startsWith(';') || line.startsWith('//')) continue;
        const rawTokens = line.split(/[,\t;]+|\s+/).filter(Boolean);
        if (rawTokens.length < 2) continue;

        let xVal = Number(rawTokens[0]);
        const yVal = Number(rawTokens[1]);

        if (Number.isNaN(xVal)) {
          const parsedDate = Date.parse(rawTokens[0]);
          if (!Number.isNaN(parsedDate)) {
            if (baseEpochMs === null) baseEpochMs = parsedDate;
            xVal = (parsedDate - baseEpochMs) / 1000.0;
          }
        }

        if (Number.isFinite(xVal) && Number.isFinite(yVal)) {
          xs.push(xVal);
          ys.push(yVal);
        }
      }

      if (xs.length < 10) {
        setStatusNotice('No se pudieron leer al menos 10 pares numéricos válidos (tiempo/eje, señal) del archivo seleccionado.', true);
        return;
      }

      const customObs = {
        isSynthetic: false,
        hasCelestialGeometry: false,
        isVisible: true,
        site: null,
        target: { name: file.name, shortName: file.name, ra: null, dec: null },
        culmination: null,
        pointing: null,
        elevOffsetDeg: 0.0,
        transitDate: null,
        transitElapsedSec: null,
        minSeparationDeg: null,
        beamFwhmDeg: null,
        beamModel: 'custom',
        tSysK: ys[0],
        tSrcK: Math.max(...ys) - Math.min(...ys),
        durationMinutes: (xs[xs.length - 1] - xs[0]) / 60.0,
        cadenceSec: xs.length > 1 ? (xs[1] - xs[0]) : 1.0,
        skyRateDegPerSec: null,
        skyRateDegPerMin: null,
        transitDurationMin: null,
        suggestedWindowMin: null,
        timestamps: xs.map(v => String(v)),
        elapsedSeconds: xs,
        lstHours: null,
        hourAnglesDeg: null,
        angularOffsetsDeg: null,
        totalSeparationDeg: null,
        skyOffsetXDeg: null,
        skyOffsetYDeg: null,
        antennaTempK: ys,
        trueBeamPower: null
      };

      appState.currentObservation = customObs;
      appState.baseline = null;
      appState.baselineInfo = null;
      appState.fitResult = null;
      appState.roi = null;

      updateAxisOptionsAvailability(false);
      DriftPlotter.setData(customObs, 'elapsed');
      updateSidebarMeta(customObs);
      updateRoiIndicator();
      updateMeasurements();
      if (fitSummaryNote) fitSummaryNote.textContent = '';

      setStatusNotice(
        `Archivo "${file.name}" cargado (${xs.length} muestras). Como el archivo no declara sitio ni orientación de antena, los ejes celestes (LMST, HA, θ) permanecen deshabilitados para no fabricar coordenadas.`,
        false
      );
    };
    reader.readAsText(file);
  }

  // Tema: Sistema (default) / Oscuro / Claro
  const THEME_STORAGE_KEY = 'driftscan-theme';
  const themeButtons = document.querySelectorAll('[data-theme-choice]');
  const systemDarkMedia = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function resolveTheme(pref) {
    if (pref === 'dark') return 'dark';
    if (pref === 'light') return 'light';
    return (systemDarkMedia && systemDarkMedia.matches) ? 'dark' : 'light';
  }

  function applyThemePreference(pref, persist = true) {
    const validPref = (pref === 'light' || pref === 'dark' || pref === 'system') ? pref : 'system';
    const resolved = resolveTheme(validPref);
    document.documentElement.dataset.themePref = validPref;
    document.documentElement.dataset.theme = resolved;

    themeButtons.forEach(btn => {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-theme-choice') === validPref ? 'true' : 'false');
    });

    if (persist) {
      try {
        localStorage.setItem(THEME_STORAGE_KEY, validPref);
      } catch (e) {}
    }

    if (typeof DriftPlotter !== 'undefined' && typeof DriftPlotter.refreshTheme === 'function') {
      DriftPlotter.refreshTheme();
    }
  }

  themeButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      applyThemePreference(btn.getAttribute('data-theme-choice'), true);
    });
  });

  if (systemDarkMedia) {
    const onSystemThemeChange = () => {
      if (document.documentElement.dataset.themePref === 'system') {
        applyThemePreference('system', false);
      }
    };
    if (typeof systemDarkMedia.addEventListener === 'function') {
      systemDarkMedia.addEventListener('change', onSystemThemeChange);
    } else if (typeof systemDarkMedia.addListener === 'function') {
      systemDarkMedia.addListener(onSystemThemeChange);
    }
  }

  // Inicialización
  populateSelects();
  populateCatalogTables();

  DriftPlotter.init(mainPlotContainer, skyPlotContainer, (minX, maxX) => {
    appState.roi = [minX, maxX];
    updateRoiIndicator();
    updateMeasurements();
  });

  applyThemePreference(document.documentElement.dataset.themePref || 'system', false);

  // Eventos de parámetros
  benchmarkSelect.addEventListener('change', () => loadBenchmark(benchmarkSelect.value));

  siteSelect.addEventListener('change', () => {
    const found = DriftCatalog.OBSERVATORIES.find(s => s.id === siteSelect.value);
    if (found) {
      appState.currentSite = found;
      runSimulation();
    }
  });

  targetSelect.addEventListener('change', () => {
    const found = DriftCatalog.TARGETS.find(t => t.id === targetSelect.value);
    if (found) {
      appState.currentTarget = found;
      runSimulation();
    }
  });

  axisSelect.addEventListener('change', () => {
    appState.currentAxis = axisSelect.value;
    appState.baseline = null;
    appState.fitResult = null;
    appState.roi = null;
    DriftPlotter.setAxis(appState.currentAxis);
    updateRoiIndicator();
    updateMeasurements();
    if (fitSummaryNote) fitSummaryNote.textContent = '';
  });

  beamModelSelect.addEventListener('change', () => {
    appState.beamModel = beamModelSelect.value;
    runSimulation();
  });

  inputFwhm.addEventListener('input', () => {
    appState.beamFwhmDeg = parseFloat(inputFwhm.value);
    labelFwhm.textContent = `${appState.beamFwhmDeg.toFixed(1)}°`;
  });
  inputFwhm.addEventListener('change', () => runSimulation());

  inputElevOffset.addEventListener('input', () => {
    appState.elevOffsetDeg = parseFloat(inputElevOffset.value);
    labelElevOffset.textContent = `${appState.elevOffsetDeg >= 0 ? '+' : ''}${appState.elevOffsetDeg.toFixed(1)}°`;
  });
  inputElevOffset.addEventListener('change', () => runSimulation());

  inputTsys.addEventListener('input', () => {
    appState.tSysK = parseFloat(inputTsys.value);
    labelTsys.textContent = `${appState.tSysK.toFixed(0)} K`;
  });
  inputTsys.addEventListener('change', () => runSimulation());

  inputTsrc.addEventListener('input', () => {
    appState.tSrcK = parseFloat(inputTsrc.value);
    labelTsrc.textContent = `${appState.tSrcK.toFixed(1)} K`;
  });
  inputTsrc.addEventListener('change', () => runSimulation());

  inputDuration.addEventListener('change', () => {
    const val = parseFloat(inputDuration.value);
    appState.durationMin = Number.isFinite(val) ? Math.max(5, Math.min(240, val)) : 45.0;
    inputDuration.value = appState.durationMin;
    runSimulation();
  });

  btnSimulate.addEventListener('click', () => runSimulation());

  btnResetZoom.addEventListener('click', () => {
    appState.roi = null;
    DriftPlotter.resetZoom();
    updateRoiIndicator();
    updateMeasurements();
  });

  btnExportCsv.addEventListener('click', () => {
    if (!appState.currentObservation) return;
    const csv = DriftEngine.exportToCSV(appState.currentObservation, appState.baseline);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = (appState.currentObservation.target.shortName || 'driftscan').toLowerCase().replace(/[^a-z0-9]+/g, '_');
    a.href = url;
    a.download = `driftscan_${slug}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });

  if (btnPrint) {
    btnPrint.addEventListener('click', () => window.print());
  }

  // Línea base
  btnFitBaseline.addEventListener('click', () => {
    const obs = appState.currentObservation;
    if (!obs) return;
    const order = parseInt(polyOrderSelect.value, 10);
    const xArr = getActiveXArray();

    let maskRanges = [];
    if (appState.roi) {
      maskRanges = [appState.roi];
    } else {
      const minX = Math.min(xArr[0], xArr[xArr.length - 1]);
      const maxX = Math.max(xArr[0], xArr[xArr.length - 1]);
      const span = maxX - minX;
      maskRanges = [[minX + span * 0.18, minX + span * 0.82]];
    }

    const fitRes = DriftEngine.fitBaseline(xArr, obs.antennaTempK, Number.isNaN(order) ? 1 : order, maskRanges);
    appState.baseline = fitRes.baseline;
    appState.baselineInfo = fitRes;
    DriftPlotter.setBaseline(fitRes.baseline);
    updateMeasurements();
    if (fitSummaryNote) {
      fitSummaryNote.textContent = `Línea base de orden ${order} ajustada sobre ${fitRes.usedPoints} muestras (${fitRes.maskedPoints} enmascaradas).`;
    }
  });

  btnResetBaseline.addEventListener('click', () => {
    appState.baseline = null;
    appState.baselineInfo = null;
    DriftPlotter.setBaseline(null);
    updateMeasurements();
    if (fitSummaryNote) fitSummaryNote.textContent = 'Línea base eliminada.';
  });

  // Ajuste gaussiano LM
  btnFitGaussian.addEventListener('click', () => {
    const obs = appState.currentObservation;
    if (!obs) return;
    if (obs.hasCelestialGeometry && !obs.isVisible) {
      setStatusNotice('No corresponde ajustar un perfil de tránsito: la fuente no supera el horizonte desde el observatorio elegido.', true);
      return;
    }

    const xArr = getActiveXArray();
    const minX = appState.roi ? Math.min(appState.roi[0], appState.roi[1]) : Math.min(xArr[0], xArr[xArr.length - 1]);
    const maxX = appState.roi ? Math.max(appState.roi[0], appState.roi[1]) : Math.max(xArr[0], xArr[xArr.length - 1]);
    const baseInput = appState.baseline || (obs.isSynthetic ? obs.tSysK : Math.min(...obs.antennaTempK));

    const fit = DriftEngine.fitGaussianTransit(xArr, obs.antennaTempK, minX, maxX, baseInput);
    if (!fit) {
      if (fitSummaryNote) {
        fitSummaryNote.textContent = 'No hubo suficientes puntos (mínimo 5) en la región elegida para ajustar el perfil gaussiano.';
      }
      return;
    }

    appState.fitResult = fit;
    DriftPlotter.setFit(fit);
    updateMeasurements();
    if (fitSummaryNote) {
      fitSummaryNote.textContent = `Levenberg-Marquardt convergió en ${fit.iterations} iteraciones (R² = ${(fit.rSquared * 100).toFixed(2)} %, RMS = ${fit.rmsResidual.toFixed(3)}).`;
    }
  });

  // Carga de archivos CSV/TXT
  if (dropZone && fileInput) {
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('drag-active');
    });
    dropZone.addEventListener('dragleave', () => {
      dropZone.classList.remove('drag-active');
    });
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('drag-active');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        parseCustomFile(e.dataTransfer.files[0]);
      }
    });
    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files[0]) {
        parseCustomFile(fileInput.files[0]);
        fileInput.value = '';
      }
    });
  }

  // Carga inicial reproducible
  benchmarkSelect.value = 'bench_cyg_iar';
  loadBenchmark('bench_cyg_iar');
});
