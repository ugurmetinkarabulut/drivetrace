/* Timing from local Node/x86 CPU only, not a browser/ARM/vehicle claim. */
const fs=require('node:fs'),os=require('node:os'),{performance}=require('node:perf_hooks');
const D=require('./assets/engine_v23.js'),B=require('./assets/engine.js'),m=require('./assets/model_v23.json'),old=require('./assets/model.json'),p=require('./reports/policy_v23.json');
const model={...m,threshold:p.cautious.threshold},rows=D.parseCSV(fs.readFileSync('samples/stress_high_load_thermal.csv','utf8'));
const duration=rows.at(-1).timestamp+1.0;
const large=Array.from({length:20000},(_,i)=>({...rows[i%rows.length],timestamp:rows[i%rows.length].timestamp+Math.floor(i/rows.length)*duration}));
function measure(f,list,times){
 for(let i=0;i<3;i++)f(list);
 let result=[];
 const t=[];
 for(let i=0;i<times;i++){
    const start=performance.now();result=f(list);t.push(performance.now()-start);
 }
 t.sort((a,b)=>a-b);
 return {rows:list.length,repeats:times,warmMedianMs:t[Math.floor(t.length/2)],minMs:t[0],maxMs:t.at(-1),events:result.events.length,
    rssMB:process.memoryUsage().rss/1024/1024};
}
const result={machine:{arch:os.arch(),node:process.version,cpu:os.cpus()?.[0]?.model||'unknown'},note:'Local CPU, full analysis including event evidence; repeated synthetic log for length stress; not browser/real vehicle/ARM benchmark',v22Typical:measure(r=>B.analyze(r,old),rows,15),v23Typical:measure(r=>D.analyze(r,model),rows,15),v23MaxRows:measure(r=>D.analyze(r,model),large,3)};
fs.writeFileSync('reports/runtime_v23.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
