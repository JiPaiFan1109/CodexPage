<p align="center">
  <img src="docs/images/app-icon.png" width="116" alt="">
</p>
<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/codexpage-wordmark-night.png">
    <img src="appearance/codexpage-wordmark.png" width="272" alt="CodexPage">
  </picture>
</h1>
<p align="center">给 Codex 换动态壁纸，分享自制主题。</p>
<p align="center">
  <a href="https://github.com/JiPaiFan1109/CodexPage/releases/latest/download/CodexPage-Setup.exe"><strong>下载 Windows 版</strong></a>
  · <a href="docs/media/codexpage-4.mp4?raw=1">看演示 1:40</a>
  · <a href="README.en.md">English</a>
</p>
<p align="center">
  <a href="https://github.com/JiPaiFan1109/CodexPage/releases/latest"><img src="https://img.shields.io/github/v/release/JiPaiFan1109/CodexPage?display_name=tag&sort=semver" alt="最新版本"></a>
  <img src="https://img.shields.io/badge/Windows-x64-0078D4" alt="Windows x64">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-green" alt="MIT 许可证"></a>
</p>

请先安装 **Microsoft Store 版 Codex**。本项目与 OpenAI 无隶属关系。

![在 MineCodex 里编辑《海上来信》，左侧预览灯塔和纸船，右侧调整主题](docs/images/minecodex-editor.jpg)

## 换一张壁纸

- **照片或视频**　在[本地壁纸](docs/images/codexpage-library.jpg)里点「导入壁纸」，选择文件。
- **Wallpaper Engine**　点左侧「Wallpaper」，选择已下载的壁纸。

点「预览壁纸」，确认后点「应用壁纸」。

## 用 MineCodex 做主题

- **直接使用**　从 [13 套主题](docs/images/minecodex-library.jpg) 中挑一套，点封面上的下载箭头，再点「应用到 Codex」。
- **自己设计**　点「新建作品」或双击已下载的主题。右侧设置背景和启动动画，左侧拖动时钟、待办和小玩偶。
- **设置互动**　向上拖动复杂度滑条，换个发送按钮，或让小玩偶随任务状态变换表情。

![运行中、运行失败、运行成功时，胡蝶忍小玩偶会有不同的反应](docs/images/minecodex-states.jpg)

## 用 CodexPage 码分享

**试用《海上来信》**　在 MineCodex 点「导入 CodexPage 码」，粘贴下方的码，再点「导入作品」。

```text
CP-B9HJX2999QGZDG
```

**分享作品**　选中作品，点「生成 CodexPage 码」→「上传并复制 CodexPage 码」，再把码发给朋友。

拿到码的人都能下载作品和素材，在自己的副本上继续创作。**待办内容只保存在本机。**

## 使用帮助

[图文教程](docs/minecodex/quick-start.md) · [更新记录](CHANGELOG.md) · [反馈问题](https://github.com/JiPaiFan1109/CodexPage/issues) · [安装包校验](https://github.com/JiPaiFan1109/CodexPage/releases/latest/download/CodexPage-Setup.exe.sha256)

<details>
<summary>壁纸没显示，或想恢复原来的外观？</summary>

- **恢复原样**　点右上角「…」→「恢复原始外观」。
- **找不到 Codex**　确认当前 Windows 账户已安装 Microsoft Store 版 Codex，再点左下角的连接图标重试。
- **壁纸没显示**　重新应用一次。如果提示重启，先保存工作，再重新打开 Codex。

如果仍有问题，请在反馈中附上 Codex 和 CodexPage 的版本号及遮去隐私的截图。

</details>

<details>
<summary>编辑或分享主题需要什么？</summary>

- 编辑器需要 Microsoft Edge WebView2 运行时。下载过的主题可以离线编辑。
- 首次下载主题、导入作品码和上传作品需要联网。正式安装版无需填写上传钥匙。
- 生成码时会上传作品和引用的素材。请先检查画面和文字中是否含有私人信息。

[演示中文字幕](docs/media/codexpage-4.zh-CN.vtt) · [English CC](docs/media/codexpage-4.en.vtt)

</details>

<details>
<summary>支持哪些文件和 Wallpaper Engine 壁纸？</summary>

- **图片**　支持 PNG、JPEG、WebP、BMP、TIFF 和 AVIF。单张不超过 10 MiB，最长边不超过 16,384 像素，总计不超过 5,000 万像素。BMP、TIFF 和 AVIF 会转为 PNG。不支持多页图片。
- **视频和动图**　支持常见视频、GIF 和 APNG，单个源文件最大 2 GiB。H.264 MP4 在 1080p、60 fps、128 MiB 以内，音轨为 AAC 或无音轨时可直接导入。
- **转换和播放**　首次转换时联网下载并校验 FFmpeg。Windows Media Foundation 输出最高 1080p、30 fps 的静音 MP4。过长的片段请先剪短。预览和播放均静音。
- **Wallpaper Engine**　兼容的图片和视频直接引用原文件，转换后会占用缓存空间。请保留原文件。Scene 和 Web 壁纸只能展示预览图或预览动画。

[看地球壁纸实录](docs/media/earth-demo.mp4?raw=1) · [获取演示壁纸](docs/earth-background.md)

</details>

<details>
<summary>如何升级或卸载？壁纸会保留吗？</summary>

- **升级**　每天首次打开时自动检查更新，也可以在右上角「…」里点「检查更新」。手动升级时先退出 CodexPage，再安装到原目录，保留设置和壁纸库。升级后重新应用壁纸。
- **存储**　应用本体约 100 MiB，下载的主题、视频、转码工具和缓存另占空间。壁纸库位于安装目录的 `wallpaper-library`，换目录安装不会自动迁移。
- **卸载**　在 Windows「已安装的应用」中卸载。程序会先恢复原始外观，取消或恢复失败会中止卸载。默认保留壁纸库。

Windows 安装包尚无发布者签名。可通过上方「安装包校验」核对 SHA-256。

</details>

<details>
<summary>版本记录、源码与开源说明</summary>

| 发布日期 | 版本 | 主要变化 |
| --- | --- | --- |
| 2026-12-14 | [4.0.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v4.0.0) | 新增 MineCodex、13 套主题和 CodexPage 码分享 |
| 2026-11-28 | [3.9.1](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v3.9.1) | 修复首页和聊天区遮住壁纸的问题 |
| 2026-11-21 | [3.9.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v3.9.0) | 从任务栏、开始菜单或链接打开 Codex 时自动接入壁纸 |

[源码构建](docs/windows-application.md) · [安全说明](SECURITY.md) · [第三方声明](THIRD_PARTY_NOTICES.md)

CodexPage 由社区独立开发，基于 [Codex Dream Skin](https://github.com/Fei-Away/Codex-Dream-Skin) v1.5.18 开发。代码遵循 [MIT 许可证](LICENSE)，保留上游 Copyright (c) 2026 Codex Dream Skin Studio contributors 声明。第三方素材各有权利归属。

</details>

---

<p align="center"><strong>请作者喝杯蜜雪冰城</strong></p>
<p align="center">
  <a href="docs/images/wechat-donation.jpg"><img src="docs/images/wechat-donation.jpg" width="210" alt="作者的微信收款码"></a>
</p>
