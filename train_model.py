"""Train an Isolation Forest on normal-only synthetic trips; calibrate on other normal trips.
Export inference trees as JSON, not pickle. Test trip labels are never used for training.
"""
import json
from pathlib import Path
import numpy as np
from sklearn.ensemble import IsolationForest
from simulate import generate, SCENARIOS

ROOT = Path(__file__).resolve().parent
FEATURES = ["speed", "rpm", "coolant", "accel", "rpmRate", "tempRate", "rpmPerSpeed"]


def valid(p):
    return 0 <= p["speed"] <= 300 and 0 <= p["rpm"] <= 9000 and -40 <= p["coolant"] <= 150


def extract(p, prev):
    dt = p["timestamp"] - prev["timestamp"]
    if not valid(p) or not valid(prev) or not 0 < dt <= 2:
        return None
    return [p["speed"], p["rpm"], p["coolant"], (p["speed"] - prev["speed"]) / 3.6 / dt,
            (p["rpm"] - prev["rpm"]) / dt, (p["coolant"] - prev["coolant"]) / dt,
            p["rpm"] / (p["speed"] + 25)]


def vectors(rows):
    return [x for a, b in zip(rows, rows[1:]) if (x := extract(b, a)) is not None]


def score_trip(model, rows):
    valid_rows = [(i, extract(b, a)) for i, (a, b) in enumerate(zip(rows, rows[1:]), 1)]
    ids = [i for i, x in valid_rows if x is not None]
    out = [None] * len(rows)
    if ids:
        scores = -model.score_samples([x for _, x in valid_rows if x is not None])
        for i, score in zip(ids, scores):
            out[i] = float(score)
    return out


def consecutive(scores, threshold, count):
    run = 0
    for score in scores:
        run = run + 1 if score is not None and score >= threshold else 0
        if run >= count:
            return True
    return False


def main():
    train_seeds = range(10000, 10120)
    calibration_seeds = range(20000, 20036)
    train = [v for seed in train_seeds for v in vectors(generate(seed)[0])]
    model = IsolationForest(n_estimators=32, max_samples=128, random_state=2026, n_jobs=1)
    model.fit(train)
    calibration = [score_trip(model, generate(seed)[0]) for seed in calibration_seeds]
    pool = np.array([v for trip in calibration for v in trip if v is not None])
    # A fixed 99th percentile over independent normal trips. The test split
    # is not consulted. Three consecutive scores suppress isolated spikes.
    threshold = float(np.quantile(pool, .99))
    trees = []
    for estimator in model.estimators_:
        t = estimator.tree_
        trees.append([
            [-1, int(t.n_node_samples[i])] if t.children_left[i] == -1 else
            [int(t.feature[i]), float(t.threshold[i]), int(t.children_left[i]), int(t.children_right[i])]
            for i in range(t.node_count)
        ])
    artifact = {
        "version": "2.2.0", "algorithm": "Isolation Forest", "features": FEATURES,
        "threshold": threshold, "minConsecutive": 3, "maxSamples": 128, "trees": trees,
        "training": {"trips": len(train_seeds), "frames": len(train), "seedStart": 10000,
                     "calibrationTrips": len(calibration_seeds), "calibrationFrames": len(pool),
                     "calibrationSeedStart": 20000, "quantile": .99,
                     "calibrationFalseAlarmTrips": sum(consecutive(s, threshold, 3) for s in calibration)}
    }
    path = ROOT / "assets" / "model.json"
    path.write_text(json.dumps(artifact, separators=(",", ":")) + "\n")
    (path.parent / "model.js").write_text("globalThis.DT_MODEL = " + path.read_text().strip() + ";\n")
    fixtures = []
    # Entirely separate from training and calibration; reused for JS parity and metrics.
    for k, kind in enumerate(SCENARIOS):
        for j in range(30):
            seed = 30000 + k * 1000 + j
            rows, labels = generate(seed, kind)
            fixtures.append({"scenario": kind, "seed": seed, "rows": rows, "labels": labels,
                             "pythonScores": score_trip(model, rows)})
    out = ROOT / "reports" / "test_fixture.json"
    out.write_text(json.dumps(fixtures, separators=(",", ":")) + "\n")
    print(f"Trained {len(train)} frames from {len(train_seeds)} normal trips; threshold {threshold:.4f}; "
          f"calibration trip alarms={artifact['training']['calibrationFalseAlarmTrips']}/{len(calibration_seeds)}; "
          f"{len(fixtures)} held-out test trips serialized for evaluation.")


if __name__ == "__main__":
    main()
