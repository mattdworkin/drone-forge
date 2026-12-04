#!/usr/bin/env python3
"""
DroneForge offline aero analysis — AeroSandbox + NeuralFoil (both MIT).

Purpose: check the app's built-in sizing equations against a blade-element
momentum theory (BEMT) prop model whose airfoil polars come from NeuralFoil,
and check the bullet body-style drag coefficient against a Hoerner
streamlined-body estimate built on NeuralFoil section data.

This is an OFFLINE validation tool (see AERO.md for results). The web app
stays static; only conclusions flow back into app.js constants.

Run:  .venv-aero/bin/python src/aero_analysis.py
Deps: aerosandbox, neuralfoil, numpy  (pip install aerosandbox neuralfoil)
"""

import json
import numpy as np
import aerosandbox as asb
import neuralfoil as nf

RHO = 1.225          # kg/m^3, sea level — same as app.js
NU = 1.46e-5         # kinematic viscosity, m^2/s
G = 9.81

# ---------------------------------------------------------------- polars
_polar_cache = {}

def polar(airfoil_name, alpha_deg, re):
    """CL/CD at the given alphas, interpolated from a NeuralFoil polar
    computed at the nearest cached Reynolds number."""
    re_key = int(round(np.log10(max(re, 1e4)) * 4))
    if (airfoil_name, re_key) not in _polar_cache:
        re_c = 10 ** (re_key / 4)
        alphas = np.linspace(-6, 18, 49)
        aero = nf.get_aero_from_airfoil(
            asb.Airfoil(airfoil_name), alpha=alphas, Re=re_c)
        _polar_cache[(airfoil_name, re_key)] = (alphas, aero["CL"], aero["CD"])
    alphas, cl, cd = _polar_cache[(airfoil_name, re_key)]
    return (float(np.interp(alpha_deg, alphas, cl)),
            float(np.interp(alpha_deg, alphas, cd)))

# ---------------------------------------------------------------- BEMT
def bemt(d_in, pitch_ratio, omega, blades=3, airfoil="naca4412",
         n_stations=28, v_axial=0.0):
    """Static/axial BEMT for one propeller. Returns (thrust N, power W).

    Blade model: constant geometric pitch (helix), chord tapering
    c(r) = D * (0.105 - 0.045 * r/R), root cutout at 0.18R.
    Axial induction solved per station against momentum theory with a
    Prandtl tip-loss factor. Section polars: NeuralFoil (NACA 4412 is
    representative of common FPV prop sections)."""
    D = d_in * 0.0254
    R = D / 2
    pitch = pitch_ratio * D
    rs = np.linspace(0.18 * R, 0.995 * R, n_stations)
    dr = rs[1] - rs[0]
    T = Q = 0.0
    for r in rs:
        c = D * (0.105 - 0.045 * (r / R))
        beta = np.arctan(pitch / (2 * np.pi * r))
        vi = 2.0                                # induced velocity guess
        for _ in range(60):
            phi = np.arctan2(v_axial + vi, omega * r)
            alpha = np.degrees(beta - phi)
            W = np.hypot(v_axial + vi, omega * r)
            re = W * c / NU
            cl, cd = polar(airfoil, alpha, re)
            # Prandtl tip loss
            f = (blades / 2) * (R - r) / (r * max(np.sin(phi), 1e-4))
            F = (2 / np.pi) * np.arccos(np.exp(-min(f, 20)))
            dT = 0.5 * RHO * W**2 * blades * c * (cl * np.cos(phi) - cd * np.sin(phi)) * dr
            vi_new = np.sqrt(max(dT, 0.0) / (4 * np.pi * r * RHO * max(F, 0.05) * dr))
            if abs(vi_new - vi) < 1e-4:
                vi = vi_new
                break
            vi = 0.5 * vi + 0.5 * vi_new
        phi = np.arctan2(v_axial + vi, omega * r)
        alpha = np.degrees(beta - phi)
        W = np.hypot(v_axial + vi, omega * r)
        cl, cd = polar(airfoil, alpha, W * c / NU)
        dT = 0.5 * RHO * W**2 * blades * c * (cl * np.cos(phi) - cd * np.sin(phi)) * dr
        dQ = 0.5 * RHO * W**2 * blades * c * (cl * np.sin(phi) + cd * np.cos(phi)) * r * dr
        T += dT
        Q += dQ
    return T, Q * omega

def app_rev_per_sec(kv, cells):
    return kv * cells * 4.2 * 0.82 / 60          # app.js revPerSec

