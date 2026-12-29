const assert=require("node:assert/strict"),test=require("node:test"),fs=require("node:fs");
const DT=require("../assets/engine_v23.js"),base=require("../assets/engine.js");
const model=require("../assets/model_v23.json"),policy=require("../reports/policy_v23.json");
const selected={...model,threshold:policy.cautious.threshold,policyName:"cautious"};
const report=require("../assets/report_v23.js");
const read=n=>DT.parseCSV(fs.readFileSync("samples/"+n+".csv","utf8"));
const row=(timestamp,speed=30,rpm=1400,coolant=90)=>({timestamp,speed,rpm,coolant});
const fake={trees:[[[-1,1]]],maxSamples:16,features:base.features,contextual:false,threshold:.4,minConsecutive:3,minSeconds:1.8};
test("v2.3 preserves original overheat at 9s",()=>{
    const e=DT.analyze(read("overheat_demo"),selected).events.find(e=>e.kind==="overheat");
    assert.equal(e.timestamp,9);assert(e.evidence.criterion.includes("110"));assert.equal(e.evidence.measurements[2][1],5);
});
test("normal original sample not forced to trigger",()=>{
    const r=DT.analyze(read("normal_drive"),selected);assert(!r.events.some(e=>e.kind==="overheat"));
});
test("causal feature computation not dependent on future samples",()=>{
    const rows=read("stress_stop_go_subtle"),prefix=rows.slice(0,60);
    const all=DT.featureFrames(rows,true).frames,past=DT.featureFrames(prefix,true).frames;
    assert.deepEqual(all.slice(0,prefix.length),past);
});
test("context waits for enough valid history",()=>{
    const r=DT.featureFrames([0,1,2,3,4,5].map(t=>row(t)),true);
    assert(r.frames.slice(0,4).every(x=>x===null));assert.equal(r.frames[4].length,11);
});
test("history clears on gap and excludes future derivative",()=>{
    const rows=[0,1,2,3,4,9,10,11,12,13].map(t=>row(t));
    const out=DT.featureFrames(rows,true);assert(out.frames[4]);assert.equal(out.frames[5],null);
    assert(out.frames.slice(6,9).every(x=>x===null));assert(out.frames[9]);
});
test("implausible sensor point resets context",()=>{
    const rows=Array.from({length:12},(_,i)=>row(i,i===5?-1:30));
    const out=DT.featureFrames(rows,true);
    assert(out.frames[4]);assert(out.frames.slice(5,10).every(x=>x===null));assert(out.frames[10]);
});
test("variable sampling model persistence requires elapsed time and samples",()=>{
    const rows=Array.from({length:10},(_,i)=>row(i*.5,30+i));
    const e=DT.analyze(rows,fake).events.find(e=>e.kind==="ml");
    assert.equal(e.timestamp,2.5);assert.equal(e.start,.5);
});
test("slow sampling still requires at least three scores",()=>{
    const rows=[0,1.9,3.8,5.7].map((t,i)=>row(t,30+i));
    const e=DT.analyze(rows,fake).events.find(e=>e.kind==="ml");assert.equal(e.index,3);
});
test("gap breaks model episode even when threshold high",()=>{
    const rows=[0,1,2,5,6,7].map((t,i)=>row(t,30+i));
    assert(!DT.analyze(rows,fake).events.some(e=>e.kind==="ml"));
});
test("moving repeated telemetry emits one quality flag after eight seconds",()=>{
    const rows=Array.from({length:14},(_,i)=>row(i));const e=DT.analyze(rows).events.filter(e=>e.kind==="repeat");
    assert.equal(e.length,1);assert.equal(e[0].timestamp,8);assert.equal(e[0].evidence.measurements[0][1],8);
});
test("repeated idle data does not falsely emit moving frame note",()=>{
    assert(!DT.analyze(Array.from({length:15},(_,i)=>row(i,0))).events.some(e=>e.kind==="repeat"));
});
test("repeated frames insufficient duration at faster sampling",()=>{
    assert(!DT.analyze(Array.from({length:12},(_,i)=>row(i*.5))).events.some(e=>e.kind==="repeat"));
});
test("repeat resets after gap",()=>{
    assert(!DT.analyze([0,1,2,3,4,9,10,11,12,13].map(t=>row(t))).events.some(e=>e.kind==="repeat"));
});
test("single sensor channel unchanged isn't full frame repeat",()=>{
    const rows=Array.from({length:15},(_,i)=>row(i,10+i,1500,90));
    assert(!DT.analyze(rows).events.some(e=>e.kind==="repeat"));
});
test("repeat category accounted as quality rather than physical rule",()=>{
    const rows=read("stress_cruise_repeat"),r=DT.analyze(rows,selected),s=DT.summary(rows,r);
    assert.equal(s.repeatedFrames,1);assert.equal(s.qualityEvents,1);assert.equal(s.ruleEvents,0);
});
test("sensor evidence shows offending measurement and bounds",()=>{
    const e=DT.analyze([row(0,-5,12000,90)]).events[0];
    assert.equal(e.kind,"sensor");assert.deepEqual(e.evidence.measurements.map(x=>x[1]),[-5,12000]);
    assert(e.evidence.measurements[0][2].includes("0…300"));
});
test("braking evidence contains actual rate and elapsed interval",()=>{
    const e=DT.analyze([row(0,60),row(.7,50)]).events.find(e=>e.kind==="braking");
    assert.equal(e.evidence.measurements[0][1],-3.97);assert.equal(e.evidence.measurements[3][1],.7);
});
test("learned explanation uses actual model score and median substitution",()=>{
    const rows=read("stress_high_load_thermal"),r=DT.analyze(rows,selected),e=r.events.find(e=>e.kind==="ml");
    assert(e);const x=r.modelFrames[e.index],probe=e.evidence.probe;
    assert(Math.abs(probe.score-DT.anomalyScore(x,selected))<1e-10);
    assert(probe.factors.length>0);
    for(const factor of probe.factors){
        const i=selected.features.indexOf(factor.feature),p=[...x];p[i]=factor.referenceMedian;
        assert.equal(factor.actual,x[i]);
        assert(Math.abs(probe.score-DT.anomalyScore(p,selected)-factor.scoreDrop)<1e-10);
    }
    assert(probe.caveat.includes("not independent causal"));
});
test("comparison reference fallback handles unseen bucket",()=>{
    const small={...selected,reference:{global:selected.reference.global,buckets:{}}};
    const x=DT.featureFrames(read("v23_highway_normal"),true).frames.find(Boolean);
    const p=DT.counterfactual(x,small);assert.equal(p.referenceBucket,"global");
});
test("score coverage accounts for warmup and gap",()=>{
    const rows=read("stress_variable_sampling_normal"),r=DT.analyze(rows,selected),s=DT.summary(rows,r);
    assert(s.scoreable<s.readings);assert.equal(s.gapCount,3);assert(s.scoreablePct>70&&s.scoreablePct<100);
});
test("stress result retains both prior and current metrics, no false guarantee",()=>{
    const r=require("../reports/stress_benchmark_v23.json");
    assert.equal(r.stress.trips,504);assert.equal(r.stress.aggregate.v22_combined.localized,335);
    assert.equal(r.stress.aggregate.v23_combined.localized,419);assert.equal(r.stress.aggregate.v23_combined.normalAlarms,20);
    assert.equal(r.stress.parity.compared,69675);assert(r.stress.parity.maxAbsoluteError<1e-7);
    assert.equal(r.legacy.aggregate.v22_combined.localized,148);assert.equal(r.legacy.aggregate.v23_combined.localized,150);
});
test("strict policy is chosen from calibration/validation and independently confirmed",()=>{
    const r=require("../reports/confirmation_v23.json");
    assert.equal(policy.default,"cautious");assert(policy.cautious.calibration.flagged<=1);
    assert(policy.cautious.threshold>policy.sensitive.threshold);assert.equal(r.trips,336);
    assert.equal(r.aggregate.cautious.normalAlarms,12);assert.equal(r.aggregate.cautious.localized,279);
});
test("all 19 bundled samples actually parse and analyze",()=>{
    const samples=fs.readdirSync("samples").filter(x=>x.endsWith(".csv"));assert.equal(samples.length,19);
    for(const f of samples){const rows=DT.parseCSV(fs.readFileSync("samples/"+f,"utf8")),r=DT.analyze(rows,selected);
        assert.equal(r.scores.length,rows.length);assert.equal(r.frames.length,rows.length);
        assert(r.events.every(e=>e.evidence&&Number.isFinite(e.timestamp)));
    }
});
test("V2.3 PDF records observed values, explanation, policy and context caveat",()=>{
    const rows=read("stress_high_load_thermal"),r=DT.analyze(rows,selected),s=DT.summary(rows,r);
    const pdf=report.generate("Stress demo","Synthetic sample",rows,r,s,selected);
    assert(pdf.startsWith("%PDF-1.4"));assert(pdf.includes("V2.3"));assert(pdf.includes("Policy: cautious"));
    assert(pdf.includes("Model sensitivity:"));assert(pdf.includes("Score coverage"));assert(pdf.includes("not causal"));
});
