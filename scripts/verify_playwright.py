import os
import subprocess
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

OUT = Path("/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/6ad1cfba-d4c5-49d8-875c-d5c043e7a2c0/scratch")
OUT.mkdir(parents=True, exist_ok=True)


def main():
    srv = subprocess.Popen(
        ["npm", "run", "preview", "--", "--host", "127.0.0.1", "--port", "4173"],
        cwd="/home/antigravity/street-racers",
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    time.sleep(2.5)
    errors = []
    console_errors = []

    try:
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

            page.goto("http://127.0.0.1:4173/", wait_until="domcontentloaded", timeout=30000)
            page.wait_for_timeout(1200)

            # 1) Title screen screenshot
            title_txt = page.locator("h1.title-headline").inner_text()
            assert "STREET RACERS" in title_txt, f"Unexpected title: {title_txt}"
            page.screenshot(path=str(OUT / "01_title.png"))
            print("OK 01_title:", title_txt)

            # 2) Verify trailer modal loads video metadata
            page.click("#btn-watch-trailer")
            page.wait_for_timeout(1400)
            vid_info = page.evaluate(
                """() => {
                    const v = document.getElementById('trailer-video');
                    return { readyState: v.readyState, videoWidth: v.videoWidth, videoHeight: v.videoHeight, duration: v.duration };
                }"""
            )
            print("TRAILER VIDEO:", vid_info)
            assert vid_info["readyState"] >= 1 and vid_info["videoWidth"] > 0, f"Video failed to load: {vid_info}"
            page.click("#btn-close-trailer")
            page.wait_for_timeout(300)

            # 3) Enter Garage & verify all 4 division counts (4 + 5 + 4 + 3 = 16)
            page.click("#btn-enter-garage")
            page.wait_for_timeout(1000)
            all_count = page.locator("#garage-carousel .car-card").count()
            assert all_count == 16, f"Expected 16 cars, got {all_count}"

            counts = {}
            for div_id in ["muscle", "jdm", "italian", "german"]:
                page.click(f'.div-filter-btn[data-div="{div_id}"]')
                page.wait_for_timeout(200)
                counts[div_id] = page.locator("#garage-carousel .car-card").count()
            print("DIVISION COUNTS:", counts)
            assert counts == {"muscle": 4, "jdm": 5, "italian": 4, "german": 3}

            # Screenshot of Ferrari F40 in garage
            page.click('.div-filter-btn[data-div="italian"]')
            page.wait_for_timeout(200)
            page.click('.car-card[data-car-id="ferrari_f40"]')
            page.wait_for_timeout(900)
            page.screenshot(path=str(OUT / "02_garage_f40.png"))

            # Screenshot of BMW M4 GT in garage
            page.click('.div-filter-btn[data-div="german"]')
            page.wait_for_timeout(200)
            page.click('.car-card[data-car-id="bmw_m4_gt"]')
            page.wait_for_timeout(900)
            page.screenshot(path=str(OUT / "03_garage_m4.png"))

            # Screenshot of Challenger Demon
            page.click('.div-filter-btn[data-div="muscle"]')
            page.wait_for_timeout(200)
            page.click('.car-card[data-car-id="challenger_demon"]')
            page.wait_for_timeout(900)
            page.screenshot(path=str(OUT / "04_garage_challenger.png"))

            # Select Skyline GT-R R34 and customize!
            page.click('.div-filter-btn[data-div="jdm"]')
            page.wait_for_timeout(200)
            page.click('.car-card[data-car-id="nissan_gtr34"]')
            page.wait_for_timeout(800)

            page.click("#btn-garage-customize")
            page.wait_for_timeout(800)
            # Change paint to orange and spoiler to Big Wang
            page.click('.swatch-btn[data-sw-key="color"][data-sw-val="#ff6b1a"]')
            page.wait_for_timeout(300)
            page.click('.chip-opt[data-key="spoiler"][data-val="big_wang"]')
            page.wait_for_timeout(600)

            # Switch to Performance tab & upgrade Engine
            credits_before = int(page.locator("#hud-credits").inner_text().replace(",", ""))
            pi_before = int(page.locator("#custom-pi-badge .pi-num").inner_text())
            page.click("#tab-performance")
            page.wait_for_timeout(300)
            page.click('.btn-buy-part[data-buy="engine"]')
            page.wait_for_timeout(400)
            credits_after = int(page.locator("#hud-credits").inner_text().replace(",", ""))
            pi_after = int(page.locator("#custom-pi-badge .pi-num").inner_text())
            print(f"UPGRADE: credits {credits_before}->{credits_after}, PI {pi_before}->{pi_after}")
            assert credits_after < credits_before, "Credits did not decrement on upgrade"
            assert pi_after > pi_before, "PI did not increase after Engine upgrade"
            page.screenshot(path=str(OUT / "05_customize.png"))

            # 4) Track Selector & verify all 7 images loaded
            page.click("#btn-custom-to-tracks")
            page.wait_for_timeout(1200)
            tr_all = page.locator("#tracks-grid .track-card").count()
            assert tr_all == 7, f"Expected 7 tracks, got {tr_all}"
            cont_counts = {}
            for cont in ["europa", "america", "asia"]:
                page.click(f'#track-continent-tabs .chip-opt[data-cont="{cont}"]')
                page.wait_for_timeout(200)
                cont_counts[cont] = page.locator("#tracks-grid .track-card").count()
            print("CONTINENT COUNTS:", cont_counts)
            assert cont_counts == {"europa": 3, "america": 2, "asia": 2}
            page.click('#track-continent-tabs .chip-opt[data-cont="all"]')
            page.wait_for_timeout(900)
            img_status = page.evaluate(
                """() => [...document.querySelectorAll('#tracks-grid img')].map(img => ({ src: img.getAttribute('src'), w: img.naturalWidth }))"""
            )
            print("TRACK IMAGES:", img_status)
            assert all(x["w"] > 0 for x in img_status), f"Broken track images: {img_status}"
            page.screenshot(path=str(OUT / "06_tracks.png"))

            # 5) Launch race on Miami & drive!
            page.click('.track-card[data-track-id="usa_miami"]')
            page.wait_for_timeout(200)
            page.click("#btn-launch-race")
            page.wait_for_selector("#screen-race.active", timeout=10000)
            page.wait_for_selector("#hud-countdown.hidden", state="attached", timeout=20000)

            page.keyboard.down("KeyW")
            page.keyboard.down("ShiftLeft")
            page.wait_for_timeout(2400)
            page.keyboard.down("KeyD")
            page.wait_for_timeout(400)
            page.keyboard.up("KeyD")
            page.screenshot(path=str(OUT / "07_race_miami.png"))
            page.keyboard.up("ShiftLeft")
            page.keyboard.up("KeyW")

            lap_text = page.locator("#hud-lap").inner_text()
            timer_text = page.locator("#hud-timer").inner_text()
            print(f"RACE MIAMI OK: lap={lap_text}, timer={timer_text}")

            # 6) Check pause menu & switch to Tokyo Wangan night race
            page.keyboard.press("Escape")
            page.wait_for_timeout(300)
            page.click("#btn-pause-tracks")
            page.wait_for_timeout(500)
            page.click('.track-card[data-track-id="japan_tokyo"]')
            page.wait_for_timeout(200)
            page.click("#btn-launch-race")
            page.wait_for_selector("#screen-race.active", timeout=10000)
            page.wait_for_selector("#hud-countdown.hidden", state="attached", timeout=20000)
            page.keyboard.down("KeyW")
            page.keyboard.down("ShiftLeft")
            page.wait_for_timeout(1800)
            page.screenshot(path=str(OUT / "08_race_tokyo.png"))
            page.keyboard.up("ShiftLeft")
            page.keyboard.up("KeyW")

            browser.close()

    finally:
        srv.terminate()
        try:
            srv.wait(timeout=5)
        except Exception:
            srv.kill()

    print("PAGE ERRORS:", errors)
    print("CONSOLE ERRORS:", console_errors)
    if errors or console_errors:
        raise SystemExit(1)
    print("ALL PLAYWRIGHT CHECKS PASSED!")


if __name__ == "__main__":
    main()
