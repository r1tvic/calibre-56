# Calibre 56

A mechanical pocket watch that really runs in the browser. Scroll to take it apart, slow down a single tick, change its metals, or play the 35-second film.

There are no image, video or 3D model files. All 118 parts, the lighting, the film and the soundtrack are generated in code.

## Run it locally

    python -m http.server 8000

Then open http://localhost:8000. Opening `index.html` directly won't work, because browsers block JavaScript modules loaded from disk.

## Files

- `index.html`: text, layout and styling
- `kinematics.js`: gear ratios and the lever escapement, as pure maths
- `watch.js`: builds the parts and materials
- `stage.js`: camera, studio lighting and lens effects (GLSL)
- `film.js`: film shots, captions and score
- `sound.js`: synthesised ticks and instruments
- `main.js`: scrolling, dragging, controls and labels

Uses [Three.js](https://threejs.org) 0.170 from jsDelivr and the Archivo typeface from Google Fonts. Calibre 56 is an invented watch. Made with Claude Opus 5.6.
