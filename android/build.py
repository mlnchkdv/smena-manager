"""Build the Android client with the JDK and official SDK build tools only."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent
SDK = Path(os.environ.get("ANDROID_HOME") or os.environ["ANDROID_SDK_ROOT"])
TOOLS = SDK / "build-tools" / "35.0.0"
PLATFORM = SDK / "platforms" / "android-35" / "android.jar"
JAVA = Path(os.environ["JAVA_HOME"]) / "bin"
OUTPUT = ROOT / "build"
OUTPUT.mkdir(exist_ok=True)


def run(*args):
    subprocess.run([str(x) for x in args], check=True, cwd=ROOT)


def main():
    if sys.argv[1:] not in ([], ["--release"]):
        sys.exit("Usage: python android/build.py [--release]")
    release = "--release" in sys.argv
    if release:
        key = Path(os.environ["SMENA_ANDROID_KEYSTORE"]).resolve()
        if not key.is_file() or not os.environ.get("SMENA_ANDROID_PASSWORD"):
            sys.exit("Missing release key or password")
        if ROOT.parent in key.parents:
            sys.exit("Keep the release key outside the repository")
    else:
        key = OUTPUT / "debug.p12"
        os.environ["SMENA_ANDROID_PASSWORD"] = "android"
        if not key.exists():
            run(JAVA / "keytool", "-genkeypair", "-alias", "smena", "-keyalg", "RSA",
                "-keystore", key, "-storepass:env", "SMENA_ANDROID_PASSWORD",
                "-validity", "10000", "-dname", "CN=Android Debug")
    apk = OUTPUT / ("smena.team.apk" if release else "debug.apk")
    with tempfile.TemporaryDirectory(dir=OUTPUT) as temp:
        tmp = Path(temp)
        compiled = tmp / "res.zip"
        raw = tmp / "raw.apk"
        classes = tmp / "classes"
        classes.mkdir()
        run(TOOLS / "aapt2", "compile", "--dir", "res", "-o", compiled)
        run(TOOLS / "aapt2", "link", "-I", PLATFORM, "--manifest", "AndroidManifest.xml",
            "--java", tmp, "-o", raw, compiled)
        run(JAVA / "javac", "-encoding", "UTF-8", "--release", "8", "-classpath", PLATFORM,
            "-d", classes, *sorted((ROOT / "src").rglob("*.java")), *tmp.rglob("R.java"))
        run(JAVA / "java", "-cp", TOOLS / "lib" / "d8.jar", "com.android.tools.r8.D8",
            "--release", "--min-api", "26", "--lib", PLATFORM, "--output", tmp,
            *sorted(classes.rglob("*.class")))
        with zipfile.ZipFile(raw, "a") as archive:
            archive.write(tmp / "classes.dex", "classes.dex")
        aligned = tmp / "aligned.apk"
        run(TOOLS / "zipalign", "-f", "4", raw, aligned)
        signer = [JAVA / "java", "-jar", TOOLS / "lib" / "apksigner.jar"]
        signed = tmp / "signed.apk"
        run(*signer, "sign", "--ks", key, "--ks-key-alias", "smena",
            "--ks-pass", "env:SMENA_ANDROID_PASSWORD", "--out", signed, aligned)
        run(*signer, "verify", "--verbose", "--print-certs", signed)
        run(TOOLS / "zipalign", "-c", "4", signed)
        shutil.copyfile(signed, apk)
    print(apk)


if __name__ == "__main__":
    main()
