"""Deterministic fictional telemetry generator. No vehicle data or connection."""
import csv
import random
import math
from pathlib import Path

FIELDS = ("timestamp", "speed", "rpm", "coolant")
SCENARIOS = ("normal", "braking", "rpm_oscillation", "thermal", "sensor", "subtle")
DESCRIPTIONS = {
    "normal": "Normal mixed driving",
    "braking": "Sudden deceleration",
    "rpm_oscillation": "Erratic engine speed",
    "thermal": "Sustained temperature rise",
    "sensor": "Implausible sensor readings",
    "subtle": "Subtle RPM / temperature shift",
}


def generate(seed, scenario="normal", length=120):
    """Return (rows, boolean sample labels) for one independent synthetic trip."""
    if scenario not in SCENARIOS or length < 90:
        raise ValueError("Unknown scenario or trip too short")
    rng = random.Random(seed)
    speed = rng.uniform(15, 70)
    coolant = rng.uniform(83, 94)
    direction = rng.uniform(0, math.tau)
    target = rng.uniform(35, 100)
    gear_factor = rng.uniform(17.0, 27.0)
    start = rng.randint(32, 59)
    duration = rng.randint(8, 15)
    if scenario in ("thermal", "subtle"):
        duration = rng.randint(22, 31)
    data, labels = [], []
    for t in range(length):
        if t % 15 == 0:
            target = rng.uniform(12, 115)
        speed += max(-5.5, min(5.5, (target - speed) * .16)) + rng.gauss(0, .65)
        speed = max(0, min(125, speed))
        coolant += (rng.uniform(89, 98) - coolant) * .025 + rng.gauss(0, .27)
        rpm = 780 + speed * gear_factor + 90 * math.sin(t / 8 + direction) + rng.gauss(0, 100)
        s, r, c = speed, max(650, rpm), coolant
        u = t - start
        abnormal = scenario != "normal" and 0 <= u < duration
        if abnormal:
            if scenario == "braking":
                # Three abrupt drops, followed by recovery at the end of injection.
                s = max(0, speed - min(1.0, (u + 1) / 3) * rng.uniform(37, 49))
                r = max(700, 780 + s * gear_factor + rng.gauss(0, 90))
            elif scenario == "rpm_oscillation":
                r = max(500, rpm + (1 if u % 2 else -1) * rng.uniform(1400, 2200))
            elif scenario == "thermal":
                c = coolant + min(36, (u + 1) * rng.uniform(1.5, 1.9))
            elif scenario == "sensor":
                if u % 3 == 0:
                    r = 14000 + rng.uniform(0, 800)
                elif u % 3 == 1:
                    c = 185 + rng.uniform(0, 10)
                else:
                    s = -30 - rng.uniform(0, 10)
            elif scenario == "subtle":
                r = rpm + rng.uniform(1000, 1250)
                c = coolant + rng.uniform(7, 10)
        data.append(dict(zip(FIELDS, (float(t), round(s, 2), round(r, 2), round(c, 2)))))
        labels.append(abnormal)
    return data, labels


def write_csv(path, rows):
    with open(path, "w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=FIELDS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


if __name__ == "__main__":
    root = Path(__file__).resolve().parent / "samples"
    for i, scenario in enumerate(SCENARIOS):
        # The subtle demo uses a separately selected illustrative seed; never part of evaluation.
        seed = 82000 if scenario == "subtle" else 81001 + i * 47
        write_csv(root / f"v2_{scenario}.csv", generate(seed, scenario)[0])
