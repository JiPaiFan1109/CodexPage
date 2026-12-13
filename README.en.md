<h1 align="center"><img src="docs/images/app-icon.png" width="48" height="48" align="center" alt=""> CodexPage</h1>
<p align="center"><strong>Give Codex an ocean view. Send it to a friend.</strong></p>
<p align="center">
  <a href="https://github.com/JiPaiFan1109/CodexPage/releases/latest/download/CodexPage-Setup.exe"><strong>Windows setup</strong></a>
  · <a href="docs/releases/v4.0.0.en.md">4.0 guide</a>
  · <a href="README.md">简体中文</a>
</p>

[![Watch A Letter from the Sea. A paper boat sets out from a lighthouse inside Codex.](docs/images/sea-letter-en.jpg)](docs/media/codexpage-4.mp4?raw=1)

<p align="center"><a href="docs/media/codexpage-4.mp4?raw=1">Watch film</a> · <a href="docs/media/codexpage-4.en.vtt">English CC</a> · <a href="docs/media/codexpage-4.zh-CN.vtt">中文字幕</a></p>

**The film shows the 4.0.0 release candidate.** MineCodex, downloadable themes, and sharing codes arrive in 4.0. The installer above points to the [latest stable release](https://github.com/JiPaiFan1109/CodexPage/releases/latest). Version 3.9.1 supports photos, videos, and Wallpaper Engine imports.

CodexPage is a community project for Windows. It is independent of OpenAI. Install the Microsoft Store version of Codex first. The current interface is in Chinese.

## Open the scene from the film

Go to **MineCodex → 导入 CodexPage 码** (Import code), paste this code, and select **导入作品**. Open *A Letter from the Sea*. Drag the clock next to the moon, or replace the greeting with an inside joke.

```text
CP-B9HJX2999QGZDG
```

![The MineCodex editor shows the scene on the left and controls for its background, opening and modules on the right.](docs/images/minecodex-editor.jpg)

**Send it back.** Select your creation in 我的作品 (My works). Choose 生成 CodexPage 码 (Generate code), then 上传并复制 CodexPage 码 (Upload and copy). Share the new code with a friend. Each person gets an editable copy. Changes stay with that copy.

If the preview asks for 上传钥匙 (upload key), request one from the maintainer. **Downloads and imports work without a key.**

Creating a code uploads the design and its images and videos. The combined media limit is 100 MiB. Anyone with the code can import the work, so check the text, media, and author credit before sharing. **The design of a to-do list travels with the theme. Its contents stay on your computer.**

## Pick one of 13 themes

Open MineCodex to browse the covers. **Click the download arrow on a cover** to save the theme and its media locally. Double-click the downloaded work to edit offline. Choose 新建作品 (New work) to start from your own photo or video.

![The first four themes are Beijing Institute of Technology, F1 Pit Lane, Daily Fortune, and Jiahao Hacker.](docs/images/minecodex-library.jpg)

| Theme | Try this |
| --- | --- |
| Beijing Institute of Technology | Watch the star dial turn around the university seal. Add a task to the study list. |
| F1 Pit Lane | Follow the car into the pit lane, check an item off the pit list, and try the racing Send button. |
| Daily Fortune | Read a new fortune at startup, then settle into a quiet, paper-like workspace. |
| Jiahao Hacker | Try the glowing terminal, pixel skyline, and computer lab duty list. |
| Demon Slayer · Hashira | Nine separate themes. Choose a different companion for any of these scenes under 模块 → 小玩偶. |

## See what the task is doing

Under 进阶工具 → 状态联动 (Advanced tools → State reactions), click 试一下 (Try it) on each row. Shinobu shows thinking dots while Codex works, a question mark on failure, and a smiling spin on success.

![The companion reacting to an active task, an error and a completed task in the editor.](docs/images/minecodex-states-en.jpg)

Move the **complexity slider** up to reveal more controls. An imported work opens at the highest level its design uses.

| Level | Tools |
| --- | --- |
| 极简 · Minimal | Choose an entire theme |
| 基础 · Basic | Change the background, opening animation, and accent color |
| 标准 · Standard | Add a clock, to-do list, or companion. Drag it into place in the preview |
| 进阶 · Advanced | Style the interface, Send button, and task reactions |
| 专业 · Pro | Edit layers, scenes, and the timeline |

Choose 应用到 Codex (Apply to Codex) when ready. To return to the original look, open the **…** menu and select 恢复原始外观.

## Install and use wallpapers

Use **Windows x64** with the official **Microsoft Store release of Codex** installed for your Windows account. The MineCodex editor also requires Microsoft Edge WebView2 Runtime. You do not need an API key.

1. Download `CodexPage-Setup.exe` from [Releases](https://github.com/JiPaiFan1109/CodexPage/releases/latest). The installer defaults to `%LOCALAPPDATA%\CodexPage`. You can choose another writable folder.
2. To change just the wallpaper, select 导入壁纸 (Import wallpaper) and pick a local file. The Wallpaper tab finds local Wallpaper Engine content. Three sample videos are available on demand.
3. Select a card, preview it, and click 应用壁纸 (Apply wallpaper). If prompted to restart Codex, save your work first.

<details>
<summary>Wallpaper library, live demo, and file formats</summary>

![Wallpaper library with three downloadable videos](docs/images/codexpage-library.jpg)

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
- **Storage** — The 4.0 candidate uses about 100 MiB before media, downloaded themes, conversion tools, and caches. The wallpaper library lives in `wallpaper-library` under your install folder. Changing the install path does not move the old library.
- **Uninstall** — Use Windows Installed apps. Uninstall first restores the original look. Canceling or failing that step stops removal. Your library is kept by default.
- **Codex missing** — Confirm the Store app is installed for your account. Retry with the connection icon in the lower-left corner. Applying a wallpaper can start the connection.
- **No wallpaper** — Reapply, or save your work and reopen Codex from its usual shortcut. If a client update broke compatibility, check the [changelog](CHANGELOG.md) or [file an issue](https://github.com/JiPaiFan1109/CodexPage/issues) with both version numbers and a redacted screenshot.
- **Downloads** — The first download of a theme, importing a code, and uploading a work need internet access. If MineCodex is missing, check the installed version.

</details>

## Versions and development

| Date | Version | Changes |
| --- | --- | --- |
| 2026-12-13 | [4.0.0](docs/releases/v4.0.0.en.md) | Release candidate with MineCodex, theme downloads, and editable copies shared by code |
| 2026-11-28 | [3.9.1](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v3.9.1) | Fix for hidden wallpapers on the Codex home and chat screens |
| 2026-11-21 | [3.9.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v3.9.0) | Reconnect wallpapers when launched from the taskbar, Start, or a link |

[Changelog](CHANGELOG.md) · [Build and test](docs/windows-application.md) · [Security](SECURITY.md)

For ZIP installs, extract the Windows x64 release archive and run `Install.cmd`. GitHub source archives omit the runtime. The project executables are currently unsigned. Check the corresponding SHA-256 file and leave Windows protections enabled. Default install, startup, and restore leave `%USERPROFILE%\.codex\config.toml` unchanged.

Built on [Codex Dream Skin](https://github.com/Fei-Away/Codex-Dream-Skin) v1.5.18. Project code is [MIT licensed](LICENSE) and retains Copyright (c) 2026 Codex Dream Skin Studio contributors. Third-party artwork, university emblems, characters, brands, and official app resources retain their own rights. See [third-party notices](THIRD_PARTY_NOTICES.md).

<details>
<summary>Buy the developer a drink at Mixue</summary>

If CodexPage makes your workspace a little nicer, you can support its maintenance here.

<a href="docs/images/wechat-donation.jpg"><img src="docs/images/wechat-donation.jpg" alt="Developer’s WeChat Pay QR code" width="210"></a>

</details>
