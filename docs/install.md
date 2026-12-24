# 用 AI 安装 DemoCast 并验收

把下面一段复制给可以在本机下载文件、运行命令的助手。只有聊天权限的助手可以解释步骤，无法替你安装。

> 请按 https://github.com/QMM1222/democast/blob/v0.1.0/docs/install.md 安装 DemoCast v0.1.0。允许在新的用户目录下载项目、依赖和 Chromium，并自动录制内置中文样例。缺少系统软件时先告诉我安装范围。不要读取私人账号、改动已有项目或配置云端服务。请检查质量报告和预览图，交付视频路径、验收结论及下一次启动命令。录制我的网站前先给我审阅计划。

## 给助手的执行步骤

1. 确认用户有可写目录。检查 `node -v`、`npm -v`、`ffmpeg -version` 和 `ffprobe -version`。缺少 Node.js 时使用[官方 LTS](https://nodejs.org/en/download)（至少 20，含 npm）。按用户授权使用已有系统包管理器补齐工具。macOS 可用 Homebrew，Linux 需要 espeak-ng 和 Chromium 系统库，Windows 需要 System.Speech 与 FFmpeg。FFmpeg 需要 libass、libx264 和 libvpx-vp9。中文配音需要本机中文声音。
2. 从 [v0.1.0 Release](https://github.com/QMM1222/democast/releases/tag/v0.1.0) 下载 [DemoCast-0.1.0.zip](https://github.com/QMM1222/democast/releases/download/v0.1.0/DemoCast-0.1.0.zip) 和 [SHA256SUMS](https://github.com/QMM1222/democast/releases/download/v0.1.0/SHA256SUMS)。选择带版本号的成品 ZIP，GitHub 自动生成的 Source code 需要编译。用下方命令计算摘要，逐字核对清单中对应文件的值。校验失败就停止。
3. 解压到新目录。进入包含 package.json 的 DemoCast-0.1.0 目录，运行下方首次安装命令。若已有这个版本，可进入原安装目录直接复验。安装会使用 npm 下载锁定依赖，无需注册 npm 或填写 API Key。只允许自动确认随包提供的本机示例，不自动确认用户网站。
4. 仅当退出码为 0、最后一行 JSON 的 acceptance 为 passed，且本次 quality.json 通过时，报告自动验收成功。用 out 定位结果，检查 review.jpg 的画面、字幕及动作结果。无法看图时说明限制。告知用户 output-subtitled.mp4、output.mp4、字幕和质量报告的位置。语音自然度仍可人工试听。不要上传 runs 或输出密钥。
5. 保留安装目录。下次在这里运行 `node dist/cli.js doctor --mode assistant --language zh`，按[助手工作流](assistant-mode.md)进行录制。只有用户要求时再[安装 Skill](../skills/democast/SKILL.md) 或[配置 MCP](mcp.md)。

### 核对下载文件

macOS 用 `shasum -a 256 DemoCast-0.1.0.zip`，Linux 用 `sha256sum DemoCast-0.1.0.zip`，Windows PowerShell 用 `Get-FileHash .\DemoCast-0.1.0.zip -Algorithm SHA256`。

### 安装并验收

```sh
npm run first-run -- --language zh
```

英文样例直接使用 `npm run first-run`。在 macOS 或 Debian 系 Linux 上，已允许使用现有 Homebrew 或 apt-get 安装缺少的系统工具时，可附加 `--install-system`。脚本不自动提权。检查环境后会录制约 16 秒的本地网页，演示拖动、移动装饰和触摸滑动。每次验证生成独立目录，不覆盖上一次结果。

### 遇到问题

- 下载失败时检查 GitHub、npm 包仓库和 Playwright 浏览器下载网络。若依赖安装中断，重新解压到新目录。已有兼容浏览器时可设 DEMOCAST_BROWSER_EXECUTABLE_PATH 指向可执行文件。
- 环境检查失败时按提示补齐依赖，运行 `npm run setup -- --check-only --language zh`，然后再运行首次安装命令。缺少中文声音时须先安装，英文通过只能代表英文可用。
- review 或 failed 均不算验收通过。保留本次报告，说明未通过的项目。不要通过重复提交真实网站操作修复视频。
- 升级时解压到新目录并重新验收。卸载前备份 runs 中要保留的视频，再删除专用安装目录。系统软件与共享浏览器缓存不会随目录删除。
