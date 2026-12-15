# DriveTrace (offline prototype)
Replays synthetic vehicle telemetry. No vehicle, service, external library, or internet connection required. Open demo.html in your browser and choose a sample, play/pause, or scrub. The synthetic overheat log triggers one alert at t=9 s, while the normal log does not alert.

Regenerate: `python3 drivetrace.py samples/normal_drive.csv samples/overheat_demo.csv -o demo.html`
Tests: `python3 -m unittest -v`

Input columns: elapsed seconds, km/h, revolutions/minute, coolant °C (`timestamp,speed,rpm,coolant`). The illustrative rule alerts once per observed episode of at least five seconds above or equal to 110 °C. More than two seconds between readings resets the episode since missing data is not evidence. Timing in replay follows CSV intervals, with pauses longer than two seconds shortened for navigation. This is not vehicle diagnostics, live data collection, or an OBD integration.
