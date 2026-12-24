using System;
using System.Diagnostics;
using System.IO;
using System.Threading;
using System.Windows.Forms;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;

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

    delegate bool WindowVisitor(IntPtr window, IntPtr parameter);
    [DllImport("user32.dll")]
    static extern bool EnumWindows(WindowVisitor visitor, IntPtr parameter);
    [DllImport("user32.dll")]
    static extern uint GetWindowThreadProcessId(IntPtr window, out int process);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int GetClassName(IntPtr window, StringBuilder name, int size);
    [DllImport("user32.dll")]
    static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")]
    static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")]
    static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")]
    static extern IntPtr GetLastActivePopup(IntPtr window);
    [DllImport("user32.dll")]
    static extern bool SetForegroundWindow(IntPtr window);

    // The window of the running manager. While the editor is open, the manager hides
    // its own and the editor of the same process stands for it. Zero without a window.
    static IntPtr FindManager() {
      IntPtr main = IntPtr.Zero, other = IntPtr.Zero;
      int manager = 0;
      EnumWindows((window, parameter) => {
        if (!IsManagerWindow(window)) return true;
        GetWindowThreadProcessId(window, out manager);
        if (IsWindowVisible(window)) main = window;
        return main == IntPtr.Zero;
      }, IntPtr.Zero);
      if (main != IntPtr.Zero || manager == 0) return main;
      EnumWindows((window, parameter) => {
        int owner;
        GetWindowThreadProcessId(window, out owner);
        var title = new StringBuilder(2);
        if (owner == manager && IsWindowVisible(window) && GetWindowText(window, title, title.Capacity) > 0) other = window;
        return other == IntPtr.Zero;
      }, IntPtr.Zero);
      return other;
    }

    static bool IsManagerWindow(IntPtr window) {
      var text = new StringBuilder(64);
      GetWindowText(window, text, text.Capacity);
      if (text.ToString() != "CodexPage") return false;
      GetClassName(window, text, text.Capacity);
      return text.ToString().StartsWith("HwndWrapper[", StringComparison.Ordinal);
    }

    // Nothing here waits for the other process, so this launcher is gone in a moment.
    static string ShowRunning() {
      IntPtr window = FindManager();
      if (window == IntPtr.Zero) return "CodexPage 正在启动或退出，请稍等几秒。如果没有出现窗口，请再打开一次。";
      if (IsIconic(window)) ShowWindowAsync(window, 9);
      // A dialog of that window is what can be used now.
      return SetForegroundWindow(GetLastActivePopup(window)) ? null : "CodexPage 已打开。请从任务栏切换到已有窗口。";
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
        if (!created) { notice = ShowRunning(); return 0; }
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
