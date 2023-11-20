# DriftScan

[![Deploy DriftScan to GitHub Pages](https://github.com/lorenhey/driftscan/actions/workflows/deploy.yml/badge.svg)](https://github.com/lorenhey/driftscan/actions/workflows/deploy.yml)
[![License: CC0-1.0](https://img.shields.io/badge/License-CC0_1.0-lightgrey.svg)](https://creativecommons.org/publicdomain/zero/1.0/)

> **The telescope stays still. The sky does the scanning.**

`DriftScan` converts fixed-telescope radio astronomy time series (`time -> power`) into sidereal and angular drift profiles. It combines a Python library/CLI/GUI built on Astropy and SciPy with a standalone HTML/CSS/JavaScript web workbench hosted on GitHub Pages:

- Live web workbench: [https://lorenhey.github.io/driftscan/](https://lorenhey.github.io/driftscan/)

## Capabilities

### Web Workbench (`index.html`, pure HTML/CSS/JS, zero CDN dependencies)

- **Meridian transit simulator & beam-crossing visualizer**:
  - Computes Julian Date, IAU 1982 GMST/LMST, Hour Angle ($HA = \text{LMST} - \alpha$), horizontal coordinates $(\text{Alt}, \text{Az})$, horizon visibility check, and tangential sky projection relative to the antenna boresight.
  - Supports centered meridian transits and intentional elevation offsets ($\Delta\text{Alt}$) to inspect grazing beam crossings.
  - Antenna beam models: Gaussian profile and uniform circular-aperture Airy disk $[2 J_1(u)/u]^2$.
- **Multi-axis transit plotter & 2D beam footprint**:
  - Switch the horizontal axis between elapsed time (s), LMST (h), Hour Angle (deg), East-to-West along-track offset (deg), and total angular separation $\theta$ (deg).
  - Interactive crosshair with per-sample coordinate readouts and click-and-drag ROI selection.
- **Reduction & I/O**:
  - Normalized least-squares polynomial baseline fitting (orders 0, 1, 2) with ROI or central masking.
  - Nonlinear Levenberg-Marquardt Gaussian transit fit reporting amplitude, center, $\sigma$, FWHM (active axis and angular projection via $\omega_\oplus \cos\delta$), pointing residuals ($\Delta t$, $\Delta\theta$), residual RMS, and $R^2$.
  - Import external 2-column CSV/TXT files (numeric elapsed axis or ISO-8601 UTC timestamps; celestial axes stay disabled when site/pointing metadata are absent rather than fabricating coordinates) and export processed series to CSV.
- **Catalog & observatories**:
  - Calibrator sources: Cygnus A, Cassiopeia A, Taurus A, Virgo A, Sagittarius A*, Centaurus A, and an equinoctial quiet-Sun reference.
  - Sites: IAR (30 m), VLA (25 m), Parkes (64 m), Green Bank (100 m), and Effelsberg (100 m).

### Python Package, CLI & Desktop GUI (`src/driftscan`)

- **Astropy coordinate core**: `MeridianTransit`, `FixedAltAz`, `FixedEquatorial`, apparent sidereal time, `TETE`/`ICRS`/`AltAz` transforms, and offline-safe IERS handling.
- **Transit planner**: `TransitPlanner.closest_approach` and `will_it_cross` using bounded scalar minimization.
- **Fitting & observation model**: `DriftObservation` and `DriftFitter` using `scipy.optimize.curve_fit` and polynomial baseline subtraction.
- **Desktop GUI**: optional `PySide6` + `pyqtgraph` interface.

## Installation & CLI Usage

```bash
git clone https://github.com/lorenhey/driftscan.git
cd driftscan

# Core package and tests
uv sync --extra dev
# or: pip install -e ".[dev]"

# Optional Qt desktop GUI
uv sync --extra gui
```

CLI commands:

```bash
# Plan the closest meridian transit for Cassiopeia A
driftscan plan "Cas A" --lat 34.07 --lon -107.61 --alt 65.27

# Generate a synthetic meridian transit and recover peak, center, and FWHM
driftscan demo

# Launch the optional PySide6 / pyqtgraph desktop window
driftscan gui
```

## Physical Formulation

- **Sidereal rotation rate**: $\omega_\oplus = 360^\circ / 86164.0905\,\text{s} \approx 15.04107^\circ/\text{h} \approx 15.04107''/\text{s}$.
- **Meridian sky drift rate at declination $\delta$**: $\omega_{\text{sky}}(\delta) = \omega_\oplus \cos\delta$, giving a centered FWHM crossing duration $\Delta t_{\text{HPBW}} = \text{HPBW} / (\omega_\oplus \cos\delta)$. Off-meridian fixed Alt/Az scans must evaluate geodesic separation $\theta(t)$ directly rather than assuming a constant drift rate.
- **Antenna temperature**: $T_A(t) = T_{\text{sys}} + \Delta T_{\text{drift}}(t) + T_{\text{src}} P_n(\theta(t)) + \text{noise}$.
- **Pointing residuals**: $\Delta t = t_{\text{obs}} - t_{\text{pred}}$, $\Delta\theta = \Delta t \cdot \omega_\oplus \cos\delta$.

## Testing

```bash
uv run pytest -v
```

## Public Domain Dedication (CC0 1.0 Universal)

All original works in this repository (Python and JavaScript source code, tests, stylesheets, static web pages, and documentation) are dedicated to the public domain under the **[CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/)** dedication. See the full legal text in [LICENSE](LICENSE).

External dependencies installed via package managers (`astropy`, `numpy`, `scipy`, `typer`, `rich`, `pyside6`, `pyqtgraph`, `pytest`, and their transitive dependencies) are not relicensed and remain under their respective original licenses.
