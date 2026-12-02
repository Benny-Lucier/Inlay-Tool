# Inlay Tool

A browser app for adding decals to scale model rocket STLs. You place SVGs, PNGs, shapes or text on the model and it cuts a pocket with clearance. It then exports the flat insert, plus a forming mold and press so you can bend the insert to fit.

## Running it

**Online:** https://benny-lucier.github.io/Inlay-Tool/ (GitHub Pages, updates on every push to `main`).

To run it locally: the app uses JavaScript modules, so it has to be served over a local web server. Opening `index.html` directly won't work.

```
npx serve .
# or
python -m http.server 8000
```

Then open the address it prints (e.g. http://localhost:8000) in Chrome or Edge. In VS Code, the **Live Server** extension also works: right-click `index.html` and choose **Open with Live Server**.

You need an internet connection, because Three.js, Manifold, ImageTracer and opentype.js load from a CDN.

### Android app

`android/build.sh` builds `android/build/InlayTool.apk`, which is the same app in a WebView with its libraries bundled, so it works offline. It needs Android 7.0 or newer. To install it, copy the APK to the phone and open it (allow installs from that app when asked). Opening files uses the system file picker, and every export opens a **Save as** dialog. Listing installed fonts doesn't work on Android, so load a .ttf/.otf file instead.

To build it on Ubuntu or Debian:

```
sudo apt-get install default-jdk npm aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
android/build.sh
```

The first build creates `android/release.keystore` (git ignores it). Keep it: Android only installs an update over an existing install if it is signed with the same key.

## Files

| File | What it does |
|---|---|
| `index.html` | UI, 3D view, STL loading, scale calibration, decal list, placement and snapping |
| `cut.js` | Cuts the pocket with clearance (Manifold) and exports the cut STL |
| `insert.js` | Flat insert STL/SVG/3MF, colour parts, thin-detail check, bend compensation, shrink flag, thickness advice, handling frame |
| `mold.js` | Forming mold and optional top press |
| `trace.js` | Traces PNGs and JPEGs into vector outlines, in one colour or several (one body per colour) |
| `shapes.js` | Basic shapes and text from installed fonts or font files |
| `coupon.js` | Test coupon: a plate with one pocket per clearance plus matching inserts |
| `export.js` | Export all: every part for every decal in one zip |
| `preview.js` | Preview tab: the cut model, inserts, frames, molds and presses laid out on the plate |

## Before your first real print

Print a **test coupon** (Cut & export → Pocket) to find the clearance that fits your printer and filament, then set **Clearance per side** to it. **Glue allowance** adds a little pocket depth so the insert sits flush on its glue layer, and you get a warning if a pocket leaves less wall than **Warn if wall left under**.

## Workflow

The tabs follow the steps: **1 · Model** (steps 1–2), **2 · Decals** (adding, the decal list and placement, steps 3–4) and **3 · Cut & export** (settings for steps 5–7). Cut pocket and Export all are always on the canvas.

1. Set **Print scale (%)** to the size you print at (e.g. 175 for a 1:200 export printed at 175%, or 17.5 for a Fusion file that came in ×10), then load your STL. Use **Rotate to Z-up** if the rocket isn't standing along Z.
2. **Calibrate**: enter the real full-size distance, press Calibrate, then double-click two spots. Clicks snap to corners and edges (Alt skips snapping). Ctrl+double-click, or Pick: Flat faces, selects faces; two parallel faces measure plane to plane. Tick *along the rocket axis* to measure height difference only.
3. Add decals from an SVG, a PNG, a basic shape or text.
4. **Place**: right after adding, double-click on the model, then drag it to move it or drag its corner dot to resize it. **Place on model** re-places the selected decal. Snapping, the angle and height fields, and rotation set the exact position. On a tube with bumps or raised details, press **Pick base surface** and double-click the main tube: decals sit on it and the pocket depth is measured from it.
5. **Cut pocket** cuts every placed decal, then **Download STL**. Tick **Decal takes the model's shape** to cut everything inside the outline down to the pocket floor (bumps included). The flat insert then carries the same bumps on top: it is the decal's piece of the model unrolled flat, so it still prints flat and bends into place. **Download body + decals 3MF** then gives the cut body and each decal as a part shaped like what it replaces, in place, to load into Orca as one object and print in several filaments (set clearance and glue to 0 for that).
6. For each decal, download the insert, then the mold and press. For a colour decal use **Insert 3MF**: each colour is its own part, so you can give each a filament in Orca.
7. **Export all** downloads every part for every decal as one zip. **Save project** keeps the model, settings and decals in a JSON file to reopen later.
8. Print every part at 100% in your slicer; the print scale is already applied, so clearances and thicknesses are real printed millimetres.

Mouse controls: left-drag rotates the view, scroll zooms and right-drag pans. Double-click picks points on the model. Drag a placed decal to move it (around and along the tube in wrap mode), and drag the orange-ringed dot on its corner to resize it.

## Status

This is an untested first version. Expect some bugs on the first run, and check the browser console (F12) for errors.
