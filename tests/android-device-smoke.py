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

def locate(*names):
    targets = {name.lower().strip() for name in names}
    for _ in range(14):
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
    tap("Discover")
    locate("Recommended for you", "Most played on this device")
    screenshot("03-discover")
    tap("My Games")
    locate("No games saved yet.")
    screenshot("04-my-games")
    tap("Profile")
    locate("Create your first game")
    screenshot("05-profile")
    tap("Home")
    tap("Play game")
    locate("Close game")
    screenshot("06-game")
    tap("Close game")
    locate("Play game")
    print("PASS: release APK installed; Android sign-up, Home, Discover, My Games, Profile, Play and return rendered.")
finally:
    screenshot("last-screen")
