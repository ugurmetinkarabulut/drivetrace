const fs=require("node:fs"),base=require("./assets/engine.js"),DT=require("./assets/engine_v23.js");
const old=require("./assets/model.json"),model=require("./assets/model_v23.json"),policy=require("./reports/policy_v23.json");
const trips=require("./reports/confirm_input_v23.json");
const names=["v22","sensitive","cautious"];
const out={data:"Fresh second synthetic stress seed group, not first stress or development. Benign missing intervals counted separately.",trips:trips.length,
    groupCounts:{},aggregate:Object.fromEntries(names.map(k=>[k,{normal:0,normalAlarms:0,abnormal:0,localized:0,abnormalFlags:0}]))};
for(const trip of trips){
    const group=out.groupCounts[trip.case] ||= Object.fromEntries(names.map(k=>[k,{trips:0,flagged:0,localized:0}]));
    const results={v22:base.analyze(trip.rows,old),sensitive:DT.analyze(trip.rows,{...model,threshold:policy.sensitive.threshold}),
        cautious:DT.analyze(trip.rows,{...model,threshold:policy.cautious.threshold})};
    for(const name of names){
        const events=results[name].events.filter(e=>e.kind!=="gap");
        const hit=events.some(e=>trip.labels[e.index]),a=out.aggregate[name],g=group[name];
        g.trips++;g.flagged+=+!!events.length;g.localized+=+hit;
        if(trip.case==="normal"){a.normal++;a.normalAlarms+=+!!events.length;}
        else{a.abnormal++;a.abnormalFlags+=+!!events.length;a.localized+=+hit;}
    }
}
for(const a of Object.values(out.aggregate)){a.episodeRecall=a.localized/a.abnormal;a.normalFalseAlarmRate=a.normalAlarms/a.normal;}
fs.writeFileSync("reports/confirmation_v23.json",JSON.stringify(out,null,2)+"\n");
fs.writeFileSync("assets/confirmation_v23.js","globalThis.DT_CONFIRM_V23 = "+JSON.stringify(out)+";\n");
console.log(JSON.stringify(out.aggregate,null,2));
