# DemoCast

[English](README.md) | **简体中文**

DemoCast 把网站操作录成带配音和字幕的演示视频。你可以自由搭配规划和配音方式。

- **规划演示**　用现有的 AI 助手编写操作步骤和旁白，或通过 API 调用大模型，还可以连接提供 OpenAI 兼容接口的本地模型。
- **生成配音**　使用免费的本机语音，或通过 API 选用 OpenAI、Google 或 ElevenLabs 的云端语音。

例如，你可以让 AI 助手写旁白，先用本地语音试录，再选用云端配音。审阅并确认计划后，DemoCast 会录制浏览器操作、添加字幕并检查成片。当前为早期版本，主要在 macOS 上测试。

**[下载 v0.1.0](https://github.com/QMM1222/democast/releases/tag/v0.1.0)** · [安装与验收](docs/install.md) · [MCP 配置](docs/mcp.md) · [手势示例](docs/gestures.md)

## 让 AI 帮你安装

把下面这段话发给能在本机下载文件和执行命令的 AI 助手，例如 Codex 或 Claude Code。

> 请按 https://github.com/QMM1222/democast/blob/v0.1.0/docs/install.md 下载并校验 DemoCast，解压到新目录，安装依赖，用本机中文配音自动录制内置样例，检查质量报告和预览图，告诉我视频在哪里。不要调用付费 API。安装系统软件前先说明，录制我的网站前先让我确认计划。

首次安装需要联网，并准备 Node.js 20+（含 npm）、FFmpeg 和本机语音。内置示例无需 npm 账号或 API Key。当前 ZIP 包提供命令行工具，尚无独立桌面安装程序。

## 从 GitHub 安装

在上方发布页下载 **DemoCast-0.1.0.zip** 和 **SHA256SUMS**。按[安装指南](docs/install.md)核对 ZIP 的 SHA-256 摘要。将文件解压到新的可写目录，在包含 `package.json` 的文件夹里打开终端。

准备 [Node.js LTS](https://nodejs.org/en/download)（20 以上，含 npm）、FFmpeg 和 ffprobe。FFmpeg 需要支持 libass、libx264 和 libvpx-vp9。macOS 使用系统语音，Linux 需要 espeak-ng，Windows 使用 System.Speech。请先安装对应语言的声音。

```sh
npm run first-run -- --language zh
```

英文演示用 `npm run first-run`。此命令会按锁文件安装依赖，按需下载 Chromium，检查环境，并且**仅自动确认内置的本地演示**。看到 `"acceptance":"passed"` 后，在最后一行的 `out` 目录中打开带字幕视频 `output-subtitled.mp4` 和预览图 `review.jpg`。需要复核或验收失败时，命令会以非零状态退出。再次运行会保留之前的录制结果。

使用 `node dist/cli.js --help` 查看命令。AI 助手也可以按[安装清单](docs/install.md)和[随附 Skill](skills/democast/SKILL.md) 操作。

### 可选：全局安装命令行工具

下载同一版本的 **democast-cli-0.1.0.tgz**，用 SHA256SUMS 校验。先检查本机是否已有同名命令。npm 仓库中的 `democast` 属于其他项目。进入下载目录，从本地文件安装。

```sh
npm install -g --ignore-scripts ./democast-cli-0.1.0.tgz
democast setup
democast demo
```

## 选择规划模型和配音服务

**版本说明**　下面的选择规则和 `services` 命令适用于 [main 分支源码](https://github.com/QMM1222/democast/tree/main)。请先在源码目录运行 `npm run setup`。原版 v0.1.0 安装包的助手草稿默认用本地语音，独立规划默认用 ElevenLabs。使用旧版时如需避免云端配音费用，请明确指定 `local`。

| 使用方式 | 谁写步骤和旁白 | 谁生成语音 | 可能产生的费用 |
| --- | --- | --- | --- |
| 助手＋本地配音 | 现有助手通过 `draft` 编写 | 系统语音 | 助手平台自身用量 |
| 混合模式 | 现有助手通过 `draft` 编写 | OpenAI、Google 或 ElevenLabs | 助手用量和语音 API |
| 独立规划＋本地配音 | `plan` 调用大模型 API | 系统语音 | 规划 API |
| 全 API 模式 | `plan` 调用大模型 API | 指定的云端语音服务 | 规划和语音两项 API |

助手可以撰写旁白文案。DemoCast 使用独立的语音引擎朗读文案，无法直接使用助手会员自带的语音额度。

### 配置 API

在运行命令的目录中使用私有 `.env` 文件或设置进程环境变量。尚无配置文件时可以复制 [.env.example](.env.example)，保留已有配置。请勿把密钥写入计划、聊天或 Git 提交。MCP 用户可在服务进程的环境中配置，修改后重启服务。

| 服务 | 规划服务名 | 配音服务名 | 凭证和设置 |
| --- | --- | --- | --- |
| OpenAI | `openai` | `openai` | `OPENAI_API_KEY` |
| Anthropic | `anthropic` | — | `ANTHROPIC_API_KEY` |
| Google Gemini | `google` | `google` | `GEMINI_API_KEY` 或 `GOOGLE_API_KEY` |
| OpenAI 兼容接口 | `openai-compatible` | — | `OPENAI_COMPATIBLE_BASE_URL`、`DEMOCAST_MODEL`，按需设置 `OPENAI_COMPATIBLE_API_KEY` |
| ElevenLabs | — | `elevenlabs` | `ELEVENLABS_API_KEY`，并将声音 ID 填入 `DEMOCAST_TTS_VOICE` |
| 系统语音 | — | `local` | 安装对应语言的系统声音 |

例如，想让已有助手写文案、OpenAI 生成语音，在本机私下设置 `OPENAI_API_KEY`，再使用以下配置。

```dotenv
DEMOCAST_PLANNING_MODE=assistant
DEMOCAST_TTS_PROVIDER=openai
DEMOCAST_TTS_MODEL=gpt-4o-mini-tts
DEMOCAST_TTS_VOICE=alloy
```

想让 Gemini 独立规划、电脑本地配音，设置 `GEMINI_API_KEY` 并改用以下配置。切换配音服务时清空之前的模型和声音。

```dotenv
DEMOCAST_PLANNING_MODE=standalone
DEMOCAST_PROVIDER=google
DEMOCAST_TTS_PROVIDER=local
DEMOCAST_TTS_MODEL=
DEMOCAST_TTS_VOICE=
```

### 选择顺序、确认和费用

- **规划**　通过 `node dist/cli.js services` 或 MCP 的 `services` 免费预览。本次指定的模式或 API 模型优先于 `DEMOCAST_PLANNING_MODE`。默认 `auto` 假定由当前助手规划。没有助手的宿主需声明 `--no-assistant`，并在用户同意后传入 `--allow-api` 才能推荐 API。预览不会发起调用。根据结果中的 `command` 执行下一步。直接执行 `draft` 始终使用传入的步骤，直接执行 `plan` 则调用规划 API，**录制确认前就可能产生规划费用**。`--provider` 和 `--model` 可覆盖 `DEMOCAST_PROVIDER` 和 `DEMOCAST_MODEL`。
- **配音**　命令行 `--tts-provider`、`--voice`、`--tts-model` 或草稿输入中明确指定的值优先，其次读取配置，未选择服务时使用本地语音。仅填写 API Key 不会启用云端配音。内置演示始终使用本地语音。
- **确认**　审阅计划中的 `services`，核对模型、指定声音或自动匹配的语言及费用提示。云端配音会把旁白文本发送给所选服务。录制按已确认的计划执行。修改服务、模型或声音会使确认失效。服务失败时不会自动切换到另一个服务。

```sh
node dist/cli.js services --mode assistant --tts-provider openai
node dist/cli.js services --provider google --tts-provider local
node dist/cli.js doctor --mode assistant --tts-provider openai --scope run
```

以上检查均不调用云端服务，无法验证账号余额和接口实际可用性。

## 从源码运行免密钥示例

[助手模式入门](docs/assistant-mode.md) · [MCP 工具](docs/mcp.md) · [手势示例](docs/gestures.md)

安装 Node.js 20+、npm 和系统 FFmpeg 后，在源码根目录运行以下命令。

```sh
npm run setup -- --language zh
npm run demo -- --zh
```

阅读终端显示的计划，输入 `y` 同意录制。英文演示使用 `npm run setup` 和 `npm run demo`。示例会在本机临时启动网页，执行拖动和触摸操作，合成本地配音并检查成片。结果保存在 `runs/local-demo-*/`。安装时需要网络，示例无需模型账号、API Key 或 `.env` 文件。

- **助手模式**由现有 AI 助手观察网站并编写步骤，可使用 Skill 或 MCP。DemoCast 不读取助手会员信息，也不调用自己的规划模型。助手平台可能处理页面数据并按其规则计费。
- **独立模式**通过 `plan` 调用你配置的模型。语音可单独选择 `--tts-provider local` 或云端服务。使用 `doctor --mode standalone` 检查配置。
- **本地配音**可用 `node dist/cli.js voices` 列出声音。macOS 使用 say，Linux 使用 espeak-ng，Windows 使用 System.Speech。本地合成失败时不会自动切换到付费服务。
- **环境诊断**可用 `npm run setup -- --check-only`。如需通过已有的 Homebrew 或 apt-get 安装缺少的系统工具，运行 `npm run setup -- --install-system`。脚本不自动提权、写入密钥或修改 MCP 宿主配置。

助手可以参考[输入样例](examples/assistant/input.json)保存 JSON，再执行以下命令。新草稿不会覆盖已有计划。确认前，请将 `REVIEWED_HASH` 替换为所审阅版本的实际摘要。

```sh
node dist/cli.js observe --url https://example.com/
node dist/cli.js draft --input examples/assistant/input.json --out runs/first/plan.json
node dist/cli.js validate --plan runs/first/plan.json
# 与用户逐项核对操作、旁白、服务费用及操作后果，征得同意后继续。
node dist/cli.js confirm --plan runs/first/plan.json --hash REVIEWED_HASH
node dist/cli.js run --plan runs/first/plan.json --out runs/first/out --headless
node dist/cli.js verify --out runs/first/out
```

导出目录包含 `quality.json` 和抽帧预览图 `review.jpg`。质检会核对画面尺寸、时间、音频、字幕文件、画面变化和预期结果。可修复的导出问题会用本地素材重试一次，不重复网站操作或语音合成。

| 质检结果 | 含义 |
| --- | --- |
| `passed` | 已检查的指标通过，仍可人工检查画面和旁白 |
| `review` | 需要人工或助手复核报告与抽帧 |
| `failed` | 命令行返回非零退出码，MCP 返回错误 |

修复损坏的导出文件前先备份手动编辑的内容，再用 `verify --out <export> --repair-from <original-run>` 重新生成。旧版录制可能需要先重新渲染。请妥善保存网页观察记录、预览图和报告。

## 配套 Skill

[DemoCast Skill](skills/democast/SKILL.md) 通过命令行帮助 AI 助手检查环境、指导安装、准备计划并录制演示。MCP 是可选项。单独安装 Skill 不会安装引擎、FFmpeg、浏览器或凭证。首次使用时，助手会按[配置指南](skills/democast/references/setup.md)检查缺少的组件。

下载或克隆项目后，将下面的路径替换为助手平台的 Skill 目录。

```sh
node scripts/install-skill.mjs --dest /absolute/path/to/your/host/skills
```

安装器创建 `democast` 子目录，拒绝覆盖已有 Skill。必要时在助手中重载 Skill。也可以在引擎安装前直接复制 `skills/democast` 到平台指定位置。安装器不会自动修改助手配置。

检查已有源码安装时，可运行以下命令，不会发出 API 请求。

```sh
node skills/democast/scripts/check-environment.mjs --project /absolute/path/to/democast --browser playwright --scope all
```

检查器使用指定目录的 CLI 和 `.env`，输出不含密钥值的 JSON。底层 `democast doctor` 支持 `--json`、`--browser playwright|tabbit` 和 `--scope all|plan|run|cover|render`。检查仅确认本机环境和配置是否存在，无法验证凭证有效性或剩余额度。连接工具服务请参阅 [MCP 配置](docs/mcp.md)。

## 网站支持范围

可操作文档站、搜索界面和标准 HTML 表单，包括点击链接与按钮、填写文本、上传指定文件、按显示文字选择原生下拉选项（`select`）、勾选和取消勾选（`check`、`uncheck`）、键盘输入、滚动和结果检查。自定义菜单可根据观察结果逐步点击。`assert_visible` 会将目标滚动到可见区域。

[拖动、滑动与定点点击](docs/gestures.md)适用于画布旋转、跨元素拖放、地图、滑块和触摸轮播。计划可使用元素内相对位置或视口像素坐标，视频可显示光标。操作画布内部对象需要知道其位置。

目前尚未专门支持 iframe 内部内容、多标签页流程和复杂自定义控件。登录和反机器人验证可能需要人工介入。自动探索限于起始同源页面，外部登录走交互流程。规划质量受模型和页面结构影响，录制前请审阅步骤及旁白。

项目以 DocsToAudio 为线上演示对象，自动化测试另覆盖本地文档导航、目录搜索和偏好设置表单。测试使用固定探索决策和无声计划，验证浏览器操作、录制及封面生成，无需模型或配音凭证。任意公网网站的自动规划效果仍需单独验证。详见[网站支持指南](docs/website-support.md)。

## 独立模式和命令行环境

源码开发需要 Node.js 20+、含 ffprobe 和 libass 的 FFmpeg，以及 Playwright Chromium。依次运行 `npm install`、`npx playwright install chromium` 和 `npm run build`。可用 `npm link` 注册 `democast` 命令。参考 `.env.example` 在本地 `.env` 配置模型和配音服务，再运行 `democast doctor`。如需使用已安装的兼容 Chromium，可设置 `DEMOCAST_BROWSER_EXECUTABLE_PATH`。

```sh
democast plan --url https://example.com --feature '描述要展示的功能' --out runs/demo/plan.json
# 探索可能点击控件、上传指定文件、提交表单或消耗额度。
# 审阅并编辑完整计划，确认后再录制。
democast plan --confirm --plan runs/demo/plan.json
democast run --plan runs/demo/plan.json --out runs/demo
```

默认输出包括 `output.mp4`、`output-subtitled.mp4`、`captions.srt`、`captions.vtt` 和 `run.log`。字幕选项为 `--subtitles both`、`hard` 或 `none`。可加 `--headless` 在后台录制。修改已确认的计划会使确认失效。失败后先检查记录，确认之前哪些操作已经成功，再决定是否从头运行。

默认会缩短只读场景中的长时间等待，使用 `run --wait-mode full` 可保留原时长。结果出现后才播放对应旁白。较长的旁白可配合平滑滚动或审阅过的 `visual_cues`，用 `plan --motion off` 可关闭此功能。新录制保留 `recording.json` 和原始素材。运行 `democast render --run runs/demo --out runs/demo/full --wait-mode full` 可以重新导出完整等待版本，不会重复网站操作或配音。详见[画面与时间控制](docs/presentation.md)。

### 可选视频封面

审阅计划后，选择结果清晰的步骤，把步骤 ID 传给录制命令，例如 `democast run --plan runs/demo/plan.json --out runs/demo --cover-step s9`。该步骤完成后，程序会从录制中提取不含字幕的 `cover.png`。请确认目标页面可见并在发布前检查隐私。提取封面不改变已确认的计划或视频。

已有视频可按秒指定时间，例如 `democast cover --video runs/demo/output.mp4 --time 45 --out runs/demo/cover.png`。建议使用无硬字幕版本。封面来自视频原始帧。

## MCP 与隐私

运行 `democast mcp` 启动 stdio 服务，详见 [MCP 配置](docs/mcp.md)。MCP 助手在调用 `confirm` 和 `run` 前必须展示完整计划并获得用户同意。

独立规划会将页面文字和指令发送给所选模型服务。旁白交给所选配音服务，上传文件发送到目标网站。DemoCast 不会将密钥或录像发送到自己的服务器。请仅用于自己的产品并遵守网站条款。避免在生产 VPS 上录制，建议至少 8 GB 内存，优先使用 16 GB。

## 当前限制

规划探索有步数上限，网页观察结果与操作保存在计划旁的 `exploration.json`，可能包含敏感信息。请妥善保管。用 `--no-explore` 仅查看初始页面，或用 `--max-actions` 指定 1 至 20 步。

终端中的 `--interactive` 会打开可见浏览器，允许暂停以人工登录或验证。暂停时不采集页面快照，恢复后页面内容仍按正常流程发送给规划模型。完成后按回车继续，输入 `q` 取消。人工操作可打开外部登录页，自动导航限制在原站。系统会尽力阻止自动登录、验证码、付款及破坏性操作，但仍需仔细审阅探索日志和草稿。探索可能在流程完成前停止。

需要人工操作的录制必须在计划中显式添加 `manual` 步骤，并通过 `democast run --interactive --plan <path>` 启动。暂停期间停止采集 Chromium 画面。关闭登录或验证界面后再继续。MCP 和无头模式无法执行这类计划。程序不能识别所有登录或验证码页面，**只有明确暂停录制后才能输入凭证**。

目前未全面支持有副作用操作的重试、完整运行超时、用户配置文件和全部验收场景。请避免录制可能泄露凭证的敏感界面。云端模型和配音服务需要凭证及实际验证。录制前务必审阅计划。其他操作系统和更多真实网站、服务组合仍需验证。

DemoCast 通过 Playwright 获取 Chromium 画面帧，再用 FFmpeg 合成视频，以便人工暂停时保留浏览器会话。该方式替代了 Playwright 的 `recordVideo`，尚未在所有环境验证。

## Tabbit 浏览器

macOS 或 Linux 上如已安装并启动 Tabbit，可以在 `plan` 和 `run` 中使用 `--browser tabbit`。DemoCast 为任务新建标签页，使用浏览器现有登录会话，不导出 Cookie。录制期间保持浏览器运行。

例如先运行 `democast plan --browser tabbit --url https://example.com --feature '展示操作流程' --out runs/example/plan.json`，审阅并确认后运行 `democast run --browser tabbit --plan runs/example/plan.json`。MCP 支持 `browser: "tabbit"`，人工步骤仍需交互式 CLI。任务结果和页面上下文可能包含私人信息。录制仅采集当前页面，临时帧保存在本地，合成成功后删除。

## 许可证

[MIT](LICENSE)
