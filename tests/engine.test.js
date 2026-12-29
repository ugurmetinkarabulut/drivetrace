const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const DT = require("../assets/engine.js");
const model = require("../assets/model.json");
const pdf = require("../assets/report.js");
const parse = name => DT.parseCSV(fs.readFileSync("samples/"+name+".csv","utf8"));
const row=(timestamp,speed=20,rpm=1000,coolant=90)=>({timestamp,speed,rpm,coolant});
const kinds = (rows,m=null)=>DT.analyze(rows,m).events.map(e=>e.kind);
const header="timestamp,speed,rpm,coolant\n";
test("legacy 15s normal stays clear",()=>assert.deepEqual(kinds(parse("normal_drive")),[]));
test("legacy 110°C alert remains at t=9",()=>{
    const e=DT.analyze(parse("overheat_demo")).events.filter(e=>e.kind==="overheat");
    assert.equal(e.length,1);assert.equal(e[0].timestamp,9);
});
test("temperature transient does not trigger overheat",()=>assert(!kinds(Array.from({length:8},(_,i)=>row(i,20,1000,i<4?112:100))).includes("overheat")));
test("gap breaks accumulated hot time",()=>assert.deepEqual(kinds([0,1,2,5,6].map(t=>row(t,20,1000,112))),["gap"]));
test("same continuous hot episode emits once",()=>assert.equal(kinds(Array.from({length:12},(_,i)=>row(i,20,1000,112))).filter(v=>v==="overheat").length,1));
test("second independently observed hot episode emits again",()=>{
    const values=Array.from({length:16},(_,i)=>row(i,20,1000,i===7?100:112));
    assert.equal(kinds(values).filter(v=>v==="overheat").length,2);
});
test("exact threshold and irregular timestamps",()=>{
    const e=DT.analyze([0,.9,2.3,3.7,5.1].map(t=>row(t,30,1800,110))).events;
    assert.equal(e[0].timestamp,5.1);
});
test("negative speed accepted as data quality event",()=>assert.deepEqual(kinds([row(0),row(1,-1),row(2)]),["sensor"]));
test("bad sensor range grouped in episode",()=>assert.deepEqual(kinds([row(0,20,9900),row(1,20,9900),row(2)]),["sensor"]));
test("invalid sample resets overheat and derivative",()=>{
    const rows=[0,1,2,3,4,5,6,7].map(t=>row(t,20,t===4?10000:1000,112));
    const r=DT.analyze(rows,model);assert(!r.events.some(e=>e.kind==="overheat"));assert.equal(r.scores[4],null);assert.equal(r.scores[5],null);
});
test("braking detects duration-normalized speed change",()=>assert(kinds([row(0,60),row(1,48)]).includes("braking")));
test("normal small acceleration isn't abrupt braking",()=>assert(!kinds([row(0,60),row(1,53)]).includes("braking")));
test("large gap not mistaken for abrupt braking",()=>assert.deepEqual(kinds([row(0,60),row(3,0)]),["gap"]));
test("3 consecutive large RPM changes trigger",()=>assert(kinds([1000,2100,1000,2100].map((rpm,i)=>row(i,30,rpm))).includes("rpm")));
test("single RPM shift doesn't trigger",()=>assert(!kinds([1000,2100,2200,2100].map((rpm,i)=>row(i,30,rpm))).includes("rpm")));
test("sustained thermal rise triggers",()=>assert(kinds(Array.from({length:7},(_,i)=>row(i,40,1500,92+i))).includes("thermal")));
test("small thermal rise does not trigger",()=>assert(!kinds(Array.from({length:9},(_,i)=>row(i,40,1500,92+.4*i))).includes("thermal")));
test("BOM, CRLF and quoted CSV numeric fields",()=>{
    const p=DT.parseCSV("\uFEFFtimestamp,speed,rpm,coolant\r\n\"0\",\"20\",\"1000\",90\r\n1,21,1100,91\r\n");
    assert.equal(p.length,2);assert.equal(p[0].speed,20);
});
test("CSV wrong header rejected",()=>assert.throws(()=>DT.parseCSV("wrong,rpm\n1,2"),/Expected columns/));
for(const field of ["NaN","Infinity","", "0x10","<img src=x>","1e999"])test("reject invalid CSV field "+field,()=>assert.throws(()=>DT.parseCSV(header+"0,20,1000,"+field),/Invalid/));
test("CSV extra fields rejected",()=>assert.throws(()=>DT.parseCSV(header+"0,20,1000,90,1"),/Invalid/));
test("CSV duplicate timestamps rejected",()=>assert.throws(()=>DT.parseCSV(header+"0,20,1000,90\n0,21,1000,90"),/non-increasing/));
test("CSV negative timestamps rejected",()=>assert.throws(()=>DT.parseCSV(header+"-1,20,1000,90"),/non-increasing/));
test("empty log rejected",()=>assert.throws(()=>DT.parseCSV(header),/No data/));
test("oversized CSV rejected",()=>assert.throws(()=>DT.parseCSV(header+Array.from({length:20001},(_,i)=>i+",20,1200,90").join("\n")),/20,000/));
test("model score bounded, feature null on gap or invalid",()=>{
    assert.equal(DT.extract(row(3),row(0)),null);
    const s=DT.anomalyScore(DT.extract(row(1),row(0)),model);assert(s>0&&s<1);
});
test("model score first/invalid frames null",()=>{
    const r=DT.analyze([row(0),row(1,20,1100,91),row(2,20,9999),row(3),row(4)],model);
    assert.equal(r.scores[0],null);assert.equal(r.scores[2],null);assert.equal(r.scores[3],null);assert(r.scores[4]!==null);
});
test("distance only integrates contiguous plausible readings",()=>{
    const p=[row(0,36),row(1,36),row(4,36),row(5,-1),row(6,36)];
    const s=DT.summary(p,DT.analyze(p));assert.equal(s.distance,.01);assert.equal(s.validReadings,4);
});
test("all-invalid summary avoids bogus maxima",()=>{
    const p=[row(0,-1),row(1,-1)];
    const s=DT.summary(p,DT.analyze(p));assert.equal(s.maxSpeed,null);assert.equal(s.maxCoolant,null);assert.equal(s.distance,0);
});
test("full model parity benchmark is present and genuine",()=>{
    const r=require("../reports/benchmark.json");assert.equal(r.scoringParity.compared,21024);
    assert(r.scoringParity.maxAbsoluteError<=1e-7);
    assert.equal(r.aggregate.rules.localized,120);
    assert.equal(r.aggregate.combined.localized,148);
    assert.equal(r.groups.normal.combined.flagged,0);
});
test("PDF contains escaped session title and full report",()=>{
    const rows=parse("overheat_demo"),r=DT.analyze(rows,model);
    const data=pdf.generate("log (x) \\ text","Synthetic sample",rows,r,DT.summary(rows,r),model);
    assert(data.startsWith("%PDF-1.4"));assert(data.includes("log \\(x\\) \\\\ text"));assert(data.includes("t=9.00 s"));
});
test("report uses ASCII equivalents for units and mathematical signs",()=>{
    const rows=parse("overheat_demo"),r=DT.analyze(rows,model);
    const s=pdf.generate("test","Synthetic sample",rows,r,DT.summary(rows,r),model);
    assert(s.includes("110 deg C for >=5"));assert(!s.includes("?C"));
});
test("long event list produces a multipage PDF with all event times",()=>{
    const rows=Array.from({length:160},(_,i)=>row(i,i%2?0:80,2000,90)),r=DT.analyze(rows,model);
    const s=pdf.generate("test","Synthetic sample",rows,r,DT.summary(rows,r),model);
    assert(r.events.length>70);
    assert(s.includes("t=159.00 s"));
    assert(s.includes("Page 2 /"));
});
