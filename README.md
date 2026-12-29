# DriveTrace – Telemetry Lab

**v2.2.0 | Offline automotive telemetry analysis research**

DriveTrace takes a recorded stream of four vehicle signals, replays it in a local browser, and compares transparent anomaly rules with a genuinely trained, compact **Isolation Forest**. The built-in driving logs and all model training and evaluation are synthetic. This is **not** a vehicle diagnostic, roadworthiness, driver-monitoring, or safety-warning system. It has no vehicle, OBD-II, CAN or ECU connection.

## Try it

Clone or download the repository and open **`index.html`** in a desktop browser. No server, database, API key, installation, or network connection is needed to use the pre-trained browser app. The original `demo.html` and `drivetrace.py` remain intact and available through the V1 replay link.

- Replay or scrub eight built-in drive logs. Pause, reset or change speed.
- View recorded speed, RPM, coolant temperature and learned anomaly score; event markers seek to the triggering reading.
- Import your own CSV (four comma-separated numeric columns, up to 20,000 readings and 4 MB). It is labelled **unverified** and stays in the browser. Explicitly save up to five sessions locally, or remove them. Browser storage support depends on the browser and file-origin policy.
- Filter rule, data-quality or ML events; show events through the cursor or across the whole trip.
- Export a real multipage PDF with the session summary, data source, full event log, and limitations.
- Open the **Model evaluation** view to see measured held-out results and download the metrics JSON.

## V2 progression

| Version | Implemented |
|---|---|
| 2.0 | Responsive dark telemetry dashboard, four signal plots, timeline, CSV import, local saved history, actual PDF export |
| 2.1 | Sustained coolant threshold, rising temperature, abrupt braking, large consecutive RPM changes, implausible sensor ranges and telemetry-gap checks |
| 2.2 | Normal-only Isolation Forest, separate normal calibration, exported browser inference trees, side-by-side rule/ML evaluation |

### CSV format

```csv
timestamp,speed,rpm,coolant
0,40,1500,90
1,42,1550,91
2,41,1530,92
```

Timestamp is elapsed seconds (nonnegative and strictly increasing), speed is km/h, RPM is revolutions/minute, and coolant temperature is °C. Empty/non-finite numeric values are rejected. Finite but implausible sensor values are accepted so data-quality issues can be shown. The conservative illustrative bounds are speed 0–300, RPM 0–9000, coolant −40–150 °C. An interval exceeding 2 seconds is marked missing; it is not interpolated, and distance/rate/ML scoring do not bridge it. Distance is approximate trapezoidal integration over valid adjacent readings.

The original overheat rule remains once per observed episode of at least five consecutive seconds at or above 110 °C. All rules are illustrative research settings, **not manufacturer specifications**. See [model card](reports/MODEL_CARD.md) for the full definitions.

## Measured synthetic evaluation

120 normal training trips (14,280 feature rows), 36 different normal calibration trips (4,284 rows), and **180 final trips** (30 normal and 30 per injected anomaly scenario) use disjoint seed ranges. No anomaly labels or final-test data are used to train or calibrate the model. The primary metric is detection **during the actual injected anomaly interval**, not merely any alarm in a trip.

| System | Detected during episode (150) | Normal false-alarm trips (30) |
|---|---:|---:|
| Rules + data quality | 120/150 (80.0%) | 0/30 |
| Learned model alone | 64/150 (42.7%) | 0/30 |
| Combined | **148/150 (98.7%)** | **0/30** |

The learned model is useful for a complementary synthetic pattern missed by the rules: 28/30 subtle anomalies. It is weaker than rules for other scenarios, and deliberately excludes implausible readings. On the separate calibration set it emitted an alarm in 2/36 normal trips. Browser scores match Python scikit-learn scores across 21,024 valid test frames (maximum absolute error ~1.11e−16).

These are results on one fictional generator family with different seeds, not real-road or manufacturer validation. The score is **not a probability**. See [full metrics](reports/benchmark.json) and [model card](reports/MODEL_CARD.md).

## Reproduce

Runtime uses plain HTML, CSS and JavaScript. Python and scikit-learn are only required to retrain.
```bash
python -m venv .venv
# Activate the virtual environment for your platform, then:
python -m pip install -r requirements-train.txt
python simulate.py
python build_samples.py
python train_model.py
node evaluate_model.js
python -m unittest -v
node --test tests/engine.test.js
```

The fixed random seeds, simulator, training script, compact model JSON/JS and evaluation script are included. The generated intermediate `reports/test_fixture.json` is ignored; rerun training to regenerate it. No pickle deserialization at inference.

Optional browser QA (Python Playwright and a local Chromium executable):
```bash
python -m pip install playwright
# Set CHROMIUM_PATH to your Chromium binary (default /usr/bin/chromium)
python tests/browser_smoke.py
```
This exercises the offline file entry point, import, playback, export, storage, model view, mobile viewport, and legacy route without sending data to a server.

Legacy regeneration: `python3 drivetrace.py samples/normal_drive.csv samples/overheat_demo.csv -o demo.html`.

## Next step

Read-only real telemetry collection and validation against vehicle-specific documentation and consented recordings could be future research. No automated vehicle controls are planned for this prototype.
