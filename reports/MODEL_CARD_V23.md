# DriveTrace V2.3: model card and stress protocol

## Intended use

Local, offline educational analysis of recorded or simulated telemetry. The application indicates experimental patterns and data quality, not diagnosed faults. No live vehicle connection, operational recommendation or driver scoring. Reference ranges, statistics and thresholds are not manufacturer limits.

## Training and selection

The source `simulate_v23.py` is an original fictional development simulator with five profiles (city, highway, mixed, grade and cold). It varies target speed, engine-speed ratio, temperature, sensor noise and sampling intervals. All models are trained on **normal-only** synthetic data. No raw vehicle data, paid service, external weights or GPU.

| Split | Source | Seed ranges | Count |
|---|---|---|---:|
| Normal training | development simulator | 41000–45049 (5 groups) | 250 |
| Normal calibration | development simulator | 51000–55011 | 60 |
| Labeled development | development simulator | 61000–65309 | 200 |
| First stress | separate interpolated control-point simulator | 70000–120611 | 504 |
| Fresh confirmation | separate stress simulator, new seeds | 180000–230607 | 336 |
| Prior regression | original V2.2 simulator | 30000–35029 | 180 |

Development training/calibration and programmatic stress input generation are separate. The stress family includes control-point trajectories (rather than development's random-target dynamics), stop/go, cruising, high load, cold starts, idle/low speed and jittered windows with benign gaps. Each group includes normal drives and injected brake, oscillatory RPM, thermal, subtle shift, out-of-range, repeated-packet scenarios. Labels are simulated injection intervals, not manufacturer-confirmed causes. All 19 browser demos are separate from training and final scoring.

Candidate comparison: two normal-only Isolation Forests (40 trees, max_samples 192, seed 2027), raw seven features vs eleven contextual features. Six candidate normal-calibration quantiles per model; select maximum labeled development localized recall among candidates with <=6/60 normal calibration alarms; tie lower alarm count then higher quantile. The selected contextual candidate had 5/60 calibration alarms and 134/200 localized development events.

### Features and online behavior

Seven base features: current speed/RPM/coolant, speed derivative converted to m/s², RPM rate, coolant rate, and RPM/(speed+25). Four extra features: RPM ratio delta vs median previous 12 observed seconds, coolant delta vs median previous 12 observed seconds, mean absolute RPM rate over recent 5s, mean coolant rate over recent 5s. History is capped at 40 previous valid feature rows. At least three prior rows spanning two observed seconds are required; gap or invalid reading clears history. Features use only present and previous readings; no future information.

The model threshold is crossed on at least three consecutive scores spanning at least 1.8 observed seconds. Sensitive threshold is 0.547098469662243; cautious is 0.5669049773803515. This is an isolation-path score, not a posterior probability or calibrated medical/mechanical risk.

After first stress results indicated domain shift, a second policy was chosen from the already frozen contextual validation table. Candidate had <=1/60 calibration alarm trips, greatest development detection. Cautious threshold had 1/60 calibration alarms and 115/200 localized development episodes. **The second independent seed test is reported separately.** No first-stress or second-confirmation scores are used as training labels or to choose a numerical threshold.

### Evidence inspector

For every rule: measured value, triggering condition, relevant interval and conservative note. For learned alerts: measured anomaly score, threshold, elapsed time and up to three largest positive score decreases obtained by replacing one feature with a median from a normal development reference bucket (speed intervals 0–20, 20–50, 50–90, 90+ km/h; temperature below/above 70 °C). Reference groups with fewer than 30 rows use the global median. Correlated features fixed during replacement can describe an out-of-manifold combination. Therefore these are local model-sensitivity probes, **not SHAP values, causes, certified explanations, or vehicle diagnoses**. All scores are computed in the browser using exported tree nodes, no untrusted pickle.

### Data quality

All three numeric readings exactly repeated while reported speed >5 km/h over at least 8 observed seconds and 5 observed readings is a duplicate-frame quality note. Idle/steady single signal is not enough; gap or invalidity resets. It is possible for a good data stream to have identical moving frames; the note does not identify a fault. Gap (>2s) and bounds checks remain as in V2.2. There are no vehicle controls.

## Results

**First stress test, 504 trips across six profiles, 72 normal + 432 injected episodes.** Localized recall counts only an event emitted inside its injection interval. A normal false alarm is a trip with at least one non-gap observation; benign gap flags are separately measured. Episode recall and any-trip flag recall are different. No final sample is used to fit/choose the sensitive threshold. The underlying generator family differs from development, although both are fictional.

| Scenario, 72 each | V2.2 combined localized | V2.3 model-only localized | V2.3 rules/quality localized | V2.3 combined localized |
|---|---:|---:|---:|---:|
| Normal (alarmed trips) | 58 | 20 | 0 | 20 |
| Brake | 71 | 11 | 71 | 71 |
| RPM | 57 | 54 | 42 | 60 |
| Thermal | 69 | 71 | 52 | 72 |
| Subtle | 63 | 72 | 5 | 72 |
| Range | 72 | 0 | 72 | 72 |
| Repeat | 3 | 0 | 72 | 72 |
| **Abnormal localized** | **335/432** | **208/432** | **314/432** | **419/432** |

The old learned model alone detected 198/432; new 208/432. The most significant combined gain is repeated telemetry quality coverage plus the complementary contextual model. New combined false normal alarms 20/72, old 58/72. All 12 high-load normals and 8/12 cold-start normals still alarmed under the sensitive model; this is a major limitation. Prior same-family regression (180 cases) sensitive combined 150/150 vs 148/150 with both zero normal alarm trips; not a claim of universal accuracy.

**Threshold confirmation, 336 fresh stress seed recordings**: V2.2 221/288 localized, 36/48 normal flags; sensitive V2.3 284/288, 13/48; cautious V2.3 279/288, 12/48. The cautious mode remains noisy on normal stress recordings despite stricter development calibration. Neither threshold is suitable for real operational use. The code exposes both modes as research options instead of silently masking this limitation.

Full counts, delays, off-episode observations, per-profile results and Python/browser parity on 69,675 actual stress frames are recorded in `stress_benchmark_v23.json`. Fresh confirmation counts are in `confirmation_v23.json`. `prepare_test_v23.py` re-fits the frozen selected model exactly and uses sklearn for parity; `evaluate_v23.js` is the same JavaScript inference logic used by the app.

## Real-world evaluation gate

Before any real vehicular project claim, collect consented read-only recordings and documented signal units; validate across vehicles, environmental conditions and measurement error with independent domain review. Evaluate alarms using ground-truth events and uncertainty; do not use these synthetic metrics to make safety/maintenance decisions. No actual OBD-II connection or real vehicle tests were performed.
