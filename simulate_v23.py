"""Diverse fictional development trajectories, never real vehicle measurements."""
import math
import random
from simulate import FIELDS, write_csv

PROFILES = {
    "city": (12, 67, 25, 35, 76, 95, 4.5),
    "highway": (64, 125, 12, 21, 87, 101, 3.4),
    "mixed": (15, 105, 20, 34, 83, 99, 5.0),
    "grade": (25, 92, 24, 38, 88, 103, 4.5),
    "cold": (0, 66, 20, 36, 45, 72, 3.6),
}
FAULTS = ("normal", "brake", "rpm", "thermal", "subtle", "range", "repeat")


def generate(seed, profile, fault="normal", seconds=140):
    rng = random.Random(seed)
    low, high, rlow, rhigh, clow, chigh, rate = PROFILES[profile]
    speed = rng.uniform(low, high)
    target = speed
    base_ratio = rng.uniform(rlow, rhigh)
    ratio = base_ratio
    temp = rng.uniform(clow, chigh)
    equilibrium = rng.uniform(87, 98) if profile == "cold" else rng.uniform(clow, chigh)
    step = rng.uniform(.55, 1.65)
    start = rng.uniform(32, 76)
    duration = rng.uniform(15, 27) if fault in ("subtle", "thermal", "repeat") else rng.uniform(7, 13)
    data, labels = [], []
    t = 0.
    next_target = next_gear = 0.
    frozen = None
    first_speed = None
    while t < seconds:
        dt = min(1.85, max(.35, step + rng.uniform(-.28, .28)))
        if t >= next_target:
            target = 0 if profile in ("city", "cold") and rng.random() < .22 else rng.uniform(low, high)
            next_target = t + rng.uniform(9, 26)
        if t >= next_gear:
            ratio = base_ratio * rng.uniform(.82, 1.23)
            next_gear = t + rng.uniform(7, 23)
        speed = max(0, min(135, speed + max(-rate, min(rate, (target - speed) * .22)) * dt + rng.gauss(0, .32)))
        effective = 0.8 * ratio + 0.2 * base_ratio
        rpm = max(650, 720 + speed * effective + 110 * math.sin(t/6) + rng.gauss(0, 75))
        heating = (equilibrium - temp) * (.012 if profile == "cold" else .018)
        temp += max(-.32, min(.40, heating)) * dt + rng.gauss(0, .19)
        s, r, c = speed, rpm, temp
        u = t - start
        active = fault != "normal" and 0 <= u < duration
        if active:
            if fault == "brake":
                if first_speed is None:
                    first_speed = max(speed, 44)
                s = max(0, first_speed - (u + dt) * rng.uniform(8.5, 16.0))
                r = max(670, 720 + s * effective + rng.gauss(0, 75))
            elif fault == "rpm":
                r = max(500, rpm + math.sin(u*4) * rng.uniform(950, 1800))
            elif fault == "thermal":
                c = temp + min(28, (u+dt) * rng.uniform(.9, 1.55))
            elif fault == "subtle":
                ramp = min(1., (u + dt) / 5)
                r = rpm + ramp * rng.uniform(450, 1050)
                c = temp + ramp * rng.uniform(4, 9)
            elif fault == "range":
                if len(data) % 3 == 0: r = 10500
                elif len(data) % 3 == 1: s = -12
                else: c = 160
            elif fault == "repeat":
                if frozen is None:
                    frozen = (max(s, 12), r, c)
                s, r, c = frozen
        data.append(dict(zip(FIELDS, (round(t, 4), round(s, 2), round(r, 2), round(c, 2)))))
        labels.append(active)
        t += dt
    return data, labels


if __name__ == "__main__":
    from pathlib import Path
    p = Path(__file__).resolve().parent / "samples"
    for i, (profile, fault) in enumerate((("cold", "normal"), ("highway", "normal"),
        ("grade", "thermal"), ("city", "rpm"), ("mixed", "subtle"), ("highway", "repeat"))):
        rows, _ = generate(81000 + i * 17, profile, fault)
        write_csv(p / f"v23_{profile}_{fault}.csv", rows)
