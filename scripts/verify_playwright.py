import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

REPO_ROOT = Path("/home/antigravity/street-racers")
sys.path.insert(0, str(REPO_ROOT / "arch"))
from street_racers_arch.server import LocalAssetServer  # noqa: E402

OUT = Path("/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/6ad1cfba-d4c5-49d8-875c-d5c043e7a2c0/scratch")
OUT.mkdir(parents=True, exist_ok=True)


def main():
    errors = []
    console_errors = []

    with LocalAssetServer(REPO_ROOT / "dist", preferred_port=0) as srv:
        base_url = srv.base_url
        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                args=[
                    "--use-gl=angle",
                    "--use-angle=swiftshader",
                    "--enable-webgl",
                    "--ignore-gpu-blocklist",
                    "--no-sandbox",
                ],
            )
            page = browser.new_page(viewport={"width": 1280, "height": 720})
            page.on("pageerror", lambda err: errors.append(str(err)))
            page.on(
                "console",
                lambda msg: console_errors.append(msg.text)
                if msg.type == "error" and "fonts.googleapis" not in msg.text and "fonts.gstatic" not in msg.text
                else None,
            )

            page.goto(f"{base_url}/", wait_until="domcontentloaded", timeout=30000)
            page.wait_for_timeout(1000)

            # 1) Title screen screenshot
            title_txt = page.locator("h1.title-headline").inner_text()
            assert "STREET RACERS" in title_txt, f"Unexpected title: {title_txt}"
            page.screenshot(path=str(OUT / "01_title.png"))
            print("OK 01_title:", title_txt)

            # 2) Verify trailer modal loads video metadata and closes via Escape
            page.click("#btn-watch-trailer")
            page.wait_for_timeout(1200)
            vid_info = page.evaluate(
                """() => {
                    const v = document.getElementById('trailer-video');
                    return { readyState: v.readyState, videoWidth: v.videoWidth, videoHeight: v.videoHeight, duration: v.duration };
                }"""
            )
            print("TRAILER VIDEO:", vid_info)
            assert vid_info["readyState"] >= 1 and vid_info["videoWidth"] > 0, f"Video failed to load: {vid_info}"
            page.keyboard.press("Escape")
            page.wait_for_timeout(250)
            assert page.locator("#modal-trailer.hidden").count() == 1, "Escape did not close trailer modal"

            # 3) Enter Garage & verify all 4 division counts (4 + 5 + 4 + 3 = 16)
            page.click("#btn-enter-garage")
            page.wait_for_timeout(900)
            all_count = page.locator("#garage-carousel .car-card").count()
            assert all_count == 16, f"Expected 16 cars, got {all_count}"

            counts = {}
            for div_id in ["muscle", "jdm", "italian", "german"]:
                page.click(f'.div-filter-btn[data-div="{div_id}"]')
                page.wait_for_timeout(180)
                counts[div_id] = page.locator("#garage-carousel .car-card").count()
            print("DIVISION COUNTS:", counts)
            assert counts == {"muscle": 4, "jdm": 5, "italian": 4, "german": 3}

            # Screenshot of Audi R8 V10 & Mazda RX-7 (newly sculpted front/rear signatures)
            page.click('.div-filter-btn[data-div="german"]')
            page.wait_for_timeout(180)
            page.click('.car-card[data-car-id="audi_r8_v10"]')
            page.wait_for_timeout(800)
            page.screenshot(path=str(OUT / "02_garage_r8.png"))

            page.click('.div-filter-btn[data-div="jdm"]')
            page.wait_for_timeout(180)
            page.click('.car-card[data-car-id="mazda_rx7"]')
            page.wait_for_timeout(800)
            page.screenshot(path=str(OUT / "03_garage_rx7.png"))

            # Select Skyline GT-R R34 and customize!
            page.click('.car-card[data-car-id="nissan_gtr34"]')
            page.wait_for_timeout(600)

            page.click("#btn-garage-customize")
            page.wait_for_timeout(600)
            page.click('.swatch-btn[data-sw-key="color"][data-sw-val="#ff6b1a"]')
            page.wait_for_timeout(250)
            page.click('.chip-opt[data-key="spoiler"][data-val="big_wang"]')
            page.wait_for_timeout(500)

            # Switch to Performance tab & upgrade Engine
            credits_before = int(page.locator("#hud-credits").inner_text().replace(",", ""))
            pi_before = int(page.locator("#custom-pi-badge .pi-num").inner_text())
            page.click("#tab-performance")
            page.wait_for_timeout(250)
            page.click('.btn-buy-part[data-buy="engine"]')
            page.wait_for_timeout(350)
            credits_after = int(page.locator("#hud-credits").inner_text().replace(",", ""))
            pi_after = int(page.locator("#custom-pi-badge .pi-num").inner_text())
            print(f"UPGRADE: credits {credits_before}->{credits_after}, PI {pi_before}->{pi_after}")
            assert credits_after < credits_before, "Credits did not decrement on upgrade"
            assert pi_after > pi_before, "PI did not increase after Engine upgrade"
            page.screenshot(path=str(OUT / "05_customize.png"))

            # 4) Verify MPH speed unit propagation & two-step Reset Save confirmation
            page.click("#btn-settings-top")
            page.wait_for_timeout(250)
            page.click('.settings-tab[data-stab="display"]')
            page.wait_for_timeout(150)
            page.click('#set-speed-unit .chip-opt[data-unit="mph"]')
            page.wait_for_timeout(200)
            assert "mph" in page.locator("#customize-live-stats").inner_text().lower(), "MPH did not update telemetry"
            page.click('#set-speed-unit .chip-opt[data-unit="kmh"]')
            page.wait_for_timeout(150)

            page.click('.settings-tab[data-stab="gameplay"]')
            page.wait_for_timeout(150)
            page.click("#btn-reset-save")
            page.wait_for_timeout(150)
            assert "confirmar" in page.locator("#btn-reset-save").inner_text().lower(), "2-step reset confirmation missing"
            assert int(page.locator("#hud-credits").inner_text().replace(",", "")) == credits_after, "Save wiped on 1st click!"
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)
            assert page.locator("#modal-settings.hidden").count() == 1, "Escape did not close settings modal"

            # 5) Track Selector & verify all 7 images loaded
            page.click("#btn-custom-to-tracks")
            page.wait_for_timeout(1000)
            tr_all = page.locator("#tracks-grid .track-card").count()
            assert tr_all == 7, f"Expected 7 tracks, got {tr_all}"
            cont_counts = {}
            for cont in ["europa", "america", "asia"]:
                page.click(f'#track-continent-tabs .chip-opt[data-cont="{cont}"]')
                page.wait_for_timeout(180)
                cont_counts[cont] = page.locator("#tracks-grid .track-card").count()
            print("CONTINENT COUNTS:", cont_counts)
            assert cont_counts == {"europa": 3, "america": 2, "asia": 2}
            page.click('#track-continent-tabs .chip-opt[data-cont="all"]')
            page.wait_for_timeout(700)
            img_status = page.evaluate(
                """() => [...document.querySelectorAll('#tracks-grid img')].map(img => ({ src: img.getAttribute('src'), w: img.naturalWidth }))"""
            )
            assert all(x["w"] > 0 for x in img_status), f"Broken track images: {img_status}"
            page.screenshot(path=str(OUT / "06_tracks.png"))

            # 6) Launch race on Miami & test Escape modal stack (Pause -> Settings -> Escape -> still Paused!)
            page.click('.track-card[data-track-id="usa_miami"]')
            page.wait_for_timeout(200)
            page.click("#btn-launch-race")
            page.wait_for_selector("#screen-race.active", timeout=10000)
            page.wait_for_selector("#hud-countdown.hidden", state="attached", timeout=20000)

            page.keyboard.down("KeyW")
            page.keyboard.down("ShiftLeft")
            page.wait_for_timeout(2000)
            page.screenshot(path=str(OUT / "07_race_miami.png"))
            page.keyboard.up("ShiftLeft")
            page.keyboard.up("KeyW")

            # Pause -> Settings -> Escape closes Settings ONLY, keeping Pause open
            page.keyboard.press("Escape")
            page.wait_for_timeout(250)
            assert page.locator("#modal-pause.hidden").count() == 0, "Pause modal should be open"
            page.click("#btn-pause-settings")
            page.wait_for_timeout(250)
            assert page.locator("#modal-settings.hidden").count() == 0, "Settings modal should be open"
            # Switch to ThinkPad T420 Performance Mode live mid-race!
            page.click('.preset-card[data-preset="performance"]')
            page.wait_for_timeout(350)
            page.keyboard.press("Escape")
            page.wait_for_timeout(250)
            assert page.locator("#modal-settings.hidden").count() == 1, "Settings modal should close on Escape"
            assert page.locator("#modal-pause.hidden").count() == 0, "Pause modal MUST stay open when closing Settings!"

            # Switch to Tokyo Wangan night race in ThinkPad T420 Performance Mode at 1366x768
            page.set_viewport_size({"width": 1366, "height": 768})
            page.click("#btn-pause-tracks")
            page.wait_for_timeout(450)
            page.click('.track-card[data-track-id="japan_tokyo"]')
            page.wait_for_timeout(200)
            page.click("#btn-launch-race")
            page.wait_for_selector("#screen-race.active", timeout=10000)
            page.wait_for_selector("#hud-countdown.hidden", state="attached", timeout=20000)
            page.keyboard.down("KeyW")
            page.keyboard.down("ShiftLeft")
            page.wait_for_timeout(1600)
            page.screenshot(path=str(OUT / "08_race_tokyo_t420.png"))
            page.keyboard.up("ShiftLeft")
            page.keyboard.up("KeyW")

            # 7) Verify ThinkPad T420 compact 1024x576 viewport fits Title screen without vertical clipping
            page.set_viewport_size({"width": 1024, "height": 576})
            page.goto(f"{base_url}/?perf=ultra_low", wait_until="domcontentloaded", timeout=30000)
            page.wait_for_timeout(800)
            strip_bottom = page.evaluate(
                """() => document.querySelector('.title-divisions-strip').getBoundingClientRect().bottom"""
            )
            print(f"1024x576 TITLE STRIP BOTTOM: {strip_bottom:.1f}px (viewport 576px)")
            assert strip_bottom <= 576.5, f"Title division cards overflow 1024x576 viewport: {strip_bottom}"
            page.screenshot(path=str(OUT / "09_t420_1024x576_title.png"))

            browser.close()

    print("PAGE ERRORS:", errors)
    print("CONSOLE ERRORS:", console_errors)
    if errors or console_errors:
        raise SystemExit(1)
    print("ALL PLAYWRIGHT & AUDIT CHECKS PASSED!")


if __name__ == "__main__":
    main()
