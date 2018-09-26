"""
DriftScan — Biblioteca Python y CLI para planificar y analizar observaciones de radioastronomía en drift scan.
DriftScan — Python library and CLI for planning and analyzing radio astronomy drift-scan observations.
"""

__version__ = "0.8.0"

from driftscan.core import DriftObservation, TransitPlanner, Catalog
from driftscan.io.readers import CSVReader

__all__ = ['DriftObservation', 'TransitPlanner', 'Catalog', 'CSVReader']
