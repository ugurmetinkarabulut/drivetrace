# DriveTrace V2.2 verification

Tested 29 December 2026 using a local cloud Linux/Chromium 158 headless runner. The app was opened from its offline file:// entry point, without any HTTP request. No physical vehicle or physical phone was used.

- Legacy Python unittest: 5/5.
- JavaScript Node tests: 38/38 (CSV validation, rules, gap handling, feature validity, distance, score, report generation).
- Actual browser smoke assertions: 28/28, including the 390 px mobile viewport, eight bundled logs, CSV import/save/reload/delete, play/pause/reset/seek/filter, benchmark view, PDF download and V1 replay. No JavaScript errors or external HTTP requests. See browser_checks.json.
- The actual thermal-session PDF was parsed to verify all three event types and unambiguous numerical units. A stress report with 80+ braking events was parsed across multiple pages and contained the final event. PDF export is generated locally, without a service.
- Two separate training/evaluation runs produced byte-identical model.json and benchmark.json. Python vs browser score parity: 21,024 valid final-test frames; max absolute error 1.11e-16.

Synthetic evaluation is a separate experiment, not a software test count, and is not a claim of real-world detection accuracy. No live OBD, sensor capture or ECU integration is implemented.
