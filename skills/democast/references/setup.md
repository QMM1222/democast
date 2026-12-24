# Local installation and configuration

This skill can be installed before the DemoCast engine. Its first task is to check prerequisites and guide installation. Installing the skill does not install Node, FFmpeg, browsers or credentials.

## Quick setup

For an unbuilt source checkout run `npm run setup -- --mode assistant --language en` with the desired language. It installs missing project dependencies, builds, installs Chromium as needed and checks system tools. Existing installs can use --check-only. Never change user secrets or enable --install-system without permission. For a reviewed loopback sample use npm run demo or npm run demo -- --zh. Use the host assistant to generate draft input. No provider keys are required in assistant mode with local speech.

## Find or install the engine

1. Check `node --version` (20 or newer), `npm --version`, and whether a checkout or global CLI already exists. Use only the installation needed for the task.
2. Reuse an existing checkout. Otherwise obtain the actual repository URL from the user or distribution metadata and clone into a user-selected directory. This skill has no hardcoded public repository URL. Do not install a similarly named npm package assuming it belongs to this project.
3. From the checkout run `npm ci` and `npm run build`. Invoke `node /absolute/path/to/democast/dist/cli.js`. `npm link` is optional; direct invocation avoids global linking permissions.
4. Install FFmpeg/ffprobe with the platform's package manager. On macOS with Homebrew already installed, `brew install ffmpeg` is an example; on Debian/Ubuntu the system package is `ffmpeg`. Do not implicitly install a package manager or use administrator privileges. Report privileged setup that needs user action. Hard subtitles require libass, and recording requires libx264 and libvpx-vp9 encoders.
5. For Playwright run `npx playwright install chromium` from the checkout. Missing Linux system libraries may require administrator installation. For Tabbit, use the installed browser and supported CLI; Playwright Chromium is not required for a Tabbit-only workflow. Broad Windows validation is pending.

## Configure providers

Preserve an existing `.env`. For a new installation, copy `.env.example` to `.env` only if absent; keep it outside version control. Run the CLI from the configured project directory so dotenv finds it, or use the host process environment.

| Planning provider | Required configuration |
| --- | --- |
| `DEMOCAST_PROVIDER=openai` | `OPENAI_API_KEY`; optional `DEMOCAST_MODEL` |
| `DEMOCAST_PROVIDER=anthropic` | `ANTHROPIC_API_KEY`; optional model override |
| `DEMOCAST_PROVIDER=google` | `GEMINI_API_KEY` or `GOOGLE_API_KEY`; optional model override |
| `DEMOCAST_PROVIDER=openai-compatible` | `OPENAI_COMPATIBLE_BASE_URL`, `DEMOCAST_MODEL`, and `OPENAI_COMPATIBLE_API_KEY` if authentication is required |

For DeepSeek, use `openai-compatible` and the endpoint/model from the user's provider configuration; do not guess a current model ID.

| Speech provider | Required configuration |
| --- | --- |
| `DEMOCAST_TTS_PROVIDER=local` | Installed system voice |
| `DEMOCAST_TTS_PROVIDER=elevenlabs` | `ELEVENLABS_API_KEY`, `DEMOCAST_TTS_VOICE` |
| `DEMOCAST_TTS_PROVIDER=openai` | `OPENAI_API_KEY`; optional voice/model overrides |
| `DEMOCAST_TTS_PROVIDER=google` | `GEMINI_API_KEY` or `GOOGLE_API_KEY`; optional voice/model overrides |

Both workflows use the configured speech service or local speech by default. The bundled demo always uses local speech. Planning and TTS are separate: one service's key does not supply another service. Local speech uses macOS say, Linux espeak-ng, or Windows System.Speech. Users should enter secrets in their editor or protected environment settings, never in a narration plan or chat message.

## Diagnose and proceed

```sh
node dist/cli.js doctor --mode assistant --json --browser playwright --scope all
```

Choose `--browser tabbit` for Tabbit. Scope `plan` checks planning and browser prerequisites; `run` checks recording and speech; `cover` needs FFmpeg/ffprobe without browser or API keys; `render` also checks subtitle and encoder support, without browser or API keys; `all` checks both workflows. These checks do not call providers. They report environment defaults, not confirmed-plan overrides; verify selected plan settings separately.

The bundled `../scripts/check-environment.mjs` finds a global CLI or accepts `--project /absolute/checkout`. Exit zero means the local checks passed. JSON output identifies missing components without printing keys or raw process output. Address blockers and rerun the relevant check.

MCP is optional. To connect it, use the actual checkout's `docs/mcp.md`. Installing a skill does not register an MCP server; use absolute engine paths and host environment configuration when necessary.
