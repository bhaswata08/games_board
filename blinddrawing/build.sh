#!/usr/bin/env bash
set -euo pipefail

# Blind Drawing Android Build Script
# Standalone reproducible build

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BUILD_DIR="$ROOT/build"
KEYSTORE_DIR="$ROOT/keystore"
DEBUG_KEYSTORE="$KEYSTORE_DIR/debug.jks"

# Locate build-tools
BUILD_TOOLS_DIR=""
if [ -n "${ANDROID_HOME:-}" ] && [ -d "$ANDROID_HOME/build-tools/34.0.0" ]; then
  BUILD_TOOLS_DIR="$ANDROID_HOME/build-tools/34.0.0"
elif command -v aapt2 >/dev/null 2>&1; then
  BUILD_TOOLS_DIR="$(dirname "$(command -v aapt2)")"
else
  BUILD_TOOLS_DIR=$(ls -d /nix/store/*android-sdk-build-tools-34.0.0/libexec/android-sdk/build-tools/34.0.0 2>/dev/null | tail -n 1 || true)
fi

# Locate android.jar
ANDROID_JAR=""
if [ -n "${ANDROID_HOME:-}" ] && [ -f "$ANDROID_HOME/platforms/android-34/android.jar" ]; then
  ANDROID_JAR="$ANDROID_HOME/platforms/android-34/android.jar"
else
  ANDROID_JAR=$(ls /nix/store/*android-sdk-platforms-34/libexec/android-sdk/platforms/android-34/android.jar 2>/dev/null | tail -n 1 || true)
fi

# Locate JDK tools
JDK_DIR=""
if [ -n "${JAVA_HOME:-}" ] && [ -f "$JAVA_HOME/bin/javac" ]; then
  JDK_DIR="$JAVA_HOME"
elif command -v javac >/dev/null 2>&1; then
  JDK_DIR="$(dirname "$(dirname "$(command -v javac)")")"
else
  JDK_DIR=$(ls -d /nix/store/*openjdk-17.0.21.0.3+1 2>/dev/null | grep -v drv | grep -v lock | tail -n 1 || true)
fi

# Locate zip
ZIP_CMD=""
if command -v zip >/dev/null 2>&1; then
  ZIP_CMD="$(command -v zip)"
else
  ZIP_CMD=$(ls /nix/store/*zip-3.0/bin/zip 2>/dev/null | tail -n 1 || true)
fi

# Ensure java and build tools are on PATH so d8 and apksigner can find java
export JAVA_HOME="$JDK_DIR"
export PATH="$JDK_DIR/bin:$BUILD_TOOLS_DIR:$PATH"

AAPT2="$BUILD_TOOLS_DIR/aapt2"
D8="$BUILD_TOOLS_DIR/d8"
ZIPALIGN="$BUILD_TOOLS_DIR/zipalign"
APKSIGNER="$BUILD_TOOLS_DIR/apksigner"
JAVAC="$JDK_DIR/bin/javac"
KEYTOOL="$JDK_DIR/bin/keytool"

echo "==> Toolchain configuration:"
echo "    aapt2:       $AAPT2"
echo "    d8:          $D8"
echo "    zipalign:    $ZIPALIGN"
echo "    apksigner:   $APKSIGNER"
echo "    android.jar: $ANDROID_JAR"
echo "    javac:       $JAVAC"
echo "    keytool:     $KEYTOOL"
echo "    zip:         $ZIP_CMD"

for t in "$AAPT2" "$D8" "$ZIPALIGN" "$APKSIGNER" "$ANDROID_JAR" "$JAVAC" "$KEYTOOL" "$ZIP_CMD"; do
  if [ -z "$t" ] || [ ! -f "$t" ]; then
    echo "ERROR: Tool not found or missing: $t" >&2
    exit 1
  fi
done

# Ensure keystore & build dirs exist
mkdir -p "$BUILD_DIR" "$KEYSTORE_DIR"

# Generate debug keystore if missing
if [ ! -f "$DEBUG_KEYSTORE" ]; then
  echo "==> Generating debug keystore..."
  "$KEYTOOL" -genkeypair -v \
    -keystore "$DEBUG_KEYSTORE" \
    -alias androiddebugkey \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -storepass android \
    -keypass android \
    -dname "CN=Android Debug,O=Android,C=US"
fi

# Clean and set up directories
rm -rf "$BUILD_DIR/gen" "$BUILD_DIR/obj" "$BUILD_DIR/compiled_res" "$BUILD_DIR/apk"
mkdir -p "$BUILD_DIR/gen" "$BUILD_DIR/obj" "$BUILD_DIR/compiled_res" "$BUILD_DIR/apk"

# Step 1: Compile Android resources
echo "==> Step 1: Compiling resources with aapt2..."
"$AAPT2" compile --dir "$ROOT/res" -o "$BUILD_DIR/compiled_res/res.zip"

# Step 2: Link resources and package assets
echo "==> Step 2: Linking resources and packaging assets..."
"$AAPT2" link "$BUILD_DIR/compiled_res/res.zip" \
  -I "$ANDROID_JAR" \
  --manifest "$ROOT/AndroidManifest.xml" \
  --java "$BUILD_DIR/gen" \
  -A "$ROOT/assets" \
  --min-sdk-version 21 \
  --target-sdk-version 34 \
  -o "$BUILD_DIR/apk/unaligned.apk"

# Step 3: Compile Java sources
echo "==> Step 3: Compiling Java sources with javac..."
JAVA_FILES=$(find "$ROOT/src" "$BUILD_DIR/gen" -name "*.java")
"$JAVAC" -source 1.8 -target 1.8 -d "$BUILD_DIR/obj" -cp "$ANDROID_JAR" $JAVA_FILES

# Step 4: Convert bytecode to DEX with d8
echo "==> Step 4: Converting class files to DEX with d8..."
CLASS_FILES=$(find "$BUILD_DIR/obj" -name "*.class")
"$D8" --min-api 21 --lib "$ANDROID_JAR" --output "$BUILD_DIR/apk" $CLASS_FILES

# Step 5: Add classes.dex to unaligned APK
echo "==> Step 5: Adding classes.dex to APK..."
(cd "$BUILD_DIR/apk" && "$ZIP_CMD" -u unaligned.apk classes.dex)

# Step 6: Align APK with zipalign
echo "==> Step 6: Aligning APK with zipalign..."
"$ZIPALIGN" -f -p 4 "$BUILD_DIR/apk/unaligned.apk" "$BUILD_DIR/apk/aligned.apk"

# Step 7: Sign APK with apksigner
echo "==> Step 7: Signing APK with apksigner..."
"$APKSIGNER" sign \
  --ks "$DEBUG_KEYSTORE" \
  --ks-pass pass:android \
  --key-pass pass:android \
  --out "$BUILD_DIR/blinddrawing.apk" \
  "$BUILD_DIR/apk/aligned.apk"

# Step 8: Verify signed APK
echo "==> Step 8: Verifying APK signature..."
"$APKSIGNER" verify --verbose "$BUILD_DIR/blinddrawing.apk"

echo "==> SUCCESS! Build complete: $BUILD_DIR/blinddrawing.apk"
ls -lh "$BUILD_DIR/blinddrawing.apk"
