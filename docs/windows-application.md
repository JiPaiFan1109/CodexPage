# Windows 安装应用

适用于当前源码；产品版本见根目录 `VERSION`。目标为 Windows x64，用户已安装官方 Microsoft Store OpenAI.Codex 包。

## 应用与本机 Codex

`CodexSkinManager.exe` 是带专用图标的 Windows 图形入口，通过隐藏的 Windows PowerShell 5.1 STA 进程加载现有 WPF CodexPage。入口持有命名互斥量，避免同时打开多个管理窗口，并让安装器检测 CodexPage 是否仍在运行。

CodexPage 通过现有 `Get-DreamSkinCodexInstall` 检测当前用户注册的官方包，显示版本与可供查看的安装路径。找不到包或验证失败时保留壁纸库管理功能，禁用应用和打开 Codex；点击左下连接图标会再次查询。检测到安装表示找到了受支持客户端，不表示已经完成当前会话的皮肤注入。点击应用后仍由原有引擎完成启动、调试连接、注入和结果验证；涉及关闭会话时沿用原有确认提示。

当前仅支持官方 Store 安装检测，不支持 macOS、Linux 或 Windows ARM64。Codex 本体不随安装包分发，不需要用户提供 API Key。

## 安装、升级和卸载

安装器支持选择安装目录，重装默认沿用原目录；自动更新通过 /DIR 保持实际安装位置。

开始菜单只保留一个 **CodexPage** 入口。3.2.0 会备份可确认的普通 Codex 快捷方式并接入壁纸启动流程；带自定义参数的入口保留，卸载时恢复未被用户再次修改的入口。官方应用列表、更新器和任务栏入口不保证全部接管；缺少连接参数的现有会话仍需用户确认才能重启。

卸载程序在删除文件前调用 `scripts/uninstall-app.ps1`，检查换肤状态并执行原有恢复流程。取消或失败阻止卸载。静默卸载遇到换肤状态会拒绝执行，用户需先在 CodexPage 恢复外观。卸载仅移除安装程序登记的文件，壁纸库和其他用户状态保留。编译器仅是开发工具，不包含在发行包中。

## 源码构建

构建需要 Inno Setup。已验证使用的 7.1.0 x64 安装器 SHA-256：

`0362a383ed217d4c4239b5933866dd96d3eb2102737da92f80f6057a4b40df2f`

在 Windows PowerShell 5.1 中执行：

```powershell
.\scripts\build-app.ps1 -IsccPath 'C:\path\to\ISCC.exe' -OutputDirectory .\dist
.\scripts\test.ps1 -NodeRuntimePath .\dist\app-package\engine\runtime\node\node.exe
.\installer\verify-setup.ps1 -IsccPath 'C:\path\to\ISCC.exe'
```

输出目录应为空，构建不会覆盖已有安装程序。默认下载并校验固定 Node.js 运行环境，也可使用 `-NodeRuntimePath` 指定已经校验过的官方可执行文件。输出 EXE、ZIP、各自的 SHA-256 文件及用于检查的 `app-package`。发行附件包括安装 EXE、ZIP、兼容别名、校验文件，以及 `update.json` 和 `update.sig`；不上传用户状态或构建工具。

发行程序没有项目代码签名证书；Node.js 的上游签名验证不代表本项目 EXE 已签名。使用 Release 校验文件核对下载内容，不要求关闭 Windows 安全保护。

### MineCodex 主题与分享服务

普通启动只读取主题目录和小图。13 套源文件位于 `engine/minecodex/themes/`，供创作、完整主题测试和出包校验使用。发行包携带 `theme-catalog.json` 和 `previews/`。用户点击下载后，客户端校验作品与素材，保存可修改的独立副本。通过作品库删除下载的副本可以恢复云端卡片。其他作品可能也在引用同一个媒体文件。

客户端下载和导入已有作品码只需要服务地址。生成含媒体的云端码，还需要该服务的**客户端上传标识**。发布构建时由 `CODEXPAGE_MINECODEX_CLIENT_KEY` 传入。这个值会随应用分发，必须专供客户端使用。请勿填入个人凭证、存储管理密钥、服务端签名密钥或部署令牌。源码的 `engine/minecodex/cloud.json` 只保存服务地址。

这个分支的 Windows 自动构建未配置客户端上传标识。测试包支持本地创作、下载 13 套主题和导入已有云端作品。需要测试生成码时，请在受信任的构建环境中提供服务端认可的客户端配置。正式分发前请用独立的测试库生成一枚含媒体的码，再在另一个空库导入并修改，确认两份作品各自保存。

## 发布前文档检查

运行 `powershell.exe -NoProfile -File scripts/check-release-docs.ps1`。构建会在下载运行时之前核对 `VERSION`、`package.json`、CHANGELOG 首条记录和中英文 README 的第一条版本记录。

- 候选版的 CHANGELOG 标题以「候选版」结尾。两种语言分别链接到仓库内同版本的 `docs/releases/v版本号.md` 和 `docs/releases/v版本号.en.md`，校验器同时核对文件和标题。
- 准备正式版本时，更新版本说明、展示页的下载提示和表格，两个版本链接均应指向该版本的 GitHub Release。运行 `powershell.exe -NoProfile -File scripts/check-release-docs.ps1 -RequireRelease`，确认候选版提示和临时链接已经更新。
- ZIP 保留中英文说明、字幕和截图，短片与地球演示通过链接播放。安装程序只提取运行所需文件。主题资源仍在用户点击后下载。

[4.0.0 使用指南](releases/v4.0.0.md) · [工程安全说明](../SECURITY.md)
