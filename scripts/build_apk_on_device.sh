#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST_DIR="${1:-/storage/emulated/0/Download}"
LOCAL="$ROOT/scripts/local-android"
BUILD="$ROOT/build-apk-tmp"
OUT_APK="$ROOT/ZombieSurvival3D.apk"
DOWNLOAD_APK="$DEST_DIR/ZombieSurvival3D.apk"

# Ensure JDK binaries are reachable
for jbin in "$PREFIX/lib/jvm/java-21-openjdk/bin" "$PREFIX/lib/jvm/java-17-openjdk/bin"; do
  if [ -d "$jbin" ]; then
    PATH="$jbin:$PATH"
    export JAVA_HOME="$(dirname "$jbin")"
    break
  fi
done

run_d8() {
  if [ -f "$PREFIX/share/java/d8.jar" ]; then
    java -Xmx512m -cp "$PREFIX/share/java/d8.jar" com.android.tools.r8.D8 "$@"
  else
    sh "$(command -v d8)" "$@"
  fi
}

run_apksigner() {
  if [ -f "$PREFIX/share/java/apksigner.jar" ]; then
    java -Xmx512m -jar "$PREFIX/share/java/apksigner.jar" "$@"
  else
    sh "$(command -v apksigner)" "$@"
  fi
}

ANDROID_JAR=""
for cand in \
  "$PREFIX/share/java/android.jar" \
  "$PREFIX/share/aapt/android.jar" \
  "$PREFIX/opt/android-sdk/platforms/android-34/android.jar" \
  "/system/framework/framework-res.apk"; do
  if [ -f "$cand" ]; then
    ANDROID_JAR="$cand"
    break
  fi
done

if [ -z "$ANDROID_JAR" ]; then
  echo "ERROR: android.jar not found!" >&2
  exit 1
fi
echo "Using ANDROID_JAR=$ANDROID_JAR"

rm -rf "$BUILD"
mkdir -p "$BUILD/res_compiled" "$BUILD/gen" "$BUILD/classes" "$BUILD/dex" "$BUILD/assets/www"

# 1. Copy web assets
cp "$ROOT/index.html" "$BUILD/assets/www/"
cp -r "$ROOT/css" "$ROOT/js" "$ROOT/lib" "$BUILD/assets/www/"
if [ -d "$ROOT/assets" ]; then cp -r "$ROOT/assets" "$BUILD/assets/www/"; fi

# 2. Copy Android resources (reuse icons & strings from android/)
mkdir -p "$BUILD/res/values" "$BUILD/res/drawable" "$BUILD/res/drawable-nodpi" "$BUILD/res/mipmap-anydpi-v26"
cp "$ROOT/android/app/src/main/res/values/strings.xml" "$BUILD/res/values/"
cp "$ROOT/android/app/src/main/res/drawable/ic_launcher_zombie.xml" "$BUILD/res/drawable/"
cp "$ROOT/android/app/src/main/res/drawable-nodpi/ic_launcher_zombie_art.jpg" "$BUILD/res/drawable-nodpi/"
cp "$ROOT/android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml" "$BUILD/res/mipmap-anydpi-v26/"

# 3. Compile resources with aapt2
aapt2 compile --dir "$BUILD/res" -o "$BUILD/res_compiled/res.zip"

# 4. Link resources, manifest, and assets into base APK
aapt2 link \
  -I "$ANDROID_JAR" \
  --manifest "$LOCAL/AndroidManifest.xml" \
  -A "$BUILD/assets" \
  --java "$BUILD/gen" \
  --min-sdk-version 26 \
  --target-sdk-version 34 \
  -o "$BUILD/unsigned.apk" \
  "$BUILD/res_compiled/res.zip"

# 5. Compile Java sources
javac --release 11 \
  -cp "$ANDROID_JAR" \
  -d "$BUILD/classes" \
  "$LOCAL"/src/com/zombiesurvival/game/*.java \
  "$BUILD/gen/com/zombiesurvival/game/R.java"

# 6. Convert bytecode to DEX with d8
run_d8 --min-api 26 \
  --lib "$ANDROID_JAR" \
  --output "$BUILD/dex" \
  "$BUILD"/classes/com/zombiesurvival/game/*.class

# 7. Package classes.dex into APK (keeping resources.arsc & audio files uncompressed for Android 11+ & openFd seeking!)
python - "$BUILD/unsigned.apk" "$BUILD/dex/classes.dex" "$BUILD/aligned.apk" <<'PY'
import sys, zipfile
src, dex, dst = sys.argv[1], sys.argv[2], sys.argv[3]
UNCOMP = ('.mp3', '.ogg', '.wav', '.m4a')
with zipfile.ZipFile(src, 'r') as zin, zipfile.ZipFile(dst, 'w') as zout:
    for item in zin.infolist():
        data = zin.read(item.filename)
        if item.filename == 'resources.arsc' or item.filename.lower().endswith(UNCOMP):
            item.compress_type = zipfile.ZIP_STORED
        zout.writestr(item, data)
    zout.write(dex, 'classes.dex', compress_type=zipfile.ZIP_DEFLATED)
PY

if command -v zipalign >/dev/null 2>&1; then
  zipalign -f -p 4 "$BUILD/aligned.apk" "$BUILD/aligned4.apk"
  mv "$BUILD/aligned4.apk" "$BUILD/aligned.apk"
fi

# 8. Generate persistent debug keystore if needed
KEYSTORE="$HOME/.zombie-survival-debug.jks"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -storepass android -keypass android \
    -alias androiddebugkey \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=ZombieSurvival3D,O=Android,C=US"
fi

# 9. Sign APK with apksigner (v1 + v2 + v3)
run_apksigner sign \
  --ks "$KEYSTORE" \
  --ks-pass pass:android \
  --key-pass pass:android \
  --ks-key-alias androiddebugkey \
  --out "$OUT_APK" \
  "$BUILD/aligned.apk"

run_apksigner verify --verbose "$OUT_APK"

# 10. Copy APK and source project to visible Android Download folder
mkdir -p "$DEST_DIR"
cp "$OUT_APK" "$DOWNLOAD_APK"
rm -rf "$DEST_DIR/zombie-survival"
mkdir -p "$DEST_DIR/zombie-survival"
cp -r "$ROOT/index.html" "$ROOT/css" "$ROOT/js" "$ROOT/lib" "$ROOT/android" "$ROOT/.github" "$ROOT/README.md" "$DEST_DIR/zombie-survival/"
if [ -d "$ROOT/assets" ]; then cp -r "$ROOT/assets" "$DEST_DIR/zombie-survival/"; fi
rm -rf "$BUILD"
ls -lh "$DOWNLOAD_APK"
ls -la "$DEST_DIR/zombie-survival"
