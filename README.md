<p align="center">
  <img src="docs/images/app-icon.png" width="11%" align="middle" alt="">&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/codexpage-wordmark-night.png"><img src="appearance/codexpage-wordmark.png" width="49%" align="middle" alt="CodexPage"></picture>
</p>
<p align="center">给 Codex 换上喜欢的照片或视频，也可以自己做一套主题，分享给朋友。</p>
<p align="center">
  <a href="https://github.com/JiPaiFan1109/CodexPage/releases/latest/download/CodexPage-Setup.exe"><strong>下载 Windows 安装版</strong></a>
  · <a href="docs/media/codexpage-4.mp4?raw=1">看演示（1 分 40 秒）</a>
  · <a href="README.en.md">English</a>
  · <a href="CHANGELOG.md">更新记录</a>
</p>
<p align="center">
  <a href="https://github.com/JiPaiFan1109/CodexPage/releases/latest"><img src="https://img.shields.io/github/v/release/JiPaiFan1109/CodexPage?display_name=tag&sort=semver" alt="最新版本"></a>
  <img src="https://img.shields.io/badge/Windows-x64-0078D4" alt="Windows x64">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-green" alt="MIT 许可证"></a>
</p>

请先安装 Microsoft Store 版 Codex。CodexPage 是社区开发的独立工具，与 OpenAI 无隶属关系。

## 界面与功能

<p align="center">
  <img src="docs/images/codexpage-library.jpg" width="1100" alt="CodexPage 4.0 主界面，左侧依次是本地壁纸、Wallpaper 和 MineCodex">
</p>

- **换壁纸**　点「导入壁纸」选择图片或视频，预览后点「应用壁纸」。自带的三段视频可按需下载。
- **导入收藏**　点左侧的「Wallpaper」，从本机的 Wallpaper Engine 壁纸中选一张。
- **做自己的主题**　打开「MineCodex」，新建作品或从 13 套主题中选一套。点封面上的下载箭头，再双击打开。
- **恢复原样**　点右上角「…」，选择「恢复原始外观」。

## MineCodex 怎么用

在左边拖动时钟、待办或小玩偶，在右边换背景和启动动画。把**复杂度滑条**往上拉，还能改发送按钮，让小玩偶在任务运行、成功或失败时做出不同反应。

[看主题库](docs/images/minecodex-library.jpg) · [看编辑器](docs/images/minecodex-editor.jpg) · [看小玩偶的三种反应](docs/images/minecodex-states.jpg)

**发给朋友**　回到「我的作品」，选中作品，点「生成 CodexPage 码」→「上传并复制 CodexPage 码」。把码发给朋友即可，无需填写上传钥匙。

**收下作品**　点「导入 CodexPage 码」，粘贴收到的码。你可以接着改，朋友的原作不会变。试试用这枚码打开短片里的《海上来信》。

```text
CP-B9HJX2999QGZDG
```

生成码会上传主题及用到的图片和视频，拿到码的人都能下载。**待办内容只保存在本机。** 分享前请检查作品里有没有私人信息。

[图文教程](docs/minecodex/quick-start.md) · [中文字幕](docs/media/codexpage-4.zh-CN.vtt) · [English CC](docs/media/codexpage-4.en.vtt)

## 安装与使用

