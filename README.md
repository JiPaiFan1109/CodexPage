<p align="center">
  <img src="docs/images/app-icon.png" width="116" alt="">
</p>
<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/codexpage-wordmark-night.png">
    <img src="appearance/codexpage-wordmark.png" width="272" alt="CodexPage">
  </picture>
</h1>
<p align="center">为你的 Codex 换上喜欢的图片或动态背景，也可以自己制作主题，分享给朋友。</p>
<p align="center">
  <a href="https://github.com/JiPaiFan1109/CodexPage/releases/latest/download/CodexPage-Setup.exe"><strong>下载 Windows 版</strong></a>
  · <a href="README.en.md">English</a>
  · <a href="CHANGELOG.md">更新记录</a>
</p>
<p align="center">
  <a href="https://github.com/JiPaiFan1109/CodexPage/releases/latest"><img src="https://img.shields.io/github/v/release/JiPaiFan1109/CodexPage?display_name=tag&sort=semver" alt="最新版本"></a>
  <img src="https://img.shields.io/badge/Windows-x64-0078D4" alt="Windows x64">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-green" alt="MIT 许可证"></a>
</p>

本项目由社区独立开发，**与 OpenAI 无隶属关系**。使用前请先安装 Microsoft Store 版 Codex。

## 界面与功能

<p align="center">
  <img src="docs/images/codexpage-library.jpg" width="1100" alt="CodexPage 4.0 主界面，左侧可切换本地壁纸、Wallpaper 和 MineCodex，右侧是壁纸库">
</p>

- **自动识别 Codex**　自动检测本机安装的 Codex。应用壁纸后，仍可从任务栏或开始菜单启动。
- **图片与动态壁纸**　支持照片、视频和动图，三款默认视频壁纸可按需下载。
- **Wallpaper Engine**　在「Wallpaper」中选用本机壁纸，兼容的图片和视频无需复制。
- **壁纸管理**　按类型筛选，长按拖动排序，右键可预览、应用、重命名或删除。
- **MineCodex 主题**　提供 [13 套主题](docs/images/minecodex-library.jpg)，支持自定义背景、启动动画、模块和发送按钮。
- **CodexPage 码**　把主题和素材一起发给朋友，对方导入后可直接使用或继续编辑。
- **恢复原样**　点右上角「…」，选择「恢复原始外观」。

<details>
<summary>查看 Codex 动态背景效果</summary>

