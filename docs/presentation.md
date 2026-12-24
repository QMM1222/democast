# Wait compression and narration-driven presentation

New recordings automatically edit idle read-only waits and can scroll related content during long narration. Audio, subtitles and covers share the edited timeline. `recording.webm` always retains the original browser process, excluding explicit manual pauses.

## Shorten waiting in the video

```sh
democast run --plan runs/demo/plan.json --out runs/demo --wait-mode auto
```

`auto` is the default. For a successful `wait`, `assert_visible`, or `assert_text` taking more than eight seconds, the editor retains the first and last 1.5 seconds and cuts only the idle middle. Overlapping narration is protected in full; gaps under one second are not cut. Uploads, clicks and other side-effecting actions are not trimmed by this rule. The browser still waits for actual completion: this saves viewing time, not processing time or quota.

Result assertions start narration after the target is available, so “your audio is ready” does not play over an unfinished conversion. Other actions default to narration from step start. A step's `narration_timing` can be `with_action` or `after_action`. Deliberate pre-action `delayMs` values are preserved.

Use `--wait-mode full` to retain captured waiting. This output choice does not repeat browser operations or TTS. Optional plan defaults:

```json
{
  "presentation": {
    "wait_mode": "auto",
    "wait_threshold_ms": 8000,
    "wait_keep_ms": 3000,
    "motion": "auto",
    "motion_interval_ms": 4000
  }
}
```

A `run --wait-mode` override takes precedence over the stored mode. Editing the plan itself, including thresholds or narration timing, requires reconfirmation.

## Show content during long narration

For TTS clips of at least six seconds, automatic motion looks for related headings, paragraphs, labels or controls on the current page, including short custom labels and native select choices. Distinctive short labels can match across narration clauses; the current step target helps rank relevant matches. Generic navigation labels such as “Continue” do not qualify alone. A local text-matching heuristic schedules up to six focus changes, spaced at least four seconds apart by default (configurable through `motion_interval_ms`). It checks the target again at presentation time, including clipping by nested scroll containers and obstruction by fixed overlays. Fully visible content stays still; otherwise it smoothly scrolls matching elements into view; it never clicks, submits, edits, or navigates as a presentation effect, and makes no additional model call.

This works best when narration mentions page text. It does not understand a whole UI visually, and leaves the view unchanged when no relevant match exists. It does not open hidden content. Explicit cues are preferred when exact presentation matters:

```json
{
  "id": "explain-downloads",
  "action": "assert_visible",
  "target": {"role": "heading", "name": "Your audiobook is ready"},
  "narration": "Your audiobook is ready. Download your audio files, or share the result with friends.",
  "narration_timing": "after_action",
  "visual_cues": [
    {"at": 0.35, "target": {"role": "heading", "name": "Downloads"}},
    {"at": 0.7, "target": {"role": "heading", "name": "Share your audio"}}
  ]
}
```

`at` is a fraction of actual speech duration. Targets must be observed, unique elements on the same page. Cues only scroll. Missing or late targets are skipped and logged instead of repeating workflow actions. Result/focus views are held for at least 1.5 seconds, and the final narration has a 1.5-second tail.

Explicit cues replace inferred cues for that step. `plan --motion off`, or `presentation.motion: "off"`, disables both. Cue and motion changes are reviewed plan content and require confirmation. Both browser backends use this behavior; automated end-to-end coverage currently exercises Playwright.

## Rebuild without recording again

Keep `recording.json`, `recording.webm` and the per-step audio files together. `democast doctor --scope render` checks rendering dependencies without requiring a browser or provider keys. Render another version without a browser or provider keys:

```sh
democast render --run runs/demo --out runs/demo/full --wait-mode full
democast render --run runs/demo --out runs/demo/short --wait-mode auto
```

Without `--out`, output goes to `<run>/rendered`. The renderer creates the selected subtitle variants, SRT/VTT and selected cover from existing assets. It cannot add new scrolling to old footage. Recordings predating `recording.json` require a new run or a separate reviewed edit: their logs lack sufficient timing information for safe automatic cuts.

`timeline.json` reports removed intervals, source/output durations and remapped step/narration times. `run.log` records visual cue outcomes and rendering statistics. Cue details distinguish `already_visible`, `scrolled`, and `unable_to_reveal`; inference reports `no_relevant_content` when no reliable target matches. Inspect the output before publishing: motion inference and caption splits are text heuristics, not word-level speech alignment. Browser audio is not mixed into the result.
