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
    data = b""
    for attempt in range(5):
        time.sleep(0.6)
        path = f"/sdcard/{name}-{attempt}.xml"
        try:
            log = shell("uiautomator", "dump", path)
            if "dumped" not in log:
                print("UI dump unavailable", name, log[:120])
                continue
            data = adb("exec-out", "cat", path)
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
            print("Retrying UI dump", name, error)
            continue
        (OUT / (name + ".xml")).write_bytes(data)
        (OUT / (name + ".png")).write_bytes(adb("exec-out", "screencap", "-p"))
        if data.startswith(b"<?xml"):
            elements = {node.get("text") or node.get("content-desc"): node for node in ElementTree.fromstring(data).iter("node")}
            # Pixel Launcher can hang on the emulator's first density change.
            if "Pixel Launcher isn't responding" in elements and "Close app" in elements:
                close = elements["Close app"]
                if close.get("resource-id") == "android:id/aerr_close":
                    tap(close)
                    continue
            if expected in elements:
                return elements
    raise AssertionError((name, expected, data[:600]))


def tap(node):
    x, y, right, bottom = map(int, re.findall(r"\d+", node.get("bounds")))
    shell("input", "tap", (x + right) // 2, (y + bottom) // 2)


def launch():
    shell("am", "force-stop", APP)
    print(shell("am", "start", "-W", "-n", APP + "/.MainActivity"))


def check_account_prompt(button):
    """Clean emulator only. Observe the Google sign-in handoff, never add an account."""
    tap(button)
    for _ in range(20):
        time.sleep(0.5)
        focus = next((line for line in shell("dumpsys", "window").splitlines() if "mCurrentFocus=" in line), "")
        if any(provider in focus for provider in ("com.google.android.gms/", "com.android.settings/", "com.android.credentialmanager/", "com.google.android.gms.ui/")):
            print("System sign-in window:", focus)
            # The credential selector can hand off to Play services. Never send
            # repeated Back events into the workspace while the system is returning.
            providers = ("com.google.android.gms/", "com.android.settings/",
                         "com.android.credentialmanager/", "com.google.android.gms.ui/")
            time.sleep(8)
            previous = ""
            for _ in range(10):
                current = next((line for line in shell("dumpsys", "window").splitlines() if "mCurrentFocus=" in line), "")
                if APP + "/" in current:
                    break
                if current == previous and any(provider in current for provider in providers):
                    (OUT / "google-prompt.png").write_bytes(adb("exec-out", "screencap", "-p"))
                    if current in shell("dumpsys", "window"):
                        shell("input", "keyevent", "BACK")
                    break
                previous = current
                time.sleep(1)
            break
    else:
        # A Google APIs image with no accounts can also reject the request directly.
        print("No account chooser observed; checking recovery without an account")
    restored = screen("google-return", "Sign in with Google")
    assert restored["Sign in with Google"].get("enabled") == "true"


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
# Move Files above My tasks and confirm the order survives a cold start.
tap(next(n for n in ElementTree.parse(OUT / "preferences.xml").iter("node") if n.get("content-desc") == "Move Files up"))
tap(dialog.get("Save") if "Save" in dialog else dialog["SAVE"])
screen("updated", "Inbox")
launch()
items = screen("restored", "Inbox")
assert int(re.findall(r"\d+", items["Files"].get("bounds"))[0]) < int(re.findall(r"\d+", items["My tasks"].get("bounds"))[0])
for width, height in [(768, 1024), (390, 844), (320, 640)]:
    shell("wm", "size", f"{width}x{height}")
    time.sleep(2)
    if width == 768:
        tap(items["Files"])
    for lang in ["ru", "en"]:
        language = screen(f"workspace-{width}", lang.upper())
        tap(language[lang.upper()])
        login = screen(f"workspace-{lang}-{width}", "Войти через Google" if lang == "ru" else "Sign in with Google")
        if width == 390 and lang == "en":
            check_account_prompt(login["Sign in with Google"])
        focus = shell("dumpsys", "activity", "activities")
        assert any("WorkspaceActivity" in line and "resumedactivity" in line.lower() for line in focus.splitlines()), focus[:1800]
shell("input", "keyevent", "BACK")
screen("returned", "Files")
assert "Process: team.smena.app," not in shell("logcat", "-d", "-s", "AndroidRuntime:E")
