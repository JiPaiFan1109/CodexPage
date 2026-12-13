<h1 align="center"><img src="docs/images/app-icon.png" width="48" height="48" align="center" alt=""> CodexPage</h1>
<p align="center"><strong>给 Codex 换一片海，再把它寄给朋友。</strong></p>
<p align="center">
  <a href="https://github.com/JiPaiFan1109/CodexPage/releases/latest/download/CodexPage-Setup.exe"><strong>下载正式版</strong></a>
  · <a href="docs/releases/v4.0.0.md">4.0 预览指南</a>
  · <a href="README.en.md">English</a>
</p>

[![观看《海上来信》短片。灯塔照亮夜海，一只纸船从你的 Codex 出发。](docs/images/sea-letter.jpg)](docs/media/codexpage-4.mp4?raw=1)

<p align="center"><a href="docs/media/codexpage-4.mp4?raw=1">看 90 秒短片</a> · <a href="docs/media/codexpage-4.zh-CN.vtt">中文字幕</a> · <a href="docs/media/codexpage-4.en.vtt">English CC</a></p>

**短片《海上来信》展示的是 4.0.0 候选版**，包含 MineCodex、主题下载和作品分享。上方下载链接指向[最新正式版](https://github.com/JiPaiFan1109/CodexPage/releases/latest)。3.9.1 支持图片、视频和 Wallpaper Engine 壁纸。

CodexPage 是社区开发的 Windows 工具，与 OpenAI 无隶属关系。请先安装 Microsoft Store 版 Codex。

## 收下片中的海

在 **MineCodex → 导入 CodexPage 码** 粘贴下面这枚码，点「导入作品」。打开《海上来信》，把时钟拖到月亮旁边，或把「见字如晤」换成一句只有朋友看得懂的话。

```text
CP-B9HJX2999QGZDG
```

![MineCodex 编辑器。左侧直接拖动时钟和清单，右侧选择背景、启动动画和模块。](docs/images/minecodex-editor.jpg)

**想把改好的版本寄回去？** 回到「我的作品」，选中作品，点「生成 CodexPage 码」→「上传并复制 CodexPage 码」。把新码发给朋友。对方可以接着修改，双方各自保留一份。

如果预览版提示填写「上传钥匙」，请向维护者获取。**下载主题和导入朋友的码都不需要钥匙。**

生成码会上传作品及引用的图片和视频，素材合计最多 100 MiB。任何拿到码的人都能导入，请先检查画面、文字和署名。**清单的样式可以分享，里面写的待办只保存在这台电脑上。**

## 13 套主题，从喜欢的那张开始

打开 MineCodex 就能浏览封面。**点封面中央的下载按钮**，主题和素材才会保存到本机。下载后双击作品即可离线编辑。也可以点「新建作品」，从自己的照片或视频开始。

![MineCodex 作品库。第一排依次是北理工、F1 赛道维修区、每日一签、嘉豪黑客。](docs/images/minecodex-library.jpg)

| 主题 | 值得试一试 |
| --- | --- |
| 北理工 | 看校徽外的金色星盘缓缓转动，再把今天的计划放进「研习单」。 |
| F1 赛道维修区 | 跟着赛车进站，划掉「进站清单」里的一项，试试赛车风格的发送按钮。 |
| 每日一签 | 开场读一张当天的签，随后只留一页清爽的银杏信纸。 |
| 嘉豪黑客 | 换上荧光绿的终端和像素夜景，看看「机房值日表」。 |
| 鬼灭之刃 · 九柱 | 九套独立主题。进「模块 → 小玩偶」，还能给喜欢的背景换个搭档。 |

## 让小玩偶跟着任务动起来

打开「进阶工具 → 状态联动」，分别点「试一下」。胡蝶忍会在思考时冒出省略号，遇到错误时露出问号，任务完成时笑着转一圈。

![同一只小玩偶在运行中、运行失败和运行成功时的三种反应，截自编辑器的状态预览。](docs/images/minecodex-states.jpg)

把右侧的**复杂度滑条**往上拉，就能打开更多工具。收到作品时，编辑器会自动展开到作品实际用到的最深一档。

| 档位 | 可以做什么 |
| --- | --- |
| 极简 | 选一套完整主题 |
| 基础 | 换背景、启动动画和主题色 |
| 标准 | 加入小玩偶、时钟、待办等模块，在左侧预览里拖动排版 |
| 进阶 | 调整界面质感、发送按钮和任务状态联动 |
| 专业 | 在工作区编辑图层、场景和时间轴 |

改好后点「应用到 Codex」。想换回原来的界面，打开窗口右上角的「…」，选择「恢复原始外观」。

## 安装与日常使用

需要 **Windows x64**，并在当前账户安装 **Microsoft Store 版 Codex**。MineCodex 编辑器还需要 Microsoft Edge WebView2 运行时。无需填写 API Key。

1. 在[发行页](https://github.com/JiPaiFan1109/CodexPage/releases/latest)下载 `CodexPage-Setup.exe` 并运行。默认安装到 `%LOCALAPPDATA%\CodexPage`，也可选其他有写入权限的目录。
2. 只想换壁纸时，点「导入壁纸」加入图片或视频，或通过「Wallpaper」选择本机 Wallpaper Engine 素材。三张默认视频也可按需下载。
3. 选中卡片，先预览，再点「应用壁纸」。如果出现重启 Codex 的提示，先保存手头的工作。

<details>
<summary>查看壁纸库、动态背景实录与支持的文件格式</summary>

![壁纸库与默认云端视频](docs/images/codexpage-library.jpg)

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
- **存储**　4.0 候选版本体约 100 MiB。默认视频、下载的主题、转码工具和缓存另占空间。壁纸库在安装目录的 `wallpaper-library` 下，换目录安装不会自动迁移旧库。
- **卸载**　从 Windows「已安装的应用」卸载。程序先尝试恢复原始外观，取消或恢复失败会停止卸载。默认保留壁纸库。
- **找不到 Codex**　确认当前用户已安装官方 Store 版，点左下角连接图标重试。找到安装后，可通过「应用壁纸」建立连接。
- **壁纸没有显示**　先重新应用。已打开的 Codex 窗口不会自动关闭，保存工作后可从正常入口重新打开。客户端升级后仍有问题，请查看[更新记录](CHANGELOG.md)或[提交问题](https://github.com/JiPaiFan1109/CodexPage/issues)，附上两个应用的版本号和已遮去隐私的截图。
- **下载失败**　首次下载主题、导入作品码或上传作品需要联网。如果本机版本没有 MineCodex，请先核对发行版本。

</details>

## 版本与开发

| 日期 | 版本 | 变化 |
| --- | --- | --- |
| 2026-12-13 | [4.0.0](docs/releases/v4.0.0.md) | 候选版 · MineCodex 编辑、主题下载、CodexPage 码分享与再创作 |
| 2026-11-28 | [3.9.1](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v3.9.1) | 修复部分 Codex 版本首页和聊天区遮住壁纸的问题 |
| 2026-11-21 | [3.9.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v3.9.0) | 从任务栏、开始菜单或链接打开 Codex 时自动接入壁纸 |

[完整更新记录](CHANGELOG.md) · [源码构建与测试](docs/windows-application.md) · [安全说明](SECURITY.md)

发行页的 Windows x64 ZIP 完整解压后可运行 `Install.cmd`。GitHub 自动生成的源码包不含运行环境。项目 EXE 目前未使用代码签名证书，请核对对应的 SHA-256 文件，并保留 Windows 安全保护。默认安装、启动和恢复流程不改写全局 `%USERPROFILE%\.codex\config.toml`。

本项目基于 [Codex Dream Skin](https://github.com/Fei-Away/Codex-Dream-Skin) v1.5.18 开发。项目代码遵循 [MIT 许可证](LICENSE)，保留上游 Copyright (c) 2026 Codex Dream Skin Studio contributors 声明。第三方壁纸、校徽、角色、品牌及官方应用资源各有权利归属，详见[第三方声明](THIRD_PARTY_NOTICES.md)。

<details>
<summary>请作者喝杯蜜雪冰城</summary>

如果这个小工具让你的工作台更合心意，欢迎支持后续维护。

<a href="docs/images/wechat-donation.jpg"><img src="docs/images/wechat-donation.jpg" alt="作者的微信收款码" width="210"></a>

</details>
