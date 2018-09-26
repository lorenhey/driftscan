"""
Interfaz de línea de comandos para DriftScan / Command-line interface for DriftScan.
"""

import typer
from rich.console import Console
from rich.table import Table
from pathlib import Path

from driftscan.core import Catalog, default_catalog, MeridianTransit, TransitPlanner
from astropy.time import Time
from astropy.coordinates import EarthLocation
import astropy.units as u

app = typer.Typer(
    help="DriftScan CLI: planificación y análisis de observaciones en drift scan. / DriftScan CLI: planning and analysis of drift-scan observations."
)
console = Console()


def _normalize_lang(lang: str) -> str:
    return "en" if lang.lower().startswith("en") else "es"


@app.command()
def plan(
    target: str = typer.Argument(..., help="Nombre de la fuente (ej. 'Cas A') / Target name (e.g. 'Cas A')"),
    lat: float = typer.Option(..., help="Latitud del sitio (grados) / Site latitude (degrees)"),
    lon: float = typer.Option(..., help="Longitud del sitio (grados) / Site longitude (degrees)"),
    alt: float = typer.Option(90.0, help="Altitud del telescopio (grados) para tránsito de meridiano / Telescope altitude (degrees) for Meridian Transit"),
    date: str = typer.Option("2023-09-14T00:00:00", help="Fecha inicial (UTC, ISO-8601) / Start date (UTC, ISO-8601)"),
    duration_hours: float = typer.Option(24.0, help="Rango de búsqueda en horas / Search window in hours"),
    lang: str = typer.Option("es", "--lang", help="Idioma de salida (es|en) / Output language (es|en)"),
):
    """
    Planifica el tránsito de una fuente por el haz. / Plan a source transit across the beam.
    """
    code = _normalize_lang(lang)
    location = EarthLocation(lat=lat*u.deg, lon=lon*u.deg)
    geom = MeridianTransit(alt=alt)
    planner = TransitPlanner(location, geom)

    t_target = default_catalog.get(target)

    t0 = Time(date, format='isot', scale='utc')
    t1 = t0 + duration_hours * u.hour

    res = planner.closest_approach(t_target, (t0, t1))

    if code == "en":
        console.print(f"[bold green]Transit plan for {target}[/bold green]")
        table = Table("Metric", "Value")
        table.add_row("Closest approach (UTC)", res['time_utc'].isot)
        table.add_row("LST at crossing (deg)", f"{res['lst_deg']:.2f}")
        table.add_row("Minimum separation (deg)", f"{res['min_separation_deg']:.3f}")
    else:
        console.print(f"[bold green]Plan de tránsito para {target}[/bold green]")
        table = Table("Métrica", "Valor")
        table.add_row("Máxima aproximación (UTC)", res['time_utc'].isot)
        table.add_row("LST en cruce (grados)", f"{res['lst_deg']:.2f}")
        table.add_row("Separación mínima (grados)", f"{res['min_separation_deg']:.3f}")

    console.print(table)


@app.command()
def demo(
    lang: str = typer.Option("es", "--lang", help="Idioma de salida (es|en) / Output language (es|en)"),
):
    """
    Ejecuta una demostración de DriftScan generando datos sintéticos. / Run a DriftScan demo with synthetic data.
    """
    code = _normalize_lang(lang)
    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).parent.parent.parent.parent))
    from demo.synthetic import generate_meridian_transit

    if code == "en":
        console.print("[bold cyan]Generating synthetic drift scan (Meridian Transit)...[/bold cyan]")
    else:
        console.print("[bold cyan]Generando drift scan sintético (tránsito de meridiano)...[/bold cyan]")

    # VLA location para ver Cas A bien alto
    location = EarthLocation(lat=34.07*u.deg, lon=-107.61*u.deg)
    t_target = default_catalog.get("Cas A")

    # Encontremos el tránsito real para centrar la demo
    from driftscan.core import TransitPlanner, MeridianTransit

    # Cas A dec = 58.8. Culmination altitude = 90 - |34.07 - 58.8| = 90 - 24.73 = 65.27
    planner = TransitPlanner(location, MeridianTransit(alt=65.27, az=0.0))
    res = planner.closest_approach(t_target, (Time("2023-09-14T00:00:00"), Time("2023-09-15T00:00:00")))

    # Comenzar 1 hora antes del tránsito
    t0 = res['time_utc'] - 3600 * u.s

    obs = generate_meridian_transit(location, t_target, t0, duration_sec=7200, beam_fwhm_deg=2.5, alt=65.27)

    if code == "en":
        console.print(f"Generated {len(obs.timestamps)} samples.")
    else:
        console.print(f"Generadas {len(obs.timestamps)} muestras.")

    # Simulate a fit
    # We cheat the regions for the demo
    obs.fit_baseline([(0, 1000), (6000, 7200)], method='constant')

    # A guess for the gaussian
    obs.fit_transit(p0=[1.0, 3600.0, 500.0])

    from driftscan.core.fitting import DriftFitter
    fwhm_sec = DriftFitter.calculate_fwhm(obs.transit_popt[2])

    if code == "en":
        table = Table("Parameter", "Recovered Value")
        table.add_row("Peak amplitude", f"{obs.transit_popt[0]:.3f}")
        table.add_row("Center (s from start)", f"{obs.transit_popt[1]:.1f}")
        table.add_row("FWHM (time)", f"{fwhm_sec:.1f} s")
        console.print(table)
        console.print("[green]Demo completed successfully.[/green]")
    else:
        table = Table("Parámetro", "Valor recuperado")
        table.add_row("Amplitud pico", f"{obs.transit_popt[0]:.3f}")
        table.add_row("Centro (s desde inicio)", f"{obs.transit_popt[1]:.1f}")
        table.add_row("FWHM (tiempo)", f"{fwhm_sec:.1f} s")
        console.print(table)
        console.print("[green]Demostración finalizada exitosamente.[/green]")


@app.command()
def gui(
    lang: str = typer.Option("es", "--lang", help="Idioma inicial de la interfaz (es|en) / Initial UI language (es|en)"),
):
    """
    Abre la interfaz gráfica principal de DriftScan. / Launch the DriftScan desktop GUI.
    """
    from driftscan.gui.main import main as gui_main
    gui_main(lang=_normalize_lang(lang))


if __name__ == "__main__":
    app()
