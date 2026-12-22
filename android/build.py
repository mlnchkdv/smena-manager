"""Build the Android app locally or sign an unsigned release artifact from CI."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT / "build"


def run(*args):
    subprocess.run([str(x) for x in args], check=True, cwd=ROOT)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--release", action="store_true")
    parser.add_argument("--unsigned", type=Path, help="Sign an existing release APK without invoking Gradle")
    args = parser.parse_args()
    if args.unsigned and not args.release:
        parser.error("--unsigned requires --release")
    variant = "release" if args.release else "debug"
    if not args.unsigned:
        gradle = shutil.which("gradle")
        if not gradle:
            parser.error("Gradle 8.11.1 required")
        run(gradle, "assemble" + variant.title())
    if not args.release:
        print(OUTPUT / "outputs/apk/debug")
        return
    if args.unsigned:
        raw = args.unsigned.resolve(strict=True)
    else:
        raw, = (OUTPUT / "outputs/apk/release").glob("*-unsigned.apk")
    sdk = Path(os.environ.get("ANDROID_HOME") or os.environ["ANDROID_SDK_ROOT"])
    tools = sdk / "build-tools/35.0.0"
    java = Path(os.environ["JAVA_HOME"]) / "bin/java"
    key = Path(os.environ["SMENA_ANDROID_KEYSTORE"]).resolve(strict=True)
    if ROOT.parent in key.parents or not os.environ.get("SMENA_ANDROID_PASSWORD"):
        parser.error("Configure a release key outside the repository and a password")
    apk = OUTPUT / "smena.team.apk"
    OUTPUT.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=OUTPUT) as temp:
        signed = Path(temp) / "signed.apk"
        signer = [java, "-jar", tools / "lib/apksigner.jar"]
        run(tools / "zipalign", "-c", "4", raw)
        run(*signer, "sign", "--ks", key, "--ks-key-alias", "smena",
            "--ks-pass", "env:SMENA_ANDROID_PASSWORD", "--out", signed, raw)
        run(*signer, "verify", "--verbose", "--print-certs", signed)
        run(tools / "zipalign", "-c", "4", signed)
        shutil.copyfile(signed, apk)
    print(apk)


if __name__ == "__main__":
    main()
