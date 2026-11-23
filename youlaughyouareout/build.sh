#!/usr/bin/env bash
set -euo pipefail

# Change to script directory
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "=================================================="
echo " Building 'You Laugh You're Out' Android APK      "
echo "=================================================="

# 1. Resolve Toolchain
AAPT2=""
D8=""
ZIPALIGN=""
APKSIGNER=""
ANDROID_JAR=""
JAVAC=""
KEYTOOL=""
ZIP_TOOL=""

command -v aapt2 >/dev/null 2>&1 && AAPT2="$(command -v aapt2)" || true
command -v d8 >/dev/null 2>&1 && D8="$(command -v d8)" || true
command -v zipalign >/dev/null 2>&1 && ZIPALIGN="$(command -v zipalign)" || true
command -v apksigner >/dev/null 2>&1 && APKSIGNER="$(command -v apksigner)" || true
command -v javac >/dev/null 2>&1 && JAVAC="$(command -v javac)" || true
command -v keytool >/dev/null 2>&1 && KEYTOOL="$(command -v keytool)" || true
command -v zip >/dev/null 2>&1 && ZIP_TOOL="$(command -v zip)" || true
command -v jar >/dev/null 2>&1 && [ -z "$ZIP_TOOL" ] && ZIP_TOOL="$(command -v jar)" || true

# Check ANDROID_HOME / ANDROID_SDK_ROOT
ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
if [ -n "$ANDROID_HOME" ]; then
    BT_DIR="$(find "$ANDROID_HOME/build-tools" -maxdepth 1 -mindepth 1 2>/dev/null | sort -V | tail -n1 || true)"
    if [ -n "$BT_DIR" ]; then
        [ -z "$AAPT2" ] && [ -f "$BT_DIR/aapt2" ] && AAPT2="$BT_DIR/aapt2"
        [ -z "$D8" ] && [ -f "$BT_DIR/d8" ] && D8="$BT_DIR/d8"
        [ -z "$ZIPALIGN" ] && [ -f "$BT_DIR/zipalign" ] && ZIPALIGN="$BT_DIR/zipalign"
        [ -z "$APKSIGNER" ] && [ -f "$BT_DIR/apksigner" ] && APKSIGNER="$BT_DIR/apksigner"
    fi
    PLAT_DIR="$(find "$ANDROID_HOME/platforms" -maxdepth 1 -name "android-*" 2>/dev/null | sort -V | tail -n1 || true)"
    if [ -n "$PLAT_DIR" ] && [ -f "$PLAT_DIR/android.jar" ]; then
        ANDROID_JAR="$PLAT_DIR/android.jar"
    fi
fi

# Fallback searches in nix store
if [ -z "$AAPT2" ]; then
    AAPT2="$(find /nix/store -maxdepth 5 -name aapt2 -type f -executable 2>/dev/null | grep -E 'build-tools|android' | head -n1 || true)"
fi
if [ -z "$D8" ]; then
    D8="$(find /nix/store -maxdepth 5 -name d8 -type f -executable 2>/dev/null | grep -E 'build-tools|android' | head -n1 || true)"
fi
if [ -z "$ZIPALIGN" ]; then
    ZIPALIGN="$(find /nix/store -maxdepth 5 -name zipalign -type f -executable 2>/dev/null | grep -E 'build-tools|android' | head -n1 || true)"
fi
if [ -z "$APKSIGNER" ]; then
    APKSIGNER="$(find /nix/store -maxdepth 5 -name apksigner -type f -executable 2>/dev/null | grep -E 'build-tools|android' | head -n1 || true)"
fi
if [ -z "$ANDROID_JAR" ]; then
    ANDROID_JAR="$(find /nix/store -maxdepth 5 -name android.jar 2>/dev/null | grep -E 'platforms/android-|platforms' | head -n1 || true)"
fi
if [ -z "$JAVAC" ] && [ -n "${JAVA_HOME:-}" ]; then
    [ -f "$JAVA_HOME/bin/javac" ] && JAVAC="$JAVA_HOME/bin/javac"
fi
if [ -z "$KEYTOOL" ] && [ -n "${JAVA_HOME:-}" ]; then
    [ -f "$JAVA_HOME/bin/keytool" ] && KEYTOOL="$JAVA_HOME/bin/keytool"
fi
if [ -z "$ZIP_TOOL" ] && [ -n "${JAVA_HOME:-}" ]; then
    [ -f "$JAVA_HOME/bin/jar" ] && ZIP_TOOL="$JAVA_HOME/bin/jar"
fi

