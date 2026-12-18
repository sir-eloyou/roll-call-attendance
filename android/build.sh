#!/usr/bin/env bash
# Builds dist/RollCall.apk without Gradle. Needs JDK 17 and Android SDK platform 35 + build-tools 35.0.0.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$ROOT/.." && pwd)"

if [ -z "${JAVA_HOME:-}" ] && [ -x "$REPO/.toolchain/jdk/bin/java" ]; then
  export JAVA_HOME="$REPO/.toolchain/jdk"
fi
if [ -z "${ANDROID_HOME:-}" ] && [ -x "$REPO/.toolchain/sdk/platforms/android-35/android.jar" ]; then
  export ANDROID_HOME="$REPO/.toolchain/sdk"
fi
: "${JAVA_HOME:?Set JAVA_HOME to a JDK 17 installation}"
: "${ANDROID_HOME:?Set ANDROID_HOME to an Android SDK with platform 35}"

BT_VERSION="${BUILD_TOOLS_VERSION:-35.0.0}"
BT="$ANDROID_HOME/build-tools/$BT_VERSION"
PLATFORM_JAR="$ANDROID_HOME/platforms/android-35/android.jar"
[ -x "$BT/aapt2" ] || { echo "aapt2 not found in $BT" >&2; exit 1; }
[ -f "$PLATFORM_JAR" ] || { echo "android.jar not found at $PLATFORM_JAR" >&2; exit 1; }
export PATH="$JAVA_HOME/bin:$PATH"

MAIN="$ROOT/app/src/main"
BUILD="$ROOT/build"
DIST="$REPO/dist"
APK_NAME="RollCall.apk"

prop() {
  sed -n "s/^$1=//p" "$ROOT/keystore.properties" | head -n 1
}
KEYSTORE="$ROOT/$(prop storeFile)"
KEY_ALIAS="$(prop keyAlias)"
STORE_PASSWORD="$(prop storePassword)"
KEY_PASSWORD="$(prop keyPassword)"
[ -f "$KEYSTORE" ] || { echo "Signing keystore not found: $KEYSTORE" >&2; exit 1; }

rm -rf "$BUILD"
mkdir -p "$BUILD/res" "$BUILD/gen" "$BUILD/classes" "$BUILD/dex" "$BUILD/assets/www" "$DIST"

# The web files live in website/public. Copy them into the APK so the app and site stay the same.
cp -R "$REPO/website/public/." "$BUILD/assets/www/"

echo "[1/6] Compiling resources"
"$BT/aapt2" compile --dir "$MAIN/res" -o "$BUILD/res/resources.zip"

echo "[2/6] Linking resources and assets"
"$BT/aapt2" link \
  -o "$BUILD/app-unsigned-unaligned.apk" \
  -I "$PLATFORM_JAR" \
  --manifest "$MAIN/AndroidManifest.xml" \
  -A "$BUILD/assets" \
  --java "$BUILD/gen" \
  --auto-add-overlay \
  "$BUILD/res/resources.zip"

echo "[3/6] Compiling Java"
find "$MAIN/java" "$BUILD/gen" -name '*.java' -print > "$BUILD/sources.txt"
"$JAVA_HOME/bin/javac" --release 11 -encoding UTF-8 -Xlint:deprecation \
  -classpath "$PLATFORM_JAR" -d "$BUILD/classes" @"$BUILD/sources.txt"

echo "[4/6] Building classes.dex"
find "$BUILD/classes" -name '*.class' -print0 | xargs -0 \
  "$BT/d8" --release --min-api 24 --lib "$PLATFORM_JAR" --output "$BUILD/dex"

echo "[5/6] Packaging and aligning"
cp "$BUILD/app-unsigned-unaligned.apk" "$BUILD/app-unsigned.apk"
(cd "$BUILD/dex" && zip -q -j "$BUILD/app-unsigned.apk" classes.dex)
"$BT/zipalign" -f -p 4 "$BUILD/app-unsigned.apk" "$BUILD/app-aligned.apk"

echo "[6/6] Signing"
"$BT/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$STORE_PASSWORD" \
  --key-pass "pass:$KEY_PASSWORD" \
  --out "$DIST/$APK_NAME" \
  "$BUILD/app-aligned.apk"

"$BT/apksigner" verify "$DIST/$APK_NAME"
echo "Built $DIST/$APK_NAME ($(du -h "$DIST/$APK_NAME" | cut -f1))"
