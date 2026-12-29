/* DriveTrace 2.3 | Causal features, time-aware learned episodes and explainable evidence. */
(function(root,factory){
    const base=typeof module==="object"&&module.exports?require("./engine.js"):root.DriveTrace;
    const api=factory(base);
    if(typeof module==="object"&&module.exports)module.exports=api;else root.DriveTrace23=api;
})(globalThis, base=>{
    "use strict";
    const featureNames=[...base.features,"rpmRatioDelta","tempDelta","recentRPMVolatility","recentTempRate"];
    const qualityKinds=["gap","sensor","repeat"];
    const labels={
        speed:["Vehicle speed","km/h"],rpm:["Engine RPM","rpm"],coolant:["Coolant temperature","°C"],
        accel:["Acceleration","m/s²"],rpmRate:["RPM change","rpm/s"],tempRate:["Temperature change","°C/s"],
        rpmPerSpeed:["RPM / (speed + 25)","ratio"],rpmRatioDelta:["RPM ratio vs recent baseline","ratio"],
        tempDelta:["Coolant vs recent baseline","°C"],recentRPMVolatility:["Recent RPM volatility","rpm/s"],
        recentTempRate:["Recent temperature trend","°C/s"]};
    function median(values){
        const a=[...values].sort((a,b)=>a-b),n=a.length;
        return n%2?a[(n-1)/2]:(a[n/2-1]+a[n/2])/2;
    }
    function featureFrames(rows,contextual=true){
        const frames=[],rawFrames=[];let history=[];
        for(let i=0;i<rows.length;i++){
            const p=rows[i],raw=i?base.extract(p,rows[i-1]):null;
            rawFrames.push(raw);
            if(!raw){frames.push(null);history=[];continue;}
            const t=p.timestamp;
            history=history.filter(h=>t-h.t>0&&t-h.t<=12).slice(-40);
            if(!contextual)frames.push(raw);
            else if(history.length>=3&&t-history[0].t>=2){
                const past=history.map(h=>h.x);
                const recent=history.filter(h=>t-h.t<=5).map(h=>h.x).concat([raw]);
                frames.push([...raw,raw[6]-median(past.map(x=>x[6])),raw[2]-median(past.map(x=>x[2])),
                    recent.reduce((s,x)=>s+Math.abs(x[4]),0)/recent.length,
                    recent.reduce((s,x)=>s+x[5],0)/recent.length]);
            }else frames.push(null);
            history.push({t,x:raw});
        }
        return {frames,rawFrames};
    }
    function referenceKey(x){
        const s=x[0],b=s<20?0:s<50?1:s<90?2:3;
        return b+":"+(x[2]<70?"cold":"warm");
    }
    function counterfactual(frame,model){
        if(!frame||!model?.reference)return null;
        const bucket=referenceKey(frame);
        const range=model.reference.buckets[bucket]||model.reference.global;
        const baseScore=base.anomalyScore(frame,model);
        const probes=frame.map((actual,i)=>{
            const replaced=[...frame];replaced[i]=range.median[i];
            const difference=baseScore-base.anomalyScore(replaced,model);
            return {feature:model.features[i],label:labels[model.features[i]][0],unit:labels[model.features[i]][1],
                actual,referenceMedian:range.median[i],referenceLow:range.p10[i],referenceHigh:range.p90[i],
                scoreDrop:difference};
        }).sort((a,b)=>b.scoreDrop-a.scoreDrop);
        return {score:baseScore,threshold:model.threshold,referenceBucket:model.reference.buckets[bucket]?bucket:"global",
                referenceCount:range.count,factors:probes.filter(p=>p.scoreDrop>0.0001).slice(0,3),
                caveat:"Median replacement probes model sensitivity, not independent causal attribution. Features can be correlated; no vehicle diagnosis."};
    }
    const fixed=(x,n=2)=>Number(x.toFixed(n));
    function explainRule(e,rows,raw){
        const p=rows[e.index],prev=rows[e.index-1],span=p.timestamp-rows[e.startIndex].timestamp;
        const r=raw[e.index],window=rows.slice(e.startIndex,e.index+1);
        let measurements=[],criterion="",note="";
        switch(e.kind){
        case "overheat":
            criterion="Coolant ≥110 °C for at least 5 observed seconds.";
            measurements=[["Current coolant",p.coolant,"°C"],["Peak in episode",Math.max(...window.map(v=>v.coolant)),"°C"],["Observed exposure",fixed(span),"s"]];
            note="Illustrative threshold, not a vehicle-specific limit.";break;
        case "thermal":
            criterion="Temperature rate ≥0.8 °C/s across ≥4 observed seconds.";
            measurements=[["Current change",r?fixed(r[5]):null,"°C/s"],["Current coolant",p.coolant,"°C"],["Observed interval",fixed(span),"s"]];
            note="A temperature trend is not an identified mechanical fault.";break;
        case "braking":
            criterion="Observed deceleration ≤−3 m/s² between two plausible consecutive readings.";
            measurements=[["Deceleration",r?fixed(r[3]):null,"m/s²"],["Previous speed",prev?.speed??null,"km/h"],["Current speed",p.speed,"km/h"],["Time between",prev?fixed(p.timestamp-prev.timestamp):null,"s"]];
            note="Braking or speed changes may be intentional; not a driver or brake diagnosis.";break;
        case "rpm":
            criterion="At least three consecutive absolute RPM changes ≥850 rpm/s.";
            measurements=[["Current RPM change",r?fixed(r[4]):null,"rpm/s"],["Qualifying readings",window.length,"readings"],["Observed interval",fixed(span),"s"]];
            note="Gear shifts and legitimate load changes may also look unusual.";break;
        case "sensor":{
            criterion="Reading outside illustrative numeric plausibility bounds.";
            const bounds={speed:[0,300,"km/h"],rpm:[0,9000,"rpm"],coolant:[-40,150,"°C"]};
            for(const [k,[lo,hi,unit]] of Object.entries(bounds))
                if(p[k]<lo||p[k]>hi)measurements.push([labels[k][0],p[k],unit+" (bounds "+lo+"…"+hi+")"]);
            note="Range violation may reflect parsing, units or sensor problems; do not infer cause.";break;}
        case "gap":
            criterion="Consecutive timestamps separated by more than 2 seconds.";
            measurements=[["Missing interval",fixed(p.timestamp-prev.timestamp),"s"],["Previous reading time",prev.timestamp,"s"],["Current reading time",p.timestamp,"s"]];
            note="No interpolation or learned feature window bridges this gap.";break;
        case "repeat":
            criterion="All three readings exactly repeated while reported speed >5 km/h for ≥8 observed seconds and ≥5 readings.";
            measurements=[["Repeated duration",fixed(span),"s"],["Repeated readings",window.length,"readings"],["Reported speed",p.speed,"km/h"],["Reported RPM",p.rpm,"rpm"],["Reported coolant",p.coolant,"°C"]];
            note="Possible duplicate or held telemetry frames; a quality observation, not proof of a sensor fault.";break;
        }
        return {kind:e.kind,criterion,measurements,note};
    }
    function analyze(rows,model=null){
        const source=base.analyze(rows);
        const {frames,rawFrames}=featureFrames(rows,model?.contextual??false);
        const scores=frames.map(x=>base.anomalyScore(x,model));
        const events=source.events.map(e=>({...e,evidence:explainRule(e,rows,rawFrames)}));
        let start=null,count=0,emitted=false;
        let repeatStart=null,repeatEmitted=false;
        for(let i=0;i<rows.length;i++){
            const p=rows[i],prev=rows[i-1];
            const repeated=prev&&base.valid(prev)&&base.valid(p)&&p.timestamp-prev.timestamp<=2&&p.speed>5&&
                p.speed===prev.speed&&p.rpm===prev.rpm&&p.coolant===prev.coolant;
            if(!repeated){repeatStart=null;repeatEmitted=false;}
            else{
                if(repeatStart===null)repeatStart=i-1;
                if(!repeatEmitted&&i-repeatStart+1>=5&&p.timestamp-rows[repeatStart].timestamp>=8){
                    const e={kind:"repeat",title:"Repeated frames",index:i,startIndex:repeatStart,timestamp:p.timestamp,
                        start:rows[repeatStart].timestamp,severity:"quality",detail:"Identical moving telemetry repeated for ≥8 observed seconds."};
                    e.evidence=explainRule(e,rows,rawFrames);events.push(e);repeatEmitted=true;
                }
            }
            const score=scores[i];
            if(score===null||score<model.threshold){start=null;count=0;emitted=false;continue;}
            if(start===null)start=i;count++;
            if(!emitted&&count>=model.minConsecutive&&p.timestamp-rows[start].timestamp>=model.minSeconds){
                const e={kind:"ml",title:"Learned anomaly",index:i,startIndex:start,timestamp:p.timestamp,start:rows[start].timestamp,
                    severity:"model",detail:"Sustained unusual pattern compared with diverse fictional normal training drives."};
                e.evidence={kind:"ml",criterion:"Score ≥ threshold for at least "+model.minSeconds+" observed seconds and "+model.minConsecutive+" scores.",
                    measurements:[["Anomaly score",fixed(score,4),""],["Model threshold",fixed(model.threshold,4),""],
                                  ["Observed interval",fixed(p.timestamp-rows[start].timestamp),"s"]],
                    note:"Score is not a probability. Model-sensitivity evidence is not proof of mechanical cause.",
                    probe:counterfactual(frames[i],model)};
                events.push(e);emitted=true;
            }
        }
        events.sort((a,b)=>a.index-b.index||a.kind.localeCompare(b.kind));
        return {events,scores,frames:rawFrames,modelFrames:frames};
    }
    function summary(rows,result){
        const s=base.summary(rows,result);
        s.ruleEvents=result.events.filter(e=>e.kind!=="ml"&&!qualityKinds.includes(e.kind)).length;
        s.qualityEvents=result.events.filter(e=>qualityKinds.includes(e.kind)).length;
        s.scoreable=result.scores.filter(v=>v!==null).length;
        s.scoreablePct=rows.length?100*s.scoreable/rows.length:0;
        s.gapCount=result.events.filter(e=>e.kind==="gap").length;
        s.repeatedFrames=result.events.filter(e=>e.kind==="repeat").length;
        const dt=rows.slice(1).map((p,i)=>p.timestamp-rows[i].timestamp).filter(v=>v<=2);
        s.medianInterval=dt.length?median(dt):null;
        return s;
    }
    return {...base,analyze,summary,qualityKinds,featureFrames,referenceKey,counterfactual,explainRule,featureNames,
        eventNames:{...base.eventNames,repeat:"Repeated frames"}};
});
