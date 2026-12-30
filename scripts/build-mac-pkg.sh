#!/bin/zsh
set -euo pipefail
export TMPDIR=/tmp

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_NAME="No Man's Land 1917"
BUNDLE_ID="com.arkenmap.nomansland1917"
VERSION="1.0.0"

RELEASE_DIR="$ROOT_DIR/release"
STAGE_DIR="$RELEASE_DIR/stage"
APP_DIR="$STAGE_DIR/${APP_NAME}.app"
COMPONENT_PKG="$RELEASE_DIR/No-Mans-Land-1917-component.pkg"
FINAL_PKG="$RELEASE_DIR/No-Mans-Land-1917-macOS.pkg"

echo "==> 1. Building production web bundle..."
cd "$ROOT_DIR"
npm run build

echo "==> 2. Generating native macOS AppIcon.icns..."
rm -rf "$STAGE_DIR" "$COMPONENT_PKG" "$FINAL_PKG" "$RELEASE_DIR/AppIcon.iconset" "$RELEASE_DIR/AppIcon.png"
mkdir -p "$STAGE_DIR"
node "$ROOT_DIR/scripts/generate-icon.mjs" "$RELEASE_DIR/AppIcon.icns"

echo "==> 3. Assembling ${APP_NAME}.app bundle..."
cp -R "$ROOT_DIR/node_modules/electron/dist/Electron.app" "$APP_DIR"
rm -f "$APP_DIR/Contents/Resources/default_app.asar"
mkdir -p "$APP_DIR/Contents/Resources/app"
cp "$ROOT_DIR/electron/main.cjs" "$APP_DIR/Contents/Resources/app/main.cjs"
cp "$ROOT_DIR/electron/package.json" "$APP_DIR/Contents/Resources/app/package.json"
cp -R "$ROOT_DIR/dist" "$APP_DIR/Contents/Resources/app/dist"
cp "$RELEASE_DIR/AppIcon.icns" "$APP_DIR/Contents/Resources/AppIcon.icns"

PLIST="$APP_DIR/Contents/Info.plist"
python3 - "$PLIST" "$APP_NAME" "$BUNDLE_ID" "$VERSION" <<'PY'
import plistlib, sys
path, app_name, bundle_id, version = sys.argv[1:5]
with open(path, 'rb') as f:
    data = plistlib.load(f)
data['CFBundleDisplayName'] = app_name
data['CFBundleName'] = app_name
data['CFBundleIdentifier'] = bundle_id
data['CFBundleVersion'] = version
data['CFBundleShortVersionString'] = version
data['CFBundleIconFile'] = 'AppIcon'
data['NSMicrophoneUsageDescription'] = (
    "No Man's Land: 1917 uses your microphone for 3D spatial proximity voice chat in Co-Op Campaign."
)
with open(path, 'wb') as f:
    plistlib.dump(data, f)
PY

echo "==> 4. Ad-hoc signing ${APP_NAME}.app for Apple Silicon macOS..."
codesign --force --deep --sign - "$APP_DIR"

echo "==> 5. Building installable macOS .pkg Installer..."
pkgbuild \
  --root "$STAGE_DIR" \
  --identifier "$BUNDLE_ID" \
  --version "$VERSION" \
  --install-location "/Applications" \
  "$COMPONENT_PKG"

cat > "$RELEASE_DIR/distribution.xml" <<EOF
<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
    <title>No Man's Land: 1917</title>
    <options customize="never" require-scripts="false" hostArchitectures="arm64" />
    <choices-outline>
        <line choice="default">
            <line choice="com.arkenmap.nomansland1917" />
        </line>
    </choices-outline>
    <choice id="default" />
    <choice id="com.arkenmap.nomansland1917" visible="false">
        <pkg-ref id="com.arkenmap.nomansland1917" />
    </choice>
    <pkg-ref id="com.arkenmap.nomansland1917" version="$VERSION" onConclusion="none">No-Mans-Land-1917-component.pkg</pkg-ref>
</installer-gui-script>
EOF

productbuild \
  --distribution "$RELEASE_DIR/distribution.xml" \
  --package-path "$RELEASE_DIR" \
  "$FINAL_PKG"

rm -f "$COMPONENT_PKG" "$RELEASE_DIR/distribution.xml"

echo "==> DONE! Built installable macOS package:"
ls -lh "$FINAL_PKG"
