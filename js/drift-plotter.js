/**
 * DriftScan - Drift Plotter
 * Interactive dual-view SVG visualizer:
 * 1. Transit Curve: Antenna Temperature TA vs. time/LST/HA/offset, baseline, and Gaussian fit.
 * 2. Beam Footprint & Sky Drift Track: 2D celestial projection showing the beam crossing.
 */

const DriftPlotter = (() => {
  let mainSvg = null;
  let skySvg = null;
  let obsData = null;
  let fitData = null;
  let baselineData = null;
  let currentAxis = 'elapsed'; // 'elapsed', 'lst', 'ha', 'offset'
  let currentROI = null; // [minX, maxX]
  let onRoiSelectedCallback = null;

  let isSelectingROI = false;
  let roiStartX = 0;
  let viewBounds = null; // { xMin, xMax, yMin, yMax }
  let baseBounds = null;

  function init(mainContainer, skyContainer, onRoiSelected) {
    onRoiSelectedCallback = onRoiSelected;

    // 1. Setup Main Transit SVG
    mainContainer.innerHTML = `
      <div class="relative w-full select-none" id="main-plot-wrapper">
        <svg id="transit-svg" viewBox="0 0 900 420" class="w-full h-auto bg-slate-950 rounded-lg border border-slate-800 shadow-inner cursor-crosshair">
          <defs>
            <clipPath id="transit-clip">
              <rect x="65" y="25" width="805" height="345" />
            </clipPath>
            <linearGradient id="taGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#06b6d4" stop-opacity="0.30"/>
              <stop offset="100%" stop-color="#06b6d4" stop-opacity="0.0"/>
            </linearGradient>
          </defs>

          <!-- Grid -->
          <g id="grid-group"></g>

          <!-- Clipped curves -->
          <g clip-path="url(#transit-clip)">
            <g id="roi-group"></g>
            <g id="baseline-group"></g>
            <g id="area-group"></g>
            <g id="curve-group"></g>
            <g id="fit-group"></g>
            <g id="markers-group"></g>
          </g>

          <!-- Axes -->
          <g id="axes-group"></g>

          <!-- Crosshair -->
          <g id="crosshair-group" style="display: none;">
            <line id="ch-v" x1="0" y1="25" x2="0" y2="370" stroke="#38bdf8" stroke-dasharray="3 2" stroke-width="1"/>
            <line id="ch-h" x1="65" y1="0" x2="870" y2="0" stroke="#38bdf8" stroke-dasharray="3 2" stroke-width="1"/>
            <circle id="ch-pt" cx="0" cy="0" r="4.5" fill="#38bdf8" stroke="#ffffff" stroke-width="1.5"/>
            <rect id="ch-box" x="0" y="0" width="185" height="52" rx="4" fill="#0b1329" stroke="#38bdf8" stroke-width="1.2" opacity="0.95"/>
            <text id="ch-txt-1" x="0" y="0" fill="#f8fafc" font-size="10" font-family="monospace"></text>
            <text id="ch-txt-2" x="0" y="0" fill="#38bdf8" font-size="10" font-family="monospace"></text>
            <text id="ch-txt-3" x="0" y="0" fill="#a855f7" font-size="9" font-family="monospace"></text>
          </g>
        </svg>

        <div id="roi-drag-overlay" class="absolute pointer-events-none bg-cyan-500/20 border-x border-cyan-400" style="display: none; top: 0; bottom: 0;"></div>
      </div>
    `;

    // 2. Setup Sky Footprint SVG
    if (skyContainer) {
      skyContainer.innerHTML = `
        <svg id="sky-svg" viewBox="0 0 320 320" class="w-full h-auto bg-slate-950 rounded-lg border border-slate-800 shadow-inner">
          <defs>
            <radialGradient id="beamGrad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.35"/>
              <stop offset="50%" stop-color="#38bdf8" stop-opacity="0.15"/>
              <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.0"/>
            </radialGradient>
          </defs>
          <g id="sky-grid-group"></g>
          <g id="sky-beam-group"></g>
          <g id="sky-track-group"></g>
          <g id="sky-labels-group"></g>
        </svg>
      `;
    }

    mainSvg = document.getElementById('transit-svg');
    skySvg = document.getElementById('sky-svg');

    setupEventListeners();
  }

  function setData(observation, axis = 'elapsed') {
    obsData = observation;
    currentAxis = axis;
    fitData = null;
    baselineData = null;
    currentROI = null;

    computeBounds();
    renderMainPlot();
    renderSkyPlot();
  }

  function setAxis(axis) {
    if (!obsData || currentAxis === axis) return;
    currentAxis = axis;
    computeBounds();
    renderMainPlot();
  }

  function setFit(fit) {
    fitData = fit;
    renderMainPlot();
  }

  function setBaseline(baseline) {
    baselineData = baseline;
    renderMainPlot();
  }

  function setROI(roi) {
    currentROI = roi;
    renderMainPlot();
  }

  function resetZoom() {
    if (!baseBounds) return;
    viewBounds = { ...baseBounds };
    currentROI = null;
    renderMainPlot();
  }

  function getXArray() {
    if (!obsData) return [];
    if (currentAxis === 'elapsed') return obsData.elapsedSeconds;
    if (currentAxis === 'lst') return obsData.lstHours;
    if (currentAxis === 'ha') return obsData.hourAnglesDeg;
    if (currentAxis === 'offset') return obsData.angularOffsetsDeg;
    return obsData.elapsedSeconds;
  }

  function getAxisUnitLabel() {
    if (currentAxis === 'elapsed') return 'Tiempo Transcurrido (s)';
    if (currentAxis === 'lst') return 'Tiempo Sidéreo Local LMST (horas)';
    if (currentAxis === 'ha') return 'Ángulo Horario HA (grados)';
    if (currentAxis === 'offset') return 'Separación Angular θ (grados)';
    return '';
  }

  function computeBounds() {
    const xArr = getXArray();
    const yArr = obsData.antennaTempK;

    let xMin = xArr[0];
    let xMax = xArr[xArr.length - 1];
    if (xMin > xMax) { const t = xMin; xMin = xMax; xMax = t; }

    let yMin = Infinity;
    let yMax = -Infinity;
    for (let i = 0; i < yArr.length; i++) {
      if (yArr[i] < yMin) yMin = yArr[i];
      if (yArr[i] > yMax) yMax = yArr[i];
    }

    const yPad = Math.max(1.0, (yMax - yMin) * 0.12);
    baseBounds = {
      xMin,
      xMax,
      yMin: Math.max(0, yMin - yPad),
      yMax: yMax + yPad
    };
    viewBounds = { ...baseBounds };
  }

  function mapCoords(x, y) {
    const plotLeft = 65;
    const plotRight = 870;
    const plotTop = 25;
    const plotBottom = 370;

    const px = plotLeft + ((x - viewBounds.xMin) / (viewBounds.xMax - viewBounds.xMin)) * (plotRight - plotLeft);
    const py = plotBottom - ((y - viewBounds.yMin) / (viewBounds.yMax - viewBounds.yMin)) * (plotBottom - plotTop);
    return { px, py };
  }

  function unmapCoords(px, py) {
    const plotLeft = 65;
    const plotRight = 870;
    const plotTop = 25;
    const plotBottom = 370;

    const clampedPx = Math.max(plotLeft, Math.min(plotRight, px));
    const clampedPy = Math.max(plotTop, Math.min(plotBottom, py));

    const x = viewBounds.xMin + ((clampedPx - plotLeft) / (plotRight - plotLeft)) * (viewBounds.xMax - viewBounds.xMin);
    const y = viewBounds.yMin + ((plotBottom - clampedPy) / (plotBottom - plotTop)) * (viewBounds.yMax - viewBounds.yMin);
    return { x, y };
  }

  function renderMainPlot() {
    if (!mainSvg || !obsData) return;

    const gridGroup = document.getElementById('grid-group');
    const axesGroup = document.getElementById('axes-group');
    const curveGroup = document.getElementById('curve-group');
    const areaGroup = document.getElementById('area-group');
    const baselineGroup = document.getElementById('baseline-group');
    const fitGroup = document.getElementById('fit-group');
    const markersGroup = document.getElementById('markers-group');
    const roiGroup = document.getElementById('roi-group');

    gridGroup.innerHTML = '';
    axesGroup.innerHTML = '';
    curveGroup.innerHTML = '';
    areaGroup.innerHTML = '';
    baselineGroup.innerHTML = '';
    fitGroup.innerHTML = '';
    markersGroup.innerHTML = '';
    roiGroup.innerHTML = '';

    const plotLeft = 65;
    const plotRight = 870;
    const plotTop = 25;
    const plotBottom = 370;

    // 1. Grid & Ticks
    const numXTicks = 8;
    for (let i = 0; i <= numXTicks; i++) {
      const frac = i / numXTicks;
      const xVal = viewBounds.xMin + frac * (viewBounds.xMax - viewBounds.xMin);
      const px = plotLeft + frac * (plotRight - plotLeft);

      gridGroup.innerHTML += `<line x1="${px}" y1="${plotTop}" x2="${px}" y2="${plotBottom}" stroke="#1e293b" stroke-width="1" stroke-dasharray="2 3"/>`;
      axesGroup.innerHTML += `
        <line x1="${px}" y1="${plotBottom}" x2="${px}" y2="${plotBottom + 5}" stroke="#475569" stroke-width="1"/>
        <text x="${px}" y="${plotBottom + 18}" fill="#94a3b8" font-size="10" font-family="monospace" text-anchor="middle">
          ${xVal.toFixed(currentAxis === 'lst' ? 2 : 1)}
        </text>
      `;
    }

    const numYTicks = 6;
    for (let i = 0; i <= numYTicks; i++) {
      const frac = i / numYTicks;
      const yVal = viewBounds.yMin + frac * (viewBounds.yMax - viewBounds.yMin);
      const py = plotBottom - frac * (plotBottom - plotTop);

      gridGroup.innerHTML += `<line x1="${plotLeft}" y1="${py}" x2="${plotRight}" y2="${py}" stroke="#1e293b" stroke-width="1" stroke-dasharray="2 3"/>`;
      axesGroup.innerHTML += `
        <line x1="${plotLeft - 5}" y1="${py}" x2="${plotLeft}" y2="${py}" stroke="#475569" stroke-width="1"/>
        <text x="${plotLeft - 8}" y="${py + 3}" fill="#94a3b8" font-size="10" font-family="monospace" text-anchor="end">
          ${yVal.toFixed(1)}
        </text>
      `;
    }

    // Outer axes frame
    axesGroup.innerHTML += `
      <rect x="${plotLeft}" y="${plotTop}" width="${plotRight - plotLeft}" height="${plotBottom - plotTop}" fill="none" stroke="#334155" stroke-width="1.2"/>
      <text x="${(plotLeft + plotRight) / 2}" y="${plotBottom + 35}" fill="#cbd5e1" font-size="11" font-weight="600" text-anchor="middle">
        ${getAxisUnitLabel()}
      </text>
      <text x="18" y="${(plotTop + plotBottom) / 2}" fill="#cbd5e1" font-size="11" font-weight="600" text-anchor="middle" transform="rotate(-90 18 ${(plotTop + plotBottom) / 2})">
        Temperatura de Antena TA (K)
      </text>
    `;

    // 2. ROI Overlay if active
    if (currentROI) {
      const p1 = mapCoords(currentROI[0], 0);
      const p2 = mapCoords(currentROI[1], 0);
      const rLeft = Math.min(p1.px, p2.px);
      const rWidth = Math.abs(p2.px - p1.px);
      roiGroup.innerHTML = `
        <rect x="${rLeft}" y="${plotTop}" width="${rWidth}" height="${plotBottom - plotTop}" fill="#06b6d4" fill-opacity="0.10" stroke="#06b6d4" stroke-width="1" stroke-dasharray="3 2"/>
      `;
    }

    // 3. Observed Data Curve & Fill Area
    const xArr = getXArray();
    const yArr = obsData.antennaTempK;
    let dLine = '';
    let dArea = '';

    for (let i = 0; i < xArr.length; i++) {
      const pt = mapCoords(xArr[i], yArr[i]);
      if (i === 0) {
        dLine += `M ${pt.px} ${pt.py}`;
        dArea += `M ${pt.px} ${plotBottom} L ${pt.px} ${pt.py}`;
      } else {
        dLine += ` L ${pt.px} ${pt.py}`;
        dArea += ` L ${pt.px} ${pt.py}`;
      }
    }
    const lastPt = mapCoords(xArr[xArr.length - 1], yArr[yArr.length - 1]);
    dArea += ` L ${lastPt.px} ${plotBottom} Z`;

    areaGroup.innerHTML = `<path d="${dArea}" fill="url(#taGrad)"/>`;
    curveGroup.innerHTML = `<path d="${dLine}" fill="none" stroke="#06b6d4" stroke-width="1.6" stroke-linejoin="round"/>`;

    // 4. Baseline Curve if fitted
    if (baselineData) {
      let bLine = '';
      for (let i = 0; i < xArr.length; i++) {
        const pt = mapCoords(xArr[i], baselineData[i]);
        bLine += (i === 0 ? `M ${pt.px} ${pt.py}` : ` L ${pt.px} ${pt.py}`);
      }
      baselineGroup.innerHTML = `<path d="${bLine}" fill="none" stroke="#f43f5e" stroke-width="1.8" stroke-dasharray="5 3"/>`;
    }

    // 5. Gaussian Fit Curve
    if (fitData && fitData.fitCurveX) {
      let fLine = '';
      for (let i = 0; i < fitData.fitCurveX.length; i++) {
        const pt = mapCoords(fitData.fitCurveX[i], fitData.fitCurveY[i]);
        fLine += (i === 0 ? `M ${pt.px} ${pt.py}` : ` L ${pt.px} ${pt.py}`);
      }
      fitGroup.innerHTML = `<path d="${fLine}" fill="none" stroke="#f59e0b" stroke-width="2.2" stroke-linecap="round"/>`;

      // Marker at fit peak
      const peakPt = mapCoords(fitData.center, fitData.baseline + fitData.amplitude);
      markersGroup.innerHTML += `
        <circle cx="${peakPt.px}" cy="${peakPt.py}" r="5" fill="#f59e0b" stroke="#ffffff" stroke-width="1.5"/>
        <line x1="${peakPt.px}" y1="${plotTop}" x2="${peakPt.px}" y2="${plotBottom}" stroke="#f59e0b" stroke-width="1" stroke-dasharray="3 3"/>
      `;
    }
  }

  function renderSkyPlot() {
    if (!skySvg || !obsData) return;

    const skyGrid = document.getElementById('sky-grid-group');
    const skyBeam = document.getElementById('sky-beam-group');
    const skyTrack = document.getElementById('sky-track-group');
    const skyLabels = document.getElementById('sky-labels-group');

    skyGrid.innerHTML = '';
    skyBeam.innerHTML = '';
    skyTrack.innerHTML = '';
    skyLabels.innerHTML = '';

    const cx = 160;
    const cy = 160;
    const maxRadiusDeg = Math.max(3.0, obsData.beamFwhmDeg * 1.8);
    const pxPerDeg = 130 / maxRadiusDeg;

    // Grid circles
    skyGrid.innerHTML += `
      <circle cx="${cx}" cy="${cy}" r="${1 * pxPerDeg}" fill="none" stroke="#1e293b" stroke-dasharray="2 3"/>
      <circle cx="${cx}" cy="${cy}" r="${2 * pxPerDeg}" fill="none" stroke="#1e293b" stroke-dasharray="2 3"/>
      <circle cx="${cx}" cy="${cy}" r="${3 * pxPerDeg}" fill="none" stroke="#1e293b" stroke-dasharray="2 3"/>
      <line x1="30" y1="${cy}" x2="290" y2="${cy}" stroke="#1e293b" stroke-dasharray="2 3"/>
      <line x1="${cx}" y1="30" x2="${cx}" y2="290" stroke="#1e293b" stroke-dasharray="2 3"/>
    `;

    // Antenna Beam Contour
    const fwhmRadiusPx = (obsData.beamFwhmDeg / 2.0) * pxPerDeg;
    skyBeam.innerHTML += `
      <circle cx="${cx}" cy="${cy}" r="${fwhmRadiusPx * 1.5}" fill="url(#beamGrad)"/>
      <circle cx="${cx}" cy="${cy}" r="${fwhmRadiusPx}" fill="none" stroke="#38bdf8" stroke-width="1.5" stroke-dasharray="4 2"/>
      <circle cx="${cx}" cy="${cy}" r="3" fill="#38bdf8"/>
    `;

    // Source Drift Track
    // Source enters from East (left) and drifts to West (right)
    const offsets = obsData.angularOffsetsDeg;
    let trackPath = '';
    for (let i = 0; i < offsets.length; i++) {
      // In relative coordinate system, source x = offset * pxPerDeg, y = 0 for pure meridian transit
      const sx = cx + offsets[i] * pxPerDeg;
      const sy = cy;
      trackPath += (i === 0 ? `M ${sx} ${sy}` : ` L ${sx} ${sy}`);
    }

    skyTrack.innerHTML += `
      <path d="${trackPath}" fill="none" stroke="#f59e0b" stroke-width="2"/>
      <circle cx="${cx}" cy="${cy}" r="4" fill="#10b981" title="Momento de Tránsito"/>
    `;

    // Cardinal Labels
    skyLabels.innerHTML += `
      <text x="${cx}" y="20" fill="#64748b" font-size="10" font-family="monospace" text-anchor="middle">N</text>
      <text x="${cx}" y="308" fill="#64748b" font-size="10" font-family="monospace" text-anchor="middle">S</text>
      <text x="18" y="${cy + 3}" fill="#64748b" font-size="10" font-family="monospace" text-anchor="middle">E (Ingreso)</text>
      <text x="302" y="${cy + 3}" fill="#64748b" font-size="10" font-family="monospace" text-anchor="middle">W (Salida)</text>
      <text x="${cx}" y="${cy - fwhmRadiusPx - 6}" fill="#38bdf8" font-size="9" font-family="monospace" text-anchor="middle">
        Haz FWHM (${obsData.beamFwhmDeg.toFixed(1)}°)
      </text>
    `;
  }

  function setupEventListeners() {
    const wrapper = document.getElementById('main-plot-wrapper');
    const dragOverlay = document.getElementById('roi-drag-overlay');
    const chGroup = document.getElementById('crosshair-group');
    const chV = document.getElementById('ch-v');
    const chH = document.getElementById('ch-h');
    const chPt = document.getElementById('ch-pt');
    const chBox = document.getElementById('ch-box');
    const chTxt1 = document.getElementById('ch-txt-1');
    const chTxt2 = document.getElementById('ch-txt-2');
    const chTxt3 = document.getElementById('ch-txt-3');

    let isMouseDown = false;

    mainSvg.addEventListener('mousedown', (e) => {
      const rect = mainSvg.getBoundingClientRect();
      const scaleX = 900 / rect.width;
      const px = (e.clientX - rect.left) * scaleX;
      if (px < 65 || px > 870) return;

      isMouseDown = true;
      roiStartX = px;
      dragOverlay.style.display = 'block';
      dragOverlay.style.left = `${(px / 900) * 100}%`;
      dragOverlay.style.width = '0%';
    });

    window.addEventListener('mousemove', (e) => {
      if (!obsData) return;
      const rect = mainSvg.getBoundingClientRect();
      const scaleX = 900 / rect.width;
      const px = (e.clientX - rect.left) * scaleX;
      const py = (e.clientY - rect.top) * (420 / rect.height);

      if (isMouseDown) {
        const leftPx = Math.min(roiStartX, px);
        const widthPx = Math.abs(px - roiStartX);
        dragOverlay.style.left = `${(leftPx / 900) * 100}%`;
        dragOverlay.style.width = `${(widthPx / 900) * 100}%`;
      }

      if (px >= 65 && px <= 870 && py >= 25 && py <= 370) {
        chGroup.style.display = 'block';
        const unmapped = unmapCoords(px, py);

        // Find nearest observed point
        const xArr = getXArray();
        let closestIdx = 0;
        let minDiff = Infinity;
        for (let i = 0; i < xArr.length; i++) {
          const diff = Math.abs(xArr[i] - unmapped.x);
          if (diff < minDiff) {
            minDiff = diff;
            closestIdx = i;
          }
        }

        const exactPt = mapCoords(xArr[closestIdx], obsData.antennaTempK[closestIdx]);

        chV.setAttribute('x1', exactPt.px);
        chV.setAttribute('x2', exactPt.px);
        chH.setAttribute('y1', exactPt.py);
        chH.setAttribute('y2', exactPt.py);

        chPt.setAttribute('cx', exactPt.px);
        chPt.setAttribute('cy', exactPt.py);

        // Box positioning
        let bx = exactPt.px + 12;
        let by = exactPt.py - 55;
        if (bx + 185 > 870) bx = exactPt.px - 195;
        if (by < 25) by = exactPt.py + 12;

        chBox.setAttribute('x', bx);
        chBox.setAttribute('y', by);

        chTxt1.setAttribute('x', bx + 8);
        chTxt1.setAttribute('y', by + 16);
        chTxt1.textContent = `${getAxisUnitLabel().split('(')[0].trim()}: ${xArr[closestIdx].toFixed(2)}`;

        chTxt2.setAttribute('x', bx + 8);
        chTxt2.setAttribute('y', by + 32);
        chTxt2.textContent = `TA: ${obsData.antennaTempK[closestIdx].toFixed(2)} K`;

        chTxt3.setAttribute('x', bx + 8);
        chTxt3.setAttribute('y', by + 46);
        chTxt3.textContent = `LMST: ${obsData.lstHours[closestIdx].toFixed(3)}h | HA: ${obsData.hourAnglesDeg[closestIdx].toFixed(2)}°`;
      } else {
        if (!isMouseDown) chGroup.style.display = 'none';
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (!isMouseDown) return;
      isMouseDown = false;
      dragOverlay.style.display = 'none';

      const rect = mainSvg.getBoundingClientRect();
      const scaleX = 900 / rect.width;
      const px = (e.clientX - rect.left) * scaleX;

      if (Math.abs(px - roiStartX) > 10) {
        const u1 = unmapCoords(Math.min(roiStartX, px), 0);
        const u2 = unmapCoords(Math.max(roiStartX, px), 0);
        currentROI = [u1.x, u2.x];
        renderMainPlot();
        if (onRoiSelectedCallback) {
          onRoiSelectedCallback(u1.x, u2.x);
        }
      }
    });

    mainSvg.addEventListener('mouseleave', () => {
      if (!isMouseDown) chGroup.style.display = 'none';
    });
  }

  return {
    init,
    setData,
    setAxis,
    setFit,
    setBaseline,
    setROI,
    resetZoom
  };
})();
