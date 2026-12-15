# MineCodex guide

[Home](../../README.en.md) · [简体中文](quick-start.md)

[Get CodexPage for Windows](https://github.com/JiPaiFan1109/CodexPage/releases/latest/download/CodexPage-Setup.exe). In version 4.0, open MineCodex in the sidebar. You can share directly from the installed app. No upload key is needed.

## Open the film’s theme

Select **MineCodex → 导入 CodexPage 码** (Import code). Paste the code below, then select **导入作品** (Import work).

```text
CP-B9HJX2999QGZDG
```

Double-click *A Letter from the Sea*. Drag the clock, change the greeting under 模块 → 问候, and select 预览 (Preview). To use the design in your own Codex, choose 应用到 Codex. Save your work before accepting any restart prompt.

![Drag the clock and use the controls on the right](../images/minecodex-editor.jpg)

## Choose a starting point

The first four covers are Beijing Institute of Technology, F1 Pit Lane, Daily Fortune, and Jiahao Hacker. Nine individual Hashira themes follow. The installer carries only the catalog and covers. Click the arrow to download and verify a theme before editing. Deleting the local copy makes the original available for download again. Downloading again cannot recover edits to the deleted copy.

![Download a theme from the MineCodex library](../images/minecodex-library.jpg)

Choose 新建作品 (New work) to start from scratch. Raise the slider on the right to reveal more controls.

| To do this | Use this control |
| --- | --- |
| Pick a photo or video | 背景 · Background |
| Change the first scene | 启动动画 · Opening animation |
| Place a list or clock | 模块 · Modules. Add one, then drag it in the preview |
| Choose a companion | Open 模块 → 小玩偶 and select a character from the list |
| Try task reactions | 进阶工具 → 状态联动. Click 试一下 on each row |
| Design an animation | 进阶 unlocks the Send button. 专业 opens the workspace with layers, scenes, and timeline |

![Companion while running, after an error and on success](../images/minecodex-states-en.jpg)

The slider has five levels. Opening a work restores the highest level its features use. Lowering the slider hides advanced controls and keeps the edits.

## Create a companion from one character image

1. In 模块 (Modules), open or add 小玩偶 (Companion). The list includes the app’s companions, characters from downloaded themes and your own imports.
2. Click 复制提示词 (Copy prompt). Send it with a character image you have permission to use to an AI that supports image editing and code execution. Review the resulting animation before importing.
3. Click 导入精灵图 (Import sprite sheet) and choose the generated PNG. If it passes, the new companion joins the local list and replaces the selected one. If a check fails, the original stays in place. Send the row, column and error details to your AI for corrections.

Use a transparent 1536 × 1872 PNG with 8 columns and 9 rows. Each row contains 6 poses followed by 2 fully transparent cells. The checks cover layout. Review the character’s likeness, expressions and motion in the preview.

With 互动玩偶 (Interactive) on, drag in the preview, double-click to follow the pointer or right-click to play fetch. Unlock the position before dragging. Undo restores the previous companion and keeps the import in your local list.

## Try the opening from the film

1. Open *A Letter from the Sea*, raise the slider to 专业, and open 进阶工具 → 工作区. Enable 图层与属性 (layers), 场景切换 (scenes), and 时间轴 (timeline).
2. Click 启动动画 in the top bar and select 来信 in the layer list. Drag the second diamond on the title track and press 播放 to see how fast the title appears.
3. The demo moves the end of the fade from 1.85 to 0.80 seconds. The imported version is already close to the final result. Drag the diamond to the right first to try it yourself.

For the sunrise reply shown at the end, import `CP-KR29ACVZ3D7QMQ`.

## Send a copy

1. Go back to 我的作品 (My works), select your local copy, and click 生成 CodexPage 码.
2. Check the design, media, and optional author credit. Choose 上传并复制 CodexPage 码 (Upload and copy).
3. Send the code to a friend. They can import and edit their own copy. Generate a new code to share further changes.

A code uploads the design and the referenced media, up to 100 MiB of images and video in total. Anyone with the code can import the work. Check for private content first. To-do items stay on this device. Only the list design is shared.

## Adjust animation quality

Open **••• → 管理与更新 → 动画与画质** in the manager. Your choice stays on this device and is excluded from shared works. New installations start in Auto. Upgrades keep the previous quality setting.

- **自动 (Auto)** starts at Fine, tries a lower frame rate after sustained frame drops and tests a higher rate when playback stabilizes. Select 重新检测 to start again.
- **精美 (Fine)** keeps the original animation rates.
- **均衡 (Balanced)** slows down background particle updates while keeping companions at their original frame rate.
- **节能 (Energy Saver)** reduces updates for particles and idle companions. Companions return to their original frame rate during interaction.

Manual presets stay in effect until you change them. Select 恢复原设置 to restore the choice you had when you opened the panel. All modes preserve video resolution.

## Troubleshooting

- **No MineCodex tab** — Check the installed version. Versions up to 3.9.1 predate the editor.
- **Cover with an arrow** — Click the arrow to download. Downloads and sharing need internet access. Saved copies work offline.
- **Editor won’t open** — Check Microsoft Edge WebView2 Runtime. Applying a theme requires Windows x64 and the Microsoft Store release of Codex for your Windows account.
- **Restore the default appearance** — Open the **…** menu in the top-right corner of CodexPage, then choose 恢复原始外观.
