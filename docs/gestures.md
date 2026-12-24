# Dragging, swiping and clicking points

Add these steps to a version 1 plan. Playwright Chromium and Tabbit use the same gesture implementation. Review the coordinates with the planned viewport. Reconfirm after editing a gesture, including its timing, pointer visibility or input type.

## Rotate a canvas

```json
{
  "id": "rotate", "action": "drag", "target": {"css": "canvas"},
  "from": {"x": 0.5, "y": 0.5}, "to": {"x": 0.1, "y": 0.5},
  "durationMs": 1200, "easing": "ease-in-out"
}
```

This moves left by 40% of the canvas width. Coordinates are fractions of the displayed element border box from top left to bottom right. Both axes range from 0 to 1 inclusive. The right and bottom edges are inset by one CSS pixel. The canvas backing resolution and device pixel ratio do not affect them.

## Move between elements

```json
{
  "id": "place", "action": "drag",
  "from": {"target": {"role": "button", "name": "Star"}},
  "to": {"target": {"css": "#scene"}, "x": 0.48, "y": 0.25},
  "speedPxPerSec": 520, "easing": "linear"
}
```

Each endpoint may override the step target. Omit both coordinates for the center. For a viewport point use `{"unit":"px","x":410,"y":245}` without a point target. This uses CSS pixels after scrolling. Both endpoints must be reachable in the same viewport. Use a unique selector and check that the point is uncovered. With stacked canvases, select the interactive layer. Native drag and drop depends on a draggable source and a page that accepts the drop.

## Touch and point clicks

```json
[
  {"id":"next","action":"drag","input":"touch","target":{"css":"#slides"},"from":{"x":0.8,"y":0.5},"to":{"x":0.2,"y":0.5},"durationMs":430},
  {"id":"pick","action":"click","target":{"css":"canvas"},"position":{"x":0.3,"y":0.6}},
  {"id":"tap","action":"click","input":"touch","position":{"unit":"px","x":120,"y":180}}
]
```

- A drag uses a straight path. Choose durationMs (1–120000, default 850) or speedPxPerSec (positive average CSS pixels per second). The default timeoutMs is 15000 including setup. Increase it for long movements. Curves are linear, ease-in, ease-out and ease-in-out (default). Timing depends on browser load.
- Mouse is the default. A plan containing touch enables single-touch emulation before navigation. The site can change layout and may scroll or cancel the gesture. Check the result on the chosen viewport.
- Drags, positioned clicks and clicks with explicit input show a temporary cursor or touch circle. Use pointer:false to hide it. Use pointer:true on an ordinary click to mark the center. Plain clicks retain Playwright's normal actionability and navigation handling.
- The runner never retries gestures automatically. A failed gesture can already have changed the page. Check the result with assert_text, assert_visible or recorded frames. Some sites add an item by clicking first, then support repositioning inside a canvas.
- Exploration reports visible canvas sizes and unique selectors when available. Describe known positions in the feature request. Exploration does not drag or recognize objects inside a bitmap. For uncertain points use a manual step or edit the draft. Manual steps pause recording.

## Run the local example

From a source checkout with Playwright Chromium and FFmpeg installed, build with `npm run build`. In one terminal serve the fixture with `python3 -m http.server 4179 --bind 127.0.0.1 --directory examples/gestures`. In a second terminal:

```sh
mkdir -p runs/studio
node examples/gestures/plan.mjs > runs/studio/plan.json
cat runs/studio/plan.json
# After review
node dist/cli.js plan --confirm --plan runs/studio/plan.json
node dist/cli.js run --plan runs/studio/plan.json --out runs/studio/play --headless
# Optional with Tabbit open
node dist/cli.js run --plan runs/studio/plan.json --out runs/studio/tab --browser tabbit
```

Look for the yellow star moving to the right, the list changing to C A with B in the second column, the range near 80%, and slide 02. For repeatability checks run `node examples/gestures/stress.mjs` on an idle machine. This prints per-gesture metrics including input frequency and CSS pixel error.

## Live example

[HoloWishes draft](../examples/gestures/holowishes.json) uses the English 1280×720 Christmas editor. It adds a bear by clicking, moves it within the interactive canvas, adds a bell, checks the count and rotates the scene. The art, controls and initial placement may change. Check the loaded assets, language, ornament positions and account state before confirming. This example does not submit or share the tree.
