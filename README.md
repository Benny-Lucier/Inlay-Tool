# Inlay Tool

A browser app for adding decals to scale model rocket STLs. You place SVGs, PNGs, shapes or text on the model and it cuts a pocket with clearance. It then exports the flat insert, plus a forming mold and press so you can bend the insert to fit.

## Running it

The app uses JavaScript modules, so it has to be served over a local web server. Opening `index.html` directly won't work.

```
npx serve .
# or
python -m http.server 8000
```

Then open the address it prints (e.g. http://localhost:8000) in Chrome or Edge. In VS Code, the **Live Server** extension also works: right-click `index.html` and choose **Open with Live Server**.

You need an internet connection, because Three.js, Manifold, ImageTracer and opentype.js load from a CDN.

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

1. Set **Print scale (%)** to the size you print at (e.g. 175 for a 1:200 export printed at 175%, or 17.5 for a Fusion file that came in ×10), then load your STL. Use **Rotate to Z-up** if the rocket isn't standing along Z.
2. **Calibrate**: enter the real full-size distance, press Calibrate, then double-click two spots. Clicks snap to corners and edges (Alt skips snapping). Ctrl+double-click, or Pick: Flat faces, selects faces; two parallel faces measure plane to plane. Tick *along the rocket axis* to measure height difference only.
3. Add decals from an SVG, a PNG, a basic shape or text.
4. **Place**: double-click on the model. Snapping, the angle and height fields, and rotation set the exact position.
5. **Cut pocket** cuts every placed decal, then **Download STL**.
6. For each decal, download the insert, then the mold and press. For a colour decal use **Insert 3MF**: each colour is its own part, so you can give each a filament in Orca.
7. **Export all** downloads every part for every decal as one zip. **Save project** keeps the model, settings and decals in a JSON file to reopen later.
8. Print every part at 100% in your slicer; the print scale is already applied, so clearances and thicknesses are real printed millimetres.

Mouse controls: left-drag rotates the view, scroll zooms and right-drag pans. Double-click picks points on the model.

## Status

This is an untested first version. Expect some bugs on the first run, and check the browser console (F12) for errors.
