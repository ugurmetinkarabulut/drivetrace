# DriveTrace V2.3 verification

Executed 30 December 2026 (Türkiye time) in a Linux cloud CPU environment. Playwright's standard browser download was unavailable in the previous release, so local headless Chromium 158 was used to exercise the actual offline file entry point. There was no internet request by the app, no real vehicle and no physical phone.

- Legacy Python tests: **5/5**.
- Original JS tests: **38/38**. New V2.3 JS tests: **24/24**, including causal context, time-aware persistence, repeated-frame quality event, measured evidence, sensitivity probes, all 19 samples and PDF evidence. Total JavaScript: **62/62**.
- Actual browser: V2.2 archived entry **28/28** offline checks; V2.3 **38/38** offline checks including model policy changes, inspector, threshold/score persistence, evidence PDF, stress dashboard, CSV save/reopen/remove, old routes and mobile 390px viewport. No JavaScript errors or HTTP requests.
- V2.3 two-page exported PDF parsed and rendered, including actual rule values and four-decimal scores, policy choice, score coverage, sensitivity probes, limitations.
- Reproduced chosen Isolation Forest tree nodes bit-for-bit in a fresh fit before final stress scoring. Python/browser stress inference parity **69,675** valid frames (2.22e−16 maximum absolute error).
- Main held-out stress test: 504 trips; independent threshold confirmation: 336 fresh trips; prior regression 180 trips. See model card for results and false alarms. These are experiments distinct from software checks.
- Length stress (repeated synthetic recording deliberately used only for execution performance): 20,000 input rows processed locally with warm median ~682 ms on cloud x86 Node. Actual browser/ARM/vehicle latency was not measured. Detailed local timings in runtime_v23.json and reproduction script benchmark_runtime_v23.js.

This system is an educational prototype, not a validated real-world detection system.
