/**
 * DriftScan — Controlador de interfaz web / Web interface controller.
 * Coordina simulador de tránsitos, visualizador dual SVG, ajuste de línea base/gaussiana,
 * carga/exportación CSV, selección desde catálogo y cambio de idioma ES / EN offline.
 */

document.addEventListener('DOMContentLoaded', () => {
  const I18N = typeof DriftI18n !== 'undefined' ? DriftI18n : { es: {}, en: {} };

  const appState = {
    lang: document.documentElement.dataset.lang === 'en' ? 'en' : 'es',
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
    roi: null,
    lastNotice: null,
    lastFitNote: null
  };

  function t(key) {
    const dict = I18N[appState.lang] || I18N.es;
    return dict[key] !== undefined ? dict[key] : I18N.es[key];
  }

  function loc(item, field) {
    return DriftCatalog.localize(item, field, appState.lang);
  }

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
    const prevSite = siteSelect.value || appState.currentSite.id;
    const prevTarget = targetSelect.value || appState.currentTarget.id;
    const prevBench = benchmarkSelect.value || 'bench_cyg_iar';

    siteSelect.innerHTML = '';
    DriftCatalog.OBSERVATORIES.forEach(s => {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = `${loc(s, 'name')} (${s.lat >= 0 ? '+' : ''}${s.lat.toFixed(2)}°, ${s.lon >= 0 ? '+' : ''}${s.lon.toFixed(2)}°)`;
      siteSelect.appendChild(opt);
    });

    targetSelect.innerHTML = '';
    DriftCatalog.TARGETS.forEach(tg => {
      const opt = document.createElement('option');
      opt.value = tg.id;
      opt.textContent = `${loc(tg, 'name')} [δ ${tg.dec >= 0 ? '+' : ''}${tg.dec.toFixed(1)}°]`;
      targetSelect.appendChild(opt);
    });

    benchmarkSelect.innerHTML = '';
    DriftCatalog.BENCHMARKS.forEach(b => {
      const opt = document.createElement('option');
      opt.value = b.id;
      opt.textContent = loc(b, 'name');
      benchmarkSelect.appendChild(opt);
    });

    siteSelect.value = prevSite;
    targetSelect.value = prevTarget;
    benchmarkSelect.value = prevBench;
  }

  function populateCatalogTables() {
    if (catalogTargetsBody) {
      catalogTargetsBody.innerHTML = DriftCatalog.TARGETS.map(tg => `
        <tr>
          <td><strong>${loc(tg, 'name')}</strong><div class="cell-sub">${loc(tg, 'notes')}</div></td>
          <td>${loc(tg, 'type')}</td>
          <td class="num">${DriftCatalog.formatRA(tg.ra)}<div class="cell-sub">${tg.ra.toFixed(3)}°</div></td>
          <td class="num">${DriftCatalog.formatDec(tg.dec)}<div class="cell-sub">${tg.dec >= 0 ? '+' : ''}${tg.dec.toFixed(3)}°</div></td>
          <td class="num">${loc(tg, 'flux1420')}</td>
          <td class="action-col"><button type="button" class="btn-small" data-select-target="${tg.id}">${t('btnLoadTarget')}</button></td>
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
          <td><strong>${loc(s, 'name')}</strong><div class="cell-sub">${loc(s, 'locationStr')}</div></td>
          <td class="num">${s.lat >= 0 ? '+' : ''}${s.lat.toFixed(3)}°</td>
          <td class="num">${s.lon >= 0 ? '+' : ''}${s.lon.toFixed(3)}°</td>
          <td class="num">${s.elevationM} m</td>
          <td class="num">${s.dishDiameterM.toFixed(0)} m</td>
          <td class="action-col"><button type="button" class="btn-small" data-select-site="${s.id}">${t('btnUseSite')}</button></td>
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

  function renderStatusNotice() {
    if (!statusNotice) return;
    const n = appState.lastNotice;
    if (!n) {
      statusNotice.hidden = true;
      statusNotice.textContent = '';
      statusNotice.className = 'status-notice';
      return;
    }
    let message = '';
    if (n.type === 'belowHorizon') {
      message = t('noticeBelowHorizon')(loc(n.target, 'shortName'), DriftCatalog.formatDec(n.target.dec), n.alt.toFixed(1), loc(n.site, 'shortName'), n.site.lat.toFixed(2));
    } else if (n.type === 'offset') {
      message = t('noticeOffset')(`${n.elevOffsetDeg >= 0 ? '+' : ''}${n.elevOffsetDeg.toFixed(1)}`, n.minSeparationDeg.toFixed(2), n.peakAtten.toFixed(1));
    } else if (n.type === 'csvError') {
      message = t('noticeCsvError');
    } else if (n.type === 'csvLoaded') {
      message = t('noticeCsvLoaded')(n.fileName, n.count);
    } else if (n.type === 'fitBelowHorizon') {
      message = t('noticeFitBelowHorizon');
    }
    statusNotice.hidden = !message;
    statusNotice.textContent = message;
    statusNotice.className = n.isWarning ? 'status-notice status-warn' : 'status-notice';
  }

  function setStatusNotice(noticeObj) {
    appState.lastNotice = noticeObj;
    renderStatusNotice();
  }

  function renderFitSummaryNote() {
    if (!fitSummaryNote) return;
    const fn = appState.lastFitNote;
    if (!fn) {
      fitSummaryNote.textContent = '';
      return;
    }
    if (fn.type === 'baseDone') {
      fitSummaryNote.textContent = t('fitBaseDone')(fn.order, fn.used, fn.masked);
    } else if (fn.type === 'baseCleared') {
      fitSummaryNote.textContent = t('fitBaseCleared');
    } else if (fn.type === 'gaussInsufficient') {
      fitSummaryNote.textContent = t('fitGaussInsufficient');
    } else if (fn.type === 'gaussDone') {
      fitSummaryNote.textContent = t('fitGaussDone')(fn.iterations, (fn.rSquared * 100).toFixed(2), fn.rmsResidual.toFixed(3));
    }
  }

  function setFitSummaryNote(noteObj) {
    appState.lastFitNote = noteObj;
    renderFitSummaryNote();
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
    if (!obsMetaList || !obs) return;
    if (!obs.hasCelestialGeometry) {
      obsMetaList.innerHTML = `
        <dt>${t('metaOrigin')}</dt><dd>${obs.target.name}</dd>
        <dt>${t('metaSite')}</dt><dd>${t('metaUnknown')}</dd>
        <dt>${t('metaGeometry')}</dt><dd>${t('metaGeomUnknown')}</dd>
        <dt>${t('metaSamples')}</dt><dd class="num">${obs.antennaTempK.length}</dd>
        <dt>${t('metaXRange')}</dt><dd class="num">${obs.elapsedSeconds[0].toFixed(2)} – ${obs.elapsedSeconds[obs.elapsedSeconds.length - 1].toFixed(2)}</dd>
      `;
      return;
    }

    const dirLabel = obs.pointing.az === 0 ? t('metaDirNorth') : t('metaDirSouth');
    const utcStr = obs.transitDate.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
    const lmstStr = DriftCatalog.formatHoursHMS(obs.target.ra / 15.0);

    obsMetaList.innerHTML = `
      <dt>${t('metaObs')}</dt>
      <dd>${loc(obs.site, 'shortName')}<br><span class="meta-sub">${obs.site.lat >= 0 ? '+' : ''}${obs.site.lat.toFixed(3)}°, ${obs.site.lon >= 0 ? '+' : ''}${obs.site.lon.toFixed(3)}°</span></dd>
      <dt>${t('metaSource')}</dt>
      <dd>${loc(obs.target, 'shortName')}<br><span class="meta-sub">α ${DriftCatalog.formatRA(obs.target.ra)}<br>δ ${DriftCatalog.formatDec(obs.target.dec)}</span></dd>
      <dt>${t('metaCulm')}</dt>
      <dd class="num">${obs.culmination.alt.toFixed(2)}° ${obs.isVisible ? '' : t('metaBelowHorizon')}</dd>
      <dt>${t('metaPointing')}</dt>
      <dd class="num">Alt ${obs.pointing.alt.toFixed(2)}°, ${dirLabel}</dd>
      <dt>${t('metaTransit')}</dt>
      <dd class="num">${utcStr}</dd>
      <dt>${t('metaLmst')}</dt>
      <dd class="num">${lmstStr}</dd>
      <dt>${t('metaSkyRate')}</dt>
      <dd class="num">${(obs.skyRateDegPerMin).toFixed(4)}°/min</dd>
      <dt>${t('metaFwhmWin')}</dt>
      <dd class="num">${obs.transitDurationMin !== null ? obs.transitDurationMin.toFixed(1) + ' min' : t('na')} / ${obs.suggestedWindowMin !== null ? obs.suggestedWindowMin.toFixed(0) + ' min' : t('na')}</dd>
      <dt>${t('metaSamples')}</dt>
      <dd class="num">${obs.antennaTempK.length} (Δt = ${obs.cadenceSec.toFixed(1)} s)</dd>
    `;
  }

  function updateRoiIndicator() {
    if (!roiIndicator) return;
    if (!appState.roi) {
      roiIndicator.textContent = t('roiNone');
    } else {
      const unit = getAxisUnit();
      const lo = Math.min(appState.roi[0], appState.roi[1]);
      const hi = Math.max(appState.roi[0], appState.roi[1]);
      roiIndicator.textContent = t('roiActive')(lo.toFixed(2), hi.toFixed(2), unit);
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
      [t('rowPeak'), `${peakTa.toFixed(2)}${signalUnit}`],
      [appState.baseline ? t('rowBaseFit') : t('rowBaseRef'), `${baseVal.toFixed(2)}${signalUnit}`],
      [t('rowNet'), `${netPeak >= 0 ? '+' : ''}${netPeak.toFixed(2)}${signalUnit}`],
      [t('rowPeakPos'), `${peakX.toFixed(3)}${unit}`],
      [t('rowEmpFwhm'), `${empiricalFwhm.toFixed(3)}${unit}`]
    ];

    if (obs.hasCelestialGeometry) {
      rows.push([t('rowMinSep'), `${obs.minSeparationDeg.toFixed(3)}°`]);
    }

    if (appState.fitResult) {
      const f = appState.fitResult;
      rows.push([t('rowFitAmp'), `${f.amplitude.toFixed(2)}${signalUnit}`]);
      rows.push([t('rowFitMu'), `${f.center.toFixed(3)}${unit}`]);
      rows.push([t('rowFitSig'), `${f.sigma.toFixed(3)}${unit}`]);
      rows.push([t('rowFitFwhm'), `${f.fwhm.toFixed(3)}${unit}`]);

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
          const noteOff = Math.abs(obs.elevOffsetDeg) > 1e-3 ? t('rowChordNote') : '';
          rows.push([t('rowProjFwhm'), `${fwhmAngularDeg.toFixed(3)}°${noteOff}`]);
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
              t('rowPointRes'),
              `${deltaSec >= 0 ? '+' : ''}${deltaSec.toFixed(2)} s (${deltaArcsec >= 0 ? '+' : ''}${deltaArcsec.toFixed(1)}″)`
            ]);
          }
        }
      }

      rows.push([t('rowRms'), `${f.rmsResidual.toFixed(3)}${signalUnit}`]);
      rows.push([t('rowR2'), `${(f.rSquared * 100).toFixed(2)} % (${f.iterations} iter.)`]);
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
    setFitSummaryNote(null);

    if (!obs.isVisible) {
      setStatusNotice({ type: 'belowHorizon', isWarning: true, target: obs.target, site: obs.site, alt: obs.culmination.alt });
    } else if (Math.abs(obs.elevOffsetDeg) > 1e-3) {
      const peakAtten = DriftEngine.beamPattern(obs.minSeparationDeg, obs.beamFwhmDeg, obs.beamModel) * 100.0;
      setStatusNotice({ type: 'offset', isWarning: false, elevOffsetDeg: obs.elevOffsetDeg, minSeparationDeg: obs.minSeparationDeg, peakAtten });
    } else {
      setStatusNotice(null);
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
        setStatusNotice({ type: 'csvError', isWarning: true });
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
      setFitSummaryNote(null);

      setStatusNotice({ type: 'csvLoaded', isWarning: false, fileName: file.name, count: xs.length });
    };
    reader.readAsText(file);
  }

  // Idioma: ES (default) / EN
  const LANG_STORAGE_KEY = 'driftscan-lang';
  const langButtons = document.querySelectorAll('[data-lang-choice]');

  function applyLanguage(lang, persist = true) {
    const validLang = lang === 'en' ? 'en' : 'es';
    appState.lang = validLang;
    document.documentElement.lang = validLang;
    document.documentElement.dataset.lang = validLang;
    document.title = t('pageTitle');

    langButtons.forEach(btn => {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-lang-choice') === validLang ? 'true' : 'false');
    });

    if (persist) {
      try {
        localStorage.setItem(LANG_STORAGE_KEY, validLang);
      } catch (e) {}
    }

    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      const val = t(key);
      if (typeof val === 'string') el.textContent = val;
    });

    document.querySelectorAll('[data-i18n-html]').forEach(el => {
      const key = el.getAttribute('data-i18n-html');
      const val = t(key);
      if (typeof val === 'string') el.innerHTML = val;
    });

    document.querySelectorAll('[data-i18n-aria]').forEach(el => {
      const key = el.getAttribute('data-i18n-aria');
      const val = t(key);
      if (typeof val === 'string') el.setAttribute('aria-label', val);
    });

    populateSelects();
    populateCatalogTables();

    if (typeof DriftPlotter !== 'undefined' && typeof DriftPlotter.setLang === 'function') {
      DriftPlotter.setLang(validLang);
    }

    if (appState.currentObservation) {
      updateSidebarMeta(appState.currentObservation);
      updateRoiIndicator();
      updateMeasurements();
    }
    renderStatusNotice();
    renderFitSummaryNote();
  }

  langButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      applyLanguage(btn.getAttribute('data-lang-choice'), true);
    });
  });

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
  DriftPlotter.init(mainPlotContainer, skyPlotContainer, (minX, maxX) => {
    appState.roi = [minX, maxX];
    updateRoiIndicator();
    updateMeasurements();
  });

  applyLanguage(appState.lang, false);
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
    setFitSummaryNote(null);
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
    const csv = DriftEngine.exportToCSV(appState.currentObservation, appState.baseline, appState.lang);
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
    setFitSummaryNote({ type: 'baseDone', order, used: fitRes.usedPoints, masked: fitRes.maskedPoints });
  });

  btnResetBaseline.addEventListener('click', () => {
    appState.baseline = null;
    appState.baselineInfo = null;
    DriftPlotter.setBaseline(null);
    updateMeasurements();
    setFitSummaryNote({ type: 'baseCleared' });
  });

  // Ajuste gaussiano LM
  btnFitGaussian.addEventListener('click', () => {
    const obs = appState.currentObservation;
    if (!obs) return;
    if (obs.hasCelestialGeometry && !obs.isVisible) {
      setStatusNotice({ type: 'fitBelowHorizon', isWarning: true });
      return;
    }

    const xArr = getActiveXArray();
    const minX = appState.roi ? Math.min(appState.roi[0], appState.roi[1]) : Math.min(xArr[0], xArr[xArr.length - 1]);
    const maxX = appState.roi ? Math.max(appState.roi[0], appState.roi[1]) : Math.max(xArr[0], xArr[xArr.length - 1]);
    const baseInput = appState.baseline || (obs.isSynthetic ? obs.tSysK : Math.min(...obs.antennaTempK));

    const fit = DriftEngine.fitGaussianTransit(xArr, obs.antennaTempK, minX, maxX, baseInput);
    if (!fit) {
      setFitSummaryNote({ type: 'gaussInsufficient' });
      return;
    }

    appState.fitResult = fit;
    DriftPlotter.setFit(fit);
    updateMeasurements();
    setFitSummaryNote({ type: 'gaussDone', iterations: fit.iterations, rSquared: fit.rSquared, rmsResidual: fit.rmsResidual });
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
