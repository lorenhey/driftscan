# DriftScan

[![Deploy DriftScan to GitHub Pages](https://github.com/lorenhey/driftscan/actions/workflows/deploy.yml/badge.svg)](https://github.com/lorenhey/driftscan/actions/workflows/deploy.yml)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-06b6d4?style=flat&logo=google-chrome&logoColor=white)](https://lorenhey.github.io/driftscan/)
[![Python](https://img.shields.io/badge/Python-3.10%20%7C%203.11%20%7C%203.12-3776ab?logo=python&logoColor=white)](https://www.python.org/)
[![Version](https://img.shields.io/badge/Version-v2.0.0-10b981)](https://github.com/lorenhey/driftscan/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

> **The telescope stays still. The sky does the scanning.**

`DriftScan` turns fixed-telescope time series into sky-coordinate drift profiles. Plan source transits, convert timestamps to sidereal/sky coordinates, fit beam crossings, and compare scans across observing nights.

Access the interactive zero-backend client-side web application directly at:  
👉 **[https://lorenhey.github.io/driftscan/](https://lorenhey.github.io/driftscan/)**

---

## ✨ Features

- **Interactive Client-Side Web Application**:
  - Pure client-side HTML5, CSS3, dual SVG transit & sky-track plotters, and KaTeX mathematical rendering.
  - Responsive crosshairs with multi-coordinate readouts (Elapsed time, LMST, Hour Angle, Angular Separation, and Antenna Temperature $T_A$).
  - Region of Interest (ROI) click-and-drag bounding overlay.
- **Astrophysical Coordinate Transforms**:
  - Julian Date ($JD$) and Greenwich Mean Sidereal Time ($GMST$).
  - Local Mean Sidereal Time ($LMST$).
  - Hour Angle ($HA = LMST - RA$). Transit occurs at $HA = 0$ ($LMST = RA$).
  - Horizontal coordinates (Alt, Az) and meridian culmination altitude $\text{Alt} = 90^\circ - |\phi_{\text{lat}} - \delta_{\text{dec}}|$.
  - Great-circle angular separation $\theta(t)$ on the celestial sphere.
- **Antenna Beam Response Models**:
  - Gaussian beam cut: $P_n(\theta) = \exp\left( - 4 \ln 2 \cdot \frac{\theta^2}{\text{FWHM}^2} \right)$.
  - Fraunhofer circular aperture Airy disk: $P_n(\theta) = \left[ \frac{2 J_1(u)}{u} \right]^2$ with sidelobe diffraction modeling.
- **Baseline Fitting & Beam Crossing Extraction**:
  - Polynomial baseline subtraction (orders 0, 1, and 2) to eliminate receiver thermal gain drift.
  - Nonlinear Levenberg-Marquardt Gaussian beam transit fitting: computes peak antenna temperature $T_{\text{peak}}$, observed transit time, temporal $\text{FWHM}_t$, angular $\text{FWHM}_\theta$, pointing residual $\Delta t$, and $R^2$.
- **Dual Visualizer**:
  1. *Transit Power Curve*: Antenna Temperature $T_A(t)$ vs. time, LMST, HA, or angular offset.
  2. *Sky Footprint View*: 2D celestial sphere projection showing antenna beam contour circles (-3 dB FWHM and -10 dB) and the East-to-West drift path of the radio source.
- **Astronomical Catalog & Observatories**:
  - Radio sources: Cygnus A (Cyg A), Cassiopeia A (Cas A), Taurus A (Tau A / Crab Nebula), Virgo A (Vir A / M87), Sagittarius A* (Galactic Center), and Radio Sun.
  - Observatories: Instituto Argentino de Radioastronomía (IAR 30m), Very Large Array (VLA), Parkes Observatory ("The Dish"), Green Bank Observatory (GBO), Effelsberg 100m, and custom coordinates.
- **Preloaded Benchmark Scenarios**:
  - *Cyg A Meridian Transit (IAR 30m)*: Optimal meridian crossing at low northern elevation.
  - *Cas A Meridian Transit (VLA)*: High-elevation calibration transit.
  - *Tau A Airy Pattern Transit*: Diffraction sidelobes observation.
  - *Grazing Transit*: Off-axis beam crossing showing geometric attenuation.
  - *Solar Transit*: High-amplitude plasma transit with thermal drift.
- **In-Browser Terminal CLI**:
  - Emulates `driftscan` commands (`plan`, `sim`, `fit`, `catalog`, `sites`, `axis`, `demo`, `help`).
- **Python CLI & Local Tool**:
  - Rigorous offline calculations with Astropy and SciPy.

---

## 🚀 Web Quickstart

Open **[https://lorenhey.github.io/driftscan/](https://lorenhey.github.io/driftscan/)** in any modern web browser:
1. Select an observatory (e.g. *IAR - Berazategui*) and target (e.g. *Cygnus A*).
2. Adjust the antenna FWHM, receiver noise, and click **"Simular"**.
3. Inspect the transit curve and the 2D sky footprint crossing in real time.
4. Click **"Ajustar Baseline"** and **"Ajustar Perfil Gaussiano"** to compute beam metrics and $R^2$.
5. Toggle the horizontal axis between Elapsed Seconds, LMST, Hour Angle, or Angular Offset $\theta$.

---

## 💻 Python Installation & Local CLI

### Using `uv`

```bash
uv tool install driftscan
```

### Using `pip`

```bash
pip install driftscan
```

### CLI Usage

```bash
# Plan transit for Cassiopeia A at given latitude and longitude
driftscan plan --target "Cas A" --lat -34.86 --lon -58.14

# Run guided demo with synthetic data
driftscan demo

# Launch local Qt GUI
driftscan gui
```

---

## 📐 Scientific Formulation

### 1. Sidereal Drift Rate

Due to Earth's axial rotation ($\approx 15.04107''/\text{s}$), the celestial sphere drifts across the beam at:

$$\omega_{\text{sky}} = 15^\circ \cdot \cos(\delta)\text{ / hour} = 0.25 \cdot \cos(\delta)^\circ\text{ / min}$$

Where $\delta$ is the declination of the source.

### 2. Transit Duration ($\Delta t_{\text{transit}}$)

$$\Delta t_{\text{transit}} = \frac{\text{HPBW}}{\omega_{\text{sky}}} = \frac{\text{HPBW}}{15^\circ \cos\delta}\text{ hours}$$

### 3. Antenna Temperature & Power

$$T_A(t) = T_{\text{sys}} + \Delta T_{\text{drift}}(t) + T_{\text{src}} \cdot P_n(\theta(t)) + \sigma_{\text{noise}}$$

Where $P_n(\theta)$ is the normalized beam pattern, $T_{\text{sys}}$ is the system noise temperature, and $T_{\text{src}}$ is the source contribution.

### 4. Pointing Residuals

$$\Delta t = t_{\text{observed}} - t_{\text{predicted}}$$

$$\Delta \theta = \Delta t \cdot 15.04107'' \cdot \cos(\delta)$$

---

## 🧪 Testing

Run all unit tests using pytest:

```bash
pytest
```

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
