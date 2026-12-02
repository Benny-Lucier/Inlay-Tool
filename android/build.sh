#!/usr/bin/env bash
# Builds android/build/InlayTool.apk: the web app in a WebView, with its
# libraries bundled so it works offline.
#
# Needs a JDK, npm and the Ubuntu/Debian Android tools:
#   sudo apt-get install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
#
# Signing: uses android/release.keystore, creating it on the first run. Keep that
# file. An update only installs over an earlier install signed with the same key.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$HERE")"
OUT="$HERE/build"
WWW="$OUT/assets/www"
ANDROID_JAR="${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}"
KEYSTORE="${KEYSTORE:-$HERE/release.keystore}"
KS_PASS="${KS_PASS:-inlaytool}"
CDN="https://cdn.jsdelivr.net/npm/"
LIBS="three@0.160.0 manifold-3d@2.5.1 opentype.js@1.3.4 imagetracerjs@1.2.6"

VERSION_CODE="$(git -C "$ROOT" rev-list --count HEAD 2>/dev/null || echo 1)"
VERSION_NAME="1.0.$VERSION_CODE"

for t in aapt zipalign apksigner dalvik-exchange javac keytool npm; do
  command -v "$t" >/dev/null || { echo "Missing tool: $t" >&2; exit 1; }
done
[ -f "$ANDROID_JAR" ] || { echo "Missing $ANDROID_JAR (apt-get install android-sdk-platform-23)" >&2; exit 1; }

rm -rf "$OUT"
mkdir -p "$WWW/vendor" "$OUT/npm" "$OUT/classes"

echo "== Web app"
cp "$ROOT"/index.html "$ROOT"/*.js "$WWW/"
cp "$HERE/android-shim.js" "$WWW/"

# Make sure every CDN library the app uses is one we bundle.
for url in $(grep -ohE "${CDN}[^\"' ]+" "$ROOT"/index.html "$ROOT"/*.js | sort -u); do
  pkg="${url#"$CDN"}"; pkg="${pkg%%/*}"
  case " $LIBS " in *" $pkg "*) ;; *) echo "Not bundled: $url (add $pkg to LIBS)" >&2; exit 1;; esac
done

echo "== Libraries"
(cd "$OUT/npm" && for lib in $LIBS; do npm pack -q "$lib" >/dev/null; done)
for lib in $LIBS; do
  name="${lib%@*}"; ver="${lib##*@}"
  dest="$WWW/vendor/$lib"; mkdir -p "$dest"
  tar xzf "$OUT/npm/${name//\//-}-$ver.tgz" -C "$dest" --strip-components=1
done
# Trim three.js to what the app imports.
T="$WWW/vendor/three@0.160.0"
keep="$(mktemp -d)"
mkdir -p "$keep/build" && cp "$T/build/three.module.js" "$keep/build/"
for f in $(grep -ohE "three/addons/[A-Za-z/]+\.js" "$ROOT"/index.html "$ROOT"/*.js | sort -u); do
  rel="examples/jsm/${f#three/addons/}"
  mkdir -p "$keep/$(dirname "$rel")" && cp "$T/$rel" "$keep/$rel"
done
rm -rf "$T" && mv "$keep" "$T"
# Drop docs and examples the app does not load.
find "$WWW/vendor" \( -name '*.md' -o -name '*.d.ts' -o -name docimages -o -name nodecli \
  -o -name '*.html' -o -name src -o -name bin -o -name testimages -o -name '*.png' -o -name '*.map' \) -prune -exec rm -rf {} +

# Point the CDN URLs at the bundled copies, and load the download shim first.
sed -i "s#${CDN}#./vendor/#g" "$WWW"/index.html "$WWW"/*.js
sed -i '0,/<script/s##<script src="./android-shim.js"></script>\n<script#' "$WWW/index.html"
if grep -q "$CDN" "$WWW"/index.html "$WWW"/*.js; then echo "CDN URL left in the bundle" >&2; exit 1; fi

echo "== Resources"
aapt package -f -M "$HERE/AndroidManifest.xml" -S "$HERE/res" -A "$OUT/assets" -I "$ANDROID_JAR" \
  --min-sdk-version 24 --target-sdk-version 34 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" \
  -0 wasm -F "$OUT/unsigned.apk"

echo "== Code"
javac -nowarn -Xlint:-options -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -d "$OUT/classes" \
  $(find "$HERE/src" -name '*.java')
dalvik-exchange --dex --min-sdk-version=24 --output="$OUT/classes.dex" "$OUT/classes"
(cd "$OUT" && aapt add unsigned.apk classes.dex >/dev/null)

echo "== Sign"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -keystore "$KEYSTORE" -storepass "$KS_PASS" -keypass "$KS_PASS" \
    -alias inlaytool -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Inlay Tool" 2>/dev/null
fi
zipalign -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass "pass:$KS_PASS" --out "$OUT/InlayTool.apk" "$OUT/aligned.apk"
apksigner verify "$OUT/InlayTool.apk"
rm -f "$OUT/unsigned.apk" "$OUT/aligned.apk" "$OUT/InlayTool.apk.idsig"

echo "Built $OUT/InlayTool.apk ($VERSION_NAME, $(du -h "$OUT/InlayTool.apk" | cut -f1))"