def app_thrust_kgf(d_in):
    return 0.045 * d_in ** 2.15                  # app.js motorThrustKgf

def app_hover_w(auw_kg):
    return 135 * auw_kg ** 1.35                  # app.js hoverW (whole aircraft)

CASES = [
    # name, prop in, pitch ratio, kv, cells, AUW kg, motors, bench kgf, peak A
    ("Default 5.7in freestyle (app design)", 5.7, 1.25, 1190, 6, 0.734, 4, None, 34.8),
    ("Apex EVO + F60 Pro V, HQ 5.1x4.3x3",   5.1, 0.843, 1950, 6, 0.745, 4, 1.99, 42.0),
    ("Chimera7 + F90, HQ 7x4x3 bench prop",  7.0, 0.571, 1300, 6, 1.097, 4, 2.361, 45.1),
]

def motor_matched_omega(d_in, pr, kv, cells, i_peak, i0=1.5):
    """Full-throttle operating speed: where BEMT prop torque equals the
    motor's peak torque, Kt * (I_peak - I0), Kt = 9.5493/Kv N·m/A.
    A real motor cannot hold its unloaded RPM against the prop — this
    match is what QProp-style tools solve, and bench thrust reflects it."""
    kt = 9.5493 / kv
    tau_max = kt * max(i_peak - i0, 1.0)
    lo, hi = 50.0, app_rev_per_sec(kv, cells) * 2 * np.pi * 1.05
    for _ in range(24):
        mid = 0.5 * (lo + hi)
        _, p = bemt(d_in, pr, mid)
        if p / mid < tau_max:
            lo = mid
        else:
            hi = mid
    return 0.5 * (lo + hi)

def run_cases():
    rows = []
    for name, d_in, pr, kv, cells, auw, n, bench, i_peak in CASES:
        omega_max = motor_matched_omega(d_in, pr, kv, cells, i_peak)
        t_max, p_max = bemt(d_in, pr, omega_max)
        # hover: bisect omega for per-motor thrust = weight share
        target = auw * G / n
        lo, hi = 10.0, omega_max * 1.3
        for _ in range(40):
            mid = 0.5 * (lo + hi)
            t_mid, _ = bemt(d_in, pr, mid)
            if t_mid < target:
                lo = mid
            else:
                hi = mid
        _, p_hover = bemt(d_in, pr, 0.5 * (lo + hi))
        rows.append({
            "case": name,
            "app_static_kgf": round(app_thrust_kgf(d_in), 2),
            "bench_static_kgf": bench,
            "bemt_static_kgf": round(t_max / G, 2),
            "bemt_full_throttle_rpm": round(omega_max * 60 / (2 * np.pi)),
            "app_hover_w_total": round(app_hover_w(auw)),
            "bemt_hover_w_total": round(p_hover * n),
            "bemt_hover_rpm": round(0.5 * (lo + hi) * 60 / (2 * np.pi)),
        })
    return rows

# ---------------------------------------------------------------- body drag
def bullet_drag():
    """Hoerner streamlined-body estimate for the bullet fuselage, with the
    section profile drag from NeuralFoil as the floor."""
    out = {}
    for name, tc in [("naca0025", 0.25), ("naca0030", 0.30)]:
        _, cd2d = polar(name, 0.0, 6e5)
        out[f"{name}_cd2d_alpha0"] = round(cd2d, 4)
    # Hoerner: Cd(frontal) = Cf * (Swet/Sfront) * FF, body of revolution
    fineness = 4.0                                # L/d of the bullet shell
    re_l = 6e5
    cf = 0.455 / (np.log10(re_l) ** 2.58)         # turbulent flat plate
    swet_sfront = 3.2 * fineness                  # body-of-revolution approx
    tc = 1 / fineness
    ff = 1 + 1.5 * tc ** 1.5 + 7 * tc ** 3        # Hoerner form factor
    cd_clean = cf * swet_sfront * ff
    out["hoerner_clean_body_cd"] = round(cd_clean, 3)
    out["with_appendage_allowance_x3"] = round(cd_clean * 3, 3)
    out["app_bullet_cd"] = 0.52
    return out

if __name__ == "__main__":
    cases = run_cases()
    drag = bullet_drag()
    print(json.dumps({"prop_cases": cases, "bullet_drag": drag}, indent=2))
    with open("src/aero_results.json", "w") as f:
        json.dump({"prop_cases": cases, "bullet_drag": drag}, f, indent=2)