1. 在 Windows x64 上[下载安装包](https://github.com/JiPaiFan1109/CodexPage/releases/latest/download/CodexPage-Setup.exe)，双击运行。已有旧版时，退出 CodexPage 后安装到原目录即可。
2. 打开 CodexPage，选一张壁纸或一套主题，点击「应用壁纸」或「应用到 Codex」。
3. 如需重启 Codex，请先保存工作。编辑器需要 Microsoft Edge WebView2 运行时。

<details>
<summary>支持哪些文件？如何使用 Wallpaper Engine？</summary>

右键管理卡片，长按拖动调整顺序。预览和实际播放均静音。[观看地球动态背景实录](docs/media/earth-demo.mp4?raw=1) · [获取地球背景](docs/earth-background.md)

| 本地壁纸 | 导入要求 |
| --- | --- |
| 图片 | PNG、JPG/JPEG、WebP、BMP、TIFF、AVIF。最大 10 MiB，单边不超过 16,384 像素，总计不超过 5,000 万像素。BMP、TIFF 和 AVIF 转成 PNG，不支持多页图片。 |
| 视频和动图 | 常见视频、GIF 和 APNG，源文件最大 2 GiB。H.264 MP4 在 1920 × 1080、60 fps、128 MiB 以内且音轨为 AAC 或无音轨时可直接导入。 |
| 需要转换的文件 | 首次使用时联网下载并校验 FFmpeg，之后复用缓存。视频通过 Windows Media Foundation 输出为最高 1080p、30 fps 的静音 MP4。过长或过大的视频请先剪短，应用不会自动裁切。 |

Wallpaper Engine 的兼容图片和视频会直接引用原文件。需要转换的内容另占缓存空间。请保留原文件，磁盘重新接入后可刷新列表。Scene、Web 仅支持预览图或预览动画，无法运行完整交互场景。

</details>

<details>
<summary>升级、卸载、空间占用与连接问题</summary>

- **升级**　退出 CodexPage，安装到原目录，保留设置和壁纸库，之后重新应用。每天首次打开时会检查更新，右上角「检查更新」也能重新查看跳过的版本。
- **存储**　4.0 本体约 100 MiB。默认视频、下载的主题、转码工具和缓存另占空间。壁纸库在安装目录的 `wallpaper-library` 下，换目录安装不会自动迁移旧库。
- **卸载**　从 Windows「已安装的应用」卸载。程序先尝试恢复原始外观，取消或恢复失败会停止卸载。默认保留壁纸库。
- **找不到 Codex**　确认当前用户已安装官方 Store 版，点左下角连接图标重试。找到安装后，可通过「应用壁纸」建立连接。
- **壁纸没有显示**　先重新应用。已打开的 Codex 窗口不会自动关闭，保存工作后可从正常入口重新打开。客户端升级后仍有问题，请查看[更新记录](CHANGELOG.md)或[提交问题](https://github.com/JiPaiFan1109/CodexPage/issues)，附上两个应用的版本号和已遮去隐私的截图。
- **下载失败**　首次下载主题、导入作品码或上传作品需要联网。如果本机版本没有 MineCodex，请先核对发行版本。

</details>

## 重要更新

| 日期（北京时间） | 版本 | 变化 |
| --- | --- | --- |
| 2026-12-14 | [4.0.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v4.0.0) | 新增 MineCodex、13 套主题和 CodexPage 码分享功能 |
| 2026-11-28 | [3.9.1](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v3.9.1) | 修复部分 Codex 版本首页和聊天区遮住壁纸的问题 |
| 2026-11-21 | [3.9.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v3.9.0) | 从任务栏、开始菜单或链接打开 Codex 时自动接入壁纸 |

[完整更新记录](CHANGELOG.md) · [源码构建与测试](docs/windows-application.md) · [安全说明](SECURITY.md)

安装包暂未使用代码签名证书，可用 [SHA-256 校验文件](https://github.com/JiPaiFan1109/CodexPage/releases/latest/download/CodexPage-Setup.exe.sha256) 核对下载。

本项目基于 [Codex Dream Skin](https://github.com/Fei-Away/Codex-Dream-Skin) v1.5.18 开发。项目代码遵循 [MIT 许可证](LICENSE)，保留上游 Copyright (c) 2026 Codex Dream Skin Studio contributors 声明。第三方壁纸、校徽、角色、品牌及官方应用资源各有权利归属，详见[第三方声明](THIRD_PARTY_NOTICES.md)。

<details>
<summary>请作者喝杯蜜雪冰城</summary>

如果这个小工具让你的工作台更合心意，欢迎支持后续维护。

<a href="docs/images/wechat-donation.jpg"><img src="docs/images/wechat-donation.jpg" alt="作者的微信收款码" width="210"></a>

</details>
