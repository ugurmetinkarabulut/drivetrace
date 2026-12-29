# DriveTrace – Telemetry Lab

**v2.3.0 | Offline, explainable vehicle telemetry research**

Replay recorded speed, RPM and coolant signals; inspect each experimental rule or ML observation, compare thresholds, and export its numerical evidence. Built-in logs, training data and all benchmark recordings are fictional synthetic data. DriveTrace is **not** a vehicle diagnostic, roadworthiness, driver-monitoring or safety-warning system. It has no OBD-II, CAN, ECU or live vehicle connection.

## Try it

Clone or download the repository and open **`index.html`** in a browser. No installation, server, database, API key or network connection is needed for the pre-trained app.

- Choose from **19 synthetic logs**, including cold start, high-load driving, variable sampling, repeated frames and subtle anomalies. Play, pause, scrub and change replay speed.
- Select an experimental **Cautious** (default) or **Sensitive** ML threshold. The underlying trained forest and raw score stay the same; the threshold and episodes change.
- Click a detected event to see measured values, trigger criterion, duration and evidence. ML events include median-replacement sensitivity probes against a fictional normal reference group. These are feature sensitivity measurements, **not causal explanations of a mechanical failure**.
- Import your own numeric CSV locally, optionally save up to five sessions on this browser, filter observations and export a multipage PDF containing the event explanations. No upload occurs.
- The evaluation view shows per-scenario and per-profile stress results, a separate threshold confirmation test and the prior V2.2 regression. Normal false alarms remain visible.
- The previous 2.2 application is preserved at `index_v22.html` (same source as the last release); V1 remains `demo.html`.

## What changed?

| Version | Features |
|---|---|
| 2.0 | Telemetry dashboard, CSV import, local saved history, PDF reports |
| 2.1 | Transparent coolant, thermal rise, braking, RPM, range and timestamp-gap rules |
| 2.2 | Normal-only Isolation Forest, browser inference, held-out synthetic baseline |
| 2.3 | Diverse training profiles; causal time-window features; new repeated-frame quality check; time-aware model alerts; measured event evidence; two calibration policies and independent-generator stress tests |

### Data and limitations

Input: `timestamp,speed,rpm,coolant` (seconds, km/h, RPM, °C). Timestamp must be strictly increasing and nonnegative. CSV limit: 20,000 readings, 4 MB. Invalid/non-finite data are rejected; finite implausible sensor values are marked as quality observations. Gaps over 2 seconds break derivative and model history; no interpolation. The estimated distance uses only adjacent plausible speed readings.

The legacy rules remain illustrative, not manufacturer-specific service thresholds. A new repeated-frame check flags all three reported readings being exactly identical while speed is reported above 5 km/h for at least eight observed seconds and five readings. It does not infer a physical defect. See [V2.3 model card](reports/MODEL_CARD_V23.md).

## Measured results (synthetic; not field accuracy)

Forty Isolation Forest trees were trained on **34,318 context-feature rows from 250 normal synthetic drives** across five development profiles. A separate set of 60 normal calibration drives and 200 labeled development drives selected the contextual model and sensitive threshold. The final stress family uses independently authored interpolated trajectories and new seed groups.

**First stress test — 504 trips (72 normal; 432 injected episodes)**

| Detector | Detected during episode | Normal trips with non-gap alarm |
|---|---:|---:|
| V2.2 combined | 335/432 (77.5%) | 58/72 |
| V2.3 rules + quality alone | 314/432 (72.7%) | 0/72 |
| V2.3 model alone, sensitive | 208/432 (48.1%) | 20/72 |
| V2.3 combined, sensitive | **419/432 (97.0%)** | **20/72** |

Part of the combined improvement comes from a new repeated-frame quality rule (72/72 repeated-frame episodes detected versus 3/72 by the prior combined system); it is not all attributable to machine learning. The new model alone improved localized recall from 198 to 208 episodes and reduced normal alarms from 58 to 20. ML false alarms remain substantial in high-load and cold-start cases; model warnings are not suitable for operational decisions.

**Fresh confirmation — 336 different trips (48 normal; 288 injected episodes)**

| Detector | Detected during episode | Normal trips with non-gap alarm |
|---|---:|---:|
| V2.2 combined | 221/288 (76.7%) | 36/48 |
| V2.3 sensitive | 284/288 (98.6%) | 13/48 |
| V2.3 cautious (default) | 279/288 (96.9%) | 12/48 |

After observing first-test distribution shift, the stricter threshold was selected solely from the already frozen development calibration/selection table (at most 1/60 normal calibration alarms, maximum labeled development recall). Confirmation uses a fresh seed group. This is a labeled threshold-selection ablation, not a new fitted model. Benign time gaps are counted separately as truthful data-quality events, not false anomaly alarms.

Original V2.2 regression: V2.2 combined 148/150 vs V2.3 sensitive 150/150, both 0/30 normal alarm trips. Python and browser scores on the main new stress set agree on **69,675 valid frames** (max absolute error ~2.22e−16).

Metrics: [stress benchmark](reports/stress_benchmark_v23.json), [confirmation](reports/confirmation_v23.json), [candidate selection](reports/selection_v23.json), [policy selection](reports/policy_v23.json). Previous V2.2 results remain in [benchmark.json](reports/benchmark.json).

## Reproduce on CPU

Runtime is plain HTML/CSS/JS; retraining requires Python and scikit-learn.

```bash
python -m venv .venv
# Activate .venv using the command for your OS.
python -m pip install -r requirements-train.txt

# V2.3 independent development and stress experiments:
python simulate_v23.py
python stress_v23.py --demos
python build_samples_v23.py
python train_v23.py
python prepare_test_v23.py
node evaluate_v23.js
python confirm_v23.py
node evaluate_policy_v23.js

python -m unittest -v
node --test tests/engine.test.js tests/engine_v23.test.js
```

The large generated intermediate fixtures are ignored in Git; scripts regenerate them. The deployed models contain only tree nodes and reference statistics (no serialized pickle). Original V2.2 reproducibility: `python simulate.py && python build_samples.py && python train_model.py && node evaluate_model.js`.

Optional browser QA: install Python Playwright and point `CHROMIUM_PATH` to a local Chromium binary, then `python tests/browser_v23.py` (V2.3) and `python tests/browser_smoke.py` (archived V2.2). Both are tested as offline file entries without HTTP traffic.

## Future work

Any V3.0 live telemetry research must begin with consented read-only recordings and vehicle-specific manufacturer guidance. Do not send ECU commands or control a vehicle. The current project does not establish real-world sensitivity, specificity or safety.
