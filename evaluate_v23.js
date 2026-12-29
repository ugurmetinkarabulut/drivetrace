/* Fixed selection evaluated against frozen independent stress trajectories and v2.2 regression. */
const fs=require("node:fs");
const base=require("./assets/engine.js"),DT=require("./assets/engine_v23.js");
const oldModel=require("./assets/model.json"),newModel=require("./assets/model_v23.json");
const selection=require("./reports/selection_v23.json");
const modes=["v22_rules","v22_model","v22_combined","v23_rules","v23_model","v23_combined"];
const empty=()=>({trips:0,flagged:0,localized:0,offEpisodeEvents:0,totalEvents:0,delays:[]});
function evaluate(trips,caseKey,profileKey){
    const groups={},profiles={}, aggregate=Object.fromEntries(modes.map(m=>[m,{normal:0,normalAlarms:0,abnormal:0,abnormalFlags:0,localized:0}]));
    const quality={normalTrips:0,normalTripsWithGap:0,v22GapEvents:0,v23GapEvents:0};
    let parityCount=0,maxScoreDifference=0;
    for(const trip of trips){
        const {rows,labels}=trip, kind=trip[caseKey],profile=trip[profileKey]||"original";
        const results={v22:base.analyze(rows,oldModel),v23:DT.analyze(rows,newModel)};
        if(trip.pythonScores){
            for(let i=0;i<rows.length;i++){
                const a=results.v23.scores[i],b=trip.pythonScores[i];
                if(a===null||b===null){if(a!==b)throw Error("Null score mismatch");continue;}
                parityCount++;maxScoreDifference=Math.max(maxScoreDifference,Math.abs(a-b));
            }
        }
        if(kind==="normal"){
            quality.normalTrips++;
            const ng22=results.v22.events.filter(e=>e.kind==="gap").length,ng23=results.v23.events.filter(e=>e.kind==="gap").length;
            if(ng23)quality.normalTripsWithGap++;
            quality.v22GapEvents+=ng22;quality.v23GapEvents+=ng23;
        }
        const start=labels.indexOf(true),end=labels.lastIndexOf(true);
        const group=groups[kind] ||= Object.fromEntries(modes.map(m=>[m,empty()]));
        const prof=profiles[profile] ||= Object.fromEntries(modes.map(m=>[m,{normalTrips:0,normalFlagged:0,abnormalTrips:0,localized:0}]));
        for(const m of modes){
            const [version,engineMode]=m.split("_"),r=results[version];
            // Gaps are truthful quality observations, not injected anomaly
            // labels. Exclude benign gaps from anomaly false-alarm metrics.
            const events=r.events.filter(e=>e.kind!=="gap"&&(engineMode==="combined"||(engineMode==="rules"?e.kind!=="ml":e.kind==="ml")));
            const hit=events.find(e=>start>=0&&e.index>=start&&e.index<=end);
            const g=group[m],p=prof[m],a=aggregate[m];
            g.trips++;g.flagged+=+!!events.length;g.localized+=+!!hit;g.totalEvents+=events.length;
            g.offEpisodeEvents+=events.filter(e=>start<0||e.index<start||e.index>end).length;
            if(hit)g.delays.push(rows[hit.index].timestamp-rows[start].timestamp);
            if(kind==="normal"){p.normalTrips++;p.normalFlagged+=+!!events.length;a.normal++;a.normalAlarms+=+!!events.length;}
            else{p.abnormalTrips++;p.localized+=+!!hit;a.abnormal++;a.localized+=+!!hit;a.abnormalFlags+=+!!events.length;}
        }
    }
    for(const g of Object.values(groups))for(const v of Object.values(g)){
        const a=v.delays.sort((x,y)=>x-y);
        v.medianDelaySeconds=a.length?(a.length%2?a[(a.length-1)/2]:(a[a.length/2-1]+a[a.length/2])/2):null;
        delete v.delays;
    }
    for(const a of Object.values(aggregate)){
        a.episodeRecall=a.localized/a.abnormal;
        a.tripRecall=a.abnormalFlags/a.abnormal;
        a.normalFalseAlarmRate=a.normalAlarms/a.normal;
    }
    if(maxScoreDifference>1e-7)throw Error("Score parity mismatch "+maxScoreDifference);
    return {trips:trips.length,aggregate,groups,profiles,quality,parity:{compared:parityCount,maxAbsoluteError:maxScoreDifference}};
}
const stress=JSON.parse(fs.readFileSync("reports/stress_input_v23.json","utf8"));
const legacy=JSON.parse(fs.readFileSync("reports/v23_legacy_fixture.json","utf8"));
const out={version:"2.3.0",selection:selection.selected,
    data:"Synthetic stress generator held apart from development, distinct trajectory family and seeds; no physical vehicle validation",
    stress:evaluate(stress,"case","profile"),legacy:evaluate(legacy,"scenario","profile")};
fs.writeFileSync("reports/stress_benchmark_v23.json",JSON.stringify(out,null,2)+"\n");
fs.writeFileSync("assets/benchmark_v23.js","globalThis.DT_BENCHMARK_V23 = "+JSON.stringify(out)+";\n");
console.log(JSON.stringify({stress:out.stress.aggregate,legacy:out.legacy.aggregate,groups:Object.fromEntries(Object.entries(out.stress.groups).map(([name,g])=>[name,modes.map(m=>name==="normal"?g[m].flagged:g[m].localized)])),parity:out.stress.parity},null,2));
