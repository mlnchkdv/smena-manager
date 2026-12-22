"""End-to-end smoke on the disposable CI emulator. Never run on a personal device."""
import re
import subprocess
import time
from pathlib import Path
from xml.etree import ElementTree

APP = "team.smena.app"
OUT = Path(__file__).resolve().parent / "build"


def adb(*args):
    return subprocess.check_output(["adb", *map(str, args)], timeout=25)


def shell(*args):
    return adb("shell", *args).decode().strip()


def screen(name, expected):
    for _ in range(5):
        time.sleep(0.6)
        shell("uiautomator", "dump", "/sdcard/window.xml")
        data = adb("exec-out", "cat", "/sdcard/window.xml")
        (OUT / (name + ".xml")).write_bytes(data)
        (OUT / (name + ".png")).write_bytes(adb("exec-out", "screencap", "-p"))
        if data.startswith(b"<?xml"):
            elements = {node.get("text"): node for node in ElementTree.fromstring(data).iter("node")}
            if expected in elements:
                return elements
    raise AssertionError((name, expected, data[:600]))


def tap(node):
    x, y, right, bottom = map(int, re.findall(r"\d+", node.get("bounds")))
    shell("input", "tap", (x + right) // 2, (y + bottom) // 2)


def launch():
    shell("am", "force-stop", APP)
    print(shell("am", "start", "-W", "-n", APP + "/.MainActivity"))


assert shell("getprop", "ro.kernel.qemu") == "1"
shell("wm", "density", 160)
for lang, edit, files in [("ru", "Изменить", "Файлы"), ("en", "Edit", "Files")]:
    print(shell("cmd", "locale", "set-app-locales", APP, "--locales", lang))
    for width, height in [(320, 640), (390, 844), (768, 1024)]:
        shell("wm", "size", f"{width}x{height}")
        time.sleep(2)  # Allow system bars and cutout insets to settle after a size change.
        launch()
        items = screen(f"{lang}-{width}", files)
        assert items[edit].get("clickable") == "true"
        assert items[files].get("clickable") == "true"
        cards = [n for n in items.values() if n.get("class") == "android.widget.Button"]
        assert len(cards) == 8
        assert max(int(re.findall(r"\d+", n.get("bounds"))[-1]) for n in cards) <= height - 24
tap(items["Edit"])
dialog = screen("preferences", "Inbox")
tap(dialog["Inbox"])
tap(dialog.get("Save") if "Save" in dialog else dialog["SAVE"])
screen("updated", "Inbox")
launch()
items = screen("restored", "Inbox")
tap(items["Files"])
time.sleep(7)
(OUT / "browser.png").write_bytes(adb("exec-out", "screencap", "-p"))
log = shell("logcat", "-d", "-s", "ActivityTaskManager:I")
print("\n".join(line for line in log.splitlines() if "smena.team" in line)[-1600:])
assert "https://smena.team/" in log and "android.intent.action.VIEW" in log
assert "FATAL EXCEPTION" not in shell("logcat", "-d", "-s", "AndroidRuntime:E")
