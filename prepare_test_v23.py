"""Only after the selection artifact is fixed: create untouched stress and legacy comparison fixtures.
Re-fit the selected model with the same development-only training seeds, then
score stress vectors using sklearn independently of the browser implementation.
"""
import json
import numpy as np
from sklearn.ensemble import IsolationForest
from pathlib import Path
from simulate import generate, SCENARIOS
from train_v23 import cases, frames, score_trips, export_trees
from stress_v23 import all_cases
ROOT=Path(__file__).resolve().parent

if __name__=="__main__":
    artifact=json.loads((ROOT/"assets"/"model_v23.json").read_text())
    contextual=artifact["contextual"]
    train=list(cases(41000,50,("normal",)))
    x=[v for trip in train for v in frames(trip["rows"],contextual) if v is not None]
    clf=IsolationForest(n_estimators=40,max_samples=192,random_state=2027,n_jobs=1)
    clf.fit(np.asarray(x,dtype=np.float32))
    if export_trees(clf)!=artifact["trees"]:
        raise RuntimeError("Selected model tree reproduction mismatch")
    stress=list(all_cases())
    scores=score_trips(clf,stress,contextual)
    for trip,score in zip(stress,scores):trip["pythonScores"]=score
    (ROOT/"reports"/"stress_input_v23.json").write_text(json.dumps(stress,separators=(",",":"))+"\n")
    legacy=[]
    for i,k in enumerate(SCENARIOS):
        for j in range(30):
            seed=30000+i*1000+j
            rows,labels=generate(seed,k)
            legacy.append({"seed":seed,"scenario":k,"rows":rows,"labels":labels,"profile":"v22 generator"})
    (ROOT/"reports"/"v23_legacy_fixture.json").write_text(json.dumps(legacy,separators=(",",":"))+"\n")
    print(f"Independent stress scoring: {len(stress)} trips; original regression: {len(legacy)} trips; selected trees reproduced exactly.")
