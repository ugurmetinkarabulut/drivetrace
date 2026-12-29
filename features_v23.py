"""Causally available feature vectors; mirrored in browser engine_v23.js."""
from statistics import median
from train_model import extract
from train_model import FEATURES as RAW_FEATURES

CONTEXT_FEATURES = RAW_FEATURES + ["rpmRatioDelta", "tempDelta", "recentRPMVolatility", "recentTempRate"]
WINDOW_SECONDS = 12
MAX_HISTORY = 40


def frames(rows, contextual=True):
    history = []
    out = []
    for i, p in enumerate(rows):
        raw = extract(p, rows[i-1]) if i else None
        if raw is None:
            out.append(None)
            history.clear()
            continue
        t = p["timestamp"]
        history = [h for h in history if 0 < t-h[0] <= WINDOW_SECONDS][-MAX_HISTORY:]
        if not contextual:
            out.append(raw)
        elif len(history) >= 3 and t-history[0][0] >= 2:
            past = [h[1] for h in history]
            recent = [h[1] for h in history if t-h[0] <= 5] + [raw]
            out.append(raw + [raw[6]-median(v[6] for v in past),
                              raw[2]-median(v[2] for v in past),
                              sum(abs(v[4]) for v in recent)/len(recent),
                              sum(v[5] for v in recent)/len(recent)])
        else:
            out.append(None)
        history.append((t,raw))
    return out


def reference_key(x):
    speed = x[0]
    group = 0 if speed < 20 else 1 if speed < 50 else 2 if speed < 90 else 3
    return f"{group}:{'cold' if x[2] < 70 else 'warm'}"
