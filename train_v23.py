"""Train candidate normal-only Isolation Forests on diverse synthetic development profiles.
Selection uses only separate development calibration/validation trips. The stress
generator is deliberately not imported or evaluated by this script.
"""
import json
import numpy as np
from sklearn.ensemble import IsolationForest
from pathlib import Path
from simulate_v23 import generate, PROFILES
from features_v23 import frames, reference_key, RAW_FEATURES, CONTEXT_FEATURES

ROOT=Path(__file__).resolve().parent
QUANTILES=(.95,.97,.98,.99,.995,.998)
MIN_COUNT=3
MIN_SECONDS=1.8
DEV_FAULTS=("brake","rpm","thermal","subtle")


def cases(seed_start, n, faults):
    for i, profile in enumerate(PROFILES):
        for j, fault in enumerate(faults):
            for k in range(n):
                seed=seed_start+i*1000+j*100+k
                rows,labels=generate(seed,profile,fault)
                yield {"rows":rows,"labels":labels,"profile":profile,"fault":fault,"seed":seed}


def score_trips(model, trips, contextual):
    # Score one matrix, then scatter scores to original frame index.
    vectors, indices, scores = [], [], []
    for j, trip in enumerate(trips):
        f=frames(trip["rows"],contextual)
        scores.append([None]*len(f))
        for i,x in enumerate(f):
            if x is not None:
                vectors.append(x);indices.append((j,i))
    values=-model.score_samples(np.asarray(vectors,dtype=np.float32))
    for (j,i),score in zip(indices,values):scores[j][i]=float(score)
    return scores


def alarms(rows, scores, threshold):
    start=None;count=0;emitted=False;found=[]
    for i, score in enumerate(scores):
        if score is None or score < threshold:
            start=None;count=0;emitted=False;continue
        if start is None:start=i
        count+=1
        if not emitted and count>=MIN_COUNT and rows[i]["timestamp"]-rows[start]["timestamp"]>=MIN_SECONDS:
            found.append(i);emitted=True
    return found


def evaluate(scores, trips, threshold):
    hits=flags=0
    for s,trip in zip(scores,trips):
        event_ids=alarms(trip["rows"],s,threshold)
        flags+=bool(event_ids)
        hits+=any(trip["labels"][i] for i in event_ids)
    return {"trips":len(trips),"flagged":flags,"localized":hits}


def export_trees(model):
    output=[]
    for estimator in model.estimators_:
        t=estimator.tree_
        output.append([[-1,int(t.n_node_samples[i])] if t.children_left[i]==-1 else
            [int(t.feature[i]),float(t.threshold[i]),int(t.children_left[i]),int(t.children_right[i])]
            for i in range(t.node_count)])
    return output


def make_reference(train):
    groups={}
    for x in train:groups.setdefault(reference_key(x),[]).append(x)
    def stats(x):
        q=np.quantile(np.asarray(x),[.1,.5,.9],axis=0)
        return {"count":len(x),"p10":q[0].tolist(),"median":q[1].tolist(),"p90":q[2].tolist()}
    return {"global":stats(train),"buckets":{k:stats(v) for k,v in groups.items() if len(v)>=30}}


def main():
    train=list(cases(41000,50,("normal",))) # 250 normal trips
    calibration=list(cases(51000,12,("normal",))) # 60 different normal trips
    development=list(cases(61000,10,DEV_FAULTS)) # 200 labelled dev trips, separate from final
    candidates=[]
    by_variant={}
    for name in ("diverse_raw","diverse_context"):
        contextual=name.endswith("context")
        x=[v for trip in train for v in frames(trip["rows"],contextual) if v is not None]
        clf=IsolationForest(n_estimators=40,max_samples=192,random_state=2027,n_jobs=1)
        clf.fit(np.asarray(x,dtype=np.float32))
        cal_scores=score_trips(clf,calibration,contextual)
        dev_scores=score_trips(clf,development,contextual)
        qpool=[v for trip in cal_scores for v in trip if v is not None]
        by_variant[name]=(clf,x,contextual)
        for q in QUANTILES:
            threshold=float(np.quantile(qpool,q))
            ca=evaluate(cal_scores,calibration,threshold)
            de=evaluate(dev_scores,development,threshold)
            candidates.append({"variant":name,"quantile":q,"threshold":threshold,
                "calibration":ca,"development":de,"trainFrames":len(x)})
    # Selection constraint fixed before final stress evaluation. If no candidate
    # is within 10% normal calibration trip false-alarm rate, pick lowest FAR.
    eligible=[c for c in candidates if c["calibration"]["flagged"]<=6]
    pool=eligible or candidates
    if eligible:
        chosen=max(pool,key=lambda c:(c["development"]["localized"],-c["calibration"]["flagged"],c["quantile"]))
    else:
        chosen=min(pool,key=lambda c:(c["calibration"]["flagged"],-c["development"]["localized"]))
    clf,x,contextual=by_variant[chosen["variant"]]
    artifact={"version":"2.3.0","algorithm":"Isolation Forest","variant":chosen["variant"],"features":CONTEXT_FEATURES if contextual else RAW_FEATURES,
        "contextual":contextual,"threshold":chosen["threshold"],"minConsecutive":MIN_COUNT,"minSeconds":MIN_SECONDS,
        "maxSamples":192,"trees":export_trees(clf),"reference":make_reference(x),
        "training":{"trips":len(train),"frames":len(x),"calibrationTrips":len(calibration),
                    "developmentTrips":len(development),"quantile":chosen["quantile"],
                    "calibrationFalseAlarmTrips":chosen["calibration"]["flagged"],"profileNames":list(PROFILES)}}
    out=ROOT/"assets"/"model_v23.json"
    out.write_text(json.dumps(artifact,separators=(",",":"))+"\n")
    (out.parent/"model_v23.js").write_text("globalThis.DT_MODEL_V23 = "+out.read_text().strip()+";\n")
    report={"selectionPolicy":"max development localized detection among candidates with <=6/60 normal calibration alarms; tie lower false alarms, then higher quantile",
            "trainProfiles":list(PROFILES),"candidates":candidates,"selected":chosen}
    (ROOT/"reports"/"selection_v23.json").write_text(json.dumps(report,indent=2)+"\n")
    print(json.dumps(report,indent=2))
    # Python inference parity on a separate slice of development/calibration,
    # not used to fit the model; stress scoring is verified by a separate script.
    fixture=[]
    for trip in calibration[:2]+development[:2]:
        f=frames(trip["rows"],contextual)
        fixture.append({"rows":trip["rows"],"features":f,"scores":score_trips(clf,[trip],contextual)[0]})
    (ROOT/"reports"/"parity_v23.json").write_text(json.dumps(fixture,separators=(",",":"))+"\n")


if __name__=="__main__":
    main()
