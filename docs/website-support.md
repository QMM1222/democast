# Recording different websites

DemoCast accepts a target URL and a feature description. Its browser observation, planner, action runner, recorder, captions and cover extraction are shared across sites. URLs, selectors and narration belong to each plan rather than to the recording engine.

```sh
democast plan --url https://your-site.example --feature 'Search for a product and show its details' --out runs/product/plan.json
# Review every step, upload asset and narration line; edit and obtain user consent.
democast plan --confirm --plan runs/product/plan.json
democast run --plan runs/product/plan.json --out runs/product
```

For an authenticated website, use `--browser tabbit` to reuse the existing browser session, or `--interactive` for manual steps. Exploration performs real operations on the target website, so choose an appropriate account and data. Site behavior and available actions can change between exploration and recording.

## Supported interactions

| Interaction | Plan action | Notes |
| --- | --- | --- |
| Page navigation | `goto` | Use a complete URL |
| Links, buttons and custom menu options | `click` | Prefer exact accessible names; use a unique CSS selector when necessary |
| Canvas and element points | `click`, `drag` | [Relative positions, viewport pixels, cursor and touch](gestures.md) |
| Text input | `fill`, `type` | Both currently replace the field contents |
| Native dropdown | `select` | `value` is the visible option label, not its HTML value |
| Checkbox or radio selection | `check` | Sets the checked state |
| Checkbox clearing | `uncheck` | Sets the unchecked state; does not toggle blindly |
| Supplied file | `upload` | Reference a user-supplied asset |
| Keyboard and scrolling | `press`, `scroll` | Exploration restricts the available keys and scroll distance |
| Show a result | `assert_visible`, `assert_text` | Visibility checks bring the element into view; text checks validate content |
| Manual intervention | `manual` | Interactive recording only; capture pauses |

Native menus and checkboxes have direct actions in both the Playwright and Tabbit runners. Automated local workflow coverage currently exercises Playwright; Tabbit recording has separate opt-in validation and live DocsToAudio examples.

## Repeatable examples without API keys

Build the project, install Playwright Chromium, and make sure FFmpeg and ffprobe are available. Keep the fixture server running in one terminal:

```sh
node examples/universal/site.mjs
```

In a second terminal, create draft plans for documentation navigation, catalog search, and preferences:

```sh
node examples/universal/plans.mjs
```

These hand-authored examples contain no narration, so recording them does not call a planning model or TTS service. Review one, then confirm and record it:

```sh
democast plan --confirm --plan runs/universal/settings-plan.json
democast run --plan runs/universal/settings-plan.json --out runs/universal/settings --headless --cover-step s6
```

To test actual AI exploration against the same fixture, configure a planning provider and instead generate a new draft:

```sh
democast plan --url http://127.0.0.1:4173/settings --feature 'Select the Dark theme, turn off email updates, save preferences and show the saved result' --out runs/universal/ai-settings-plan.json
```

This last command calls the configured planning provider. Review the new draft separately before confirmation and recording.

## Validation boundaries

- Live examples: DocsToAudio conversion, audiobook library, and read-aloud tools, primarily using Tabbit and ElevenLabs narration.
- Automated local fixtures: independent documentation, catalog, and preferences interfaces. The tests drive real browser actions, inspect final page content, record videos, and generate covers. Exploration decisions are fixed test inputs; no live AI or speech service is used.
- One-off live planning check: the configured planning model independently explored the local preferences fixture, generated a draft, and all 10 generated actions/assertions executed successfully in a new Playwright session after refining accessible-name guidance. This checks one model, one simple interface and one plan; it is not an unattended recording guarantee.
- Not yet broadly validated: unrelated public applications, all operating systems, every model/provider combination, and sites with frequently changing layouts.
- Dedicated support still needed: iframe targets, popup/tab switching, automatic recognition inside a canvas, and adaptation when a recorded selector stops matching.

Treat a new website as a new workflow to explore and review, rather than assuming an existing plan can be replayed unchanged.
