# DemoCast

**English** | [简体中文](README.zh-CN.md)

DemoCast records website walkthroughs with narration and subtitles. Choose how to plan the demo and how to voice it independently.

- **Plan the demo** with your existing AI assistant, a model API, or a local model with an OpenAI-compatible endpoint.
- **Generate speech** with free system voices or a cloud text-to-speech API from OpenAI, Google, or ElevenLabs.

For example, have your assistant write the script, try it with a local voice, then choose a cloud voice for the final recording. Once you review and confirm the plan, DemoCast records browser actions, adds subtitles and checks the video. Early release, tested primarily on macOS.

**[Download v0.1.0](https://github.com/QMM1222/democast/releases/tag/v0.1.0)** · [Installation guide in Chinese](docs/install.md) · [MCP](docs/mcp.md) · [Gestures](docs/gestures.md)

## Ask your AI assistant to install DemoCast

Copy this request into an assistant that can download files and run commands on your computer, such as Codex or Claude Code.

> Install DemoCast from https://github.com/QMM1222/democast/releases/tag/v0.1.0. Download DemoCast-0.1.0.zip and SHA256SUMS, check the SHA-256 digest and extract the ZIP into a new folder. Check the prerequisites in the release notes and explain any needed system changes first. Run `npm run first-run` in the extracted project. Check the quality report and preview image, then tell me where to find the video. Use local speech and no paid APIs. Ask me to review the plan before recording my website.

The first run needs internet access, Node.js 20+ with npm, FFmpeg and a local voice. No npm account or API key is required for the sample. The ZIP contains a command-line application.

## Install from GitHub

Download **DemoCast-0.1.0.zip** and **SHA256SUMS** from the release above. Compare the ZIP's SHA-256 with its entry in the checksum file. Extract into a fresh writable directory and open a terminal in the folder containing package.json.

Install [Node.js LTS](https://nodejs.org/en/download) with npm (20+), FFmpeg with ffprobe, libass, libx264 and libvpx-vp9, and a local voice (macOS system voices, Linux espeak-ng or Windows System.Speech).

```sh
npm run first-run
```

For Chinese use `npm run first-run -- --language zh`. This installs locked dependencies and Chromium, checks the environment, and automatically approves **only the bundled loopback demo**. No npm login or cloud keys are needed. Look for `"acceptance":"passed"` and open `output-subtitled.mp4` and `review.jpg` in the reported output directory. A review or failure exits nonzero. Reruns keep earlier recordings. Use `node dist/cli.js --help` for the installed CLI. Your assistant can follow [the installation checklist in Chinese](docs/install.md) and [the bundled skill](skills/democast/SKILL.md).

### Optional global CLI

If you prefer a global command, download and verify the **democast-cli-0.1.0.tgz** release asset with SHA256SUMS. Check for conflicting commands first. The npm registry package named democast is unrelated. Install the local file from its download directory.

```sh
npm install -g --ignore-scripts ./democast-cli-0.1.0.tgz
democast setup
democast demo
```

## Choose a planner and a voice

**Version note.** The selection rules and `services` command below apply to the [main branch](https://github.com/QMM1222/democast/tree/main). Run `npm run setup` there first. In the original v0.1.0 download, assistant drafts default to local speech and standalone plans default to ElevenLabs. Choose local speech explicitly on older versions to avoid cloud narration.

| Workflow | Who plans | Who speaks | Possible charges |
| --- | --- | --- | --- |
| Assistant with local speech | Your assistant via `draft` | System voice | Your assistant's normal usage |
| Hybrid | Your assistant via `draft` | OpenAI, Google or ElevenLabs | Assistant usage and speech API |
| Standalone with local speech | Model API via `plan` | System voice | Planning API |
| Standalone with cloud speech | Model API via `plan` | Your chosen speech API | Both APIs |

Your assistant can write narration. DemoCast uses a separate speech engine to read it aloud. An assistant subscription does not supply speech API credentials.

### Configure APIs

Keep credentials in the process environment or a private `.env` in the working directory. Start from [.env.example](.env.example) only if you have no existing file. Never put keys in plans, chat or commits. For MCP, set variables in the server environment. Restart it after changes.

| Service | Planning provider | Speech provider | Credentials and settings |
| --- | --- | --- | --- |
| OpenAI | `openai` | `openai` | `OPENAI_API_KEY` |
| Anthropic | `anthropic` | — | `ANTHROPIC_API_KEY` |
| Google Gemini | `google` | `google` | `GEMINI_API_KEY` or `GOOGLE_API_KEY` |
| Compatible endpoint | `openai-compatible` | — | `OPENAI_COMPATIBLE_BASE_URL`, `DEMOCAST_MODEL`, optional `OPENAI_COMPATIBLE_API_KEY` |
| ElevenLabs | — | `elevenlabs` | `ELEVENLABS_API_KEY` and a voice ID in `DEMOCAST_TTS_VOICE` |
| System voice | — | `local` | Installed voice in the selected language |

For assistant planning and OpenAI speech, set these values and configure `OPENAI_API_KEY` privately.

```dotenv
DEMOCAST_PLANNING_MODE=assistant
DEMOCAST_TTS_PROVIDER=openai
DEMOCAST_TTS_MODEL=gpt-4o-mini-tts
DEMOCAST_TTS_VOICE=alloy
```

For standalone Gemini planning with local speech, use these settings instead and configure `GEMINI_API_KEY`. Clear any previous cloud voice and speech model.

```dotenv
DEMOCAST_PLANNING_MODE=standalone
DEMOCAST_PROVIDER=google
DEMOCAST_TTS_PROVIDER=local
DEMOCAST_TTS_MODEL=
DEMOCAST_TTS_VOICE=
```

### Selection, review and costs

- **Planning**. Preview with `node dist/cli.js services` or MCP `services`. An explicit mode or API choice takes precedence over `DEMOCAST_PLANNING_MODE`. In `auto`, the host is assumed to be the assistant. Hosts without one must declare `--no-assistant` and authorize API fallback with `--allow-api`. This preview never calls an API. Follow its `command` field. Calling `draft` directly always uses supplied steps. Calling `plan` directly requests API planning, which can incur charges before you confirm the recording. Its `--provider` and `--model` override `DEMOCAST_PROVIDER` and `DEMOCAST_MODEL`.
- **Speech**. CLI `--tts-provider`, `--voice`, `--tts-model` or draft input fields override configured values. If no service is selected, both workflows default to local speech. API keys alone never enable cloud narration. When switching providers, remove stale model and voice settings. The bundled sample explicitly selects local speech.
- **Approval**. Check `services` in the plan review for model, voice or automatic language selection, and potential charges. Remote speech sends narration text to that provider. Execution follows the confirmed plan. Editing the provider, model or voice invalidates approval. A failed service never triggers an automatic switch to another provider.

```sh
node dist/cli.js services --mode assistant --tts-provider openai
node dist/cli.js services --provider google --tts-provider local
node dist/cli.js doctor --mode assistant --tts-provider openai --scope run
```

These checks do not verify account credit or live API access.

## Run the local sample from source

[Assistant guide in Chinese](docs/assistant-mode.md) · [MCP tools](docs/mcp.md) · [Gesture examples](docs/gestures.md)

From a source checkout with Node.js 20+, npm and system FFmpeg installed:

```sh
npm run setup
npm run demo
```

Review the local sample in your terminal and type y to record. For Chinese use `npm run setup -- --language zh` and `npm run demo -- --zh`. The built-in sample runs a temporary loopback page, records actual drag and touch input, synthesizes speech locally and checks the resulting video. Outputs are under `runs/local-demo-*/`. It needs no model account, API keys or .env file. Downloads during setup require internet access.

- **Assistant mode**. Your existing AI assistant inspects the website and supplies steps. Use the bundled skill or MCP. DemoCast never reads the assistant subscription or calls its own planning provider in this mode. The host may process page data and bill for its own usage.
- **Standalone mode**. Use `plan` with your configured provider. Choose speech independently with `--tts-provider local` or a cloud voice. Use `doctor --mode standalone` to check provider settings.
- **Offline speech**. Run `node dist/cli.js voices` for available names. macOS uses say, Linux uses espeak-ng, Windows uses System.Speech. Install matching system voices first. Local failures never switch to a paid provider. macOS is the primary tested platform.
- **Setup**. Run `npm run setup -- --check-only` for diagnostics. To explicitly install missing system tools via existing Homebrew or apt-get, use `npm run setup -- --install-system`. No automatic elevation, secret writes or MCP host changes. Node, FFmpeg, ffprobe, libx264, libvpx-vp9 and libass are required for the full sample.

An assistant can save a JSON input like [this example](examples/assistant/input.json) and use the CLI below. New drafts never overwrite an existing plan.

```sh
node dist/cli.js observe --url https://example.com/
node dist/cli.js draft --input examples/assistant/input.json --out runs/first/plan.json
node dist/cli.js validate --plan runs/first/plan.json
# Review all steps, narration, provider costs and side effects with the user.
node dist/cli.js confirm --plan runs/first/plan.json --hash REVIEWED_HASH
node dist/cli.js run --plan runs/first/plan.json --out runs/first/out --headless
node dist/cli.js verify --out runs/first/out
```

Completed exports include `quality.json` and a sampled `review.jpg`. The checker validates dimensions, timing, audio presence, subtitle files, motion and result assertions. It retries repairable export defects once using local source media. It never repeats website actions or calls TTS for repairs. Inspect any issues and sampled frames. `failed` yields a nonzero CLI exit or MCP error, `review` needs human or assistant inspection, and `passed` covers measured checks only. Use `verify --out <export> --repair-from <original-run>` to regenerate a damaged export after preserving any deliberate edits. Old recordings need a new render before verification. Keep observations, review frames and reports private.

## Companion skill

The bundled [DemoCast skill](skills/democast/SKILL.md) helps an AI assistant check your environment, guide local installation, prepare a plan for your review, and record a website demo. It works through the CLI; MCP is optional. Installing the skill does not itself install the engine, FFmpeg, a browser or credentials. On first use it reports what is missing and follows the [setup guidance](skills/democast/references/setup.md).

After downloading/cloning this repository, copy the skill to your assistant host's supported skills directory. With Node.js available, the bundled installer accepts that directory explicitly:

```sh
node scripts/install-skill.mjs --dest /absolute/path/to/your/host/skills
```

It creates a `democast` subdirectory and refuses to overwrite an existing skill. Reload skills in your host if needed, then ask it to use the DemoCast skill to check your setup and create a website demo. A host can also install/copy `skills/democast` directly before engine setup. Use your host's documented skill location; no host configuration is changed automatically.

Check an existing source installation without making API requests:

```sh
node skills/democast/scripts/check-environment.mjs --project /absolute/path/to/democast --browser playwright --scope all
```

The checker uses the chosen checkout's CLI and `.env` and reports JSON without secret values. The underlying `democast doctor` also accepts `--json`, `--browser playwright|tabbit` and `--scope all|plan|run|cover|render`. These checks establish local prerequisites and configuration presence, not valid credentials or service quotas. See [MCP configuration](docs/mcp.md) if you also want the optional tool connection.

## Website support

The same engine handles document sites, search interfaces, and forms with standard HTML controls. Plans support links and buttons, text fields, supplied file uploads, native dropdown selection by visible option label (`select`), checkbox states (`check` and `uncheck`), keyboard input, scrolling, and result checks. Custom menus can use observed clicks. `assert_visible` brings the relevant element into view so the recording can show what the narration describes.

Use [drag, swipe and point clicks](docs/gestures.md) for canvas rotation, element-to-element drops, maps, sliders and touch carousels. Plans can use element fractions or viewport pixels and display a cursor in the video. Canvas objects require known positions.

Website-independent operation does not guarantee automatic completion on every website. Content inside iframes, multiple-tab workflows and complex custom widgets do not yet have dedicated support. Anti-bot challenges and sign-in can require manual intervention. Exploration is limited to the starting origin; external sign-in is handled through the interactive flow. Plan quality depends on the chosen planning model and the structure of the target page. Review the generated steps and narration before recording.

DocsToAudio is a live demonstration target. The automated test suite also exercises three independent local fixtures: documentation navigation, catalog search, and a preferences form. These tests use fixed exploration decisions and silent plans to verify browser execution, recording and cover generation without model or TTS credentials; they do not establish AI planning reliability on arbitrary public websites. See [the website support guide](docs/website-support.md) for a repeatable local example and current validation boundaries.

## Standalone mode and CLI requirements

Node.js 20+, FFmpeg with ffprobe and libass, and Playwright Chromium. Install with `npm install`, `npx playwright install chromium`, and `npm run build`. Run `npm link` for the `democast` command. Configure the selected planning and TTS providers using `.env` (see `.env.example`). `democast doctor` checks local prerequisites. If necessary, `DEMOCAST_BROWSER_EXECUTABLE_PATH` can point to a locally installed compatible Chromium browser.

```sh
democast plan --url https://example.com --feature 'Describe the feature' --out runs/demo/plan.json
# Planning can click controls, upload supplied files, submit forms, and consume quota.
# Review and edit the entire plan, then explicitly confirm:
democast plan --confirm --plan runs/demo/plan.json
democast run --plan runs/demo/plan.json --out runs/demo
```

Default outputs are `output.mp4`, `output-subtitled.mp4`, `captions.srt`, `captions.vtt`, and `run.log`. Choose `--subtitles both`, `hard`, or `none`. `--headless` is optional. Changing confirmed plan content invalidates confirmation. If a run fails, inspect the failure artifacts and rerun from the beginning; earlier actions might already have succeeded.

Long idle read-only waits are shortened in the video by default; use `run --wait-mode full` to keep them. Result narration waits until the result appears. Long narration can smoothly scroll related page content or follow reviewed `visual_cues`; `plan --motion off` disables this. New runs retain `recording.json` and original media, so `democast render --run runs/demo --out runs/demo/full --wait-mode full` rebuilds a version without repeating website actions or TTS. See [presentation and timing](docs/presentation.md) for rules and limits.

### Optional video cover

A clear result page often makes a useful cover. After reviewing the plan, choose the step whose finished screen you want and pass its ID when recording: `democast run --plan runs/demo/plan.json --out runs/demo --cover-step s9`. This saves an unsubtitled `cover.png` from the recorded frame after that step completes. Check the image before publishing; the chosen page must be visible and the cover may contain its content. Cover generation is optional and does not alter the confirmed plan or the video.

For an existing video, choose a time in seconds and run `democast cover --video runs/demo/output.mp4 --time 45 --out runs/demo/cover.png`. Use the version without hard subtitles when available. This extracts an actual frame; it does not create a designed or AI-generated graphic.

## MCP and privacy

Run `democast mcp` for the stdio server; see [MCP setup](docs/mcp.md). MCP agents must present the full plan and obtain user consent before invoking `confirm` and `run`.

Planning sends page text and your instructions to your selected model provider; narration goes to your chosen TTS provider. Uploads go to the target website. API keys and recordings are not sent to a democast server. Use only for your own products and follow the target site's terms. Do not run recording on a production VPS. Recommended memory: at least 8 GB, preferably 16 GB.

## Current limitations

Planning explores a bounded number of steps and stores page observations and actions in `exploration.json` next to the plan. These can contain sensitive page content; keep them private. Use `--no-explore` to inspect only the initial page or `--max-actions` (1–20) to set the exploration limit.

Use `--interactive` in a terminal to open a visible browser and pause for manual login or verification. No page snapshots are taken while paused; after continuing, subsequent page content is sent to the planning model as usual. Press Enter after finishing, or `q` to cancel. Interactive exploration may open external login pages; automatic navigation is restricted to the original site. Login, CAPTCHA, payment, and destructive actions are blocked on a best-effort basis; review the exploration log and generated draft carefully. Automatic exploration may stop before the workflow completes.

Recording can pause for an explicit `manual` plan step when started with `democast run --interactive --plan <path>`. It stops Chromium screencast capture while the user interacts, and resumes only after the user continues. Close the login or verification interface before continuing. Plans that require manual interaction must contain an explicit `manual` step; MCP and headless runs cannot execute these plans. Exploration and recording cannot detect every kind of login or CAPTCHA; only explicit manual steps pause recording.

The application does not yet support retries for side-effecting operations, full runtime timeouts, user configuration files, or all acceptance scenarios. Do not use it where recording sensitive screens could expose credentials. Model and TTS integrations require provider credentials and live validation. Never rely on a generated plan without reviewing it. Clean installation on additional operating systems and broader live website/provider combinations still need validation.

During recording, democast uses Chromium screencast frames via Playwright and FFmpeg to preserve the browser session across manual pauses. This replaces Playwright `recordVideo`; it has not yet been verified on all supported environments. Never enter credentials unless recording is explicitly paused.

## Tabbit browser

On macOS or Linux, an installed and running Tabbit browser can be used with `--browser tabbit` on both `plan` and `run`. DemoCast creates a task-owned Tabbit tab and uses that browser's existing login session; it does not export cookies. For example, `democast plan --browser tabbit --url https://example.com --feature 'Show the workflow' --out runs/example/plan.json`, then review and confirm the plan before `democast run --browser tabbit --plan runs/example/plan.json`. The browser must remain running. MCP accepts `browser: "tabbit"`; manual steps still require the interactive CLI. Tabbit task results and page context can contain personal information. Recording uses page-scoped Chromium screencast and stores temporary frame files locally, which are removed after successful composition.

## License

[MIT](LICENSE)
