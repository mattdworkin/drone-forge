# DroneForge aero validation — AeroSandbox + NeuralFoil (offline)

`src/aero_analysis.py` cross-checks the app's sizing equations against a
blade-element momentum theory (BEMT) propeller model whose section polars
come from NeuralFoil (via AeroSandbox airfoils), plus a Hoerner
streamlined-body estimate for the bullet body style. Run it with:

```
python3 -m venv .venv-aero && .venv-aero/bin/pip install aerosandbox neuralfoil
.venv-aero/bin/python src/aero_analysis.py   # writes src/aero_results.json
```

## Propeller static thrust — app vs maker bench vs BEMT

BEMT setup: 3-blade props, constant geometric pitch, chord tapering
0.105·D → 0.06·D, NACA 4412 sections (representative of FPV prop sections),
Prandtl tip loss. Crucially, full-throttle RPM is **motor-matched**: the
operating point is where prop torque equals motor peak torque
Kt·(I_peak − I₀), not the unloaded KV RPM — a real motor cannot hold
unloaded RPM against the prop, and bench thrust reflects that.

| Case | App formula | Maker bench | BEMT (motor-matched) | BEMT full-throttle RPM |
|---|---|---|---|---|
| 5.7″ pitch 1.25, 1190KV 6S (app default design) | 1.90 kgf | — | 1.59 kgf | 22,900 |
| 5.1″ HQ 5.1×4.3×3, F60 Pro V 1950KV 6S | 1.49 kgf | **1.99 kgf** | 1.90 kgf | 30,000 |
| 7.0″ HQ 7×4×3, F90 1300KV 6S | 2.95 kgf | **2.361 kgf** | 2.76 kgf | 21,400 |

Findings:
- BEMT lands within 5% (5.1″) and 17% (7″) of the makers' bench numbers —
  the BEMT model itself is credible.
- The app's `0.045 · dIn^2.15` thrust curve sits between the two bench
  points (−25% at 5.1″, +25% at 7″). For a sizing tool that spans 3–16″
  props with one curve, ±25% is acceptable; **no change made**. The curve's
  exponent is consistent with BEMT.

## Hover power — a documented bias, deliberately not "fixed"

| Case | App `hoverW` | BEMT hover power |
|---|---|---|
| 5.7″ default, 734 g | 89 W | 136 W |
| 5.1″ Apex build, 745 g | 91 W | 141 W |
| 7″ Chimera build, 1,097 g | 153 W | 128 W |

BEMT says hover power depends on prop size at least as much as on weight,
while the app's `135 · auw^1.35` sees weight only — it likely **understates
hover power ~35–50% on light 5″ quads** (so flight-time sizing is
optimistic there) and overstates it on the heavy 7″. The BEMT hover
numbers lean on an assumed chord distribution, and there is no bench
hover data to arbitrate, so the constant stays and the bias is recorded
here instead of being baked in on a guess.

## Bullet body drag — one correction applied

- NeuralFoil section Cd at α=0: NACA 0025 → 0.0104, NACA 0030 → 0.0120.
- Hoerner streamlined-body estimate (fineness 4, Re_L 6·10⁵, turbulent
  Cf, form factor 1.30): **clean-body frontal Cd ≈ 0.082**.
- Even a ×3 appendage allowance (arms, motors, props, camera breaking the
  shell line) gives 0.245 — the app's 0.52 was sphere territory, roughly
  double a defensible value.

**Change made (Dec 4, 2026): bullet Cd 0.52 → 0.35** in `fullDesign()`
(≈4.3× the clean-body estimate — still conservative), with the frontal-area
factor 0.80 unchanged. Open-frame (0.92) and aero (0.78) values are
flat-plate class and were left alone.

## Limitations

- BEMT chord/twist are representative, not scans of the actual props;
  treat BEMT as a ±15% cross-check, not ground truth.
- NeuralFoil polars are most reliable at Re 10⁴–10⁶ and moderate α —
  exactly the FPV prop regime — but it is a learned surrogate for XFoil,
  not a wind tunnel.
- The Hoerner body estimate assumes the shell is a clean body of
  revolution of fineness ~4; a real build's drag depends on how much
  hardware stays outside the shell, hence the conservative 0.35.
