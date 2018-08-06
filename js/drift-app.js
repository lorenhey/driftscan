/**
 * DriftScan - Main Application Controller
 * Coordinates UI, real-time astronomical ephemeris, transit simulation,
 * interactive dual-plotter, fitting workbench, and file imports.
 */

document.addEventListener('DOMContentLoaded', () => {
  const appState = {
    currentSite: DriftCatalog.OBSERVATORIES[0], // IAR
    currentTarget: DriftCatalog.TARGETS[0],     // Cyg A
    pointing: null,
    beamFwhmDeg: 2.4,
    beamModel: 'gaussian',
    tSysK: 48.0,
    tSrcK: 24.5,
    durationMin: 45.0,
    currentAxis: 'elapsed',
    currentObservation: null,
    baseline: null,
    fitResult: null,
    roi: null
  };

  // DOM Elements
  const benchmarkSelect = document.getElementById('benchmark-select');
  const siteSelect = document.getElementById('site-select');
  const targetSelect = document.getElementById('target-select');
  const axisSelect = document.getElementById('axis-select');
  const beamModelSelect = document.getElementById('beam-model-select');

  const inputFwhm = document.getElementById('input-fwhm-deg');
  const labelFwhm = document.getElementById('label-fwhm-val');
  const inputTsys = document.getElementById('input-tsys-k');
  const labelTsys = document.getElementById('label-tsys-val');
  const inputTsrc = document.getElementById('input-tsrc-k');
  const labelTsrc = document.getElementById('label-tsrc-val');
  const inputDuration = document.getElementById('input-duration-min');

  const btnSimulate = document.getElementById('btn-simulate');
  const btnFitBaseline = document.getElementById('btn-fit-baseline');
  const btnResetBaseline = document.getElementById('btn-reset-baseline');
  const btnFitGaussian = document.getElementById('btn-fit-gaussian');
  const btnResetZoom = document.getElementById('btn-reset-zoom');
  const polyOrderSelect = document.getElementById('baseline-poly-order');

  const planSummaryBanner = document.getElementById('plan-summary-banner');
  const measurementsTable = document.getElementById('measurements-table-body');
  const fitDetailsContainer = document.getElementById('fit-details-container');

  const mainPlotContainer = document.getElementById('main-plot-container');
  const skyPlotContainer = document.getElementById('sky-plot-container');

  // Tab Navigation
  const tabButtons = document.querySelectorAll('.nav-tab-btn');
  const tabContents = document.querySelectorAll('.tab-content');

  tabButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const tabId = btn.getAttribute('data-tab');
      tabButtons.forEach(b => {
        if (b.getAttribute('data-tab') === tabId) {
          b.classList.add('active-tab');
          b.classList.remove('inactive-tab');
        } else {
          b.classList.remove('active-tab');
          b.classList.add('inactive-tab');
        }
      });
      tabContents.forEach(c => {
        if (c.id === `tab-${tabId}`) c.classList.remove('hidden');
        else c.classList.add('hidden');
      });
    });
  });

  // Populate Selects
  DriftCatalog.OBSERVATORIES.forEach(s => {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = `${s.name} (${s.lat.toFixed(1)}° Lat)`;
    siteSelect.appendChild(opt);
  });

  DriftCatalog.TARGETS.forEach(t => {
    const opt = document.createElement('option');
    opt.value = t.id;
    opt.textContent = `${t.name} (RA: ${t.ra.toFixed(1)}°, Dec: ${t.dec.toFixed(1)}°)`;
    targetSelect.appendChild(opt);
  });

  DriftCatalog.BENCHMARKS.forEach(b => {
    const opt = document.createElement('option');
    opt.value = b.id;
    opt.textContent = b.name;
    benchmarkSelect.appendChild(opt);
  });

  // Initialize Plotter
  DriftPlotter.init(mainPlotContainer, skyPlotContainer, (minX, maxX) => {
    appState.roi = [minX, maxX];
    updateMeasurements();
  });

  // Listeners
  benchmarkSelect.addEventListener('change', () => {
    loadBenchmark(benchmarkSelect.value);
  });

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
    DriftPlotter.setAxis(appState.currentAxis);
    updateMeasurements();
  });

  beamModelSelect.addEventListener('change', () => {
    appState.beamModel = beamModelSelect.value;
    runSimulation();
  });

  inputFwhm.addEventListener('input', () => {
    appState.beamFwhmDeg = parseFloat(inputFwhm.value);
    labelFwhm.textContent = `${appState.beamFwhmDeg.toFixed(1)}°`;
  });
  inputFwhm.addEventListener('change', runSimulation);

  inputTsys.addEventListener('input', () => {
    appState.tSysK = parseFloat(inputTsys.value);
    labelTsys.textContent = `${appState.tSysK.toFixed(0)} K`;
  });
  inputTsys.addEventListener('change', runSimulation);

  inputTsrc.addEventListener('input', () => {
    appState.tSrcK = parseFloat(inputTsrc.value);
    labelTsrc.textContent = `${appState.tSrcK.toFixed(1)} K`;
  });
  inputTsrc.addEventListener('change', runSimulation);

  inputDuration.addEventListener('change', () => {
    appState.durationMin = parseFloat(inputDuration.value) || 45.0;
    runSimulation();
  });

  btnSimulate.addEventListener('click', runSimulation);

  btnResetZoom.addEventListener('click', () => {
    DriftPlotter.resetZoom();
  });

  // Baseline Fitting
  btnFitBaseline.addEventListener('click', () => {
    if (!appState.currentObservation) return;
    const order = parseInt(polyOrderSelect.value) || 1;
    // Mask center 40% of observation if no explicit ROI
    const xArr = getActiveXArray();
    let maskRanges = [];
    if (appState.roi) {
      maskRanges = [appState.roi];
    } else {
      const minX = xArr[0];
      const maxX = xArr[xArr.length - 1];
      const span = maxX - minX;
      maskRanges = [[minX + span * 0.30, minX + span * 0.70]];
    }

    const fitRes = DriftEngine.fitBaseline(xArr, appState.currentObservation.antennaTempK, order, maskRanges);
    appState.baseline = fitRes.baseline;
    DriftPlotter.setBaseline(fitRes.baseline);
    updateMeasurements();
  });

  btnResetBaseline.addEventListener('click', () => {
    appState.baseline = null;
    DriftPlotter.setBaseline(null);
    updateMeasurements();
  });

  // Gaussian Fitting
  btnFitGaussian.addEventListener('click', () => {
    if (!appState.currentObservation) return;
    const xArr = getActiveXArray();
    const minX = appState.roi ? Math.min(appState.roi[0], appState.roi[1]) : xArr[0];
    const maxX = appState.roi ? Math.max(appState.roi[0], appState.roi[1]) : xArr[xArr.length - 1];
    const baselineVal = appState.baseline ? appState.baseline[Math.floor(xArr.length / 2)] : appState.tSysK;

    const fit = DriftEngine.fitGaussianTransit(
      xArr,
      appState.currentObservation.antennaTempK,
      minX,
      maxX,
      baselineVal
    );

    if (fit) {
      appState.fitResult = fit;
      DriftPlotter.setFit(fit);
      renderFitDetails(fit);
      updateMeasurements();
    } else {
      alert('No se pudo converger el perfil de haz gaussiano en la región seleccionada.');
    }
  });

  function getActiveXArray() {
    if (!appState.currentObservation) return [];
    if (appState.currentAxis === 'elapsed') return appState.currentObservation.elapsedSeconds;
    if (appState.currentAxis === 'lst') return appState.currentObservation.lstHours;
    if (appState.currentAxis === 'ha') return appState.currentObservation.hourAnglesDeg;
    if (appState.currentAxis === 'offset') return appState.currentObservation.angularOffsetsDeg;
    return appState.currentObservation.elapsedSeconds;
  }

  function loadBenchmark(benchId) {
    const b = DriftCatalog.BENCHMARKS.find(x => x.id === benchId);
    if (!b) return;

    appState.currentSite = DriftCatalog.OBSERVATORIES.find(s => s.id === b.siteId) || appState.currentSite;
    appState.currentTarget = DriftCatalog.TARGETS.find(t => t.id === b.targetId) || appState.currentTarget;
    appState.beamFwhmDeg = b.fwhmDeg;
    appState.beamModel = b.model;
    appState.tSysK = b.tSysK;
    appState.tSrcK = b.tSrcK;
    appState.durationMin = b.durationMin;

    siteSelect.value = appState.currentSite.id;
    targetSelect.value = appState.currentTarget.id;
    beamModelSelect.value = appState.beamModel;
    inputFwhm.value = appState.beamFwhmDeg;
    labelFwhm.textContent = `${appState.beamFwhmDeg.toFixed(1)}°`;
    inputTsys.value = appState.tSysK;
    labelTsys.textContent = `${appState.tSysK.toFixed(0)} K`;
    inputTsrc.value = appState.tSrcK;
    labelTsrc.textContent = `${appState.tSrcK.toFixed(1)} K`;
    inputDuration.value = appState.durationMin;

    runSimulation();
  }

  function runSimulation() {
    const obs = DriftEngine.simulateDriftScan({
      site: appState.currentSite,
      target: appState.currentTarget,
      pointing: null, // optimal meridian transit
      beamFwhmDeg: appState.beamFwhmDeg,
      beamModel: appState.beamModel,
      tSysK: appState.tSysK,
      tSrcK: appState.tSrcK,
      durationMinutes: appState.durationMin,
      cadenceSec: 2.0
    });

    appState.currentObservation = obs;
    appState.baseline = null;
    appState.fitResult = null;
    appState.roi = null;

    DriftPlotter.setData(obs, appState.currentAxis);

    updatePlanSummary(obs);
    updateMeasurements();
    if (fitDetailsContainer) fitDetailsContainer.innerHTML = '';
  }

  function updatePlanSummary(obs) {
    if (!planSummaryBanner) return;
    const transitLMSTH = obs.target.ra / 15.0;
    planSummaryBanner.innerHTML = `
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div>
          <span class="text-slate-400 block text-[11px]">Tránsito Culminación:</span>
          <span class="font-bold text-cyan-400 font-mono">Alt ${obs.pointing.alt.toFixed(1)}° (${obs.pointing.az === 0 ? 'Norte' : 'Sur'})</span>
        </div>
        <div>
          <span class="text-slate-400 block text-[11px]">Hora Sidérea (LMST):</span>
          <span class="font-bold text-slate-200 font-mono">${transitLMSTH.toFixed(3)} h (${obs.target.ra.toFixed(2)}°)</span>
        </div>
        <div>
          <span class="text-slate-400 block text-[11px]">Ancho de Haz (FWHM):</span>
          <span class="font-bold text-amber-400 font-mono">${obs.beamFwhmDeg.toFixed(1)}° (${obs.beamModel})</span>
        </div>
        <div>
          <span class="text-slate-400 block text-[11px]">Duración Estimada Cruce:</span>
          <span class="font-bold text-emerald-400 font-mono">${obs.transitDurationMin.toFixed(1)} min</span>
        </div>
      </div>
    `;
  }

  function updateMeasurements() {
    if (!appState.currentObservation) return;
    const obs = appState.currentObservation;
    const xArr = getActiveXArray();
    const yArr = obs.antennaTempK;

    let maxIdx = 0;
    for (let i = 1; i < yArr.length; i++) {
      if (yArr[i] > yArr[maxIdx]) maxIdx = i;
    }

    const peakTa = yArr[maxIdx];
    const peakX = xArr[maxIdx];

    // Compute empirical half power points
    const baseVal = appState.baseline ? appState.baseline[maxIdx] : appState.tSysK;
    const halfLevel = baseVal + (peakTa - baseVal) * 0.5;

    let leftIdx = maxIdx;
    while (leftIdx > 0 && yArr[leftIdx] > halfLevel) leftIdx--;
    let rightIdx = maxIdx;
    while (rightIdx < yArr.length - 1 && yArr[rightIdx] > halfLevel) rightIdx++;

    const empiricalFwhm = Math.abs(xArr[rightIdx] - xArr[leftIdx]);

    measurementsTable.innerHTML = `
      <tr class="border-b border-slate-800/80">
        <td class="py-2 text-slate-400 font-medium">Temperatura de Antena Pico (TA,max)</td>
        <td class="py-2 text-right font-mono font-bold text-cyan-400">${peakTa.toFixed(2)} K</td>
      </tr>
      <tr class="border-b border-slate-800/80">
        <td class="py-2 text-slate-400 font-medium">Fondo de Sistema / Línea Base (Tsys)</td>
        <td class="py-2 text-right font-mono text-slate-300">${baseVal.toFixed(2)} K</td>
      </tr>
      <tr class="border-b border-slate-800/80">
        <td class="py-2 text-slate-400 font-medium">Contribución Neta de la Fuente (Tsrc)</td>
        <td class="py-2 text-right font-mono font-bold text-emerald-400">+${(peakTa - baseVal).toFixed(2)} K</td>
      </tr>
      <tr class="border-b border-slate-800/80">
        <td class="py-2 text-slate-400 font-medium">Posición Temporal de Tránsito Observado</td>
        <td class="py-2 text-right font-mono text-slate-200">${peakX.toFixed(2)}</td>
      </tr>
      <tr class="border-b border-slate-800/80">
        <td class="py-2 text-slate-400 font-medium">Ancho a Mitad de Potencia Empírico (HPBW)</td>
        <td class="py-2 text-right font-mono text-amber-400 font-semibold">${empiricalFwhm.toFixed(2)}</td>
      </tr>
      ${appState.fitResult ? `
        <tr class="border-b border-slate-800/80">
          <td class="py-2 text-slate-400 font-medium">FWHM Ajustado por Levenberg-Marquardt</td>
          <td class="py-2 text-right font-mono text-amber-300 font-bold">${appState.fitResult.fwhm.toFixed(3)}</td>
        </tr>
        <tr>
          <td class="py-2 text-slate-400 font-medium">Calidad de Ajuste Gaussiano (R²)</td>
          <td class="py-2 text-right font-mono text-emerald-400 font-bold">${(appState.fitResult.rSquared * 100).toFixed(2)}%</td>
        </tr>
      ` : ''}
    `;
  }

  function renderFitDetails(fit) {
    if (!fitDetailsContainer) return;
    fitDetailsContainer.innerHTML = `
      <div class="p-3 bg-slate-900 rounded-lg border border-slate-800 space-y-2 text-xs">
        <div class="flex justify-between items-center border-b border-slate-800 pb-1">
          <span class="font-bold text-amber-400">Ajuste Gaussiano No Lineal</span>
          <span class="text-emerald-400 font-mono font-bold">R² = ${(fit.rSquared * 100).toFixed(2)}%</span>
        </div>
        <div class="grid grid-cols-2 gap-2 font-mono text-[11px]">
          <div><span class="text-slate-500">Amplitud A:</span> ${fit.amplitude.toFixed(2)} K</div>
          <div><span class="text-slate-500">Centro μ:</span> ${fit.center.toFixed(2)}</div>
          <div><span class="text-slate-500">Dispersión σ:</span> ${fit.sigma.toFixed(3)}</div>
          <div><span class="text-slate-500">FWHM:</span> ${fit.fwhm.toFixed(3)}</div>
        </div>
      </div>
    `;
  }

  // File Upload
  const dropZone = document.getElementById('drift-drop-zone');
  const fileInput = document.getElementById('drift-file-input');
  if (dropZone && fileInput) {
    dropZone.addEventListener('click', () => fileInput.click());
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('border-cyan-400', 'bg-cyan-950/20');
    });
    dropZone.addEventListener('dragleave', () => {
      dropZone.classList.remove('border-cyan-400', 'bg-cyan-950/20');
    });
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('border-cyan-400', 'bg-cyan-950/20');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        parseCustomFile(e.dataTransfer.files[0]);
      }
    });
    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files[0]) {
        parseCustomFile(fileInput.files[0]);
      }
    });
  }

  function parseCustomFile(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target.result;
      const lines = text.split(/\r?\n/);
      const times = [];
      const signals = [];

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line || line.startsWith('#') || line.startsWith(';') || line.startsWith('//')) continue;
        const tokens = line.split(/[,\s\t]+/).map(parseFloat);
        if (tokens.length >= 2 && !isNaN(tokens[0]) && !isNaN(tokens[1])) {
          times.push(tokens[0]);
          signals.push(tokens[1]);
        }
      }

      if (times.length >= 10) {
        // Create custom observation object
        const customObs = {
          site: { name: 'Sitio de Usuario', lat: -34.86, lon: -58.14 },
          target: { name: `Archivo: ${file.name}`, ra: 0, dec: 0 },
          pointing: { alt: 90, az: 0 },
          transitDate: new Date(),
          beamFwhmDeg: 2.5,
          beamModel: 'custom',
          tSysK: signals[0],
          tSrcK: Math.max(...signals) - signals[0],
          durationMinutes: (times[times.length - 1] - times[0]) / 60.0,
          transitDurationMin: 15.0,
          timestamps: times.map(t => new Date(Date.now() + t * 1000).toISOString()),
          elapsedSeconds: times,
          lstHours: times.map(t => (t / 3600.0) % 24.0),
          hourAnglesDeg: times.map(t => ((t / 240.0) % 360.0) - 180.0),
          angularOffsetsDeg: times.map(t => ((t - times[Math.floor(times.length / 2)]) / 240.0)),
          antennaTempK: signals,
          trueBeamPower: signals.map(s => (s - signals[0]) / (Math.max(...signals) - signals[0]))
        };

        appState.currentObservation = customObs;
        DriftPlotter.setData(customObs, appState.currentAxis);
        updateMeasurements();
      } else {
        alert('El archivo no contiene un formato tabular válido de al menos 2 columnas (tiempo/eje y temperatura/potencia).');
      }
    };
    reader.readAsText(file);
  }

  // Initialize CLI Emulator
  const cliOutput = document.getElementById('cli-terminal-output');
  const cliInput = document.getElementById('cli-terminal-input');
  if (cliOutput && cliInput) {
    CliEmulator.init(cliOutput, cliInput, appState, (action, payload) => {
      if (action === 'simulate_target') {
        const t = DriftCatalog.TARGETS.find(x => x.id === payload);
        if (t) {
          appState.currentTarget = t;
          targetSelect.value = t.id;
          runSimulation();
        }
      } else if (action === 'load_benchmark') {
        benchmarkSelect.value = payload;
        loadBenchmark(payload);
      } else if (action === 'fit_all') {
        btnFitBaseline.click();
        setTimeout(() => btnFitGaussian.click(), 100);
      } else if (action === 'switch_axis') {
        appState.currentAxis = payload;
        axisSelect.value = payload;
        DriftPlotter.setAxis(payload);
        updateMeasurements();
      }
    });
  }

  // Initial load
  loadBenchmark('bench_cyg_iar');
});
