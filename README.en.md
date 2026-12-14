<p align="center">
  <img src="docs/images/app-icon.png" width="11%" align="middle" alt="">&nbsp;&nbsp;<picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/codexpage-wordmark-night.png"><img src="appearance/codexpage-wordmark.png" width="49%" align="middle" alt="CodexPage"></picture>
</p>
<p align="center">Set a photo or video as your Codex background. Create a theme and share it with a friend.</p>
<p align="center">
  <a href="https://github.com/JiPaiFan1109/CodexPage/releases/latest/download/CodexPage-Setup.exe"><strong>Download for Windows</strong></a>
  · <a href="docs/media/codexpage-4.mp4?raw=1">Watch the demo (1:40)</a>
  · <a href="README.md">简体中文</a>
  · <a href="CHANGELOG.md">Changelog</a>
</p>
<p align="center">
  <a href="https://github.com/JiPaiFan1109/CodexPage/releases/latest"><img src="https://img.shields.io/github/v/release/JiPaiFan1109/CodexPage?display_name=tag&sort=semver" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/Windows-x64-0078D4" alt="Windows x64">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-green" alt="MIT License"></a>
</p>

CodexPage is an independent community project, unaffiliated with OpenAI. Install Codex from the Microsoft Store first.

## How it works

<p align="center">
  <img src="docs/images/codexpage-library.jpg" width="1100" alt="CodexPage 4.0 with local wallpapers, Wallpaper Engine and MineCodex in the sidebar">
</p>

- **Change your wallpaper.** Choose 导入壁纸 to import a photo or video, preview it, then click 应用壁纸. Three sample videos are available on demand.
- **Use Wallpaper Engine.** Select Wallpaper to browse compatible images and videos already on your PC.
- **Design a theme.** In MineCodex, start from scratch or pick one of 13 themes. Click the download arrow on a cover, then double-click to edit.
- **Restore the original look.** Open the **…** menu and select 恢复原始外观.

## Using MineCodex

Drag the clock, to-do list, or companion in the preview. Change the background or opening animation on the right. Raise the **complexity slider** to customize the Send button or give your companion a different reaction when a task starts, succeeds, or fails.

[Theme library](docs/images/minecodex-library.jpg) · [Editor](docs/images/minecodex-editor.jpg) · [Companion reactions](docs/images/minecodex-states-en.jpg)

**Send a theme.** Select your work in 我的作品. Choose 生成 CodexPage 码, then 上传并复制 CodexPage 码. Send the copied code to a friend. The Windows installer includes upload access.

**Open a theme.** Select 导入 CodexPage 码 and paste the code. You get your own editable copy. Try this code for *A Letter from the Sea*, the theme in the demo.

```text
CP-B9HJX2999QGZDG
```

Sharing uploads the theme and its pictures and videos. Anyone with the code can download them. Check for private details first. **Your to-do items stay on your PC.**

[Illustrated guide](docs/minecodex/quick-start.en.md) · [English captions](docs/media/codexpage-4.en.vtt) · [中文字幕](docs/media/codexpage-4.zh-CN.vtt)

## Installation

1. [Download the Windows x64 installer](https://github.com/JiPaiFan1109/CodexPage/releases/latest/download/CodexPage-Setup.exe) and run it. To upgrade, close CodexPage and install in the same folder.
2. Select a wallpaper or theme. Choose 应用壁纸 (Apply wallpaper) or 应用到 Codex (Apply to Codex).
3. Save your work if prompted to restart Codex. The editor requires Microsoft Edge WebView2 Runtime.

<details>
<summary>File formats and Wallpaper Engine support</summary>

Right-click a card to manage it. Press and hold to reorder. Video is muted in previews and in Codex. [Watch the Earth wallpaper demo](docs/media/earth-demo.mp4?raw=1) · [Get the Earth background](docs/earth-background.md)

| Local media | Import requirements |
| --- | --- |
| Images | PNG, JPG/JPEG, WebP, BMP, TIFF, and AVIF. Maximum 10 MiB, 16,384 pixels per side, and 50 megapixels in total. BMP, TIFF, and AVIF are converted to PNG. Multi-page images are unsupported. |
| Video and animation | Common video formats, GIF, and APNG up to 2 GiB per source. H.264 MP4 up to 1920 × 1080, 60 fps, and 128 MiB imports directly with AAC or no audio. |
| Conversion | CodexPage downloads and verifies FFmpeg on first use, then reuses it. Windows Media Foundation encodes silent MP4 up to 1080p at 30 fps. Trim oversized clips before importing. |

Compatible Wallpaper Engine images and videos are linked in place. Converted files use additional cache space. Keep the originals and refresh the list after reconnecting a drive. Scene and Web projects support previews only.

</details>

<details>
<summary>Updates, removal, storage, and connection problems</summary>

- **Upgrade** — Quit CodexPage, install into the same folder to retain your library and settings, then reapply your wallpaper. CodexPage checks for updates on the first launch each day. Use 检查更新 to revisit a skipped version.
- **Storage** — CodexPage 4.0 uses about 100 MiB before media, downloaded themes, conversion tools, and caches. The wallpaper library lives in `wallpaper-library` under your install folder. Changing the install path does not move the old library.
- **Uninstall** — Use Windows Installed apps. Uninstall first restores the original look. Canceling or failing that step stops removal. Your library is kept by default.
- **Codex missing** — Confirm the Store app is installed for your account. Retry with the connection icon in the lower-left corner. Applying a wallpaper can start the connection.
- **No wallpaper** — Reapply, or save your work and reopen Codex from its usual shortcut. If a client update broke compatibility, check the [changelog](CHANGELOG.md) or [file an issue](https://github.com/JiPaiFan1109/CodexPage/issues) with both version numbers and a redacted screenshot.
- **Downloads** — The first download of a theme, importing a code, and uploading a work need internet access. If MineCodex is missing, check the installed version.

</details>

## Recent updates

| Date | Version | Changes |
| --- | --- | --- |
| 2026-12-14 | [4.0.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v4.0.0) | Design themes in MineCodex, download 13 presets, and share editable copies by code |
| 2026-11-28 | [3.9.1](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v3.9.1) | Fix for hidden wallpapers on the Codex home and chat screens |
| 2026-11-21 | [3.9.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v3.9.0) | Reconnect wallpapers when launched from the taskbar, Start, or a link |

[Changelog](CHANGELOG.md) · [Build and test](docs/windows-application.md) · [Security](SECURITY.md)

The Windows installer is unsigned. Compare it with the [SHA-256 checksum](https://github.com/JiPaiFan1109/CodexPage/releases/latest/download/CodexPage-Setup.exe.sha256).

Built on [Codex Dream Skin](https://github.com/Fei-Away/Codex-Dream-Skin) v1.5.18. Project code is [MIT licensed](LICENSE) and retains Copyright (c) 2026 Codex Dream Skin Studio contributors. Third-party artwork, university emblems, characters, brands, and official app resources retain their own rights. See [third-party notices](THIRD_PARTY_NOTICES.md).

<details>
<summary>Buy the developer a drink at Mixue</summary>

If CodexPage makes your workspace a little nicer, you can support its maintenance here.

<a href="docs/images/wechat-donation.jpg"><img src="docs/images/wechat-donation.jpg" alt="Developer’s WeChat Pay QR code" width="210"></a>

</details>
