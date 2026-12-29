"""Separate synthetic stress generator, deliberately unlike the development simulator.

Stress trajectories use control-point interpolation, sample jitter and atypical
vehicle profiles. This file is frozen before model selection; no final labels
are consumed by train_v23.py.
"""
import math
import random
import json
from pathlib import Path
from simulate import FIELDS, write_csv

PROFILES = ("stop_go", "cruise", "high_load", "cold_start", "low_speed", "variable_sampling")
CASES = ("normal", "brake", "rpm", "thermal", "subtle", "range", "repeat")
PROFILE_NAMES = {"stop_go":"Stop and go", "cruise":"Steady cruise", "high_load":"High-load / high-RPM", "cold_start":"Cold start", "low_speed":"Low-speed / idle", "variable_sampling":"Variable sampling"}
ROOT = Path(__file__).resolve().parent


def trajectory(seed, profile, case, seconds=150):
    rng = random.Random(seed)
    cfg = {
        "stop_go": ([0, 46, 58, 4, 0, 65, 21, 0, 49, 22], 27., 91., 6.),
        "cruise": ([67, 89, 106, 114, 84, 92, 121, 102, 81, 70], 18., 95., 8.),
        "high_load": ([26, 70, 92, 86, 42, 101, 64, 110, 60, 40], 37., 102., 7.),
        "cold_start": ([0, 12, 33, 39, 4, 53, 66, 44, 21, 0], 33., rng.uniform(32, 55), 8.),
        "low_speed": ([0, 9, 4, 17, 0, 19, 6, 0, 12, 4], 23., 86., 4.),
        "variable_sampling": ([30, 38, 87, 69, 31, 105, 71, 42, 85, 33], 21., 96., 6.)
    }
    knots, ratio, base_temp, variation = cfg[profile]
    knots = [max(0, min(138, x+rng.uniform(-variation, variation))) for x in knots]
    ratio *= rng.uniform(.86, 1.13)
    offset = rng.uniform(-4, 4)
    interval = seconds / (len(knots)-1)
    onset = rng.uniform(45, 72)
    duration = rng.uniform(22, 32) if case in ("thermal", "subtle", "repeat") else rng.uniform(7, 13)
    magnitude = rng.uniform(.8, 1.2)
    data, labels = [], []
    t, frozen, brake_origin = 0., None, None
    while t < seconds:
        # Smooth control-point trajectory, unlike the training random target process.
        k = min(len(knots)-2, int(t/interval))
        frac = (t-k*interval)/interval
        ease = (1-math.cos(math.pi*frac))/2
        speed = max(0, min(145, knots[k]*(1-ease)+knots[k+1]*ease+rng.uniform(-.45,.45)))
        gear = (1+.12*math.sin(t/8+seed%7)+.07*math.cos(t/3.5))
        rpm = max(680, 780+speed*ratio*gear+65*math.sin(t/1.8)+rng.uniform(-65,65))
        # Normal high-load and cold-start temperatures vary naturally and can
        # differ considerably from the original v2.2 warm training population.
        if profile == "cold_start":
            temp = base_temp + (95-base_temp)*(1-math.exp(-t/100))
        else:
            temp = base_temp + offset + 2.5*math.sin(t/34+seed%5) + 1.15*math.sin(t/10)
        temp += rng.uniform(-.22,.22)
        u=t-onset
        active=case!="normal" and 0 <= u < duration
        if active:
            if case=="brake":
                if brake_origin is None: brake_origin=max(40,speed)
                speed=max(0,brake_origin - (u+.4)*rng.uniform(10.8,18.5)*magnitude)
                rpm=max(680,780+speed*ratio*gear)
            elif case=="rpm":
                rpm=max(500,rpm+math.sin(u*5.0)*1450*magnitude)
            elif case=="thermal":
                temp+=min(34,(u+.2)*rng.uniform(.8,1.6)*magnitude)
            elif case=="subtle":
                ramp=min(1,(u+.5)/7)
                rpm+=ramp*rng.uniform(620,1140)*magnitude
                temp+=ramp*rng.uniform(4.5,9.5)*magnitude
            elif case=="range":
                which=len(data)%3
                if which==0: rpm=10500
                elif which==1: speed=-14
                else: temp=168
            elif case=="repeat":
                if frozen is None:frozen=(max(speed,10),rpm,temp)
                speed,rpm,temp=frozen
        data.append(dict(zip(FIELDS,(round(t,4),round(speed,2),round(rpm,2),round(temp,2)))))
        labels.append(active)
        # A few known benign missing intervals, not fault labels. Quality flags
        # are measured separately; no invalid derivatives cross these intervals.
        if profile=="variable_sampling":
            dt=rng.choice([.35,.5,.75,1.2,1.8])
            if len(data)%51==0 and not active: dt=3.9
        else:
            dt=rng.uniform(.45,1.65)
        t+=dt
    return data,labels


def all_cases():
    for i,profile in enumerate(PROFILES):
        for j,case in enumerate(CASES):
            for k in range(12):  # 504 untouched stress trips, 72 normal
                seed=70000+i*10000+j*100+k
                rows,labels=trajectory(seed,profile,case)
                yield {"seed":seed,"profile":profile,"case":case,"rows":rows,"labels":labels}


if __name__=="__main__":
    import sys
    if "--demos" in sys.argv:
        for i,(profile,case) in enumerate((("cold_start","normal"),("high_load","thermal"),
             ("variable_sampling","normal"),("cruise","repeat"),("stop_go","subtle"))):
            data,_=trajectory(150000+i*101,profile,case)
            write_csv(ROOT/"samples"/f"stress_{profile}_{case}.csv",data)
    else:
        (ROOT/"reports"/"stress_input_v23.json").write_text(json.dumps(list(all_cases()),separators=(",",":"))+"\n")
