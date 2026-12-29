"""Real Chromium offline file:// smoke tests; requires playwright and chromium."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
OUT=Path(os.environ.get("DRIVETRACE_QA_DIR", ROOT / "qa-output"))
OUT.mkdir(parents=True,exist_ok=True)
checks=[]
def check(name,value):
    assert value, name
    checks.append(name)


def smoke():
    errs=[]; external=[]
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH","/usr/bin/chromium"),headless=True,
                                  args=["--no-sandbox"])
        context=browser.new_context(viewport={"width":1440,"height":1100},accept_downloads=True)
        context.route("**/*",lambda route: (external.append(route.request.url),route.abort()) if route.request.url.startswith(("http://","https://")) else route.continue_())
        page=context.new_page()
        page.on("pageerror",lambda e:errs.append(str(e)))
        page.goto((ROOT/"index_v22.html").as_uri())
        page.wait_for_selector("#chart-score svg")
        check("1. Offline desktop entry loads", "DriveTrace" in page.title())
        check("2. Four native charts",page.locator(".chart svg").count()==4)
        check("3. Built-in thermal log marked synthetic",page.locator("#source").inner_text()=="Synthetic sample")
        page.select_option("#log","overheat_demo")
        page.locator("#seek").evaluate("(el)=>{el.value=9;el.dispatchEvent(new Event('input'))}")
        check("4. Legacy overheat replay 120°C at t=9",page.locator("#coolant").inner_text()=="120.0")
        check("5. Alert from five-second threshold",page.get_by_role("button",name="Coolant threshold at 0:09.0, seek to event",exact=True).count()==1)
        page.locator("#reset").click()
        check("6. Reset hides future events",page.locator("#time").inner_text()=="0:00.0" and page.locator("#event-count").inner_text()=="0")
        page.locator("#all-events").check()
        check("7. Whole-log toggle reveals future events",int(page.locator("#event-count").inner_text())>=1)
        page.select_option("#event-filter","rules")
        page.get_by_role("button",name="Coolant threshold at 0:09.0, seek to event",exact=True).click()
        check("8. Event click seeks to exact sample",page.locator("#time").inner_text()=="0:09.0")
        page.select_option("#rate","10")
        page.locator("#play").click()
        page.wait_for_timeout(250)
        check("9. Playback advances",int(page.locator("#seek").input_value())>9)
        if page.locator("#play").get_attribute("aria-label")=="Pause replay":page.locator("#play").click()
        check("10. Pause stops playback",page.locator("#play").get_attribute("aria-label")=="Play replay")
        page.select_option("#log","v2_thermal")
        page.locator("#seek").evaluate("(el)=>{el.value=57;el.dispatchEvent(new Event('input'))}")
        page.locator("#event-filter").select_option("all")
        page.locator("#all-events").uncheck()
        page.screenshot(path=str(OUT/"DriveTrace_V22_Desktop.png"),full_page=True)
        with page.expect_download() as thermal_report:
            page.locator("#pdf").click()
        thermal_report.value.save_as(str(OUT/"DriveTrace_V22_Thermal_Report.pdf"))
        check("11. Desktop no horizontal overflow",page.evaluate("document.documentElement.scrollWidth<=innerWidth"))
        page.locator("#tab-bench").click()
        page.wait_for_selector("#benchmark-body")
        check("12. Actual held-out benchmark visible","98.7%" in page.locator("#eval-overview").inner_text())
        page.screenshot(path=str(OUT/"DriveTrace_V22_Benchmark.png"),full_page=True)
        page.locator("#back").click()
        payload=b"timestamp,speed,rpm,coolant\n0,40,1500,90\n1,42,1550,91\n2,41,1530,92\n3,40,1500,93"
        page.locator("#file").set_input_files({"name":"QA_test.csv","mimeType":"text/csv","buffer":payload})
        page.wait_for_function("document.querySelector('#source').innerText.includes('Imported CSV')")
        check("13. Imported CSV local and unverified",page.locator("#source").inner_text()=="Imported CSV (unverified)")
        check("14. Imported readings displayed",page.locator("#speed").inner_text()=="40.0")
        page.locator("#save").click()
        check("15. Save to browser history","Saved locally" in page.locator("#source").inner_text())
        # A reload must retain the saved log, although default selection is sample.
        page.reload()
        page.wait_for_selector("#chart-score svg")
        opt=page.locator("#log option").filter(has_text="Saved · QA_test.csv")
        check("16. Saved history survives reload",opt.count()==1)
        page.select_option("#log",opt.get_attribute("value"))
        check("17. Saved log is reopenable",page.locator("#speed").inner_text()=="40.0")
        with page.expect_download() as download:
            page.locator("#pdf").click()
        download.value.save_as(str(OUT/"DriveTrace_Sample_Report.pdf"))
        check("18. Browser PDF export downloaded", (OUT/"DriveTrace_Sample_Report.pdf").read_bytes().startswith(b"%PDF-1.4"))
        page.locator("#remove").click()
        check("19. Saved session removed",page.locator("#log option").filter(has_text="Saved · QA_test.csv").count()==0)
        page.locator("#file").set_input_files({"name":"bad.csv","mimeType":"text/csv","buffer":b"timestamp,speed,rpm,coolant\n0,1,1,NaN"})
        page.wait_for_selector("#error")
        check("20. Bad input blocked with visible error","Invalid numeric" in page.locator("#error").inner_text())
        page.select_option("#log","v2_sensor")
        page.locator("#all-events").check();page.select_option("#event-filter","quality")
        check("21. Sensor quality filter shows events","Sensor range" in page.locator("#events-list").inner_text())
        # Legacy route preserved.
        page.goto((ROOT/"demo.html").as_uri())
        check("22. Legacy demo intact","OFFLINE TELEMETRY REPLAY" in page.locator("body").inner_text())
        context.close()
        mobile=browser.new_context(viewport={"width":390,"height":844},device_scale_factor=2,is_mobile=True,has_touch=True)
        mobile.route("**/*",lambda route: (external.append(route.request.url),route.abort()) if route.request.url.startswith(("http://","https://")) else route.continue_())
        phone=mobile.new_page();phone.on("pageerror",lambda e:errs.append(str(e)))
        phone.goto((ROOT/"index_v22.html").as_uri());phone.wait_for_selector("#chart-score svg")
        check("23. Mobile no horizontal overflow",phone.evaluate("document.documentElement.scrollWidth<=innerWidth"))
        phone.select_option("#log","v2_subtle")
        phone.locator("#seek").evaluate("(el)=>{el.value=51;el.dispatchEvent(new Event('input'))}")
        check("Mobile subtle sample demonstrates learned observations", "Learned anomaly" in phone.locator("#events-list").inner_text())
        phone.screenshot(path=str(OUT/"DriveTrace_V22_Mobile.png"),full_page=True)
        phone.locator("#tab-bench").click()
        check("24. Mobile evaluation accessible",phone.locator("#benchmark-body").is_visible())
        check("25. Mobile evaluation no horizontal overflow",phone.evaluate("document.documentElement.scrollWidth<=innerWidth"))
        mobile.close();browser.close()
    check("26. No runtime JavaScript errors",not errs)
    check("27. No external HTTP requests",not external)
    (OUT/"browser_checks.json").write_text(json.dumps({"passed":len(checks),"checks":checks,"pageErrors":errs,"externalRequests":external},indent=2)+"\n")
    print(f"{len(checks)} browser smoke assertions passed.")


if __name__=="__main__":
    smoke()
