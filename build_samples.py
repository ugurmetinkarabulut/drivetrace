"""Bundle all sample CSV logs as JS so opening index.html works without a server."""
import csv
import json
from pathlib import Path
from simulate import DESCRIPTIONS

root = Path(__file__).resolve().parent
logs = []
for path in sorted((root / "samples").glob("*.csv")):
    with path.open(newline="", encoding="utf-8") as f:
        rows = [{k: float(v) for k, v in row.items()} for row in csv.DictReader(f)]
    name = DESCRIPTIONS.get(path.stem.removeprefix("v2_"), {
        "normal_drive": "Legacy normal drive (15 s)", "overheat_demo": "Legacy overheat (15 s)"
    }.get(path.stem, path.stem))
    logs.append({"id": path.stem, "name": name, "source": "Synthetic sample", "rows": rows})
(root / "assets" / "samples.js").write_text("globalThis.DT_SAMPLES = "+json.dumps(logs, separators=(",", ":"), ensure_ascii=True)+";\n")
