(() => {
    "use strict";
    const DT = globalThis.DriveTrace23, baseline=globalThis.DriveTrace, oldModel=globalThis.DT_MODEL,
        learned=globalThis.DT_MODEL_V23, benchmark=globalThis.DT_BENCHMARK_V23, policy=globalThis.DT_POLICY_V23, confirmation=globalThis.DT_CONFIRM_V23;
    let policyMode=policy.default, model={...learned,threshold:policy[policyMode].threshold,policyName:policyMode};
    const by = id => document.getElementById(id);
    const savedKey = "drivetrace.saved.v2";
    const colors = {speed:"#71d6f4",rpm:"#b6a5ff",coolant:"#f6ba7c",score:"#61dec9"};
    const descriptors = [
        {key:"speed", label:"Vehicle speed", unit:"km/h", max:130},
        {key:"rpm", label:"Engine RPM", unit:"rpm", max:5000},
        {key:"coolant", label:"Coolant temperature", unit:"°C", min:70, max:130, threshold:110},
        {key:"score", label:"Isolation Forest anomaly score", unit:"0–1", min:0, max:1, threshold:model.threshold},
    ];
    const sampleLogs = [...DT_SAMPLES,...DT_SAMPLES_V23].map(log => ({...log, saved:false}));
    let logs = [...sampleLogs], current, result, summary, cursor = 0, timer = null;
    let chartRefs = [], eventKey = null, inspectorKey=null, selectedEvent=null, baselineAnalysis=null;
    const fmt = (n, d=1) => n===null || !Number.isFinite(n) ? "—" : n.toLocaleString("en-US",{minimumFractionDigits:d,maximumFractionDigits:d});
    const clock = seconds => {
        const ticks = Math.round(Math.max(0, seconds) * 10);
        return Math.floor(ticks/600)+":"+String(Math.floor(ticks/10)%60).padStart(2,"0")+"."+ticks%10;
    };
    function el(tag, className, text) {
        const x=document.createElement(tag);
        if(className) x.className=className;
        if(text!==undefined) x.textContent=text;
        return x;
    }
    function error(msg) { by("error").textContent=msg;by("error").hidden=!msg; }
    function savedMessage(msg) { by("save-status").textContent=msg; }
    function loadSaved() {
        try {
            const raw=localStorage.getItem(savedKey);
            if(!raw)return [];
            const items=JSON.parse(raw);
            if(!Array.isArray(items))return [];
            return items.slice(0,5).filter(x=>x && typeof x.id==="string" && x.id.startsWith("saved-") && typeof x.name==="string" &&
                Array.isArray(x.rows) && x.rows.length>0 && x.rows.length<=DT.MAX_ROWS &&
                x.rows.every((p,i)=>p && DT.fields.every(k=>Number.isFinite(p[k])&&Math.abs(p[k])<=1e9) &&
                    p.timestamp>=0 && (!i||p.timestamp>x.rows[i-1].timestamp)))
                .map(x=>({id:x.id,name:x.name.slice(0,90),rows:x.rows,source:x.source==="Synthetic sample"?"Synthetic sample":"Imported CSV (unverified)",saved:true}));
        }catch{ return []; }
    }
    logs.push(...loadSaved());
    function populate(selected) {
        const picker=by("log"); picker.textContent="";
        for (const l of logs) picker.add(new Option((l.saved?"Saved · ":"")+l.name,l.id));
        picker.value=selected || "stress_high_load_thermal";
        if(!picker.value)picker.selectedIndex=0;
    }
    function persist(items) {
        try {
            const saved=JSON.stringify(items.slice(-5));
            if(saved.length>2_500_000)throw new Error("Saved history is too large. Remove a saved session first.");
            localStorage.setItem(savedKey,saved);return true;
        } catch(e) { error("Local save unavailable: "+(e.message||"storage permission or quota"));return false; }
    }
    function save() {
        if(current.saved)return;
        const copy={...current,id:"saved-"+Date.now()+"-"+Math.random().toString(36).slice(2,9),saved:true};
        const items=[...logs.filter(l=>l.saved),copy];
        if(persist(items)){
            logs=[...logs.filter(l=>!l.saved),...items.slice(-5)];
            populate(copy.id); select(copy.id);savedMessage("Saved to this browser. Up to five sessions are retained; no data uploaded.");
        }
    }
    function remove() {
        if(!current.saved)return;
        const items=logs.filter(l=>l.saved&&l.id!==current.id);
        if(persist(items)){logs=logs.filter(l=>l.id!==current.id);populate("stress_high_load_thermal");select(by("log").value);savedMessage("Local saved session removed.");}
    }
    async function importFile(file) {
        if(!file)return;
        error("");
        if(file.size>4_000_000){error("CSV must be under 4 MB.");return;}
        try {
            const rows=DT.parseCSV(await file.text());
            const log={id:"import-"+Date.now()+"-"+Math.random().toString(36).slice(2,9),name:file.name.slice(0,90),
                source:"Imported CSV (unverified)",rows,saved:false};
            // Retain just the latest unsaved import to bound memory.
            logs=[...logs.filter(l=>!l.id.startsWith("import-")),log];
            populate(log.id);select(log.id);savedMessage("CSV imported locally. Use Save locally to retain it in this browser.");
        } catch(e){error(e.message);}
    }
    function stop() { clearTimeout(timer);timer=null;by("play").classList.remove("playing");by("play").setAttribute("aria-label","Play replay"); }
    function select(id){
        stop();error("");current=logs.find(l=>l.id===id)||logs[0];cursor=0;eventKey=null;selectedEvent=null;inspectorKey=null;
        by("log").title=current.name;
        by("source").textContent=current.source+(current.saved?" · Saved locally":"");
        by("save").disabled=current.saved;by("remove").hidden=!current.saved;
        baselineAnalysis=baseline.analyze(current.rows,oldModel);recompute();
        by("seek").max=current.rows.length-1;by("duration").textContent="/ "+clock(summary.duration);
        buildCharts();renderSummary();draw();
    }
    function recompute(){
        result=DT.analyze(current.rows,model);summary=DT.summary(current.rows,result);
        descriptors.find(x=>x.key==="score").threshold=model.threshold;
        by("policy-status").textContent=(policyMode==="cautious"?"Cautious":"Sensitive")+" threshold: "+model.threshold.toFixed(4)+" · Model warnings remain experimental.";
    }
    function switchPolicy(){
        stop();policyMode=by("policy").value;model={...learned,threshold:policy[policyMode].threshold,policyName:policyMode};
        selectedEvent=null;inspectorKey=null;eventKey=null;recompute();buildCharts();renderSummary();draw();
    }
    function svgNode(tag,attrs={}) {
        const node=document.createElementNS("http://www.w3.org/2000/svg",tag);
        for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
        return node;
    }
    function svgText(svg,x,y,s,attrs={}) {
        const t=svgNode("text",{x,y,...attrs});t.textContent=s;svg.append(t);return t;
    }
    function buildCharts() {
        chartRefs=[];
        const rows=current.rows, span=summary.duration||1, origin=rows[0].timestamp;
        for(const d of descriptors){
            const container=by("chart-"+d.key);container.textContent="";
            const header=el("div","chart-title");header.append(el("span","",d.label+" · "+d.unit));
            const help=el("small","",d.threshold===undefined?"Observed samples":d.key==="score"?"Learned threshold "+model.threshold.toFixed(3):"Demo threshold 110 °C");header.append(help);container.append(header);
            const values=rows.map((p,i)=>d.key==="score"?result.scores[i]:DT.valid(p)?p[d.key]:null);
            const valid=values.filter(v=>v!==null);
            let lo=d.min??0, hi=d.max;
            for (const v of valid){lo=Math.min(lo,v);hi=Math.max(hi,v);}
            if(d.key!=="score"){lo=Math.floor(lo/10)*10;hi=Math.ceil(hi/10)*10;if(lo===hi)hi+=10;}
            const svg=svgNode("svg",{viewBox:"0 0 650 118",role:"img","aria-label":d.label+" by elapsed seconds"});
            const left=45,right=639,top=12,bottom=91;
            const X=t=>left+(right-left)*(t-origin)/span;
            const Y=v=>bottom-(bottom-top)*(v-lo)/(hi-lo);
            for(let j=0;j<=2;j++){
                const y=top+(bottom-top)*j/2, v=hi-(hi-lo)*j/2;
                svg.append(svgNode("line",{x1:left,x2:right,y1:y,y2:y,class:"grid"}));
                svgText(svg,left-7,y+4,d.key==="score"?v.toFixed(2):Math.round(v),{"text-anchor":"end"});
            }
            for(let j=0;j<=4;j++){
                const x=left+(right-left)*j/4;
                svgText(svg,x,111,(summary.duration*j/4).toFixed(summary.duration<10?1:0)+"s",{"text-anchor":j===0?"start":j===4?"end":"middle"});
            }
            if(d.threshold!==undefined)svg.append(svgNode("line",{x1:left,x2:right,y1:Y(d.threshold),y2:Y(d.threshold),class:"threshold"}));
            // Preserve extrema while downsampling long contiguous segments.
            let path="", segment=[];
            function flush(){
                if(!segment.length)return;
                const step=Math.max(1,Math.ceil(segment.length/500));
                let ids=[];
                for(let j=0;j<segment.length;j+=step){
                    const chunk=segment.slice(j,j+step);
                    let low=chunk[0], high=chunk[0];
                    for(const i of chunk){if(values[i]<values[low])low=i;if(values[i]>values[high])high=i;}
                    ids.push(...new Set([chunk[0],low,high,chunk.at(-1)].sort((a,b)=>a-b)));
                }
                ids=[...new Set(ids)];
                path+=ids.map((i,j)=>(j?"L":"M")+X(rows[i].timestamp).toFixed(2)+" "+Y(values[i]).toFixed(2)).join(" ")+" ";
                segment=[];
            }
            for(let i=0;i<rows.length;i++){
                if(values[i]===null){flush();continue;}
                if(i&&rows[i].timestamp-rows[i-1].timestamp>2)flush();
                segment.push(i);
            }
            flush();
            svg.append(svgNode("path",{d:path,fill:"none",stroke:colors[d.key],"stroke-width":"2.2","stroke-linecap":"round","stroke-linejoin":"round"}));
            const associated={speed:["braking"],rpm:["rpm"],coolant:["thermal","overheat"],score:["ml"]}[d.key];
            for(const event of result.events.filter(e=>associated.includes(e.kind)).slice(0,300)){
                const val=values[event.index];
                if(val===null)continue;
                const dot=svgNode("circle",{cx:X(event.timestamp),cy:Y(val),r:3.5,fill:"#17252f",stroke:"#f6ba7c","stroke-width":1.6});
                const t=svgNode("title");t.textContent=event.title+" at "+clock(event.timestamp-origin);
                dot.append(t);svg.append(dot);
            }
            const line=svgNode("line",{x1:left,x2:left,y1:top,y2:bottom,class:"cursor"});
            const circle=svgNode("circle",{cx:left,cy:bottom,r:4,fill:colors[d.key],stroke:"#16232e","stroke-width":1.5});
            svg.append(line,circle);container.append(svg);
            chartRefs.push({X,Y,line,circle,values,help,d});
        }
    }
    function setMetric(key,value,unitMax,barId,precision=1) {
        by(key).textContent=fmt(value,precision);
        by(barId).style.width=(value===null?0:Math.max(0,Math.min(100,100*value/unitMax)))+"%";
    }
    function draw() {
        const rows=current.rows,p=rows[cursor],x=result.frames[cursor],score=result.scores[cursor],plausible=DT.valid(p);
        by("seek").value=cursor;by("time").textContent=clock(p.timestamp-rows[0].timestamp);
        setMetric("speed",p.speed,140,"speed-bar",1);setMetric("rpm",p.rpm,6000,"rpm-bar",0);
        setMetric("coolant",p.coolant,140,"temp-bar",1);setMetric("score",score,1,"score-bar",3);
        by("accel").textContent=!plausible?"Implausible sensor reading":x?"Acceleration "+fmt(x[3],2)+" m/s²":"No valid preceding interval";
        by("rpmRate").textContent=x?"Change "+fmt(x[4],0)+" rpm/s":"No valid preceding interval";
        by("thermal").textContent=!plausible?"Implausible sensor reading":p.coolant>=110?"Above demo threshold: 110 °C":"Demo threshold: 110 °C";
        by("score-label").textContent=score===null?"No valid feature window":score>=model.threshold?"Above learned threshold":"Below learned threshold";
        for(const ref of chartRefs){
            const pX=ref.X(p.timestamp),v=ref.values[cursor];
            ref.line.setAttribute("x1",pX);ref.line.setAttribute("x2",pX);
            ref.circle.setAttribute("cx",pX);
            if(v===null)ref.circle.style.display="none";
            else{ref.circle.style.display="";ref.circle.setAttribute("cy",ref.Y(v));}
        }
        const oldScore=baselineAnalysis.scores[cursor];
        by("baseline-score").textContent=fmt(oldScore,3);
        by("baseline-threshold").textContent="V2.2 threshold "+oldModel.threshold.toFixed(3)+" · separate score scale";
        renderEvents();renderInspector();
    }
    function renderEvents(){
        const filter=by("event-filter").value,all=by("all-events").checked;
        const filtered=result.events.filter(e=>(all||e.index<=cursor)&&(filter==="all"||
            (filter==="model"&&e.kind==="ml")||(filter==="quality"&&DT.qualityKinds.includes(e.kind))||
            (filter==="rules"&&e.kind!=="ml"&&!DT.qualityKinds.includes(e.kind))));
        const key=filter+":"+all+":"+filtered.length+":"+(selectedEvent?selectedEvent.kind+selectedEvent.index:"");
        if(key===eventKey)return;eventKey=key;
        const list=by("events-list");list.textContent="";by("event-count").textContent=filtered.length;
        if(!filtered.length){
            const empty=el("div","empty");
            empty.append(el("b","","No events in this view"),el("span","",all?"No observations match the selected filter.":"Play or scrub to see observations."));
            list.append(empty);return;
        }
        for(const e of filtered.slice(-200).reverse()){
            const button=el("button","event-row");button.type="button";
            button.setAttribute("aria-label",e.title+" at "+clock(e.timestamp-current.rows[0].timestamp)+", seek to event");
            const icon=el("span","event-icon "+e.severity,e.kind==="ml"?"M":e.severity==="quality"?"?":"!");
            const content=el("span","event-content");content.append(el("strong","",e.title),el("small","",e.detail));
            button.append(icon,content,el("time","",clock(e.timestamp-current.rows[0].timestamp)));
            button.classList.toggle("selected",selectedEvent===e);button.onclick=()=>{stop();cursor=e.index;selectedEvent=e;inspectorKey=null;eventKey=null;draw();};list.append(button);
        }
        if(filtered.length>200)list.append(el("div","empty","Showing latest 200 events. Export PDF for full session."));
    }
    function renderInspector(){
        if(selectedEvent&&selectedEvent.index>cursor){selectedEvent=null;eventKey=null;}
        const observed=selectedEvent||result.events.filter(e=>e.index<=cursor).at(-1);
        const key=observed?observed.kind+":"+observed.index+":"+policyMode:"none";
        if(inspectorKey===key)return;inspectorKey=key;
        const pane=by("inspector");pane.textContent="";
        if(!observed){by("evidence-time").textContent="—";const empty=el("div","empty");empty.append(el("b","","Choose an observation"),el("span","","Play or scrub through a session, then select an event to inspect evidence."));pane.append(empty);return;}
        const ev=observed.evidence;
        by("evidence-time").textContent=clock(observed.timestamp-current.rows[0].timestamp);
        pane.append(el("div","evidence-title",observed.title),el("p","evidence-criterion",ev.criterion));
        const measurements=el("dl","measurements");
        for(const [label,value,unit] of ev.measurements){
            const term=el("div");term.append(el("dt","",label),el("dd","",fmt(value,Number.isInteger(value)?0:Math.abs(value)<1?4:2)+(unit?" "+unit:"")));
            measurements.append(term);
        }
        pane.append(measurements);
        if(ev.probe){
            const probe=ev.probe;
            pane.append(el("h3","factor-heading","Model sensitivity probes"));
            pane.append(el("p","foot-note","Replace one feature with its normal reference median, keep others fixed. Positive score drop indicates sensitivity, not causality."));
            if(!probe.factors.length)pane.append(el("p","foot-note","No single replacement reduced the score; joint feature effects may dominate."));
            for(const factor of probe.factors){
                const card=el("div","factor-card"),head=el("div","factor-head");
                head.append(el("strong","",factor.label),el("b","green","−"+factor.scoreDrop.toFixed(3)+" score"));card.append(head);
                card.append(el("small","","Observed "+fmt(factor.actual,2)+" "+factor.unit+" · Reference median "+fmt(factor.referenceMedian,2)));
                const bar=el("div","bar-track"),fill=el("i");fill.style.width=Math.min(100,factor.scoreDrop/probe.score*100)+"%";bar.append(fill);card.append(bar);pane.append(card);
            }
            const bucketLabels={"0":"0–20 km/h","1":"20–50 km/h","2":"50–90 km/h","3":"90+ km/h"};
            const [bin,stage]=probe.referenceBucket.split(":");
            const group=stage?bucketLabels[bin]+" / "+(stage==="cold"?"below 70 °C":"at or above 70 °C"):"all normal training samples";
            pane.append(el("p","foot-note","Fictional reference group: "+group+" · "+probe.referenceCount.toLocaleString()+" development feature rows. Correlated features can produce non-physical probe combinations."));
        }
        pane.append(el("p","evidence-note",ev.note));
    }
    function renderSummary(){
        const list=by("trip-summary");list.textContent="";
        const entries=[
            ["Duration",clock(summary.duration)],["Readings",summary.readings],
            ["Observed distance",fmt(summary.distance,2)+" km"],["Max speed",fmt(summary.maxSpeed,1)+" km/h"],
            ["Max coolant",fmt(summary.maxCoolant,1)+" °C"],["Rule events",summary.ruleEvents],
            ["Data-quality events",summary.qualityEvents],["Learned events",summary.learnedEvents],
            ["Scored readings",summary.scoreable+"/"+summary.readings],["Score coverage",fmt(summary.scoreablePct,1)+"%"],
            ["Median interval",fmt(summary.medianInterval,2)+" s"],["Missing intervals",summary.gapCount]];
        for(const [label,value] of entries){const div=el("div");div.append(el("dt","",label),el("dd","",value));list.append(div);}
    }
    function tick(){
        const rows=current.rows;
        if(cursor>=rows.length-1){stop();return;}
        const delay=Math.min(2000,1000*(rows[cursor+1].timestamp-rows[cursor].timestamp))/Number(by("rate").value);
        timer=setTimeout(()=>{cursor++;draw();tick();},Math.max(20,delay));
    }
    function downloadPDF(){
        const pdf=DT_REPORT_V23.generate(current.name,current.source,current.rows,result,summary,model);
        const url=URL.createObjectURL(new Blob([pdf],{type:"application/pdf"})),a=el("a");
        a.href=url;a.download="DriveTrace-"+current.id.replace(/[^a-zA-Z0-9_-]/g,"-")+".pdf";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
    }
    function showEvaluation(show){
        stop();by("workspace").hidden=show;by("evaluation").hidden=!show;
        for(const [id,active] of [["tab-live",!show],["tab-bench",show]]){
            by(id).classList.toggle("active",active);by(id).setAttribute("aria-pressed",String(active));
        }
        window.scrollTo({top:0,behavior:"instant"});
    }
    function renderEvaluation(){
        const agg=benchmark.stress.aggregate,pct=x=>(x*100).toFixed(1)+"%";
        const grid=by("eval-overview");
        for(const [label,value,sub] of [
            ["NORMAL TRAINING TRIPS",learned.training.trips,learned.training.frames.toLocaleString()+" feature rows"],
            ["STRESS: V2.2 COMBINED",pct(agg.v22_combined.episodeRecall),agg.v22_combined.localized+" / 432 episodes"],
            ["STRESS: V2.3 SENSITIVE",pct(agg.v23_combined.episodeRecall),agg.v23_combined.localized+" / 432 episodes"],
            ["STRESS NORMAL ALARMS",agg.v23_combined.normalAlarms+"/72","V2.2: "+agg.v22_combined.normalAlarms+"/72 · lower is better"]
        ]){
            const card=el("article","panel instrument analysis-kpi");
            card.append(el("div","instrument-top",label),el("strong","",value),el("p","",sub));grid.append(card);
        }
        function table(id,headers,rows){
            const box=by(id),head=el("div","benchmark-grid");headers.forEach(x=>head.append(el("span","",x)));box.append(head);
            for(const r of rows){
                const row=el("div","benchmark-grid");row.append(el("span","",r.label));
                for(const [n,d] of r.values){
                    const cell=el("div");cell.append(el("span","",n+"/"+d));
                    const bar=el("div","bar-track"),fill=el("i");fill.style.width=n/d*100+"%";
                    if(r.alarm)fill.style.background="#fb8d8c";bar.append(fill);cell.append(bar);row.append(cell);
                }
                box.append(row);
            }
        }
        const names={normal:"Normal (false alarms)",brake:"Abrupt braking",rpm:"RPM oscillation",thermal:"Thermal rise",range:"Sensor range",subtle:"Subtle pattern",repeat:"Repeated frames"};
        table("benchmark-body",["Scenario","V2.2 combined","V2.3 rules","V2.3 sensitive"],
            Object.entries(benchmark.stress.groups).map(([k,g])=>({label:names[k],alarm:k==="normal",values:
            ["v22_combined","v23_rules","v23_combined"].map(m=>[k==="normal"?g[m].flagged:g[m].localized,g[m].trips])})));
        table("confirm-body",["Scenario","V2.2 combined","V2.3 sensitive","V2.3 cautious"],
            Object.entries(confirmation.groupCounts).map(([k,g])=>({label:names[k],alarm:k==="normal",values:
            ["v22","sensitive","cautious"].map(m=>[k==="normal"?g[m].flagged:g[m].localized,g[m].trips])})));
        const leg=benchmark.legacy.aggregate;
        table("legacy-body",["Metric","V2.2 combined","V2.3 model only","V2.3 sensitive"],[
            {label:"Localized episodes",values:[[leg.v22_combined.localized,leg.v22_combined.abnormal],[leg.v23_model.localized,leg.v23_model.abnormal],[leg.v23_combined.localized,leg.v23_combined.abnormal]]},
            {label:"Normal false alarms",alarm:true,values:[[leg.v22_combined.normalAlarms,leg.v22_combined.normal],[leg.v23_model.normalAlarms,leg.v23_model.normal],[leg.v23_combined.normalAlarms,leg.v23_combined.normal]]}]);
        const profiles={stop_go:"Stop / go",cruise:"Cruise",high_load:"High load",cold_start:"Cold start",low_speed:"Low speed",variable_sampling:"Variable sampling"};
        table("profile-body",["Profile","V2.2 combined","V2.3 rules","V2.3 sensitive"],
            Object.entries(benchmark.stress.profiles).map(([k,g])=>({label:profiles[k],alarm:true,
            values:["v22_combined","v23_rules","v23_combined"].map(m=>[g[m].normalFlagged,g[m].normalTrips])})));
        by("method").textContent="Trained "+learned.trees.length+" trees on "+learned.training.frames.toLocaleString()+" feature rows from "+learned.training.trips+" normal fictional trips. Validation selected the contextual 11-feature candidate using 60 separate normal calibration and 200 labeled development trips. First stress test: "+benchmark.stress.trips+" independent synthetic trajectories. A second "+confirmation.trips+"-trip stress seed group tested a more cautious threshold chosen from development only: "+confirmation.aggregate.cautious.localized+"/288 episodes, "+confirmation.aggregate.cautious.normalAlarms+"/48 normal false alarms. Python/browser score parity: "+benchmark.stress.parity.compared.toLocaleString()+" frames.";
    }
    by("policy").value=policyMode;by("policy").onchange=switchPolicy;
    by("log").onchange=()=>{select(by("log").value);};
    by("seek").oninput=()=>{stop();cursor=Number(by("seek").value);draw();};
    by("play").onclick=()=>{if(timer!==null){stop();return;}if(cursor===current.rows.length-1){cursor=0;selectedEvent=null;eventKey=null;}draw();by("play").classList.add("playing");by("play").setAttribute("aria-label","Pause replay");tick();};
    by("reset").onclick=()=>{stop();cursor=0;selectedEvent=null;inspectorKey=null;eventKey=null;draw();};
    by("rate").onchange=()=>{if(timer!==null){clearTimeout(timer);tick();}};
    by("event-filter").onchange=by("all-events").onchange=()=>{eventKey=null;renderEvents();};
    by("import").onclick=()=>by("file").click();
    by("file").onchange=async()=>{const f=by("file").files[0];await importFile(f);by("file").value="";};
    by("pdf").onclick=downloadPDF;by("save").onclick=save;by("remove").onclick=remove;
    by("tab-live").onclick=by("back").onclick=()=>showEvaluation(false);by("tab-bench").onclick=()=>showEvaluation(true);
    renderEvaluation();populate("stress_high_load_thermal");select(by("log").value);
})();
