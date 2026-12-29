/* Minimal dependency-free, multipage PDF report. ASCII base fonts; user text escaped. */
(function(root){
    "use strict";
    function ascii(s) { return String(s).replaceAll("·","-").replaceAll("…"," to ").replaceAll("≥",">=").replaceAll("≤","<=").replaceAll("−","-").replaceAll("–","-").replaceAll("°"," deg ").replaceAll("²","^2").replaceAll("ı","i").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^\x20-\x7E]/g,"?"); }
    function escape(s) { return ascii(s).replace(/\\/g,"\\\\").replace(/\(/g,"\\(").replace(/\)/g,"\\)"); }
    function wrap(s,width=92) {
        let line="", out=[];
        for (const word of ascii(s).split(/\s+/)) {
            if (word.length>width) {
                if (line) out.push(line);
                let rest=word; while(rest.length>width){out.push(rest.slice(0,width));rest=rest.slice(width);}
                line=rest; continue;
            }
            if (line && line.length+word.length+1>width) {out.push(line);line=word;}
            else line += (line?" ":"")+word;
        }
        if(line) out.push(line);
        return out;
    }
    function generate(name, source, rows, result, summary, model) {
        const number = (n, digits=1) => n===null?"N/A":n.toFixed(digits);
        const lines=[
            "Session: " + name, "Source: " + source, "Report generated: " + new Date().toISOString(),
            "Research prototype - not a vehicle diagnostic system or a safety warning.",
            "Built-in logs and model training/evaluation use synthetic data.",
            "",
            "TRIP OVERVIEW",
            "Readings: "+summary.readings+" (plausible: "+summary.validReadings+")",
            "Observed duration: "+number(summary.duration)+" s | Approx. distance: "+number(summary.distance,3)+" km",
            "Max speed: "+number(summary.maxSpeed)+" km/h | Max RPM: "+number(summary.maxRPM,0)+" rpm",
            "Max coolant: "+number(summary.maxCoolant)+" C",
            "Rule events: "+summary.ruleEvents+" | Data-quality: "+summary.qualityEvents+" | Learned: "+summary.learnedEvents,
            "Model: Isolation Forest / "+model.trees.length+" trees / "+model.training.trips+" synthetic normal training trips.",
            "Policy: "+model.policyName+" | Score coverage: "+summary.scoreable+" / "+summary.readings+" readings.",
            "Anomaly threshold: "+number(model.threshold,4)+" (score, not a probability).",
            "Missing intervals and implausible readings are excluded from model scoring.",
            "", "EVENT LOG (whole session)"
        ];
        if (!result.events.length) lines.push("No events detected by these experimental checks.");
        for (const e of result.events) {
            lines.push("t="+number(e.timestamp,2)+" s | "+e.title.toUpperCase()+" | "+e.detail);
            const ev=e.evidence;
            if(ev){
                lines.push("Criterion: "+ev.criterion);
                for(const [name,value,unit] of ev.measurements)lines.push("  "+name+": "+number(value,(name==="Anomaly score"||name==="Model threshold")?4:2)+" "+unit);
                if(ev.probe){
                    for(const f of ev.probe.factors)lines.push("  Model sensitivity: "+f.label+" observed "+number(f.actual,2)+" "+f.unit+
                        "; normal median "+number(f.referenceMedian,2)+"; score drop "+number(f.scoreDrop,3)+".");
                    lines.push("Sensitivity probes are not causal or mechanical diagnosis.");
                }
                lines.push("Note: "+ev.note,"");
            }
        }
        lines.push("", "LIMITATIONS", "No live vehicle, OBD-II, ECU or diagnostic integration. Synthetic tests do not establish field accuracy.",
        "Distance uses only consecutive plausible speed readings within 2 seconds.",
        "Source / methodology: github.com/ugurmetinkarabulut/drivetrace");
        const content=lines.flatMap(s=>s?wrap(s):[""]);
        const pages=[];for(let i=0;i<content.length;i+=41) pages.push(content.slice(i,i+41));
        const objects=["", "<< /Type /Catalog /Pages 2 0 R >>","", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>"];
        const kids=[];
        for (const [i,page] of pages.entries()) {
            const pageId=objects.length, streamId=pageId+1;kids.push(pageId+" 0 R");
            const heading="0.06 0.14 0.2 rg 0 760 595 82 re f\nBT /F2 24 Tf 0.92 0.97 0.98 rg 36 801 Td (DriveTrace) Tj ET\nBT /F1 11 Tf 0.65 0.85 0.86 rg 36 781 Td (OFFLINE TELEMETRY REPORT | V2.3) Tj ET\n";
            let stream=heading+"BT /F1 10 Tf 0.1 0.16 0.2 rg 36 735 Td 15 TL\n";
            for (const line of page) stream+="("+escape(line)+") Tj T*\n";
            stream+="ET\n0.28 0.35 0.4 rg BT /F1 9 Tf 36 29 Td (Experimental research | Page "+(i+1)+" / "+pages.length+") Tj ET\n";
            objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents "+streamId+" 0 R >>");
            objects.push("<< /Length "+stream.length+" >>\nstream\n"+stream+"endstream");
        }
        objects[2]="<< /Type /Pages /Kids ["+kids.join(" ")+"] /Count "+pages.length+" >>";
        let pdf="%PDF-1.4\n", offsets=[0];
        for(let i=1;i<objects.length;i++){offsets.push(pdf.length);pdf+=i+" 0 obj\n"+objects[i]+"\nendobj\n";}
        const xref=pdf.length;
        pdf+="xref\n0 "+objects.length+"\n0000000000 65535 f \n";
        for(let i=1;i<offsets.length;i++)pdf+=String(offsets[i]).padStart(10,"0")+" 00000 n \n";
        pdf+="trailer\n<< /Size "+objects.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
        return pdf;
    }
    const api={generate};
    if(typeof module==="object"&&module.exports) module.exports=api;else root.DT_REPORT_V23=api;
})(globalThis);
