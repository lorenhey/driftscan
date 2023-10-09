import pytest
from astropy.time import Time
from astropy.coordinates import EarthLocation
import astropy.units as u
from driftscan.core import (
    Catalog,
    default_catalog,
    FixedTarget,
    MeridianTransit,
    TransitPlanner
)

def test_catalog_sources():
    names = default_catalog.list_names()
    assert "Cas A" in names
    assert "Cyg A" in names
    assert "Tau A" in names
    assert "Vir A" in names
    assert "Sun" in names

    target = default_catalog.get("Cyg A")
    assert target.name == "Cyg A"

def test_will_it_cross():
    # Location at latitude 40.0 deg
    location = EarthLocation(lat=40.0*u.deg, lon=-58.0*u.deg, height=20*u.m)
    # Target at Dec = 40.0 deg (passes near zenith for Alt=90)
    target = FixedTarget("ZenithSource", ra=100.0, dec=40.0)
    
    geom = MeridianTransit(alt=90.0, az=0.0)
    planner = TransitPlanner(location, geom)
    
    t0 = Time("2026-06-01T00:00:00", scale='utc')
    verdict = planner.will_it_cross(target, (t0, t0 + 1*u.day), beam_radius_deg=2.0)
    assert verdict in ["YES", "GRAZING"]

    # Target far away at Dec = -50.0 deg (will never cross a beam pointed near North/Zenith)
    far_target = FixedTarget("FarSouth", ra=100.0, dec=-50.0)
    verdict_no = planner.will_it_cross(far_target, (t0, t0 + 1*u.day), beam_radius_deg=2.0)
    assert verdict_no == "NO"
