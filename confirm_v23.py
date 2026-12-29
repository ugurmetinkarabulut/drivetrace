"""Second, untouched seed group to examine a stricter validation-only threshold.

The stronger validation constraint is chosen after observing distribution shift on
the first stress set; reported policy comparisons therefore use fresh trajectories.
No confirmation labels are used in policy selection.
"""
import json
from pathlib import Path
from stress_v23 import trajectory, PROFILES, CASES

ROOT=Path(__file__).resolve().parent
if __name__=="__main__":
    selection=json.loads((ROOT/"reports"/"selection_v23.json").read_text())
    selected=selection["selected"]
    # Same frozen trees. Tighter dev-only eligibility (<=1/60 normal alerts),
    # maximize dev recall, then choose lower FAR and stricter quantile.
    pool=[c for c in selection["candidates"] if c["variant"]==selected["variant"] and c["calibration"]["flagged"]<=1]
    if not pool:raise RuntimeError("No strict candidate satisfies calibration constraint")
    cautious=max(pool,key=lambda c:(c["development"]["localized"],-c["calibration"]["flagged"],c["quantile"]))
    policy={"selection":"Cautious threshold selected by <=1/60 normal dev calibration alarms, max labeled development recall; no stress/confirmation scores used for threshold",
            "default":"cautious","sensitive":selected,"cautious":cautious}
    (ROOT/"reports"/"policy_v23.json").write_text(json.dumps(policy,indent=2)+"\n")
    (ROOT/"assets"/"policy_v23.js").write_text("globalThis.DT_POLICY_V23 = "+json.dumps(policy,separators=(",",":"))+";\n")
    tests=[]
    for i,profile in enumerate(PROFILES):
        for j,case in enumerate(CASES):
            for k in range(8): # 336 new trips, 48 normal
                seed=180000+i*10000+j*100+k
                rows,labels=trajectory(seed,profile,case)
                tests.append({"seed":seed,"profile":profile,"case":case,"rows":rows,"labels":labels})
    (ROOT/"reports"/"confirm_input_v23.json").write_text(json.dumps(tests,separators=(",",":"))+"\n")
    print("Frozen cautious policy",cautious["threshold"],"and",len(tests),"new confirmation trajectories.")
