/**
 * DriftScan — Motor astronómico y de reducción en navegador / Browser astronomy and reduction engine.
 * - Fecha juliana (JD), GMST (IAU 1982), LMST y ángulo horario (HA) / Julian Date, GMST, LMST & HA
 * - Transformación Ecuatorial → Alt/Az y separación angular / Equatorial → Alt/Az & great-circle separation
 * - Proyección tangencial (E-O, S-N) del cruce sobre el plano del haz / Beam-plane tangent projection
 * - Respuestas de haz: Gaussiano y disco de Airy [2 J1(u)/u]^2 / Gaussian & Airy beam patterns
 * - Ajuste polinomial de línea base (normalizado, órdenes 0, 1, 2) / Normalized polynomial baseline fit
 * - Ajuste gaussiano no lineal por Levenberg-Marquardt / Nonlinear Levenberg-Marquardt Gaussian fit
 */

const DriftEngine = (() => {
  const DEG2RAD = Math.PI / 180.0;
  const RAD2DEG = 180.0 / Math.PI;
  const SIDEREAL_DAY_SEC = 86164.0905;
  const SIDEREAL_RATE_DEG_PER_SEC = 360.0 / SIDEREAL_DAY_SEC; // ~0.0041780746 °/s
  const SIDEREAL_RATE_DEG_PER_MIN = SIDEREAL_RATE_DEG_PER_SEC * 60.0; // ~0.2506845 °/min
  const SIDEREAL_RATE_DEG_PER_HOUR = SIDEREAL_RATE_DEG_PER_SEC * 3600.0; // ~15.0410686 °/h
  const FWHM_FACTOR = 2.0 * Math.sqrt(2.0 * Math.log(2.0)); // ~2.354820045

  function unixToJD(unixMs) {
    return 2440587.5 + (unixMs / 86400000.0);
  }

  function jdToGMST(jd) {
    const d = jd - 2451545.0;
    const T = d / 36525.0;
    let gmstDeg = 280.46061837 + 360.98564736629 * d + 0.000387933 * T * T - (T * T * T) / 38710000.0;
    gmstDeg = ((gmstDeg % 360.0) + 360.0) % 360.0;
    return gmstDeg;
  }

  function getLMST(jd, lonDeg) {
    const gmst = jdToGMST(jd);
    return (((gmst + lonDeg) % 360.0) + 360.0) % 360.0;
  }

  function getHourAngle(lmstDeg, raDeg) {
    let ha = (lmstDeg - raDeg) % 360.0;
    if (ha > 180.0) ha -= 360.0;
    if (ha < -180.0) ha += 360.0;
    return ha;
  }

  function altAzToUnitVec(altDeg, azDeg) {
    const alt = altDeg * DEG2RAD;
    const az = azDeg * DEG2RAD;
    const cosAlt = Math.cos(alt);
    // Sistema local ENU: x = Este, y = Norte, z = Cenit
    return [
      cosAlt * Math.sin(az),
      cosAlt * Math.cos(az),
      Math.sin(alt)
    ];
  }

  function angularSeparation(az1Deg, alt1Deg, az2Deg, alt2Deg) {
    const v1 = altAzToUnitVec(alt1Deg, az1Deg);
    const v2 = altAzToUnitVec(alt2Deg, az2Deg);
    const dot = Math.max(-1.0, Math.min(1.0, v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]));
    return Math.acos(dot) * RAD2DEG;
  }

  function equatorialToAltAz(haDeg, decDeg, latDeg) {
    const ha = haDeg * DEG2RAD;
    const dec = decDeg * DEG2RAD;
    const lat = latDeg * DEG2RAD;

    const sinAlt = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha);
    const altRad = Math.asin(Math.max(-1.0, Math.min(1.0, sinAlt)));
    const altDeg = altRad * RAD2DEG;

    const cosAlt = Math.cos(altRad);
    let azDeg = 0.0;
    if (Math.abs(cosAlt) > 1e-10 && Math.abs(Math.cos(lat)) > 1e-10) {
      const cosAz = (Math.sin(dec) - Math.sin(lat) * Math.sin(altRad)) / (Math.cos(lat) * cosAlt);
      const sinAz = -Math.cos(dec) * Math.sin(ha) / cosAlt;
      azDeg = Math.atan2(sinAz, cosAz) * RAD2DEG;
      if (azDeg < 0) azDeg += 360.0;
    }

    return { alt: altDeg, az: azDeg };
  }

  function getMeridianTransitAltAz(decDeg, latDeg) {
    const diff = latDeg - decDeg;
    const alt = 90.0 - Math.abs(diff);
    // Si dec > lat la culminación ocurre al Norte (Az = 0°); si dec < lat al Sur (Az = 180°)
    const az = (diff <= 0) ? 0.0 : 180.0;
    return { alt, az };
  }

  /**
   * Proyección tangencial en grados de la dirección de la fuente respecto al boresight.
   * Devuelve:
   * - xDeg: desplazamiento Este -> Oeste en el cielo (positivo al Oeste / después del meridiano)
   * - yDeg: desplazamiento en elevación respecto al eje del haz (positivo arriba del boresight)
   */
  function projectRelativeToBoresight(targetAltAz, boresightAltAz, haDeg) {
    const s = altAzToUnitVec(targetAltAz.alt, targetAltAz.az);
    const b = altAzToUnitVec(boresightAltAz.alt, boresightAltAz.az);

    const altB = boresightAltAz.alt * DEG2RAD;
    const azB = boresightAltAz.az * DEG2RAD;

    // Vector unitario tangente "arriba" (creciente en Altitud) en el boresight
    const uUp = [
      -Math.sin(altB) * Math.sin(azB),
      -Math.sin(altB) * Math.cos(azB),
      Math.cos(altB)
    ];

    // Vector unitario tangente "Oeste" en el plano del cielo (dirección de avance del tránsito)
    // En ENU, Oeste = (-1, 0, 0). Para un boresight en meridiano (Az=0 o 180), Oeste es perpendicular a b y uUp.
    const uWestRaw = [-1, 0, 0];
    // Ortogonalizar contra b por si algún día se usa Az arbitrario
    const dotWB = uWestRaw[0] * b[0] + uWestRaw[1] * b[1] + uWestRaw[2] * b[2];
    const wx = uWestRaw[0] - dotWB * b[0];
    const wy = uWestRaw[1] - dotWB * b[1];
    const wz = uWestRaw[2] - dotWB * b[2];
    const wNorm = Math.hypot(wx, wy, wz) || 1.0;
    const uWest = [wx / wNorm, wy / wNorm, wz / wNorm];

    const dotSB = Math.max(-1.0, Math.min(1.0, s[0] * b[0] + s[1] * b[1] + s[2] * b[2]));
    const sepRad = Math.acos(dotSB);

    const projWest = s[0] * uWest[0] + s[1] * uWest[1] + s[2] * uWest[2];
    const projUp = s[0] * uUp[0] + s[1] * uUp[1] + s[2] * uUp[2];
    const perpNorm = Math.hypot(projWest, projUp);

    if (perpNorm < 1e-12) {
      return { xDeg: 0.0, yDeg: 0.0, sepDeg: 0.0 };
    }

    // Proyección equidistante acimutal (conserva distancia angular radial exacta = sepDeg)
    const scale = (sepRad * RAD2DEG) / perpNorm;
    let xDeg = projWest * scale;
    const yDeg = projUp * scale;

    // Consistencia de signo: negativo antes del tránsito (Este, HA < 0), positivo después (Oeste, HA > 0)
    if (Math.abs(haDeg) > 1e-9 && Math.sign(xDeg) !== Math.sign(haDeg) && Math.abs(xDeg) > 1e-6) {
      xDeg = Math.sign(haDeg) * Math.abs(xDeg);
    }

    return {
      xDeg,
      yDeg,
      sepDeg: sepRad * RAD2DEG
    };
  }

  function findTransitEpoch(baseDate, raDeg, lonDeg) {
    const baseMs = baseDate.getTime();
    const baseJd = unixToJD(baseMs);
    const baseLMST = getLMST(baseJd, lonDeg);

    let diffDeg = (raDeg - baseLMST) % 360.0;
    if (diffDeg < 0) diffDeg += 360.0;

    const siderealSeconds = (diffDeg / 360.0) * SIDEREAL_DAY_SEC;
    return new Date(baseMs + siderealSeconds * 1000.0);
  }

  function besselJ1(x) {
    const ax = Math.abs(x);
    if (ax < 3.75) {
      const y = (x / 3.75) * (x / 3.75);
      return x * (0.5 + y * (-0.56249985 + y * (0.21093573 + y * (-0.03954289 + y * (0.00443319 - y * 0.00031761)))));
    }
    const y = 3.75 / ax;
    const f0 = 0.79788456 + y * (-0.00000077 + y * (-0.00552740 + y * (0.00009512 + y * (0.00137237 - y * 0.00072805))));
    const theta0 = ax - 2.35619449 + y * (0.04687499 + y * (-0.00020096 + y * (-0.00320246 + y * (0.00022252 + y * 0.00052112))));
    return (Math.sign(x) / Math.sqrt(ax)) * f0 * Math.cos(theta0);
  }

  function beamPattern(sepDeg, fwhmDeg, model = 'gaussian') {
    if (model === 'gaussian') {
      const sigma = fwhmDeg / FWHM_FACTOR;
      return Math.exp(-(sepDeg * sepDeg) / (2.0 * sigma * sigma));
    }
    if (model === 'airy') {
      if (sepDeg < 1e-6) return 1.0;
      // Para [2 J1(u)/u]^2, la mitad de potencia ocurre en u ≈ 1.61633995 => u = 2 * 1.61633995 * sep / FWHM
      const u = (3.2326799 * sepDeg) / fwhmDeg;
      const val = (2.0 * besselJ1(u)) / u;
      return val * val;
    }
    return 1.0;
  }

  // PRNG determinístico ligero (Mulberry32) opcional para reproducibilidad; por defecto usa semilla basada en reloj si no se provee
  function createRng(seed) {
    let a = (seed >>> 0) || 1;
    return () => {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function gaussianNoise(rng) {
    const u1 = Math.max(1e-12, rng());
    const u2 = rng();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  }

  /**
   * Sintetiza una observación de drift scan en geometría de meridiano (centrada o con desplazamiento ΔAlt).
   */
  function simulateDriftScan(options) {
    const {
      site,
      target,
      elevOffsetDeg = 0.0,
      beamFwhmDeg = 2.4,
      beamModel = 'gaussian',
      tSysK = 48.0,
      tSrcK = 24.5,
      noiseRmsK = 0.35,
      driftKPerHour = 1.2,
      durationMinutes = 45.0,
      cadenceSec = 2.0,
      baseDate = new Date(),
      seed = null
    } = options;

    const culmination = getMeridianTransitAltAz(target.dec, site.lat);
    const isVisible = culmination.alt > 0.0;
    const pointing = {
      alt: Math.min(90.0, culmination.alt + elevOffsetDeg),
      az: culmination.az
    };

    const transitDate = findTransitEpoch(baseDate, target.ra, site.lon);
    const halfSpanSec = (durationMinutes * 60.0) / 2.0;
    const startMs = transitDate.getTime() - halfSpanSec * 1000.0;
    const totalSteps = Math.max(20, Math.floor((durationMinutes * 60.0) / cadenceSec));

    const rng = seed !== null ? createRng(seed) : Math.random;

    const timestamps = [];
    const elapsedSeconds = [];
    const lstHours = [];
    const hourAnglesDeg = [];
    const angularOffsetsDeg = []; // Along-track con signo (E -> W)
    const totalSeparationDeg = []; // Separación total θ(t) >= 0
    const skyOffsetXDeg = [];
    const skyOffsetYDeg = [];
    const antennaTempK = [];
    const trueBeamPower = [];

    const raDeg = target.ra;
    const decDeg = target.dec;
    const baselineSlopePerSec = driftKPerHour / 3600.0;

    let minSeparationDeg = Infinity;
    let closestApproachIdx = 0;

    // Desenvolver LMST si la observación cruza 0h/24h para evitar saltos en el gráfico
    let prevLmst = null;
    let lmstWrapOffset = 0;

    for (let i = 0; i <= totalSteps; i++) {
      const curMs = startMs + i * cadenceSec * 1000.0;
      const curDate = new Date(curMs);
      const jd = unixToJD(curMs);
      const elapsed = (curMs - startMs) / 1000.0;

      const lmstDeg = getLMST(jd, site.lon);
      let lmstH = lmstDeg / 15.0;
      if (prevLmst !== null) {
        if (lmstH - prevLmst < -12.0) lmstWrapOffset += 24.0;
        else if (lmstH - prevLmst > 12.0) lmstWrapOffset -= 24.0;
      }
      prevLmst = lmstH;

      const haDeg = getHourAngle(lmstDeg, raDeg);
      const targetAltAz = equatorialToAltAz(haDeg, decDeg, site.lat);
      const proj = projectRelativeToBoresight(targetAltAz, pointing, haDeg);

      if (proj.sepDeg < minSeparationDeg) {
        minSeparationDeg = proj.sepDeg;
        closestApproachIdx = i;
      }

      const pNorm = isVisible ? beamPattern(proj.sepDeg, beamFwhmDeg, beamModel) : 0.0;
      const thermalDrift = (elapsed - halfSpanSec) * baselineSlopePerSec;
      const randomNoise = gaussianNoise(rng) * noiseRmsK;
      const ta = tSysK + thermalDrift + tSrcK * pNorm + randomNoise;

      timestamps.push(curDate.toISOString());
      elapsedSeconds.push(elapsed);
      lstHours.push(lmstH + lmstWrapOffset);
      hourAnglesDeg.push(haDeg);
      angularOffsetsDeg.push(proj.xDeg);
      totalSeparationDeg.push(proj.sepDeg);
      skyOffsetXDeg.push(proj.xDeg);
      skyOffsetYDeg.push(proj.yDeg);
      antennaTempK.push(ta);
      trueBeamPower.push(pNorm);
    }

    const skyRateDegPerSec = SIDEREAL_RATE_DEG_PER_SEC * Math.cos(decDeg * DEG2RAD);
    const skyRateDegPerMin = skyRateDegPerSec * 60.0;
    const transitDurationMin = skyRateDegPerMin > 1e-6 ? (beamFwhmDeg / skyRateDegPerMin) : null;

    // Ventana sugerida: ±2.5 FWHM de cruce (pre-tránsito + tránsito + post-tránsito)
    const suggestedWindowMin = transitDurationMin !== null ? Math.max(10.0, transitDurationMin * 5.0) : null;

    return {
      isSynthetic: true,
      hasCelestialGeometry: true,
      isVisible,
      site,
      target,
      culmination,
      pointing,
      elevOffsetDeg,
      transitDate,
      transitElapsedSec: elapsedSeconds[closestApproachIdx],
      minSeparationDeg,
      beamFwhmDeg,
      beamModel,
      tSysK,
      tSrcK,
      noiseRmsK,
      durationMinutes,
      cadenceSec,
      skyRateDegPerSec,
      skyRateDegPerMin,
      transitDurationMin,
      suggestedWindowMin,
      timestamps,
      elapsedSeconds,
      lstHours,
      hourAnglesDeg,
      angularOffsetsDeg,
      totalSeparationDeg,
      skyOffsetXDeg,
      skyOffsetYDeg,
      antennaTempK,
      trueBeamPower
    };
  }

  /**
   * Ajuste polinomial de línea base (órdenes 0, 1 o 2) con normalización de eje X.
   */
  function fitBaseline(xArr, yArr, order = 1, maskRanges = []) {
    const validX = [];
    const validY = [];

    for (let i = 0; i < xArr.length; i++) {
      const x = xArr[i];
      let isMasked = false;
      for (const [a, b] of maskRanges) {
        const lo = Math.min(a, b);
        const hi = Math.max(a, b);
        if (x >= lo && x <= hi) {
          isMasked = true;
          break;
        }
      }
      if (!isMasked) {
        validX.push(x);
        validY.push(yArr[i]);
      }
    }

    if (validX.length < order + 1) {
      const meanY = yArr.reduce((acc, v) => acc + v, 0) / Math.max(1, yArr.length);
      return { baseline: new Array(xArr.length).fill(meanY), coefs: [meanY], maskedPoints: xArr.length - validX.length };
    }

    // Normalizar dominio a [-1, 1] para evitar mal condicionamiento de Vandermonde
    let xMin = Infinity;
    let xMax = -Infinity;
    for (let i = 0; i < validX.length; i++) {
      if (validX[i] < xMin) xMin = validX[i];
      if (validX[i] > xMax) xMax = validX[i];
    }
    const xMid = 0.5 * (xMin + xMax);
    const xHalf = Math.max(1e-9, 0.5 * (xMax - xMin));

    const normX = validX.map(x => (x - xMid) / xHalf);
    const coefs = polyFit(normX, validY, order);
    const baseline = xArr.map(x => evaluatePoly((x - xMid) / xHalf, coefs));

    return {
      baseline,
      coefs,
      maskedPoints: xArr.length - validX.length,
      usedPoints: validX.length
    };
  }

  function polyFit(x, y, order) {
    const n = order + 1;
    const A = Array.from({ length: n }, () => new Float64Array(n));
    const B = new Float64Array(n);

    for (let i = 0; i < x.length; i++) {
      const xi = x[i];
      const yi = y[i];
      let xPow = 1.0;
      for (let j = 0; j < 2 * n - 1; j++) {
        for (let r = 0; r < n; r++) {
          const c = j - r;
          if (c >= 0 && c < n) A[r][c] += xPow;
        }
        if (j < n) B[j] += yi * xPow;
        xPow *= xi;
      }
    }

    for (let i = 0; i < n; i++) {
      let maxEl = Math.abs(A[i][i]);
      let maxRow = i;
      for (let k = i + 1; k < n; k++) {
        if (Math.abs(A[k][i]) > maxEl) {
          maxEl = Math.abs(A[k][i]);
          maxRow = k;
        }
      }
      if (maxRow !== i) {
        const tmpRow = A[maxRow];
        A[maxRow] = A[i];
        A[i] = tmpRow;
        const tmpB = B[maxRow];
        B[maxRow] = B[i];
        B[i] = tmpB;
      }
      if (Math.abs(A[i][i]) < 1e-14) continue;

      for (let k = i + 1; k < n; k++) {
        const factor = A[k][i] / A[i][i];
        for (let j = i; j < n; j++) {
          A[k][j] = (j === i) ? 0 : A[k][j] - factor * A[i][j];
        }
        B[k] -= factor * B[i];
      }
    }

    const coefs = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      if (Math.abs(A[i][i]) < 1e-14) {
        coefs[i] = 0;
        continue;
      }
      let sum = B[i];
      for (let k = i + 1; k < n; k++) {
        sum -= A[i][k] * coefs[k];
      }
      coefs[i] = sum / A[i][i];
    }
    return coefs;
  }

  function evaluatePoly(x, coefs) {
    let sum = 0.0;
    let pow = 1.0;
    for (let i = 0; i < coefs.length; i++) {
      sum += coefs[i] * pow;
      pow *= x;
    }
    return sum;
  }

  /**
   * Ajuste gaussiano no lineal por Levenberg-Marquardt:
   * y(x) - baseline(x) ≈ A * exp( - (x - mu)^2 / (2 * sigma^2) )
   * baselineInput puede ser un número escalar o un arreglo del mismo largo que xArr.
   */
  function fitGaussianTransit(xArr, yArr, minX, maxX, baselineInput = 0.0) {
    const lo = Math.min(minX, maxX);
    const hi = Math.max(minX, maxX);
    const isArrBase = Array.isArray(baselineInput);

    const subX = [];
    const subY = [];
    const subBase = [];

    for (let i = 0; i < xArr.length; i++) {
      if (xArr[i] >= lo && xArr[i] <= hi) {
        const bVal = isArrBase ? baselineInput[i] : baselineInput;
        subX.push(xArr[i]);
        subBase.push(bVal);
        subY.push(yArr[i] - bVal);
      }
    }

    if (subX.length < 5) return null;

    // Estimación inicial robusta a partir del pico y los puntos a mitad de altura
    let maxIdx = 0;
    for (let i = 1; i < subY.length; i++) {
      if (subY[i] > subY[maxIdx]) maxIdx = i;
    }

    let A = Math.max(0.05, subY[maxIdx]);
    let mu = subX[maxIdx];

    // Estimación de sigma desde el ancho empírico a media altura
    const halfA = 0.5 * A;
    let li = maxIdx;
    while (li > 0 && subY[li] > halfA) li--;
    let ri = maxIdx;
    while (ri < subY.length - 1 && subY[ri] > halfA) ri++;
    const estWidth = Math.abs(subX[ri] - subX[li]);
    let sigma = estWidth > 1e-6 ? estWidth / FWHM_FACTOR : Math.max(1e-4, (hi - lo) * 0.12);

    let lambda = 0.01;
    const maxIter = 80;
    let iterations = 0;
    let converged = false;

    function computeResiduals(a, m, s) {
      let sse = 0.0;
      const res = new Float64Array(subX.length);
      const inv2s2 = 1.0 / (2.0 * s * s);
      for (let i = 0; i < subX.length; i++) {
        const diff = subX[i] - m;
        const pred = a * Math.exp(-(diff * diff) * inv2s2);
        const r = subY[i] - pred;
        res[i] = r;
        sse += r * r;
      }
      return { sse, res };
    }

    let current = computeResiduals(A, mu, sigma);

    for (let iter = 0; iter < maxIter; iter++) {
      iterations = iter + 1;
      let J00 = 0, J01 = 0, J02 = 0;
      let J11 = 0, J12 = 0, J22 = 0;
      let g0 = 0, g1 = 0, g2 = 0;

      const s2 = sigma * sigma;
      const s3 = s2 * sigma;

      for (let i = 0; i < subX.length; i++) {
        const diff = subX[i] - mu;
        const e = Math.exp(-(diff * diff) / (2.0 * s2));
        const dA = e;
        const dMu = A * e * (diff / s2);
        const dSig = A * e * ((diff * diff) / s3);
        const r = current.res[i];

        J00 += dA * dA;
        J01 += dA * dMu;
        J02 += dA * dSig;
        J11 += dMu * dMu;
        J12 += dMu * dSig;
        J22 += dSig * dSig;

        g0 += dA * r;
        g1 += dMu * r;
        g2 += dSig * r;
      }

      const a00 = J00 * (1.0 + lambda) + 1e-9;
      const a11 = J11 * (1.0 + lambda) + 1e-9;
      const a22 = J22 * (1.0 + lambda) + 1e-9;

      const det = a00 * (a11 * a22 - J12 * J12)
        - J01 * (J01 * a22 - J12 * J02)
        + J02 * (J01 * J12 - a11 * J02);

      if (!Number.isFinite(det) || Math.abs(det) < 1e-18) {
        lambda *= 10.0;
        if (lambda > 1e10) break;
        continue;
      }

      const inv00 = (a11 * a22 - J12 * J12) / det;
      const inv01 = (J02 * J12 - J01 * a22) / det;
      const inv02 = (J01 * J12 - J02 * a11) / det;
      const inv11 = (a00 * a22 - J02 * J02) / det;
      const inv12 = (J01 * J02 - a00 * J12) / det;
      const inv22 = (a00 * a11 - J01 * J01) / det;

      const deltaA = inv00 * g0 + inv01 * g1 + inv02 * g2;
      const deltaMu = inv01 * g0 + inv11 * g1 + inv12 * g2;
      const deltaSig = inv02 * g0 + inv12 * g1 + inv22 * g2;

      const newA = Math.max(1e-4, A + deltaA);
      const newMu = mu + deltaMu;
      const newSig = Math.max(1e-5, sigma + deltaSig);

      const candidate = computeResiduals(newA, newMu, newSig);

      if (candidate.sse < current.sse) {
        const relImprovement = (current.sse - candidate.sse) / Math.max(1e-12, current.sse);
        A = newA;
        mu = newMu;
        sigma = newSig;
        current = candidate;
        lambda = Math.max(1e-7, lambda / 3.0);
        if (relImprovement < 1e-8) {
          converged = true;
          break;
        }
      } else {
        lambda *= 5.0;
        if (lambda > 1e10) {
          converged = true;
          break;
        }
      }
    }

    let meanY = 0.0;
    for (let i = 0; i < subY.length; i++) meanY += subY[i];
    meanY /= subY.length;

    let ssTot = 0.0;
    for (let i = 0; i < subY.length; i++) {
      const d = subY[i] - meanY;
      ssTot += d * d;
    }

    const rSquared = ssTot > 0 ? Math.max(0.0, 1.0 - (current.sse / ssTot)) : 1.0;
    const rmsResidual = Math.sqrt(current.sse / Math.max(1, subY.length - 3));
    const fwhm = FWHM_FACTOR * sigma;

    // Evaluar curva ajustada sumando la línea base interpolada
    const fitCurveX = [];
    const fitCurveY = [];
    for (let i = 0; i < subX.length; i++) {
      const x = subX[i];
      const gauss = A * Math.exp(-((x - mu) * (x - mu)) / (2.0 * sigma * sigma));
      fitCurveX.push(x);
      fitCurveY.push(subBase[i] + gauss);
    }

    // Valor de baseline en el centro mu (interpolación por vecino más cercano)
    let centerBase = isArrBase ? subBase[0] : baselineInput;
    let bestD = Infinity;
    for (let i = 0; i < subX.length; i++) {
      const d = Math.abs(subX[i] - mu);
      if (d < bestD) {
        bestD = d;
        centerBase = subBase[i];
      }
    }

    return {
      amplitude: A,
      center: mu,
      sigma,
      fwhm,
      baselineAtCenter: centerBase,
      peakTotal: centerBase + A,
      rSquared,
      rmsResidual,
      iterations,
      converged,
      fitCurveX,
      fitCurveY
    };
  }

  /**
   * Genera un CSV limpio con la serie temporal observada, ejes calculados y ajustes opcionales.
   */
  function exportToCSV(obs, baselineArr = null, lang = 'es') {
    const headers = obs.hasCelestialGeometry
      ? ['timestamp_utc', 'elapsed_s', 'lmst_h', 'ha_deg', 'offset_along_deg', 'sep_total_deg', 'ta_k']
      : ['x_file', 'ta_k'];

    if (baselineArr) headers.push('baseline_k', 'ta_minus_baseline_k');

    const unknownSite = lang === 'en' ? 'UNKNOWN' : 'DESCONOCIDO';
    const lines = [
      `# DriftScan export — target: ${obs.target.name}; site: ${obs.site ? obs.site.name : unknownSite}`,
      headers.join(',')
    ];

    for (let i = 0; i < obs.antennaTempK.length; i++) {
      const row = obs.hasCelestialGeometry
        ? [
            obs.timestamps[i],
            obs.elapsedSeconds[i].toFixed(3),
            obs.lstHours[i].toFixed(6),
            obs.hourAnglesDeg[i].toFixed(5),
            obs.angularOffsetsDeg[i].toFixed(5),
            obs.totalSeparationDeg[i].toFixed(5),
            obs.antennaTempK[i].toFixed(4)
          ]
        : [
            obs.elapsedSeconds[i].toFixed(5),
            obs.antennaTempK[i].toFixed(4)
          ];

      if (baselineArr) {
        row.push(baselineArr[i].toFixed(4));
        row.push((obs.antennaTempK[i] - baselineArr[i]).toFixed(4));
      }
      lines.push(row.join(','));
    }

    return lines.join('\n') + '\n';
  }

  return {
    DEG2RAD,
    RAD2DEG,
    SIDEREAL_DAY_SEC,
    SIDEREAL_RATE_DEG_PER_SEC,
    SIDEREAL_RATE_DEG_PER_MIN,
    SIDEREAL_RATE_DEG_PER_HOUR,
    FWHM_FACTOR,
    unixToJD,
    jdToGMST,
    getLMST,
    getHourAngle,
    angularSeparation,
    equatorialToAltAz,
    getMeridianTransitAltAz,
    findTransitEpoch,
    beamPattern,
    simulateDriftScan,
    fitBaseline,
    fitGaussianTransit,
    exportToCSV
  };
})();
