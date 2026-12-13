# 北理工 · 星轨与延河

校徽留在星盘中心。外圈星轨转动，东侧七孔桥的灯火在任务完成时亮起。校名与校训保留为两行可编辑文字。星图和桥景为原创装饰插画，不对应实测星空或实景测绘。

## 素材

- `bit-night.png` 沿用项目原有的延河夜景生成图。SHA-256 为 `b5ef746de24942d1d8456636468efa83aebb2a1173c442cb9a1bda3ba529fad6`。
- `bit-emblem.png` 与 `bit-mark-dark.png` 沿用项目已有的北京理工大学官方视觉识别素材，原图保留，显示时等比缩放。校徽及标志权利归北京理工大学，使用限制见项目的 `THIRD_PARTY_NOTICES.md`。作品的编辑权限不授予校方标志的再授权。
- `dial.webp`、`rotor.webp`、`stars.webp`、`river.webp` 均由本目录的 `draw.cjs` 绘制。星点明暗与轨道网格的表现参考了 [D3 Celestial](https://github.com/ofrohn/d3-celestial)（[BSD-3-Clause](https://github.com/ofrohn/d3-celestial/blob/master/LICENSE)），未复制其代码、星表或图像。
- `cover.png` 为独立取景的无字封面。标题和切换按钮由宿主绘制。作品中名为“主题封面”的隐藏图层使封面随资源一起保存。

## 构建

在项目开发目录下运行以下命令，仅需 Node.js 和本目录的现成素材。

```powershell
node prototypes/minecodex-host/build-theme-suites.mjs bit
```

调整插画后可按顺序重绘四层透明图、拍摄封面、重建作品。重绘使用 sharp 0.35.6，拍摄使用 Playwright 与本机 Edge 无头模式。常规构建和运行不依赖这些绘图工具。

```powershell
node prototypes/minecodex-host/theme-art/bit/draw.cjs
node prototypes/minecodex-host/theme-art/bit/cover.cjs
node prototypes/minecodex-host/build-theme-suites.mjs bit
```
