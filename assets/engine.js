/* DriveTrace 2.2 | Offline analysis. All thresholds are experimental. */
(function (root, factory) {
    const engine = factory();
    if (typeof module === "object" && module.exports) module.exports = engine;
    else root.DriveTrace = engine;
})(globalThis, () => {
    "use strict";
    const fields = ["timestamp", "speed", "rpm", "coolant"];
    const features = ["speed", "rpm", "coolant", "accel", "rpmRate", "tempRate", "rpmPerSpeed"];
    const MAX_ROWS = 20000, MAX_GAP = 2;
    const eventNames = {
        overheat: "Coolant threshold", thermal: "Temperature rise", braking: "Abrupt deceleration",
        rpm: "Erratic RPM", sensor: "Sensor range", gap: "Telemetry gap", ml: "Learned anomaly"
    };
    const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
    function parseCSV(text) {
        const lines = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
        const cells = line => line.split(",").map(s => s.trim().replace(/^"([^"]*)"$/, "$1"));
        if (cells(lines[0] || "").join(",").toLowerCase() !== fields.join(",")) {
            throw new Error("Expected columns: timestamp,speed,rpm,coolant (comma-separated).");
        }
        if (lines.length - 1 > MAX_ROWS) throw new Error("At most 20,000 readings per log.");
        const rows = [];
        for (let i = 1; i < lines.length; i++) {
            if (!lines[i].trim()) continue;
            const values = cells(lines[i]);
            if (values.length !== 4 || values.some(v => !decimal.test(v))) {
                throw new Error("Invalid numeric reading at line " + (i + 1));
            }
            const n = values.map(Number);
            if (n.some(v => !Number.isFinite(v) || Math.abs(v) > 1e9) ||
                n[0] < 0 || (rows.length && n[0] <= rows.at(-1).timestamp)) {
                throw new Error("Invalid or non-increasing timestamp / reading at line " + (i + 1));
            }
            rows.push(Object.fromEntries(fields.map((k, j) => [k, n[j]])));
        }
        if (!rows.length) throw new Error("No data rows found.");
        return rows;
    }
    function valid(p) {
        return p && p.speed >= 0 && p.speed <= 300 && p.rpm >= 0 && p.rpm <= 9000 &&
            p.coolant >= -40 && p.coolant <= 150;
    }
    function extract(p, prev) {
        if (!valid(p) || !valid(prev)) return null;
        const dt = p.timestamp - prev.timestamp;
        if (dt <= 0 || dt > MAX_GAP) return null;
        return [p.speed, p.rpm, p.coolant, (p.speed - prev.speed) / 3.6 / dt,
            (p.rpm - prev.rpm) / dt, (p.coolant - prev.coolant) / dt, p.rpm / (p.speed + 25)];
    }
    function averagePath(n) {
        return n <= 1 ? 0 : n === 2 ? 1 : 2 * (Math.log(n - 1) + 0.5772156649015329) - 2 * (n - 1) / n;
    }
    function anomalyScore(x, model) {
        if (!x || !model || !model.trees?.length) return null;
        x = x.map(Math.fround);
        let depth = 0;
        for (const tree of model.trees) {
            let index = 0, steps = 0;
            while (tree[index][0] !== -1) {
                const [f, threshold, left, right] = tree[index];
                index = x[f] <= threshold ? left : right;
                steps++;
            }
            depth += steps + averagePath(tree[index][1]);
        }
        return Math.pow(2, -depth / (model.trees.length * averagePath(model.maxSamples)));
    }
    function analyze(rows, model = null) {
        const events = [], scores = [], frames = [], state = {};
        const add = (kind, i, start, detail, severity = "warning") => {
            events.push({kind, title: eventNames[kind], index: i, startIndex: start,
                timestamp: rows[i].timestamp, start: rows[start].timestamp, detail, severity});
        };
        function episode(kind, hit, i, minimum, detail, severity, timeBased = true) {
            if (!hit) { delete state[kind]; return; }
            const s = state[kind] || (state[kind] = {start: i, count: 0, emitted: false});
            s.count++;
            if (!s.emitted && (timeBased ? rows[i].timestamp - rows[s.start].timestamp >= minimum : s.count >= minimum)) {
                add(kind, i, s.start, detail, severity);
                s.emitted = true;
            }
        }
        for (let i = 0; i < rows.length; i++) {
            const p = rows[i], prev = rows[i - 1], good = valid(p);
            const gap = prev && p.timestamp - prev.timestamp > MAX_GAP;
            if (gap) {
                for (const k of Object.keys(state)) delete state[k];
                add("gap", i, i, "Missing interval: " + (p.timestamp - prev.timestamp).toFixed(2) + " s", "quality");
            }
            episode("sensor", !good, i, 1, "Reading falls outside illustrative sensor bounds.", "quality", false);
            const x = extract(p, prev);
            scores.push(anomalyScore(x, model));
            frames.push(x);
            episode("overheat", good && p.coolant >= 110, i, 5,
                "Coolant at or above 110 °C for ≥5 consecutive observed seconds.", "critical");
            // A sustained rise rather than a single noisy spike.
            episode("thermal", !!x && x[5] >= 0.8, i, 4,
                "Temperature rises ≥0.8 °C/s across a sustained observed interval.", "warning");
            episode("braking", !!x && x[3] <= -3, i, 1,
                "Observed deceleration ≤−3 m/s². Not a driver or brake diagnosis.", "warning", false);
            episode("rpm", !!x && Math.abs(x[4]) >= 850, i, 3,
                "At least three consecutive large RPM changes (≥850 rpm/s).", "warning", false);
            episode("ml", scores[i] !== null && scores[i] >= model.threshold, i, model?.minConsecutive || 3,
                "Unusual pattern compared with synthetic normal training drives.", "model", false);
        }
        return {events, scores, frames};
    }
    function summary(rows, result) {
        const good = rows.filter(valid);
        let distance = 0;
        for (let i = 1; i < rows.length; i++) {
            const a = rows[i - 1], b = rows[i], dt = b.timestamp - a.timestamp;
            if (valid(a) && valid(b) && dt <= MAX_GAP)
                distance += (a.speed + b.speed) / 2 * dt / 3600;
        }
        return {
            readings: rows.length, duration: rows.at(-1).timestamp - rows[0].timestamp,
            distance, validReadings: good.length,
            maxSpeed: good.length ? good.reduce((m, p) => Math.max(m, p.speed), 0) : null,
            maxRPM: good.length ? good.reduce((m, p) => Math.max(m, p.rpm), 0) : null,
            maxCoolant: good.length ? good.reduce((m, p) => Math.max(m, p.coolant), -Infinity) : null,
            ruleEvents: result.events.filter(e => !["ml", "gap", "sensor"].includes(e.kind)).length,
            qualityEvents: result.events.filter(e => ["gap", "sensor"].includes(e.kind)).length,
            learnedEvents: result.events.filter(e => e.kind === "ml").length
        };
    }
    return {fields, features, MAX_ROWS, parseCSV, valid, extract, anomalyScore, analyze, summary, eventNames};
});
