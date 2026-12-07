import os
import re
import subprocess
import time
import xml.etree.ElementTree as ET

OUT = "kiro-smoke"
os.makedirs(OUT, exist_ok=True)

def adb(*args):
    return subprocess.check_output(["adb", *args], timeout=20)

def screenshot(name):
    with open(os.path.join(OUT, name + ".png"), "wb") as f:
        f.write(adb("exec-out", "screencap", "-p"))

def locate(*names, tries=14):
    targets = {name.lower().strip() for name in names}
    for _ in range(tries):
        try:
            adb("shell", "uiautomator", "dump", "/sdcard/kiro-qa.xml")
            for item in ET.fromstring(adb("shell", "cat", "/sdcard/kiro-qa.xml")).iter("node"):
                candidates = [item.get("text", ""), item.get("content-desc", ""), item.get("resource-id", "").split("/")[-1]]
                if not any(value.lower().strip() in targets for value in candidates):
                    continue
                coords = list(map(int, re.findall(r"\d+", item.get("bounds", ""))))
                if len(coords) == 4 and coords[2] > coords[0] and coords[3] > coords[1]:
                    return ((coords[0] + coords[2]) // 2, (coords[1] + coords[3]) // 2)
        except (ET.ParseError, subprocess.SubprocessError):
            pass
        time.sleep(1)
    raise AssertionError("Missing visible Android control: " + " / ".join(names))

def tap(*names):
    x, y = locate(*names)
    adb("shell", "input", "tap", str(x), str(y))

def field(text, *names):
    tap(*names)
    adb("shell", "input", "text", text)
    adb("shell", "input", "keyevent", "4")

try:
    locate("Create account")
    screenshot("01-login")
    tap("Create account")
    field("KiroQA", "Display name", "account-name")
    field("kiro-qa@example.test", "Email", "email")
    field("PreviewOnly12345", "Password", "password")
    tap("Sign up")
    locate("Play game")
    screenshot("02-home")
    tap("Play game")
    locate("Close game")
    locate("Play preview")
    screenshot("06-runner-ready")
    tap("Play preview")
    time.sleep(0.5)
    screenshot("06b-runner-after-start")
    locate("Run complete", "Run again", tries=8)
    screenshot("07-runner-finished")
    adb("shell", "input", "keyevent", "4")
    locate("Play game")
    screenshot("08-return-to-feed")
    tap("Discover")
    locate("Recommended for you", "Most played on this device")
    screenshot("03-discover")
    tap("My Games")
    locate("No games saved yet.")
    screenshot("04-my-games")
    tap("Profile")
    locate("Create your first game")
    screenshot("05-profile")
    adb("shell", "input", "keyevent", "4")
    locate("No games saved yet.")
    adb("shell", "input", "keyevent", "4")
    locate("Recommended for you", "Most played on this device")
    screenshot("05b-android-back-to-discover")
    # WebView doesn't always expose the search placeholder in the native tree.
    # Scroll the visible catalog and tap the named Prism game instead.
    for _ in range(7):
        try:
            x,y=locate("Prism Slide", "▣ Prism Slide", "▣Prism Slide", tries=1)
            adb("shell", "input", "tap", str(x), str(y))
            break
        except AssertionError:
            adb("shell", "input", "swipe", "530", "1830", "530", "620", "400")
    else:
        raise AssertionError("Prism game tile did not render in Discover")
    tap("Start")
    locate("Pause")
    screenshot("09-puzzle-playing")
    tap("Close game")
    locate("Recommended for you", "Most played on this device", "All games")
    print("PASS: Android preview signup, Home/Discover/Saved/Profile; embedded runner reached an end state; inline puzzle started; Android Back restored recent screens and closed the runner; both games returned safely.")
finally:
    screenshot("last-screen")
    try:
        with open(os.path.join(OUT, "android-crash.txt"), "wb") as f:
            f.write(adb("logcat", "-b", "crash", "-d", "-t", "60"))
    except subprocess.SubprocessError:
        pass
    try:
        adb("shell", "uiautomator", "dump", "/sdcard/kiro-qa.xml")
        with open(os.path.join(OUT, "last-ui.xml"), "wb") as f:
            f.write(adb("shell", "cat", "/sdcard/kiro-qa.xml"))
    except subprocess.SubprocessError:
        pass
