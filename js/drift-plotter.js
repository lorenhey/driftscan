/**
 * DriftScan — Visualizador SVG de doble vista (curva de tránsito + corte del haz en cielo) /
 * Dual-view SVG plotter (transit curve + beam-plane sky cross section).
 * Se adapta dinámicamente a blanco clásico (claro) y negro clásico (oscuro).
 */

const DriftPlotter = (() => {
  let mainSvg = null;
  let skySvg = null;
  let obsData = null;
  let fitData = null;
  let baselineData = null;
  let currentAxis = 'elapsed';
  let currentLang = 'es';
  let currentROI = null;
  let onRoiSelectedCallback = null;

  const PLOT_TEXT = {
    es: {
      mainAria: 'Curva de temperatura de antena en drift scan',
      skyAria: 'Proyección bidimensional del cruce sobre el haz de la antena',
      axisCustom: 'Eje del archivo cargado (columna 1)',
      axisElapsed: 'Tiempo transcurrido desde inicio (s)',
      axisLst: 'Tiempo sidéreo local medio LMST (horas)',
      axisHa: 'Ángulo horario HA (grados)',
      axisOffset: 'Desplazamiento a lo largo del barrido E → O (grados)',
      axisSep: 'Separación angular total θ respecto al boresight (grados)',
      yGeom: 'Temperatura de antena TA (K)',
      yCustom: 'Señal registrada (columna 2)',
      skyNoGeom1: 'Geometría celeste no disponible',
      skyNoGeom2: 'El CSV cargado no declara sitio ni época.',
      skyNoGeomStats: '<span>FWHM: DESCONOCIDO</span><span>sep. mín.: N/D</span>',
      westShort: 'O',
      minSepLabel: 'sep. mín.:',
      signalPrefix: 'Señal:',
      noHeaderTooltip: 'LMST/HA: DESCONOCIDO (sin cabecera)'
    },
    en: {
      mainAria: 'Drift-scan antenna temperature curve',
      skyAria: '2D projection of the transit across the antenna beam',
      axisCustom: 'Loaded file axis (column 1)',
      axisElapsed: 'Elapsed time from start (s)',
      axisLst: 'Local mean sidereal time LMST (hours)',
      axisHa: 'Hour angle HA (degrees)',
      axisOffset: 'Along-track offset E → W (degrees)',
      axisSep: 'Total angular separation θ from boresight (degrees)',
      yGeom: 'Antenna temperature TA (K)',
      yCustom: 'Recorded signal (column 2)',
      skyNoGeom1: 'Sky geometry unavailable',
      skyNoGeom2: 'Loaded CSV does not declare site or epoch.',
      skyNoGeomStats: '<span>FWHM: UNKNOWN</span><span>min. sep.: N/A</span>',
      westShort: 'W',
      minSepLabel: 'min. sep.:',
      signalPrefix: 'Signal:',
      noHeaderTooltip: 'LMST/HA: UNKNOWN (no header)'
    }
  };

  function tr(key) {
    const dict = PLOT_TEXT[currentLang] || PLOT_TEXT.es;
    return dict[key] !== undefined ? dict[key] : PLOT_TEXT.es[key];
  }

  let roiStartX = 0;
  let viewBounds = null;
  let baseBounds = null;

  const PLOT = { left: 68, right: 856, top: 20, bottom: 332, width: 880, height: 382 };

  const PALETTES = {
    light: {
      bg: '#ffffff',
      grid: '#e2e2e2',
      frame: '#666666',
      tick: '#444444',
      axisLabel: '#111111',
      meridian: '#888888',
      meridianLabel: '#555555',
      signal: '#004499',
      baseline: '#666666',
      fit: '#b81d1d',
      roiFill: 'rgba(0, 68, 153, 0.10)',
      roiStroke: '#004499',
      crosshair: '#444444',
      pointStroke: '#ffffff',
      tooltipBg: '#ffffff',
      tooltipStroke: '#111111',
      skyBg: '#ffffff',
      skyGrid: '#d8d8d8',
      skyRingLabel: '#666666',
      beamFill: 'rgba(0, 68, 153, 0.06)',
      beamMain: '#004499',
      beamOuter: '#888888',
      track: '#b81d1d'
    },
    dark: {
      bg: '#000000',
      grid: '#242424',
      frame: '#777777',
      tick: '#b5b5b5',
      axisLabel: '#f0f0f0',
      meridian: '#666666',
      meridianLabel: '#a8a8a8',
      signal: '#7db4ff',
      baseline: '#9a9a9a',
      fit: '#ff6b6b',
      roiFill: 'rgba(125, 180, 255, 0.16)',
      roiStroke: '#7db4ff',
      crosshair: '#b0b0b0',
      pointStroke: '#000000',
      tooltipBg: '#111111',
      tooltipStroke: '#cccccc',
      skyBg: '#000000',
      skyGrid: '#2a2a2a',
      skyRingLabel: '#999999',
      beamFill: 'rgba(125, 180, 255, 0.09)',
      beamMain: '#7db4ff',
      beamOuter: '#6e6e6e',
      track: '#ff6b6b'
    }
  };

  function getPalette() {
    const theme = document.documentElement.dataset.theme;
    if (theme === 'dark') return PALETTES.dark;
    if (theme === 'light') return PALETTES.light;
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return PALETTES.dark;
    }
    return PALETTES.light;
  }

  function applyStaticThemeColors() {
    const p = getPalette();
    const bgMain = document.getElementById('transit-bg');
    if (bgMain) bgMain.setAttribute('fill', p.bg);

    const bgSky = document.getElementById('sky-bg');
    if (bgSky) bgSky.setAttribute('fill', p.skyBg);

    const arrowPath = document.getElementById('track-arrow-path');
    if (arrowPath) arrowPath.setAttribute('fill', p.track);

    const chV = document.getElementById('ch-v');
    const chH = document.getElementById('ch-h');
    const chPt = document.getElementById('ch-pt');
    const chBox = document.getElementById('ch-box');
    const chTxt1 = document.getElementById('ch-txt-1');
    const chTxt2 = document.getElementById('ch-txt-2');
    const chTxt3 = document.getElementById('ch-txt-3');

    if (chV) chV.setAttribute('stroke', p.crosshair);
    if (chH) chH.setAttribute('stroke', p.crosshair);
    if (chPt) {
      chPt.setAttribute('fill', p.signal);
      chPt.setAttribute('stroke', p.pointStroke);
    }
    if (chBox) {
      chBox.setAttribute('fill', p.tooltipBg);
      chBox.setAttribute('stroke', p.tooltipStroke);
    }
    if (chTxt1) chTxt1.setAttribute('fill', p.axisLabel);
    if (chTxt2) chTxt2.setAttribute('fill', p.signal);
    if (chTxt3) chTxt3.setAttribute('fill', p.tick);
  }

  function init(mainContainer, skyContainer, onRoiSelected) {
    onRoiSelectedCallback = onRoiSelected;
    const p = getPalette();

    mainContainer.innerHTML = `
      <div class="plot-wrapper" id="main-plot-wrapper">
        <svg id="transit-svg" viewBox="0 0 ${PLOT.width} ${PLOT.height}" class="plot-svg" role="img" aria-label="Curva de temperatura de antena en drift scan">
          <defs>
            <clipPath id="transit-clip">
              <rect x="${PLOT.left}" y="${PLOT.top}" width="${PLOT.right - PLOT.left}" height="${PLOT.bottom - PLOT.top}" />
            </clipPath>
          </defs>

          <rect id="transit-bg" x="0" y="0" width="${PLOT.width}" height="${PLOT.height}" fill="${p.bg}" />
          <g id="grid-group"></g>

          <g clip-path="url(#transit-clip)">
            <g id="roi-group"></g>
            <g id="baseline-group"></g>
            <g id="curve-group"></g>
            <g id="fit-group"></g>
            <g id="markers-group"></g>
          </g>

          <g id="axes-group"></g>

          <g id="crosshair-group" style="display: none;">
            <line id="ch-v" x1="0" y1="${PLOT.top}" x2="0" y2="${PLOT.bottom}" stroke="${p.crosshair}" stroke-dasharray="3 3" stroke-width="1"/>
            <line id="ch-h" x1="${PLOT.left}" y1="0" x2="${PLOT.right}" y2="0" stroke="${p.crosshair}" stroke-dasharray="3 3" stroke-width="1"/>
            <circle id="ch-pt" cx="0" cy="0" r="3.5" fill="${p.signal}" stroke="${p.pointStroke}" stroke-width="1.5"/>
            <rect id="ch-box" x="0" y="0" width="212" height="54" fill="${p.tooltipBg}" stroke="${p.tooltipStroke}" stroke-width="1"/>
            <text id="ch-txt-1" x="0" y="0" fill="${p.axisLabel}" font-size="10.5" font-family="'Liberation Mono', 'DejaVu Sans Mono', Consolas, monospace"></text>
            <text id="ch-txt-2" x="0" y="0" fill="${p.signal}" font-size="10.5" font-weight="bold" font-family="'Liberation Mono', 'DejaVu Sans Mono', Consolas, monospace"></text>
            <text id="ch-txt-3" x="0" y="0" fill="${p.tick}" font-size="9.5" font-family="'Liberation Mono', 'DejaVu Sans Mono', Consolas, monospace"></text>
          </g>
        </svg>
        <div id="roi-drag-overlay" class="roi-drag-overlay" style="display: none;"></div>
      </div>
    `;

    if (skyContainer) {
      skyContainer.innerHTML = `
        <svg id="sky-svg" viewBox="0 0 300 300" class="sky-svg" role="img" aria-label="Proyección bidimensional del cruce sobre el haz de la antena">
          <defs>
            <marker id="track-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path id="track-arrow-path" d="M 0 1 L 10 5 L 0 9 z" fill="${p.track}" />
            </marker>
          </defs>
          <rect id="sky-bg" x="0" y="0" width="300" height="300" fill="${p.skyBg}" />
          <g id="sky-grid-group"></g>
          <g id="sky-beam-group"></g>
          <g id="sky-track-group"></g>
          <g id="sky-labels-group"></g>
        </svg>
        <div id="sky-stats-bar" class="sky-stats"></div>
      `;
    }

    mainSvg = document.getElementById('transit-svg');
    skySvg = document.getElementById('sky-svg');
    setupEventListeners();
  }

  function refreshTheme() {
    applyStaticThemeColors();
    if (obsData) {
      renderMainPlot();
      renderSkyPlot();
    }
  }

  function setLang(lang) {
    currentLang = lang === 'en' ? 'en' : 'es';
    if (mainSvg) mainSvg.setAttribute('aria-label', tr('mainAria'));
    if (skySvg) skySvg.setAttribute('aria-label', tr('skyAria'));
    if (obsData) {
      renderMainPlot();
      renderSkyPlot();
    }
  }

  function setData(observation, axis = 'elapsed') {
    obsData = observation;
    currentAxis = axis;
    fitData = null;
    baselineData = null;
    currentROI = null;
    computeBounds();
    applyStaticThemeColors();
    renderMainPlot();
    renderSkyPlot();
  }

  function setAxis(axis) {
    if (!obsData) return;
    currentAxis = axis;
    fitData = null;
    baselineData = null;
    currentROI = null;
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
    if (!obsData.hasCelestialGeometry) return obsData.elapsedSeconds;
    if (currentAxis === 'elapsed') return obsData.elapsedSeconds;
    if (currentAxis === 'lst') return obsData.lstHours;
    if (currentAxis === 'ha') return obsData.hourAnglesDeg;
    if (currentAxis === 'offset') return obsData.angularOffsetsDeg;
    if (currentAxis === 'sep') return obsData.totalSeparationDeg;
    return obsData.elapsedSeconds;
  }

  function getAxisUnitLabel() {
    if (obsData && !obsData.hasCelestialGeometry) {
      return tr('axisCustom');
    }
    if (currentAxis === 'elapsed') return tr('axisElapsed');
    if (currentAxis === 'lst') return tr('axisLst');
    if (currentAxis === 'ha') return tr('axisHa');
    if (currentAxis === 'offset') return tr('axisOffset');
    if (currentAxis === 'sep') return tr('axisSep');
    return '';
  }

  function getAxisShortName() {
    if (obsData && !obsData.hasCelestialGeometry) return 'x';
    if (currentAxis === 'elapsed') return 't';
    if (currentAxis === 'lst') return 'LMST';
    if (currentAxis === 'ha') return 'HA';
    if (currentAxis === 'offset') return 'Δθ∥';
    if (currentAxis === 'sep') return 'θ';
    return 'x';
  }

  function getAxisUnitSuffix() {
    if (obsData && !obsData.hasCelestialGeometry) return '';
    if (currentAxis === 'elapsed') return ' s';
    if (currentAxis === 'lst') return ' h';
    return '°';
  }

  function computeBounds() {
    const xArr = getXArray();
    const yArr = obsData.antennaTempK;

    let xMin = Infinity;
    let xMax = -Infinity;
    for (let i = 0; i < xArr.length; i++) {
      if (xArr[i] < xMin) xMin = xArr[i];
      if (xArr[i] > xMax) xMax = xArr[i];
    }
    if (xMax === xMin) xMax = xMin + 1.0;

    let yMin = Infinity;
    let yMax = -Infinity;
    for (let i = 0; i < yArr.length; i++) {
      if (yArr[i] < yMin) yMin = yArr[i];
      if (yArr[i] > yMax) yMax = yArr[i];
    }

    const spanY = Math.max(1.0, yMax - yMin);
    const yPad = spanY * 0.12;
    baseBounds = {
      xMin,
      xMax,
      yMin: yMin - yPad,
      yMax: yMax + yPad
    };
    viewBounds = { ...baseBounds };
  }

  function mapCoords(x, y) {
    const px = PLOT.left + ((x - viewBounds.xMin) / (viewBounds.xMax - viewBounds.xMin)) * (PLOT.right - PLOT.left);
    const py = PLOT.bottom - ((y - viewBounds.yMin) / (viewBounds.yMax - viewBounds.yMin)) * (PLOT.bottom - PLOT.top);
    return { px, py };
  }

  function unmapCoords(px, py) {
    const cpx = Math.max(PLOT.left, Math.min(PLOT.right, px));
    const cpy = Math.max(PLOT.top, Math.min(PLOT.bottom, py));
    const x = viewBounds.xMin + ((cpx - PLOT.left) / (PLOT.right - PLOT.left)) * (viewBounds.xMax - viewBounds.xMin);
    const y = viewBounds.yMin + ((PLOT.bottom - cpy) / (PLOT.bottom - PLOT.top)) * (viewBounds.yMax - viewBounds.yMin);
    return { x, y };
  }

  function formatTickX(val) {
    if (currentAxis === 'lst') {
      const wrapped = ((val % 24) + 24) % 24;
      return wrapped.toFixed(2);
    }
    if (currentAxis === 'elapsed') return val.toFixed(0);
    return val.toFixed(2);
  }

  function renderMainPlot() {
    if (!mainSvg || !obsData) return;
    const p = getPalette();

    const gridGroup = document.getElementById('grid-group');
    const axesGroup = document.getElementById('axes-group');
    const curveGroup = document.getElementById('curve-group');
    const baselineGroup = document.getElementById('baseline-group');
    const fitGroup = document.getElementById('fit-group');
    const markersGroup = document.getElementById('markers-group');
    const roiGroup = document.getElementById('roi-group');

    gridGroup.innerHTML = '';
    axesGroup.innerHTML = '';
    curveGroup.innerHTML = '';
    baselineGroup.innerHTML = '';
    fitGroup.innerHTML = '';
    markersGroup.innerHTML = '';
    roiGroup.innerHTML = '';

    const numXTicks = 8;
    let gridHtml = '';
    let axesHtml = '';

    for (let i = 0; i <= numXTicks; i++) {
      const frac = i / numXTicks;
      const xVal = viewBounds.xMin + frac * (viewBounds.xMax - viewBounds.xMin);
      const px = PLOT.left + frac * (PLOT.right - PLOT.left);

      gridHtml += `<line x1="${px.toFixed(1)}" y1="${PLOT.top}" x2="${px.toFixed(1)}" y2="${PLOT.bottom}" stroke="${p.grid}" stroke-width="1"/>`;
      axesHtml += `
        <line x1="${px.toFixed(1)}" y1="${PLOT.bottom}" x2="${px.toFixed(1)}" y2="${PLOT.bottom + 5}" stroke="${p.frame}" stroke-width="1"/>
        <text x="${px.toFixed(1)}" y="${PLOT.bottom + 19}" fill="${p.tick}" font-size="11.5" font-family="'Liberation Mono', 'DejaVu Sans Mono', Consolas, monospace" text-anchor="middle">${formatTickX(xVal)}</text>
      `;
    }

    const numYTicks = 6;
    for (let i = 0; i <= numYTicks; i++) {
      const frac = i / numYTicks;
      const yVal = viewBounds.yMin + frac * (viewBounds.yMax - viewBounds.yMin);
      const py = PLOT.bottom - frac * (PLOT.bottom - PLOT.top);

      gridHtml += `<line x1="${PLOT.left}" y1="${py.toFixed(1)}" x2="${PLOT.right}" y2="${py.toFixed(1)}" stroke="${p.grid}" stroke-width="1"/>`;
      axesHtml += `
        <line x1="${PLOT.left - 5}" y1="${py.toFixed(1)}" x2="${PLOT.left}" y2="${py.toFixed(1)}" stroke="${p.frame}" stroke-width="1"/>
        <text x="${PLOT.left - 9}" y="${(py + 4).toFixed(1)}" fill="${p.tick}" font-size="11.5" font-family="'Liberation Mono', 'DejaVu Sans Mono', Consolas, monospace" text-anchor="end">${yVal.toFixed(1)}</text>
      `;
    }

    axesHtml += `
      <rect x="${PLOT.left}" y="${PLOT.top}" width="${PLOT.right - PLOT.left}" height="${PLOT.bottom - PLOT.top}" fill="none" stroke="${p.frame}" stroke-width="1.2"/>
      <text x="${(PLOT.left + PLOT.right) / 2}" y="${PLOT.bottom + 40}" fill="${p.axisLabel}" font-size="12.5" font-family="Tahoma, Arial, sans-serif" text-anchor="middle">${getAxisUnitLabel()}</text>
      <text x="17" y="${(PLOT.top + PLOT.bottom) / 2}" fill="${p.axisLabel}" font-size="12.5" font-family="Tahoma, Arial, sans-serif" text-anchor="middle" transform="rotate(-90 17 ${(PLOT.top + PLOT.bottom) / 2})">${obsData.hasCelestialGeometry ? tr('yGeom') : tr('yCustom')}</text>
    `;

    gridGroup.innerHTML = gridHtml;
    axesGroup.innerHTML = axesHtml;

    if (obsData.hasCelestialGeometry && currentAxis !== 'sep') {
      let xMeridian = null;
      if (currentAxis === 'elapsed') xMeridian = obsData.transitElapsedSec;
      else if (currentAxis === 'ha' || currentAxis === 'offset') xMeridian = 0.0;
      else if (currentAxis === 'lst') {
        const raH = obsData.target.ra / 15.0;
        if (raH >= viewBounds.xMin && raH <= viewBounds.xMax) xMeridian = raH;
        else if (raH + 24 >= viewBounds.xMin && raH + 24 <= viewBounds.xMax) xMeridian = raH + 24;
      }
      if (xMeridian !== null && xMeridian >= viewBounds.xMin && xMeridian <= viewBounds.xMax) {
        const mp = mapCoords(xMeridian, viewBounds.yMin);
        markersGroup.innerHTML += `
          <line x1="${mp.px.toFixed(1)}" y1="${PLOT.top}" x2="${mp.px.toFixed(1)}" y2="${PLOT.bottom}" stroke="${p.meridian}" stroke-width="1" stroke-dasharray="4 4"/>
          <text x="${(mp.px + 4).toFixed(1)}" y="${PLOT.top + 13}" fill="${p.meridianLabel}" font-size="9.5" font-family="'Liberation Mono', Consolas, monospace">HA = 0</text>
        `;
      }
    }

    if (currentROI) {
      const p1 = mapCoords(currentROI[0], viewBounds.yMin);
      const p2 = mapCoords(currentROI[1], viewBounds.yMin);
      const rLeft = Math.min(p1.px, p2.px);
      const rWidth = Math.abs(p2.px - p1.px);
      roiGroup.innerHTML = `<rect x="${rLeft.toFixed(1)}" y="${PLOT.top}" width="${rWidth.toFixed(1)}" height="${PLOT.bottom - PLOT.top}" fill="${p.roiFill}" stroke="${p.roiStroke}" stroke-width="1" stroke-dasharray="3 2"/>`;
    }

    const xArr = getXArray();
    const yArr = obsData.antennaTempK;
    const pts = [];
    for (let i = 0; i < xArr.length; i++) {
      const pt = mapCoords(xArr[i], yArr[i]);
      pts.push(`${i === 0 ? 'M' : 'L'}${pt.px.toFixed(2)} ${pt.py.toFixed(2)}`);
    }
    curveGroup.innerHTML = `<path d="${pts.join(' ')}" fill="none" stroke="${p.signal}" stroke-width="1.45" stroke-linejoin="round"/>`;

    if (baselineData && baselineData.length === xArr.length) {
      const bPts = [];
      for (let i = 0; i < xArr.length; i++) {
        const pt = mapCoords(xArr[i], baselineData[i]);
        bPts.push(`${i === 0 ? 'M' : 'L'}${pt.px.toFixed(2)} ${pt.py.toFixed(2)}`);
      }
      baselineGroup.innerHTML = `<path d="${bPts.join(' ')}" fill="none" stroke="${p.baseline}" stroke-width="1.5" stroke-dasharray="6 3"/>`;
    }

    if (fitData && fitData.fitCurveX && fitData.fitCurveX.length > 1) {
      const fPts = [];
      for (let i = 0; i < fitData.fitCurveX.length; i++) {
        const pt = mapCoords(fitData.fitCurveX[i], fitData.fitCurveY[i]);
        fPts.push(`${i === 0 ? 'M' : 'L'}${pt.px.toFixed(2)} ${pt.py.toFixed(2)}`);
      }
      fitGroup.innerHTML = `<path d="${fPts.join(' ')}" fill="none" stroke="${p.fit}" stroke-width="2.0" stroke-linecap="round"/>`;

      const peakPt = mapCoords(fitData.center, fitData.peakTotal);
      markersGroup.innerHTML += `
        <line x1="${peakPt.px.toFixed(1)}" y1="${PLOT.top}" x2="${peakPt.px.toFixed(1)}" y2="${PLOT.bottom}" stroke="${p.fit}" stroke-width="1" stroke-dasharray="2 3"/>
        <circle cx="${peakPt.px.toFixed(1)}" cy="${peakPt.py.toFixed(1)}" r="4" fill="${p.fit}" stroke="${p.pointStroke}" stroke-width="1.2"/>
      `;
    }
  }

  function renderSkyPlot() {
    if (!skySvg || !obsData) return;
    const p = getPalette();

    const skyGrid = document.getElementById('sky-grid-group');
    const skyBeam = document.getElementById('sky-beam-group');
    const skyTrack = document.getElementById('sky-track-group');
    const skyLabels = document.getElementById('sky-labels-group');
    const skyStats = document.getElementById('sky-stats-bar');

    skyGrid.innerHTML = '';
    skyBeam.innerHTML = '';
    skyTrack.innerHTML = '';
    skyLabels.innerHTML = '';

    const cx = 150;
    const cy = 150;

    if (!obsData.hasCelestialGeometry) {
      skyLabels.innerHTML = `
        <rect x="18" y="18" width="264" height="264" fill="none" stroke="${p.skyGrid}" stroke-dasharray="3 3"/>
        <text x="${cx}" y="${cy - 8}" fill="${p.tick}" font-size="11.5" font-family="Tahoma, Arial, sans-serif" text-anchor="middle">${tr('skyNoGeom1')}</text>
        <text x="${cx}" y="${cy + 12}" fill="${p.skyRingLabel}" font-size="10.5" font-family="Tahoma, Arial, sans-serif" text-anchor="middle">${tr('skyNoGeom2')}</text>
      `;
      if (skyStats) skyStats.innerHTML = tr('skyNoGeomStats');
      return;
    }

    const maxExtent = Math.max(
      2.5,
      obsData.beamFwhmDeg * 1.45,
      Math.abs(obsData.elevOffsetDeg || 0) + obsData.beamFwhmDeg * 0.9
    );
    const radiusPx = 112;
    const pxPerDeg = radiusPx / maxExtent;

    const stepDeg = maxExtent <= 2.5 ? 0.5 : (maxExtent <= 5.5 ? 1.0 : 2.0);
    let gridHtml = `
      <line x1="${cx - radiusPx}" y1="${cy}" x2="${cx + radiusPx}" y2="${cy}" stroke="${p.skyGrid}" stroke-width="1"/>
      <line x1="${cx}" y1="${cy - radiusPx}" x2="${cx}" y2="${cy + radiusPx}" stroke="${p.skyGrid}" stroke-width="1"/>
    `;
    for (let rDeg = stepDeg; rDeg <= maxExtent + 1e-6; rDeg += stepDeg) {
      const rPx = rDeg * pxPerDeg;
      if (rPx > radiusPx + 1) break;
      gridHtml += `<circle cx="${cx}" cy="${cy}" r="${rPx.toFixed(1)}" fill="none" stroke="${p.skyGrid}" stroke-dasharray="2 3"/>`;
      gridHtml += `<text x="${(cx + 3).toFixed(1)}" y="${(cy - rPx - 2).toFixed(1)}" fill="${p.skyRingLabel}" font-size="9" font-family="'Liberation Mono', Consolas, monospace">${rDeg.toFixed(stepDeg < 1 ? 1 : 0)}°</text>`;
    }
    skyGrid.innerHTML = gridHtml;

    const fwhmR = (obsData.beamFwhmDeg / 2.0) * pxPerDeg;
    const db10R = Math.min(radiusPx, fwhmR * 1.822);
    skyBeam.innerHTML = `
      <circle cx="${cx}" cy="${cy}" r="${db10R.toFixed(1)}" fill="none" stroke="${p.beamOuter}" stroke-width="1" stroke-dasharray="2 3"/>
      <circle cx="${cx}" cy="${cy}" r="${fwhmR.toFixed(1)}" fill="${p.beamFill}" stroke="${p.beamMain}" stroke-width="1.5" stroke-dasharray="5 3"/>
      <line x1="${cx - 5}" y1="${cy}" x2="${cx + 5}" y2="${cy}" stroke="${p.beamMain}" stroke-width="1.2"/>
      <line x1="${cx}" y1="${cy - 5}" x2="${cx}" y2="${cy + 5}" stroke="${p.beamMain}" stroke-width="1.2"/>
    `;

    const xs = obsData.skyOffsetXDeg;
    const ys = obsData.skyOffsetYDeg;
    const pts = [];
    let minSep = Infinity;
    let minPx = { x: cx, y: cy };

    for (let i = 0; i < xs.length; i++) {
      const rad = Math.hypot(xs[i], ys[i]);
      if (rad <= maxExtent * 1.02) {
        const sx = cx + xs[i] * pxPerDeg;
        const sy = cy - ys[i] * pxPerDeg;
        pts.push(`${pts.length === 0 ? 'M' : 'L'}${sx.toFixed(2)} ${sy.toFixed(2)}`);
        if (rad < minSep) {
          minSep = rad;
          minPx = { x: sx, y: sy };
        }
      }
    }

    if (pts.length > 1) {
      skyTrack.innerHTML = `
        <path d="${pts.join(' ')}" fill="none" stroke="${p.track}" stroke-width="1.8" marker-end="url(#track-arrow)"/>
        <circle cx="${minPx.x.toFixed(1)}" cy="${minPx.y.toFixed(1)}" r="3.5" fill="${p.track}" stroke="${p.pointStroke}" stroke-width="1.2"/>
      `;
    }

    skyLabels.innerHTML = `
      <text x="${cx}" y="18" fill="${p.tick}" font-size="10.5" font-family="'Liberation Mono', Consolas, monospace" text-anchor="middle">+ΔAlt</text>
      <text x="${cx}" y="290" fill="${p.tick}" font-size="10.5" font-family="'Liberation Mono', Consolas, monospace" text-anchor="middle">−ΔAlt</text>
      <text x="12" y="${cy + 4}" fill="${p.tick}" font-size="10.5" font-family="'Liberation Mono', Consolas, monospace" text-anchor="start">E</text>
      <text x="288" y="${cy + 4}" fill="${p.tick}" font-size="10.5" font-family="'Liberation Mono', Consolas, monospace" text-anchor="end">${tr('westShort')}</text>
    `;
    if (skyStats) {
      skyStats.innerHTML = `<span>FWHM: ${obsData.beamFwhmDeg.toFixed(1)}°</span><span>${tr('minSepLabel')} ${obsData.minSeparationDeg.toFixed(2)}°</span>`;
    }
  }

  function setupEventListeners() {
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
      if (!obsData) return;
      const rect = mainSvg.getBoundingClientRect();
      const px = (e.clientX - rect.left) * (PLOT.width / rect.width);
      if (px < PLOT.left || px > PLOT.right) return;

      isMouseDown = true;
      roiStartX = px;
      dragOverlay.style.display = 'block';
      dragOverlay.style.left = `${(px / PLOT.width) * 100}%`;
      dragOverlay.style.width = '0%';
    });

    window.addEventListener('mousemove', (e) => {
      if (!obsData || !mainSvg) return;
      const rect = mainSvg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const px = (e.clientX - rect.left) * (PLOT.width / rect.width);
      const py = (e.clientY - rect.top) * (PLOT.height / rect.height);

      if (isMouseDown) {
        const clamped = Math.max(PLOT.left, Math.min(PLOT.right, px));
        const leftPx = Math.min(roiStartX, clamped);
        const widthPx = Math.abs(clamped - roiStartX);
        dragOverlay.style.left = `${(leftPx / PLOT.width) * 100}%`;
        dragOverlay.style.width = `${(widthPx / PLOT.width) * 100}%`;
      }

      if (px >= PLOT.left && px <= PLOT.right && py >= PLOT.top && py <= PLOT.bottom) {
        chGroup.style.display = 'block';
        const unmapped = unmapCoords(px, py);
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

        let bx = exactPt.px + 12;
        let by = exactPt.py - 60;
        if (bx + 212 > PLOT.right) bx = exactPt.px - 224;
        if (by < PLOT.top + 2) by = exactPt.py + 12;

        chBox.setAttribute('x', bx);
        chBox.setAttribute('y', by);

        chTxt1.setAttribute('x', bx + 8);
        chTxt1.setAttribute('y', by + 16);
        chTxt1.textContent = `${getAxisShortName()}: ${formatTickX(xArr[closestIdx])}${getAxisUnitSuffix()}`;

        chTxt2.setAttribute('x', bx + 8);
        chTxt2.setAttribute('y', by + 32);
        chTxt2.textContent = obsData.hasCelestialGeometry
          ? `TA: ${obsData.antennaTempK[closestIdx].toFixed(2)} K`
          : `${tr('signalPrefix')} ${obsData.antennaTempK[closestIdx].toFixed(3)}`;

        chTxt3.setAttribute('x', bx + 8);
        chTxt3.setAttribute('y', by + 47);
        if (obsData.hasCelestialGeometry) {
          const lmst = ((obsData.lstHours[closestIdx] % 24) + 24) % 24;
          chTxt3.textContent = `LMST ${lmst.toFixed(3)}h | HA ${obsData.hourAnglesDeg[closestIdx].toFixed(2)}° | θ ${obsData.totalSeparationDeg[closestIdx].toFixed(2)}°`;
        } else {
          chTxt3.textContent = tr('noHeaderTooltip');
        }
      } else if (!isMouseDown) {
        chGroup.style.display = 'none';
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (!isMouseDown) return;
      isMouseDown = false;
      dragOverlay.style.display = 'none';

      const rect = mainSvg.getBoundingClientRect();
      const px = Math.max(PLOT.left, Math.min(PLOT.right, (e.clientX - rect.left) * (PLOT.width / rect.width)));

      if (Math.abs(px - roiStartX) > 10) {
        const u1 = unmapCoords(Math.min(roiStartX, px), PLOT.top);
        const u2 = unmapCoords(Math.max(roiStartX, px), PLOT.top);
        currentROI = [u1.x, u2.x];
        renderMainPlot();
        if (onRoiSelectedCallback) onRoiSelectedCallback(u1.x, u2.x);
      }
    });

    mainSvg.addEventListener('mouseleave', () => {
      if (!isMouseDown) chGroup.style.display = 'none';
    });
  }

  return {
    init,
    refreshTheme,
    setLang,
    setData,
    setAxis,
    setFit,
    setBaseline,
    setROI,
    resetZoom
  };
})();
