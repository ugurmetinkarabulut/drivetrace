/* Compare the actual browser engine against independent synthetic trips and sklearn scores. */
const fs = require("node:fs");
const DT = require("./assets/engine.js");
const model = require("./assets/model.json");
const tests = require("./reports/test_fixture.json");
const groups = {};
let maxError = 0, compared = 0;
const modes = ["rules", "ml", "combined"];
const empty = () => ({trips:0, flagged:0, localized:0, offEpisodeEvents:0, totalEvents:0, delays:[]});
for (const trip of tests) {
    const {rows, labels, scenario, pythonScores} = trip;
    const result = DT.analyze(rows, model);
    for (let i = 0; i < rows.length; i++) {
        const a = result.scores[i], b = pythonScores[i];
        if (a === null || b === null) {
            if (a !== b) throw new Error("Null score parity failure");
        } else {
            compared++;
            maxError = Math.max(maxError, Math.abs(a-b));
        }
    }
    const group = groups[scenario] ||= Object.fromEntries(modes.map(m => [m, empty()]));
    const start = labels.indexOf(true), end = labels.lastIndexOf(true);
    for (const mode of modes) {
        const selected = result.events.filter(e => mode === "combined" || (mode === "ml" ? e.kind === "ml" : e.kind !== "ml"));
        const hit = selected.find(e => start >= 0 && e.index >= start && e.index <= end);
        const s = group[mode]; s.trips++; s.flagged += +!!selected.length;
        s.localized += +!!hit;
        s.totalEvents += selected.length;
        s.offEpisodeEvents += selected.filter(e => start < 0 || e.index < start || e.index > end).length;
        if (hit) s.delays.push(rows[hit.index].timestamp - rows[start].timestamp);
    }
}
function finish(s) {
    const delays = s.delays.sort((a,b)=>a-b);
    const medianDelaySeconds = delays.length ? delays.length % 2 ? delays[(delays.length-1)/2] :
        (delays[delays.length/2 - 1]+delays[delays.length/2])/2 : null;
    delete s.delays;
    return {...s, medianDelaySeconds};
}
for (const g of Object.values(groups)) for (const m of modes) g[m] = finish(g[m]);
if (maxError > 1e-7) throw new Error("Score parity mismatch " + maxError);
const aggregate = {};
for (const m of modes) {
    const normal = groups.normal[m];
    const abnormal = Object.entries(groups).filter(([k]) => k !== "normal").map(([,v]) => v[m]);
    const fp = normal.flagged, tn = normal.trips - fp;
    const tp = abnormal.reduce((s, v)=>s+v.flagged,0), fn = abnormal.reduce((s,v)=>s+v.trips,0)-tp;
    const localized = abnormal.reduce((s,v)=>s+v.localized,0);
    aggregate[m] = {tp,fp,tn,fn,tripPrecision:tp/(tp+fp||1),tripRecall:tp/(tp+fn||1),
        episodeRecall:localized/(tp+fn||1),localized,normalFalseAlarmRate:fp/(fp+tn||1)};
}
const report = {version:"2.2.0", data:"synthetic, disjoint trip seeds; not real vehicle validation",
    scoringParity:{compared,maxAbsoluteError:maxError}, training:model.training, threshold:model.threshold, groups, aggregate};
fs.writeFileSync("reports/benchmark.json",JSON.stringify(report,null,2)+"\n");
fs.writeFileSync("assets/benchmark.js","globalThis.DT_BENCHMARK = "+JSON.stringify(report)+";\n");
console.log(JSON.stringify({aggregate,parity:report.scoringParity, perScenario:Object.fromEntries(Object.entries(groups).map(([k,g])=>[k,modes.map(m=>g[m].localized+"/"+g[m].trips)]))},null,2));
