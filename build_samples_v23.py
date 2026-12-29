"""Embed new synthetic demo logs for a file:// browser without fetch or a server."""
import csv
import json
from pathlib import Path

root=Path(__file__).resolve().parent
names={
"v23_cold_normal":"Dev · cold start",
"v23_highway_normal":"Dev · highway",
"v23_grade_thermal":"Dev · grade / heat rise",
"v23_city_rpm":"Dev · erratic RPM",
"v23_mixed_subtle":"Dev · subtle pattern",
"v23_highway_repeat":"Dev · repeated packets",
"stress_cold_start_normal":"Stress demo · cold start",
"stress_high_load_thermal":"Stress demo · high load / heat rise",
"stress_variable_sampling_normal":"Stress demo · missing / jittered intervals",
"stress_cruise_repeat":"Stress demo · repeated frames",
"stress_stop_go_subtle":"Stress demo · subtle pattern",
}
items=[]
for name,title in names.items():
    with (root/"samples"/(name+".csv")).open(newline="",encoding="utf-8") as fp:
        rows=[{k:float(v) for k,v in row.items()} for row in csv.DictReader(fp)]
    items.append({"id":name,"name":title,"source":"Synthetic sample","rows":rows})
(root/"assets"/"samples_v23.js").write_text("globalThis.DT_SAMPLES_V23 = "+json.dumps(items,separators=(",",":"),ensure_ascii=True)+";\n")