echo "Toolchain status:"
echo "  aapt2:       $AAPT2"
echo "  d8:          $D8"
echo "  zipalign:    $ZIPALIGN"
echo "  apksigner:   $APKSIGNER"
echo "  android.jar: $ANDROID_JAR"
echo "  javac:       $JAVAC"
echo "  keytool:     $KEYTOOL"
echo "  zip / jar:   $ZIP_TOOL"

if [ -z "$AAPT2" ] || [ -z "$D8" ] || [ -z "$ZIPALIGN" ] || [ -z "$APKSIGNER" ] || [ -z "$ANDROID_JAR" ] || [ -z "$JAVAC" ] || [ -z "$KEYTOOL" ]; then
    echo "ERROR: Missing required Android SDK build tools. Make sure you run inside nix develop." >&2
    exit 1
fi

# 2. Setup build dirs
rm -rf build/compiled_res build/gen build/classes build/app-unaligned.apk build/app-aligned.apk
mkdir -p build/compiled_res build/gen build/classes keystore

# 3. Ensure Debug Keystore exists
if [ ! -f "keystore/debug.jks" ]; then
    echo "==> Generating debug keystore..."
    "$KEYTOOL" -genkeypair \
        -keystore keystore/debug.jks \
        -storepass android \
        -alias androiddebugkey \
        -keypass android \
        -keyalg RSA \
        -keysize 2048 \
        -validity 10000 \
        -dname "CN=Android Debug,O=Android,C=US"
fi

# 4. Compile Resources with aapt2
echo "==> Compiling resources with aapt2..."
"$AAPT2" compile --dir res -o build/compiled_res/

# 5. Link Resources & Assets with aapt2
echo "==> Linking APK package with aapt2..."
FLAT_FILES=()
while IFS= read -r f; do
    FLAT_FILES+=("$f")
done < <(find build/compiled_res -name "*.flat")

"$AAPT2" link \
    -I "$ANDROID_JAR" \
    --manifest AndroidManifest.xml \
    --java build/gen \
    -A assets \
    --min-sdk-version 24 \
    --target-sdk-version 34 \
    -o build/app-unaligned.apk \
    "${FLAT_FILES[@]}"

# 6. Compile Java sources
echo "==> Compiling Java sources with javac..."
JAVA_SOURCES=()
while IFS= read -r f; do
    JAVA_SOURCES+=("$f")
done < <(find src build/gen -name "*.java")

"$JAVAC" -encoding UTF-8 -cp "$ANDROID_JAR" -d build/classes "${JAVA_SOURCES[@]}"

# 7. Dex with d8
echo "==> Dexing classes with d8..."
CLASS_FILES=()
while IFS= read -r f; do
    CLASS_FILES+=("$f")
done < <(find build/classes -name "*.class")

"$D8" --release --min-api 24 --output build/ "${CLASS_FILES[@]}"

# 8. Add classes.dex into unaligned APK
echo "==> Adding classes.dex to APK..."
if command -v zip >/dev/null 2>&1; then
    (cd build && zip -u app-unaligned.apk classes.dex)
elif [ -n "$ZIP_TOOL" ]; then
    # Use jar uf
    "$ZIP_TOOL" -uf build/app-unaligned.apk -C build classes.dex
else
    # Python/node fallback if needed
    node -e "
      const AdmZip = require('adm-zip');
      const zip = new AdmZip('build/app-unaligned.apk');
      zip.addLocalFile('build/classes.dex');
      zip.writeZip('build/app-unaligned.apk');
    "
fi

# 9. Zipalign
echo "==> Aligning APK with zipalign..."
"$ZIPALIGN" -f -p 4 build/app-unaligned.apk build/app-aligned.apk

# 10. Sign with apksigner
echo "==> Signing APK with apksigner..."
"$APKSIGNER" sign \
    --ks keystore/debug.jks \
    --ks-pass pass:android \
    --ks-key-alias androiddebugkey \
    --key-pass pass:android \
    --out build/youlaughyouareout.apk \
    build/app-aligned.apk

# 11. Verification
echo "==> Verifying signature..."
"$APKSIGNER" verify build/youlaughyouareout.apk

echo "==> APK Badging:"
"$AAPT2" dump badging build/youlaughyouareout.apk > build/badging.txt
head -n 15 build/badging.txt

echo ""
echo "=================================================="
echo " BUILD SUCCESSFUL!                                "
echo " Output: build/youlaughyouareout.apk             "
echo " Size:   $(ls -lh build/youlaughyouareout.apk | awk '{print $5}')"
echo "=================================================="
