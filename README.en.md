<p align="center">
  <img src="docs/images/app-icon.png" width="116" alt="">
</p>
<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/codexpage-wordmark-night.png">
    <img src="appearance/codexpage-wordmark.png" width="272" alt="CodexPage">
  </picture>
</h1>
<p align="center">Create and share themes for Codex.</p>
<p align="center">
  <a href="https://github.com/JiPaiFan1109/CodexPage/releases/latest/download/CodexPage-Setup.exe"><strong>Download</strong></a>
  · <a href="docs/media/codexpage-4.mp4?raw=1">Demo (1:40)</a>
  · <a href="README.md">简体中文</a>
</p>
<p align="center">
  <a href="https://github.com/JiPaiFan1109/CodexPage/releases/latest"><img src="https://img.shields.io/github/v/release/JiPaiFan1109/CodexPage?display_name=tag&sort=semver" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/Windows-x64-0078D4" alt="Windows x64">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-green" alt="MIT License"></a>
</p>

Install **Codex from the Microsoft Store** first. CodexPage is a community project unaffiliated with OpenAI.

![Editing A Letter from the Sea in MineCodex, with a live preview on the left and theme settings on the right](docs/images/minecodex-editor.jpg)

## Change your wallpaper

- **Photo or video** — In [Local wallpapers](docs/images/codexpage-library.jpg), click 导入壁纸 (Import) and select a file.
- **Wallpaper Engine** — Open **Wallpaper** in the sidebar and choose a wallpaper you already have on your PC.

Choose 预览壁纸 (Preview), then 应用壁纸 (Apply).

## Design a theme in MineCodex

- **Use a preset** — Pick one of [13 themes](docs/images/minecodex-library.jpg), click the download arrow on its cover, then choose 应用到 Codex (Apply to Codex).
- **Make your own** — Click 新建作品 (New project) or double-click a downloaded theme. Set the background and opening animation on the right. Drag the clock, to-do list and companion into place on the left.
- **Add reactions** — Move the complexity slider up to customize the Send button and choose how your companion reacts to each task state.

![How the companion reacts when a task runs, fails or succeeds](docs/images/minecodex-states-en.jpg)

## Share with a CodexPage code

**Try the demo theme.** In MineCodex, choose 导入 CodexPage 码 (Import code). Paste this code and click 导入作品 (Import).

```text
CP-B9HJX2999QGZDG
```

**Send a theme.** Select it in 我的作品 (My projects). Click 生成 CodexPage 码 (Generate code), then 上传并复制 CodexPage 码 (Upload and copy code). Send the code to a friend.

Anyone with the code can download the theme and its media. Their edits won't change your original. **Your to-do items stay on your PC.**

## Help

[Guide](docs/minecodex/quick-start.en.md) · [Changelog](CHANGELOG.md) · [Issues](https://github.com/JiPaiFan1109/CodexPage/issues) · [Checksum](https://github.com/JiPaiFan1109/CodexPage/releases/latest/download/CodexPage-Setup.exe.sha256)

<details>
<summary>How do I restore the original look or fix a missing wallpaper?</summary>

- **Restore** — Open **…** in the top right and choose 恢复原始外观 (Restore original appearance).
- **Codex missing** — Check that the Microsoft Store version is installed for your Windows account. Click the connection icon at the bottom left to retry.
- **Wallpaper missing** — Apply it again. If asked to restart Codex, save your work first, then reopen Codex.

If the issue persists, include both app versions and a screenshot with private details removed in your issue report.

</details>

<details>
<summary>What do I need to edit or share themes?</summary>

- The editor requires the Microsoft Edge WebView2 Runtime. You can edit downloaded themes offline.
- Downloading themes, importing codes and sharing require internet access. The Windows installer includes upload access.
- Generating a code uploads the project and its media. Check for private details before sharing.

[English captions](docs/media/codexpage-4.en.vtt) · [中文字幕](docs/media/codexpage-4.zh-CN.vtt)

</details>

<details>
<summary>Which files and Wallpaper Engine wallpapers work?</summary>

- **Images** — PNG, JPEG, WebP, BMP, TIFF and AVIF up to 10 MiB, 16,384 pixels per side and 50 megapixels total. BMP, TIFF and AVIF convert to PNG. Multi-page images are unsupported.
- **Videos and animations** — Common video formats, GIF and APNG up to 2 GiB per file. H.264 MP4 up to 1080p, 60 fps and 128 MiB imports directly with AAC audio or no audio track.
- **Conversion and playback** — CodexPage downloads and verifies FFmpeg on first use. Windows Media Foundation produces silent MP4 up to 1080p and 30 fps. Trim long clips before import. Previews and wallpapers play muted.
- **Wallpaper Engine** — Keep the original files. Compatible images and videos play from their original locations. Converted files use extra cache space. Scene and Web wallpapers support still or animated previews only.

[Watch the Earth wallpaper](docs/media/earth-demo.mp4?raw=1) · [Get the wallpaper](docs/earth-background.md)

</details>

<details>
<summary>Can I keep my library when I update or uninstall?</summary>

- **Update** — CodexPage checks for updates on the first launch each day. To check manually, open **…** and choose 检查更新. For a manual upgrade, exit CodexPage, install in the same folder to keep your settings and library, then reapply your wallpaper.
- **Storage** — The app uses about 100 MiB before downloaded themes, videos, conversion tools and caches. Your library is in `wallpaper-library` inside the installation folder. Changing folders does not move your library.
- **Uninstall** — Use Installed apps in Windows. Uninstall first restores the original appearance and stops if that step fails or you cancel it. Your library is kept by default.

The Windows installer is unsigned. Use the Checksum link above to verify the SHA-256 hash.

</details>

<details>
<summary>Recent releases, source and licensing</summary>

| Date | Version | Highlights |
| --- | --- | --- |
| 2026-12-14 | [4.0.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v4.0.0) | MineCodex, 13 themes and code sharing |
| 2026-11-28 | [3.9.1](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v3.9.1) | Fixed hidden wallpapers on the home and chat screens |
| 2026-11-21 | [3.9.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v3.9.0) | Reconnect wallpapers when launching Codex from the taskbar, Start menu or a link |

[Build from source](docs/windows-application.md) · [Security](SECURITY.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

Based on [Codex Dream Skin](https://github.com/Fei-Away/Codex-Dream-Skin) v1.5.18. The code is [MIT licensed](LICENSE) and retains the upstream notice, Copyright (c) 2026 Codex Dream Skin Studio contributors. Third-party media remain subject to their respective licenses.

</details>

---

<p align="center"><strong>Buy the developer a drink at Mixue</strong></p>
<p align="center">
  <a href="docs/images/wechat-donation.jpg"><img src="docs/images/wechat-donation.jpg" width="210" alt="Developer’s WeChat Pay QR code"></a>
</p>
