# 发布 DemoCast

普通提交和拉取请求只执行检查。main 的 Actions 摘要列出相对上一个正式版的变化，应用代码有差异时给出提醒。纯文档更新通常无需发布。修复递增补丁版本，新增功能递增次版本。

1. 从最新 main 开始。在干净的工作目录里执行 `npm version minor --no-git-tag-version --ignore-scripts`，修复版把 minor 换成 patch。CLI 和 MCP 都读取 package.json。将新版本说明放在 CHANGELOG.md 最上方，标题使用 `## vX.Y.Z`。
2. 在 Node.js 22、Python 3.9+、FFmpeg 和系统语音可用的环境中运行 `npm ci --ignore-scripts`、`npm run setup`、`npm test` 和 `npm run release:pack`。新增或移除发行文件时审阅并同步 tools/package-files.txt。上传前检查 Git 差异，自动扫描无法发现所有敏感信息。
3. 提交并合入 main，等待 GitHub Actions 通过。在对应提交执行下方命令。推送标签会触发正式发布。

```sh
tag="v$(node -p 'require("./package.json").version')"
git tag -a "$tag" -m "DemoCast $tag"
git push origin "refs/tags/$tag"
```

工作流核对版本、测试、打包并在临时目录运行 ZIP 版示例。只有全部通过才会进入有发布权限的任务。发布仅针对 GitHub，不会发布到 npm。若检查失败，查看 Actions 日志。临时故障可重跑，代码修复请使用新版本号，不要移动已有标签或覆盖公开资产。

发布后从 [最新正式版](https://github.com/QMM1222/democast/releases/latest) 下载 ZIP、TGZ 与 SHA256SUMS。用 `shasum -a 256 -c SHA256SUMS` 或 `sha256sum -c SHA256SUMS` 验证。解压后执行 `npm run first-run -- --language zh`。本地检查版本差异可用 `python3 tools/release.py gap vX.Y.Z`，把标签替换为已发布版本。