![Codex 窗口中的地球动态背景](https://raw.githubusercontent.com/JiPaiFan1109/CodexPage/v4.0.0/docs/media/earth-demo.webp)

[观看完整实录](docs/media/earth-demo.mp4?raw=1) · [获取地球壁纸](docs/earth-background.md)

</details>

## 安装与使用

需要 **Windows x64** 和 **Microsoft Store 版 Codex**。应用约占 100 MiB，壁纸和缓存另计。

1. [下载 Windows 安装包](https://github.com/JiPaiFan1109/CodexPage/releases/latest/download/CodexPage-Setup.exe)，双击运行。
2. 打开 CodexPage，点「导入壁纸」选择图片或视频，或直接选用库中的壁纸。
3. 点「预览壁纸」确认效果，再点「应用壁纸」。如需重启 Codex，请先保存工作。

**升级**　退出 CodexPage 后安装到原目录，壁纸库和设置会保留。升级后重新应用壁纸。

### 在 MineCodex 创作主题

1. 打开左侧「MineCodex」，点「新建作品」。也可以点封面箭头下载主题，再双击打开。
2. 在右侧选择背景、启动动画和模块。在左侧预览区拖动时钟、待办和小玩偶，调整位置。
3. 上拉复杂度滑条，还能更换发送按钮，让小玩偶在任务运行、成功或失败时做出不同反应。
4. 作品会自动保存。点「预览」查看效果，想自己使用时再点「应用到 Codex」。

### 用 CodexPage 码分享和再创作

- **分享**　在「我的作品」选好主题，点「生成 CodexPage 码」→「上传并复制 CodexPage 码」，发给朋友。
- **导入**　在 MineCodex 点「导入 CodexPage 码」，粘贴收到的码，点「导入作品」。
- **再创作**　双击导入的作品即可编辑副本，不会影响原作。改好后生成新码，就能发回给朋友。

生成码时会上传主题和素材，**拿到码的人都能下载**。分享前请检查是否含有私人信息。待办内容只保存在本机。

[4.0 演示（1:40）](docs/media/codexpage-4.mp4?raw=1) · [中文字幕](docs/media/codexpage-4.zh-CN.vtt) · [English CC](docs/media/codexpage-4.en.vtt)

## 重要更新

| 日期 | 版本 | 更新内容 |
| --- | --- | --- |
| 2026-12-15 | [4.0.4](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v4.0.4) | 新增自动和三档手动画质，减少静止图层的重复绘制 |
| 2026-12-15 | [4.0.3](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v4.0.3) | 统一显示本机小玩偶，支持精灵图检查与导入，新增拖动、跟随和抛球互动 |
| 2026-12-14 | [4.0.2](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v4.0.2) | 修复切换首页和对话时偶尔闪出旧壁纸的问题 |
| 2026-12-14 | [4.0.1](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v4.0.1) | 壁纸延伸至左栏，修复玩偶互动，改进待办清单 |
| 2026-12-14 | [4.0.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v4.0.0) | 新增 MineCodex 与 13 套主题，支持 CodexPage 码分享 |
| 2026-11-28 | [3.9.1](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v3.9.1) | 修复首页和聊天区遮挡壁纸的问题 |
| 2026-11-21 | [3.9.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v3.9.0) | 启动 Codex 时自动接入壁纸，视频按需下载 |
| 2026-11-12 | [3.8.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v3.8.0) | 改进操作提示和失败重试 |
| 2026-11-09 | [3.7.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v3.7.0) | 新增动态缩略图和三款视频壁纸 |

[4.0.4 发布说明](docs/releases/v4.0.4.md) · [完整更新记录](CHANGELOG.md)

## 素材与常见问题

### 支持的素材

| 类型 | 格式与限制 |
| --- | --- |
| 图片 | PNG、JPG/JPEG、WebP、BMP、TIFF、AVIF，单张最大 10 MiB |
| 视频与动图 | 常见视频、GIF、APNG，单个源文件最大 2 GiB。预览和应用时均静音 |
| Wallpaper Engine | 支持本地图片和视频。Scene、Web 壁纸仅显示预览图或预览动画 |

<details>
<summary>导入细节与限制</summary>

- 图片最长边不超过 16,384 像素，总计不超过 5,000 万像素。BMP、TIFF 和 AVIF 转为 PNG，不支持多页图片。
- H.264 MP4 在 1920 × 1080、60 fps、128 MiB 以内，且音轨为 AAC 或无音轨时可直接导入。
- 首次转换时联网下载并校验 FFmpeg。需要转换的视频由 Windows Media Foundation 输出为最高 1080p、30 fps 的静音 MP4。文件过大时请先剪短，应用不会自动裁切。
- 请保留 Wallpaper Engine 的源文件。磁盘重新接入后可刷新列表，需要转换的素材会额外占用缓存空间。

</details>

### 卸载与常见问题

- **如何卸载？**　在 Windows「已安装的应用」中卸载。程序会先恢复原始外观，取消或恢复失败会中止卸载。默认保留壁纸库。
- **找不到 Codex？**　确认当前 Windows 账户已安装 Microsoft Store 版 Codex，点左下角的连接图标重试。
- **壁纸没有显示？**　重新应用壁纸，保存工作后再打开 Codex。若仍未生效，请[提交问题](https://github.com/JiPaiFan1109/CodexPage/issues)，附上两个应用的版本号和遮去隐私的截图。
- **主题无法下载或分享？**　下载、导入和分享需要联网。安装版无需填写上传钥匙，分享的素材合计不超过 100 MiB。已下载的主题可离线编辑。
- **编辑器打不开？**　检查 Microsoft Edge WebView2 运行时是否已安装。

## 技术说明与源码构建

<details>
<summary>运行环境、数据位置与 ZIP 安装方式</summary>

- 默认安装到 `%LOCALAPPDATA%\CodexPage`，无需管理员权限。壁纸库位于安装目录下的 `wallpaper-library`，换目录安装不会自动迁移。
- 每天首次打开时自动检查更新，也可在右上角「…」里选择「检查更新」。确认更新后，程序会下载、校验并安装。
- [发行页](https://github.com/JiPaiFan1109/CodexPage/releases)提供含运行环境的 Windows x64 ZIP 包。完整解压后运行 `Install.cmd`。GitHub 自动生成的源码 ZIP 不含运行环境。
- 安装包暂未使用 Windows 发布者证书签名，可通过 [SHA-256 校验文件](https://github.com/JiPaiFan1109/CodexPage/releases/latest/download/CodexPage-Setup.exe.sha256) 核对下载。

</details>

[源码构建与测试](docs/windows-application.md) · [安全说明](SECURITY.md)

## 开源来源与许可证

本项目基于 [Codex Dream Skin](https://github.com/Fei-Away/Codex-Dream-Skin) v1.5.18 开发。项目代码按 [MIT 许可证](LICENSE) 提供，保留上游 `Copyright (c) 2026 Codex Dream Skin Studio contributors` 声明。

第三方壁纸、角色、校徽、品牌及官方应用资源各有权利归属，详见[第三方声明](THIRD_PARTY_NOTICES.md)。

## 请作者喝杯蜜雪冰城

如果这个小工具对你有帮助，欢迎支持后续维护。

<p align="left">
  <a href="docs/images/wechat-donation.jpg"><img src="docs/images/wechat-donation.jpg" alt="作者的微信收款码" width="237"></a>
</p>
