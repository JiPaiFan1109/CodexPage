# Security

CodexPage is a community modification for the official Windows x64 `OpenAI.Codex` Store package. It is not an OpenAI security boundary or an official extension API.

## Local operation

CodexPage validates the installed Store package and uses a local Chromium debugging endpoint to apply appearance changes. The shortcut opens Codex right away through the package entry point recorded by the last validation; anything it cannot confirm is left to the full checks. Keep this endpoint off public networks and never forward it through a proxy. CodexPage restricts its debugging connections and video server to loopback, checks the endpoint owner and uses a random token in the video route.

A wallpaper video in the CodexPage library is opened by the Codex page itself. After its size and hash are verified, that page can read this one file until it is closed, as if you had picked it in a file dialog. The page does not receive the path. Videos in other folders are copied to the page instead.

While a connected Codex window is open, its debugging endpoint listens on `127.0.0.1`. Other local programs, including programs run by other Windows accounts, may access the session, read conversations or take actions with your signed-in account. Since 3.9.0 the endpoint no longer uses fixed port 9345. The launch guard can reuse the previous port if it is still available. A new manual launch normally selects a random free port. Existing connections can be reused after validation. Local programs can discover the port. Use CodexPage only on a computer whose users and software you trust. Use *Restore original appearance* when you need Codex without this endpoint.

With background monitoring enabled, the launch guard can replace a just-started Codex process that lacks a debugging endpoint. It only attempts this within 30 seconds of a plain launch, or ten seconds when the launch carries a link, a folder or another request, and only while that process has no window of its own, on screen or hidden. Keyboard and mouse activity elsewhere does not count, because without a window none of it can have gone to Codex. A Codex that Windows starts in the background when you sign in is left alone, and so is one that only continues a queued task. Opening Codex later then starts a connected one beside it. If Codex already has a window, use the connection button in the manager. This can affect launches from the taskbar, Start menu, `codex://` links or sign-in restore. Pause the wallpaper or restore the original appearance to disable that behavior. If a manual launch fails the wallpaper check, CodexPage now prompts before restarting. Save your work first. After you agree, CodexPage asks the windows of Codex to close and ends the process only when they are hidden. A window that stays open is kept. This restart and restoring the original appearance close only the Codex with the wallpaper, not another one beside it. Deferring the restart can leave the endpoint open until you exit that Codex session.

The default installation and runtime state directory for a new installation is `%LOCALAPPDATA%\CodexPage`. Upgrades may retain `%LOCALAPPDATA%\CodexDynamicSkin` or a custom directory, including its runtime state and wallpaper library. Default installation, launch, and appearance restore workflows do not rewrite the user's global `.codex\config.toml`. Inherited command-line recovery options such as `-RecoverConfigBackup` and `-RestoreBaseTheme` can explicitly restore configuration. Desktop shortcuts do not enable them. Do not publish runtime state, browser profiles, logs, or imported personal media without reviewing them for private information.

CodexPage releases pin Node.js 24.22.1 and verify its archive hash. Both build and installation verify the executable hash and OpenJS Foundation Authenticode signature. Node.js's signature covers that runtime, not this project's scripts. Release archives include a file manifest and an external SHA-256 checksum for integrity checks; a checksum alone is not independent proof of publisher identity.

Keep Windows protections enabled. Use release files from [this repository](https://github.com/JiPaiFan1109/CodexPage/releases), and inspect unexpected installation errors rather than disabling protections. Unsupported package identity or launch behavior should be treated as a compatibility issue.

## Network and cloud services

CodexPage contacts GitHub for updates and downloads a pinned FFmpeg archive on the first conversion. Cloud wallpaper downloads and MineCodex sharing use a Cloudflare Worker and R2 storage operated by the maintainer. Cloudflare may process IP addresses and other request metadata, including through Workers Logs. Do not assume that a deployed service has the same quotas, cleanup or logging configuration as the latest repository code.

**Sharing uploads the whole work and all referenced images and video.** Anyone with the code can download a copy. Public media may also be retrieved by its hash. Treat uploads as permanent and public. The app has no shared-file withdrawal interface. Only share files you are allowed to distribute, and check the content for private information first.

The upload credential distributed with official builds is public by design. It limits casual misuse of the service. It cannot identify the uploader or protect stored content. Source builds should use a separate local configuration.

**Imported works are untrusted content.** CodexPage validates a restricted schema before displaying or saving a shared work. It rejects executable scripts, HTML and arbitrary CSS. A work can change the appearance of Codex. One interactive to-do card is allowed, with size, opacity and position restrictions to keep the title bar and input area usable. Its task list is stored locally. Review imported content before applying it.

## Reporting

For ordinary compatibility problems, use the repository's [Issues](https://github.com/JiPaiFan1109/CodexPage/issues) and include Windows architecture, Codex version, project version, and a redacted error message.

For a vulnerability, use GitHub's private vulnerability reporting option in this repository's Security tab **if it is available**. Do not post credentials, account data, debugging tokens, or a working exploit against users in a public issue. If private reporting is unavailable, open a minimal issue asking the maintainer for a private reporting channel without disclosing exploit details. There is no guaranteed response time or claim of a completed independent security audit.
