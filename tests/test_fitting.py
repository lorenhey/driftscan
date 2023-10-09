import pytest
import numpy as np
from driftscan.core.fitting import (
    DriftFitter,
    constant_baseline,
    linear_baseline,
    quadratic_baseline,
    gaussian_beam_cut
)

def test_baseline_evaluations():
    x = np.linspace(0, 10, 100)
    c_base = constant_baseline(x, 5.0)
    assert np.all(c_base == 5.0)

    l_base = linear_baseline(x, 2.0, 1.0)
    assert np.isclose(l_base[0], 1.0)
    assert np.isclose(l_base[-1], 21.0)

    q_base = quadratic_baseline(x, 1.0, 0.0, 0.0)
    assert np.isclose(q_base[-1], 100.0)

def test_gaussian_beam_cut():
    x = np.linspace(-5, 5, 201)
    amplitude = 10.0
    center = 0.0
    sigma = 1.0
    y = gaussian_beam_cut(x, amplitude, center, sigma)
    
    assert np.isclose(np.max(y), 10.0)
    assert np.isclose(y[100], 10.0) # at center 0.0
    # at x = sigma, y should be amp * exp(-0.5)
    assert np.isclose(y[120], amplitude * np.exp(-0.5), atol=0.1)

def test_fwhm_calculation():
    sigma = 2.0
    fwhm = DriftFitter.calculate_fwhm(sigma)
    expected = 2.0 * np.sqrt(2.0 * np.log(2.0)) * 2.0
    assert np.isclose(fwhm, expected)

def test_fit_transit_gaussian():
    np.random.seed(42)
    x = np.linspace(3000, 4200, 121)
    true_amp = 15.0
    true_cen = 3600.0
    true_sig = 120.0
    y = gaussian_beam_cut(x, true_amp, true_cen, true_sig) + np.random.normal(0, 0.2, len(x))
    
    popt, pcov = DriftFitter.fit_transit_gaussian(x, y, p0=[10.0, 3550.0, 100.0])
    
    assert np.isclose(popt[0], true_amp, atol=0.5)
    assert np.isclose(popt[1], true_cen, atol=5.0)
    assert np.isclose(popt[2], true_sig, atol=5.0)
