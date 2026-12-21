using System;
using System.Diagnostics;
using System.IO;
using System.Threading;
using System.Windows.Forms;
using System.Reflection;

[assembly: AssemblyTitle("CodexPage")]
[assembly: AssemblyDescription("CodexPage")]
[assembly: AssemblyProduct("CodexPage")]
[assembly: AssemblyVersion("2.2.1.0")]
[assembly: AssemblyFileVersion("2.2.1.0")]

namespace CodexDynamicSkin {
  static class ManagerProgram {
    static readonly string PowerShell = Path.Combine(Environment.SystemDirectory, "WindowsPowerShell", "v1.0", "powershell.exe");

    // A modal dialog inside this process would keep the launcher image in use
    // even after releasing the mutex. Host only the notice outside the install tree.
    static void ShowNotice(string message) {
      try {
        var info = new ProcessStartInfo(PowerShell,
          "-NoProfile -NonInteractive -STA -WindowStyle Hidden -Command \"Add-Type -AssemblyName System.Windows.Forms; " +
          "[void][System.Windows.Forms.MessageBox]::Show($env:CodexPageLauncherMessage,'CodexPage')\"");
        info.WorkingDirectory = Environment.SystemDirectory;
        info.UseShellExecute = false;
        info.CreateNoWindow = true;
        info.WindowStyle = ProcessWindowStyle.Hidden;
        info.EnvironmentVariables["CodexPageLauncherMessage"] = message;
        using (var notice = Process.Start(info)) { }
      } catch {
        MessageBox.Show(message, "CodexPage", MessageBoxButtons.OK, MessageBoxIcon.Warning);
      }
    }

    static bool IsUpdating(string root) {
      // The helper keeps this file exclusively open from handoff through relaunch.
      // A leftover (unlocked) file from a previous update is harmless.
      try {
        using (File.Open(Path.Combine(root, ".update-session"), FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) { }
      } catch (IOException error) {
        int code = error.HResult & 0xffff;
        return code == 32 || code == 33;
      } catch (UnauthorizedAccessException) { }
      return false;
    }

    [STAThread]
    static int Main(string[] args) {
      string notice;
      int result = RunManager(args, out notice);
      if (notice != null) ShowNotice(notice);
      return result;
    }

    static int RunManager(string[] args, out string notice) {
      notice = null;
      string root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
      const string updating = "CodexPage 正在更新，请等待安装完成后重新打开。";
      if (!(args.Length == 2 && args[0] == "--update-ready") && IsUpdating(root)) {
        notice = updating;
        return 23;
      }
      bool created;
      using (var mutex = new Mutex(true, "CodexDynamicSkinManager", out created)) {
        if (!created) { notice = "CodexPage 已打开。请从任务栏切换到已有窗口。"; return 0; }
        try {
          string script = Path.Combine(root, "scripts", "manage-background.ps1");
          if (!File.Exists(script)) throw new FileNotFoundException("安装文件不完整，请从项目发布页重新下载安装 CodexPage。", script);
          string arguments = "-NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File \"" + script + "\" -ManagerLaunch -InstallRoot \"" + root + "\"";
          if (args.Length == 2 && args[0] == "--update-ready") {
            Guid token;
            if (!Guid.TryParseExact(args[1], "N", out token)) throw new ArgumentException("Invalid update token");
            arguments += " -UpdateReadyToken " + token.ToString("N");
          }
          // Isolated package verification can open the real UI without changing Codex.
          if (args.Length == 1 && args[0] == "--prepare-only") arguments += " -PrepareOnly";
          var info = new ProcessStartInfo(PowerShell, arguments);
          info.WorkingDirectory = root;
          info.UseShellExecute = false;
          info.CreateNoWindow = true;
          info.WindowStyle = ProcessWindowStyle.Hidden;
          using (var process = Process.Start(info)) {
            process.WaitForExit();
            if (process.ExitCode == 23 || process.ExitCode == 24) {
              notice = process.ExitCode == 23 ? updating
                : "CodexPage 意外停止。请重新打开，若仍失败，请查看本机日志或联系作者。";
              return process.ExitCode;
            }
            if (process.ExitCode != 0) throw new Exception("CodexPage 无法启动。请重新打开；若仍失败，请从项目发布页重新下载安装。");
          }
          return 0;
        } catch (Exception error) {
          try { string logs = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "logs"); Directory.CreateDirectory(logs); File.AppendAllText(Path.Combine(logs, "manager-launcher.log"), DateTime.UtcNow.ToString("o") + " " + error.ToString() + Environment.NewLine); } catch { }
          notice = "CodexPage 无法启动。请重新打开；若仍失败，请从项目发布页重新下载安装。";
          return 1;
        } finally { mutex.ReleaseMutex(); }
      }
    }
  }
}
