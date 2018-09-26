# driftscan

[Español](#español) · [English](#english)

---

## Español

Biblioteca Python y CLI para planificar y analizar observaciones de radioastronomía en modo *drift scan* (tránsito con antena fija).

Convierte series temporales de antenas fijas en tiempo sidéreo, ángulo horario y separación angular usando Astropy, predice tránsitos de radiofuentes para geometrías de apuntamiento fijas y ajusta líneas de base polinomiales y cruces gaussianos por el haz con SciPy. También incluye una interfaz web estática offline (`index.html`) para simulación y reducción interactiva en el navegador.

### Características

- Geometrías de haz fijo (`MeridianTransit`, `FixedAltAz`, `FixedEquatorial`) construidas sobre marcos de coordenadas de Astropy (`ICRS`, `TETE`, `AltAz`) con respaldo offline de tablas IERS.
- Tiempo sidéreo local aparente, ángulo horario y separación angular con y sin signo a lo largo de la trayectoria del haz.
- Planificación de tránsitos (`TransitPlanner.closest_approach`, `TransitPlanner.will_it_cross`) para fuentes fijas de catálogo y el Sol.
- Contenedor de observación (`DriftObservation`), ajuste polinomial de línea base y ajuste gaussiano de tránsito (`DriftFitter`).
- Lector y exportador CSV (`CSVReader`, `Exporter`) y generador sintético de observaciones en *drift scan* (`demo/synthetic.py`).
- CLI (`driftscan plan`, `driftscan demo`, `driftscan gui`), visor de escritorio opcional (`PySide6`, `pyqtgraph`) e interfaz web bilingüe offline (`index.html`).

### Instalación

Requiere Python 3.10 o superior.

```bash
git clone https://github.com/lorenhey/driftscan.git
cd driftscan
uv sync --extra dev
```

O con `pip`:

```bash
pip install -e ".[dev]"
```

Dependencias opcionales de la interfaz gráfica de escritorio:

```bash
uv sync --extra gui
```

### Uso

#### CLI

```bash
# Planificar el próximo tránsito por el meridiano para Cassiopeia A
driftscan plan "Cas A" --lat 34.07 --lon -107.61 --alt 65.27

# Ejecutar la demostración sintética de tránsito de meridiano y ajuste gaussiano
driftscan demo

# Abrir la ventana de escritorio opcional (PySide6 / pyqtgraph)
driftscan gui
```

#### Python

```python
from astropy.coordinates import EarthLocation
from astropy.time import Time
import astropy.units as u
from driftscan.core import MeridianTransit, TransitPlanner, default_catalog

site = EarthLocation(lat=34.07 * u.deg, lon=-107.61 * u.deg)
planner = TransitPlanner(site, MeridianTransit(alt=65.27, az=0.0))
target = default_catalog.get("Cas A")

result = planner.closest_approach(
    target,
    (Time("2023-09-14T00:00:00"), Time("2023-09-15T00:00:00")),
)
print(result["time_utc"].isot, result["min_separation_deg"])
```

### Pruebas

```bash
uv run pytest -v
```

### Licencia

El contenido original de este repositorio se dedica al dominio público bajo [CC0 1.0 Universal](LICENSE) (https://creativecommons.org/publicdomain/zero/1.0/). Las dependencias externas (`astropy`, `numpy`, `scipy`, `typer`, `rich`, `pyside6`, `pyqtgraph`, `pytest`) conservan sus propias licencias.

---

## English

Python library and CLI for planning and analyzing radio astronomy drift-scan observations.

It converts fixed-antenna time series into sidereal time, hour angle, and angular separation using Astropy, predicts source transits for fixed pointing geometries, and fits polynomial baselines and Gaussian beam crossings with SciPy. It also includes an offline static web interface (`index.html`) for interactive simulation and browser-based reduction.

### Features

- Fixed-beam geometries (`MeridianTransit`, `FixedAltAz`, `FixedEquatorial`) built on Astropy coordinate frames (`ICRS`, `TETE`, `AltAz`) with offline IERS fallback.
- Apparent local sidereal time, hour angle, and signed/unsigned angular separation along the beam path.
- Transit planning (`TransitPlanner.closest_approach`, `TransitPlanner.will_it_cross`) for fixed catalog sources and the Sun.
- Observation container (`DriftObservation`), polynomial baseline fitting, and Gaussian transit fitting (`DriftFitter`).
- CSV reader/exporter (`CSVReader`, `Exporter`) and synthetic drift-scan generator (`demo/synthetic.py`).
- CLI (`driftscan plan`, `driftscan demo`, `driftscan gui`), optional desktop viewer (`PySide6`, `pyqtgraph`), and offline bilingual web workbench (`index.html`).

### Installation

Requires Python 3.10+.

```bash
git clone https://github.com/lorenhey/driftscan.git
cd driftscan
uv sync --extra dev
```

Or with `pip`:

```bash
pip install -e ".[dev]"
```

Optional desktop GUI dependencies:

```bash
uv sync --extra gui
```

### Usage

#### CLI

```bash
# Plan the closest meridian transit for Cassiopeia A
driftscan plan "Cas A" --lat 34.07 --lon -107.61 --alt 65.27

# Run synthetic meridian transit demo and Gaussian fit
driftscan demo

# Launch optional PySide6 / pyqtgraph desktop window
driftscan gui
```

#### Python

```python
from astropy.coordinates import EarthLocation
from astropy.time import Time
import astropy.units as u
from driftscan.core import MeridianTransit, TransitPlanner, default_catalog

site = EarthLocation(lat=34.07 * u.deg, lon=-107.61 * u.deg)
planner = TransitPlanner(site, MeridianTransit(alt=65.27, az=0.0))
target = default_catalog.get("Cas A")

result = planner.closest_approach(
    target,
    (Time("2023-09-14T00:00:00"), Time("2023-09-15T00:00:00")),
)
print(result["time_utc"].isot, result["min_separation_deg"])
```

### Tests

```bash
uv run pytest -v
```

### License

Original content in this repository is dedicated to the public domain under [CC0 1.0 Universal](LICENSE) (https://creativecommons.org/publicdomain/zero/1.0/). External dependencies (`astropy`, `numpy`, `scipy`, `typer`, `rich`, `pyside6`, `pyqtgraph`, `pytest`) remain under their own licenses.
