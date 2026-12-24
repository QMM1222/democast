# DemoCast release notes · 更新日志

## v0.2.0

- Choose planning and speech independently. Preview services, voices and possible charges with CLI or MCP `services`. Review existing settings before recording. Both modes now default to local speech unless configured otherwise.
- Assistant drafts now inherit `DEMOCAST_TTS_PROVIDER`. If you previously set a paid provider for standalone use, explicitly select `local` for free narration. The bundled demo always runs locally.
- Fixed a stale frame that could appear after resuming a paused recording. Review older recordings before sharing.
- Added bilingual READMEs, automated checks and checksummed release packages.

### 中文

- 规划和配音可独立选择，CLI 与 MCP 的 `services` 可预览模型、声音和潜在费用。未配置时，两种模式均使用本地配音。
- **升级注意**　助手草稿现在也读取 `DEMOCAST_TTS_PROVIDER`。如果以前为独立模式设置过付费服务，请在录制前检查配置。免费配音可明确选择 `local`。内置示例始终使用本地配音。
- 修复暂停后恢复录制可能带入上一帧的问题。分享旧录制前请检查画面。
- 新增双语 README、自动化测试和带校验清单的发布流程。

## v0.1.0

Initial release with reviewed plans, browser gestures, narration, subtitles and video verification.

首次发布，支持计划审阅、浏览器手势、配音、字幕和成片质检。
