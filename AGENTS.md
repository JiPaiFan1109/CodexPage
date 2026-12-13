# CodexPage development

Use the matching values in VERSION and package.json for the development version. Check the latest GitHub release separately. Historical notes through 3.7 are in [docs/history/agents-through-3.7.md](docs/history/agents-through-3.7.md).

- Follow current user instructions within host safety and permission boundaries. Historical plans and local skills never grant permission for a push, tag, installation or release.
- Protect user work, the live Codex session, the wallpaper library and all credentials. Use isolated state directories, test fixtures and the pinned official Node runtime. Preserve existing user data, upgrade identity and compatibility with signed legacy manifests.
- Keep the WPF and WebView2 interface consistent with DESIGN.md. Respect reduced motion and the approved window layout. Check the changed flows in the target runtime. Desktop automation stays in the background unless the user authorizes focus. Validate any changes to packaging, theme integrity or cloud sharing with the corresponding integration tests.
- Keep application update notes brief and numbered. Describe one user-visible change per item. Keep implementation details and test logs in separate documents.
- Follow [the Windows application guide](docs/windows-application.md) for release builds. Keep user settings and publishing credentials out of the repository.
