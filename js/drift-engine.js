/**
 * DriftScan - Drift Engine
 * Mathematical and astronomical calculation core:
 * - Julian Date, GMST, LMST, and Hour Angle conversions
 * - True spherical coordinates & Alt/Az transformations
 * - Antenna beam patterns (Gaussian and Airy disk)
 * - Drift time-series synthesis and coordinate axis transformations
 * - Baseline subtraction (orders 0, 1, 2)
 * - Nonlinear Levenberg-Marquardt Gaussian beam crossing fitting
 */

const DriftEngine = (() => {
  const DEG2RAD = Math.PI / 180.0;
  const RAD2DEG = 180.0 / Math.PI;
  const SEC_PER_DAY = 86400.0;
  const C_LIGHT_KM_S = 299792.458;

  /**
   * Convert JavaScript Date / Unix timestamp in ms to Julian Date (JD).
   */
  function unixToJD(unixMs) {
    return 2440587.5 + (unixMs / 86400000.0);
  }

  /**
   * Convert Julian Date to Greenwich Mean Sidereal Time (GMST) in degrees.
   * Standard IAU 1982 formulation.
   */
  function jdToGMST(jd) {
    const d = jd - 2451545.0;
    const T = d / 36525.0;
    let gmstDeg = 280.46061837 + 360.98564736629 * d + 0.000387933 * T * T - (T * T * T) / 38710000.0;
    gmstDeg = gmstDeg % 360.0;
    if (gmstDeg < 0) gmstDeg += 360.0;
    return gmstDeg;
  }

  /**
   * Calculate Local Mean Sidereal Time (LMST) in degrees.
   * lonDeg: East longitude in degrees (positive East, negative West).
   */
  function getLMST(jd, lonDeg) {
    const gmst = jdToGMST(jd);
    let lmst = (gmst + lonDeg) % 360.0;
    if (lmst < 0) lmst += 360.0;
    return lmst;
  }

  /**
   * Calculate Hour Angle (HA) in degrees wrapped to [-180, +180].
   * HA = LMST - RA.
   */
  function getHourAngle(lmstDeg, raDeg) {
    let ha = (lmstDeg - raDeg) % 360.0;
    if (ha > 180.0) ha -= 360.0;
    if (ha < -180.0) ha += 360.0;
    return ha;
  }

  /**
   * Great-circle angular separation in degrees between two points on a sphere.
   */
  function angularSeparation(ra1Deg, dec1Deg, ra2Deg, dec2Deg) {
    const a1 = ra1Deg * DEG2RAD;
    const d1 = dec1Deg * DEG2RAD;
    const a2 = ra2Deg * DEG2RAD;
    const d2 = dec2Deg * DEG2RAD;

    const cosSep = Math.sin(d1) * Math.sin(d2) + Math.cos(d1) * Math.cos(d2) * Math.cos(a1 - a2);
    const clamped = Math.max(-1.0, Math.min(1.0, cosSep));
    return Math.acos(clamped) * RAD2DEG;
  }

  /**
   * Convert Equatorial coordinates (HA, Dec) to Horizontal (Alt, Az).
   */
  function equatorialToAltAz(haDeg, decDeg, latDeg) {
    const ha = haDeg * DEG2RAD;
    const dec = decDeg * DEG2RAD;
    const lat = latDeg * DEG2RAD;

    const sinAlt = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha);
    const altRad = Math.asin(Math.max(-1.0, Math.min(1.0, sinAlt)));
    const altDeg = altRad * RAD2DEG;

    const cosAz = (Math.sin(dec) - Math.sin(lat) * Math.sin(altRad)) / (Math.cos(lat) * Math.cos(altRad));
    const sinAz = -Math.cos(dec) * Math.sin(ha) / Math.cos(altRad);
    let azDeg = Math.atan2(sinAz, cosAz) * RAD2DEG;
    if (azDeg < 0) azDeg += 360.0;

    return { alt: altDeg, az: azDeg };
  }

  /**
   * Calculate Meridian transit altitude and optimal pointing azimuth.
   * Culmination: Alt = 90 - |lat - dec|.
   */
  function getMeridianTransitAltAz(decDeg, latDeg) {
    const diff = latDeg - decDeg;
    const alt = 90.0 - Math.abs(diff);
    // If dec > lat, transit is towards the North (Az = 0) in the northern hemisphere
    // or towards North in southern hemisphere if dec > lat
    const az = (diff <= 0) ? 0.0 : 180.0;
    return { alt, az };
  }

  /**
   * Find closest approach transit time (UTC) for a given target RA from a base date.
   */
  function findTransitEpoch(baseDate, raDeg, lonDeg) {
    // 1. Compute current LMST at baseDate
    const baseMs = baseDate.getTime();
    const baseJd = unixToJD(baseMs);
    const baseLMST = getLMST(baseJd, lonDeg);

    // 2. Angular difference to RA
    let diffDeg = (raDeg - baseLMST) % 360.0;
    if (diffDeg < 0) diffDeg += 360.0;

    // 3. Sidereal rotation rate = 360 deg per sidereal day (approx 86164.09 seconds)
    const siderealSeconds = (diffDeg / 360.0) * 86164.0905;
    const transitMs = baseMs + siderealSeconds * 1000.0;
    return new Date(transitMs);
  }

  /**
   * Normalized Antenna Power Patterns.
   */
  function beamPattern(sepDeg, fwhmDeg, model = 'gaussian') {
    if (model === 'gaussian') {
      const sigma = fwhmDeg / (2.0 * Math.sqrt(2.0 * Math.log(2.0)));
      return Math.exp(-(sepDeg * sepDeg) / (2.0 * sigma * sigma));
    } else if (model === 'airy') {
      // Bessel J1(u)/u model for circular aperture
      // 1st null occurs at theta = 1.22 * lambda / D, FWHM is approx 1.028 * lambda / D
      if (sepDeg < 1e-6) return 1.0;
      const u = (Math.PI * 1.028 * sepDeg) / fwhmDeg;
      // Approximation for J1(u)/u
      const j1 = besselJ1(u);
      const val = 2.0 * j1 / u;
      return val * val;
    }
    return 1.0;
  }

  // Polynomial approximation of Bessel function of the first kind J1(x)
  function besselJ1(x) {
    const ax = Math.abs(x);
    if (ax < 3.75) {
      const y = (x / 3.75) * (x / 3.75);
      return x * (0.5 + y * (-0.56249985 + y * (0.21093573 + y * (-0.03954289 + y * (0.00443319 - y * 0.00031761)))));
    } else {
      const y = 3.75 / ax;
      const f0 = 0.79788456 + y * (-0.00000077 + y * (-0.00552740 + y * (0.00009512 + y * (0.00137237 - y * 0.00072805))));
      const theta0 = ax - 2.35619449 + y * (0.04687499 + y * (-0.00020096 + y * (-0.00320246 + y * (0.00022252 + y * 0.00052112))));
      return (Math.sign(x) / Math.sqrt(ax)) * f0 * Math.cos(theta0);
    }
  }

  /**
   * Synthesize a complete radio drift-scan transit observation.
   */
  function simulateDriftScan(options) {
    const {
      site,            // { name, lat, lon }
      target,          // { name, ra, dec, fluxJy }
      pointing,        // { alt, az } or null for automatic meridian transit
      beamFwhmDeg = 2.5,
      beamModel = 'gaussian',
      tSysK = 45.0,
      tSrcK = 18.0,
      noiseRmsK = 0.35,
      driftKPerHour = 1.2,
      durationMinutes = 60.0,
      cadenceSec = 2.0,
      baseDate = new Date()
    } = options;

    const optPointing = pointing || getMeridianTransitAltAz(target.dec, site.lat);
    const transitDate = findTransitEpoch(baseDate, target.ra, site.lon);

    const halfSpanSec = (durationMinutes * 60.0) / 2.0;
    const startMs = transitDate.getTime() - halfSpanSec * 1000.0;
    const totalSteps = Math.floor((durationMinutes * 60.0) / cadenceSec);

    const timestamps = [];
    const elapsedSeconds = [];
    const lstHours = [];
    const hourAnglesDeg = [];
    const angularOffsetsDeg = [];
    const antennaTempK = [];
    const trueBeamPower = [];

    // Target RA in degrees, Dec in degrees
    const raDeg = target.ra;
    const decDeg = target.dec;

    // Drift rate for baseline thermal curvature
    const baselineSlopePerSec = (driftKPerHour) / 3600.0;

    for (let i = 0; i <= totalSteps; i++) {
      const curMs = startMs + i * cadenceSec * 1000.0;
      const curDate = new Date(curMs);
      const jd = unixToJD(curMs);
      const elapsed = (curMs - startMs) / 1000.0;

      const lmstDeg = getLMST(jd, site.lon);
      const lmstH = lmstDeg / 15.0;
      const haDeg = getHourAngle(lmstDeg, raDeg);

      // Compute horizontal coordinates of target at this instant
      const targetAltAz = equatorialToAltAz(haDeg, decDeg, site.lat);

      // Angular separation between antenna pointing and target
      const sepDeg = angularSeparation(
        targetAltAz.az, targetAltAz.alt,
        optPointing.az, optPointing.alt
      );

      // Signed offset: positive when source is west of beam (past transit), negative before
      const signedOffset = (haDeg >= 0 ? 1 : -1) * sepDeg;

      // Beam power
      const pNorm = beamPattern(sepDeg, beamFwhmDeg, beamModel);

      // Receiver thermal baseline drift + noise
      const thermalDrift = (elapsed - halfSpanSec) * baselineSlopePerSec;
      const randomNoise = (Math.random() - 0.5 + Math.random() - 0.5) * Math.sqrt(3) * noiseRmsK;

      const ta = tSysK + thermalDrift + tSrcK * pNorm + randomNoise;

      timestamps.push(curDate.toISOString());
      elapsedSeconds.push(elapsed);
      lstHours.push(lmstH);
      hourAnglesDeg.push(haDeg);
      angularOffsetsDeg.push(signedOffset);
      antennaTempK.push(ta);
      trueBeamPower.push(pNorm);
    }

    // Transit duration in minutes at this declination:
    // Sky drift speed = 15 deg * cos(dec) / hour = 0.25 * cos(dec) deg / min
    const skyRateDegPerMin = 0.25 * Math.cos(decDeg * DEG2RAD);
    const transitDurationMin = skyRateDegPerMin > 0 ? (beamFwhmDeg / skyRateDegPerMin) : 0;

    return {
      site,
      target,
      pointing: optPointing,
      transitDate,
      beamFwhmDeg,
      beamModel,
      tSysK,
      tSrcK,
      noiseRmsK,
      durationMinutes,
      cadenceSec,
      transitDurationMin,
      timestamps,
      elapsedSeconds,
      lstHours,
      hourAnglesDeg,
      angularOffsetsDeg,
      antennaTempK,
      trueBeamPower
    };
  }

  /**
   * Polynomial baseline fit (orders 0, 1, or 2) with region masking.
   */
  function fitBaseline(xArr, yArr, order = 1, maskRanges = []) {
    const validX = [];
    const validY = [];

    for (let i = 0; i < xArr.length; i++) {
      const x = xArr[i];
      let isMasked = false;
      for (const [minX, maxX] of maskRanges) {
        if (x >= minX && x <= maxX) {
          isMasked = true;
          break;
        }
      }
      if (!isMasked) {
        validX.push(x);
        validY.push(yArr[i]);
      }
    }

    if (validX.length < (order + 1)) {
      return { baseline: new Array(xArr.length).fill(yArr[0]), coefs: [yArr[0]] };
    }

    const coefs = polyFit(validX, validY, order);
    const baseline = xArr.map(x => evaluatePoly(x, coefs));
    return { baseline, coefs };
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
          if (c >= 0 && c < n) {
            A[r][c] += xPow;
          }
        }
        if (j < n) {
          B[j] += yi * xPow;
        }
        xPow *= xi;
      }
    }

    // Solve Gaussian elimination
    for (let i = 0; i < n; i++) {
      let maxEl = Math.abs(A[i][i]);
      let maxRow = i;
      for (let k = i + 1; k < n; k++) {
        if (Math.abs(A[k][i]) > maxEl) {
          maxEl = Math.abs(A[k][i]);
          maxRow = k;
        }
      }
      for (let k = i; k < n; k++) {
        const tmp = A[maxRow][k];
        A[maxRow][k] = A[i][k];
        A[i][k] = tmp;
      }
      const tmpB = B[maxRow];
      B[maxRow] = B[i];
      B[i] = tmpB;

      if (Math.abs(A[i][i]) < 1e-14) continue;

      for (let k = i + 1; k < n; k++) {
        const c = -A[k][i] / A[i][i];
        for (let j = i; j < n; j++) {
          if (i === j) A[k][j] = 0;
          else A[k][j] += c * A[i][j];
        }
        B[k] += c * B[i];
      }
    }

    const coefs = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      if (Math.abs(A[i][i]) < 1e-14) {
        coefs[i] = 0;
        continue;
      }
      coefs[i] = B[i] / A[i][i];
      for (let k = i - 1; k >= 0; k--) {
        B[k] -= A[k][i] * coefs[i];
      }
    }
    return coefs;
  }

  function evaluatePoly(x, coefs) {
    let sum = 0;
    let pow = 1.0;
    for (let i = 0; i < coefs.length; i++) {
      sum += coefs[i] * pow;
      pow *= x;
    }
    return sum;
  }

  /**
   * Levenberg-Marquardt nonlinear Gaussian transit profile fitting:
   * y(x) = baseline(x) + A * exp(- (x - mu)^2 / (2 * sigma^2))
   */
  function fitGaussianTransit(xArr, yArr, minX, maxX, baselineVal = 0.0) {
    // Filter points within [minX, maxX]
    const subX = [];
    const subY = [];
    for (let i = 0; i < xArr.length; i++) {
      if (xArr[i] >= minX && xArr[i] <= maxX) {
        subX.push(xArr[i]);
        subY.push(yArr[i] - baselineVal);
      }
    }

    if (subX.length < 5) return null;

    // Initial guesses
    let maxIdx = 0;
    for (let i = 1; i < subY.length; i++) {
      if (subY[i] > subY[maxIdx]) maxIdx = i;
    }

    let A = Math.max(0.1, subY[maxIdx]);
    let mu = subX[maxIdx];
    let sigma = Math.max(1e-4, (maxX - minX) * 0.15);

    let lambda = 0.01;
    const maxIter = 50;

    function computeResiduals(a, m, s) {
      let sse = 0;
      const res = new Float64Array(subX.length);
      for (let i = 0; i < subX.length; i++) {
        const diff = subX[i] - m;
        const pred = a * Math.exp(-(diff * diff) / (2 * s * s));
        const r = subY[i] - pred;
        res[i] = r;
        sse += r * r;
      }
      return { sse, res };
    }

    let current = computeResiduals(A, mu, sigma);

    for (let iter = 0; iter < maxIter; iter++) {
      // Build Jacobian (N x 3)
      let J00 = 0, J01 = 0, J02 = 0;
      let J11 = 0, J12 = 0, J22 = 0;
      let g0 = 0, g1 = 0, g2 = 0;

      for (let i = 0; i < subX.length; i++) {
        const diff = subX[i] - mu;
        const e = Math.exp(-(diff * diff) / (2 * sigma * sigma));
        const dA = e;
        const dMu = A * e * (diff / (sigma * sigma));
        const dSig = A * e * ((diff * diff) / (sigma * sigma * sigma));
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

      // Add damping lambda
      const a00 = J00 * (1 + lambda) + 1e-6;
      const a11 = J11 * (1 + lambda) + 1e-6;
      const a22 = J22 * (1 + lambda) + 1e-6;

      // Solve 3x3 linear system
      const det = a00 * (a11 * a22 - J12 * J12) -
                  J01 * (J01 * a22 - J12 * J02) +
                  J02 * (J01 * J12 - a11 * J02);

      if (Math.abs(det) < 1e-12) {
        lambda *= 5;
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

      const newA = A + deltaA;
      const newMu = mu + deltaMu;
      const newSig = Math.max(1e-4, sigma + deltaSig);

      const candidate = computeResiduals(newA, newMu, newSig);

      if (candidate.sse < current.sse) {
        lambda /= 3;
        A = newA;
        mu = newMu;
        sigma = newSig;
        current = candidate;
        if (Math.abs(current.sse - candidate.sse) < 1e-5) break;
      } else {
        lambda *= 4;
      }
    }

    // Goodness of fit R^2
    let meanY = 0;
    for (let i = 0; i < subY.length; i++) meanY += subY[i];
    meanY /= subY.length;

    let ssTot = 0;
    for (let i = 0; i < subY.length; i++) {
      const d = subY[i] - meanY;
      ssTot += d * d;
    }
    const rSquared = ssTot > 0 ? Math.max(0, 1 - (current.sse / ssTot)) : 1.0;
    const fwhm = 2.0 * Math.sqrt(2.0 * Math.log(2.0)) * sigma;

    // Generate fitted curve over the domain
    const fitCurveX = [];
    const fitCurveY = [];
    const step = (maxX - minX) / 100;
    for (let x = minX; x <= maxX; x += step) {
      fitCurveX.push(x);
      fitCurveY.push(baselineVal + A * Math.exp(-((x - mu) * (x - mu)) / (2 * sigma * sigma)));
    }

    return {
      amplitude: A,
      center: mu,
      sigma: sigma,
      fwhm: fwhm,
      baseline: baselineVal,
      rSquared: rSquared,
      fitCurveX,
      fitCurveY
    };
  }

  return {
    DEG2RAD,
    RAD2DEG,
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
    fitGaussianTransit
  };
})();
