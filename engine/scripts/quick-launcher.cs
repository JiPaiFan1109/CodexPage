using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32;

namespace CodexDynamicSkin {
  // Everything a click needs stays within the core library. Regular expressions,
  // Process, HashSet and the network classes live in other assemblies, and loading
  // those took longer than all the work of this launcher together.
  static class Switches {
    static bool Edge(char c) { return c == '"' || char.IsWhiteSpace(c); }

    // A switch at the start of a token, such as --type=. Text within quotes, such as the name of a folder, does not count.
    public static bool Starts(string line, string name) {
      for (int at = 0; (at = line.IndexOf(name, at, StringComparison.Ordinal)) >= 0; at++) {
        if (at == 0 || line[at - 1] == '"') return true;
        if (!char.IsWhiteSpace(line[at - 1])) continue;
        bool quoted = false;
        for (int before = 0; before < at; before++) if (line[before] == '"') quoted = !quoted;
        if (!quoted) return true;
      }
      return false;
    }

    // A space inside the quoted profile is part of its name, including one just after "cdp-profile".
    public static bool Has(string line, string token) {
      bool quoted = false;
      int start = 0;
      for (int at = 0; at <= line.Length; at++) {
        if (at < line.Length && line[at] == '"') quoted = !quoted;
        if (at < line.Length && (quoted || (line[at] != ' ' && line[at] != '\t'))) continue;
        string argument = line.Substring(start, at - start).Replace("\"", "");
        if (argument == "--") break;
        if (string.Equals(argument, token, StringComparison.OrdinalIgnoreCase)) return true;
        start = at + 1;
      }
      return false;
    }

    public static bool Mentions(string line, params string[] texts) {
      foreach (string text in texts) if (line.IndexOf(text, StringComparison.OrdinalIgnoreCase) >= 0) return true;
      return false;
    }

    // The four or five digits after a switch, or 0.
    public static int Number(string line, string name) {
      for (int at = 0; (at = line.IndexOf(name, at, StringComparison.Ordinal)) >= 0; at++) {
        if (at > 0 && !Edge(line[at - 1])) continue;
        int from = at + name.Length, end = from, value = 0;
        while (end < line.Length && end - from < 6 && line[end] >= '0' && line[end] <= '9') value = value * 10 + line[end++] - '0';
        if ((end - from == 4 || end - from == 5) && (end == line.Length || Edge(line[end]))) return value;
      }
      return 0;
    }

    // Letters, digits and the extra characters only, 1 to 64 of them.
    public static bool Plain(string text, string extra) {
      if (text.Length < 1 || text.Length > 64) return false;
      foreach (char c in text) if (!(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || extra.IndexOf(c) >= 0)) return false;
      return true;
    }
  }

  // One process of the Codex desktop app, with the member names the scripts know
  // from Win32_Process. Text that Windows does not disclose stays null, and
  // callers must then refuse to guess.
  public sealed class CodexProcess {
    public int ProcessId { get; internal set; }
    public int ParentProcessId { get; internal set; }
    public DateTime CreationDate { get; internal set; }
    public string ExecutablePath { get; internal set; }
    public string CommandLine { get; internal set; }
    internal bool Gone;
  }

  // Read-only process queries, also loaded by the background monitor. The CIM
  // provider needs 0.3 to 0.9 s for the same answer on a busy desktop, which
  // people feel when they open Codex. Only query rights are ever requested.
  public static class CodexProcesses {
    const int ProcessInformation = 5, CommandLineInformation = 60;
    const int LengthMismatch = unchecked((int)0xC0000004);
    const uint QueryLimited = 0x1000, StillActive = 259;
    static readonly object Gate = new object();
    static IntPtr buffer = IntPtr.Zero;
    static int capacity;
    static int session = -1;

    [DllImport("ntdll.dll")]
    static extern int NtQuerySystemInformation(int kind, IntPtr data, int size, out int needed);
    [DllImport("ntdll.dll")]
    static extern int NtQueryInformationProcess(IntPtr process, int kind, IntPtr data, int size, out int needed);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr OpenProcess(uint access, bool inherit, int id);
    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll")]
    static extern bool GetExitCodeProcess(IntPtr process, out uint code);
    [DllImport("kernel32.dll")]
    static extern bool GetProcessTimes(IntPtr process, out long created, out long ended, out long kernel, out long user);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder path, ref int size);
    [DllImport("kernel32.dll")]
    internal static extern int GetCurrentProcessId();
    [DllImport("kernel32.dll")]
    static extern bool ProcessIdToSessionId(int process, out int session);
    delegate bool WindowVisitor(IntPtr window, IntPtr parameter);
    [DllImport("user32.dll")]
    static extern bool EnumWindows(WindowVisitor visitor, IntPtr parameter);
    [DllImport("user32.dll")]
    static extern uint GetWindowThreadProcessId(IntPtr window, out int process);
    [DllImport("user32.dll")]
    static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")]
    static extern int GetWindowTextLength(IntPtr window);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int GetClassName(IntPtr window, StringBuilder name, int size);

    // Every process of this sign-in session with that image name. Other people
    // signed in to the same computer run the same package from the same folder.
    static List<CodexProcess> Find(string imageName) {
      bool wide = IntPtr.Size == 8;
      int nameAt = wide ? 64 : 60, idAt = wide ? 80 : 68, parentAt = wide ? 88 : 72, sessionAt = wide ? 100 : 80;
      var found = new List<CodexProcess>();
      lock (Gate) {
        if (session < 0 && !ProcessIdToSessionId(GetCurrentProcessId(), out session)) throw new InvalidOperationException("The sign-in session is unknown.");
        if (buffer == IntPtr.Zero) { capacity = 1 << 20; buffer = Marshal.AllocHGlobal(capacity); }
        int needed, status;
        for (int attempt = 0; (status = NtQuerySystemInformation(ProcessInformation, buffer, capacity, out needed)) == LengthMismatch; attempt++) {
          if (attempt > 6) break;
          Marshal.FreeHGlobal(buffer);
          buffer = IntPtr.Zero;
          capacity = Math.Max(capacity * 2, needed + 65536);
          buffer = Marshal.AllocHGlobal(capacity);
        }
        if (status < 0) throw new InvalidOperationException("The process list is unavailable (0x" + status.ToString("X8") + ").");
        long entry = buffer.ToInt64();
        while (true) {
          var at = (IntPtr)entry;
          int next = Marshal.ReadInt32(at), length = (ushort)Marshal.ReadInt16(at, 56) / 2;
          if (length == imageName.Length && Marshal.ReadInt32(at, sessionAt) == session) {
            IntPtr text = Marshal.ReadIntPtr(at, nameAt);
            if (text != IntPtr.Zero && string.Equals(Marshal.PtrToStringUni(text, length), imageName, StringComparison.OrdinalIgnoreCase)) {
              found.Add(new CodexProcess {
                ProcessId = Marshal.ReadIntPtr(at, idAt).ToInt32(),
                ParentProcessId = Marshal.ReadIntPtr(at, parentAt).ToInt32(),
                CreationDate = DateTime.FromFileTime(Marshal.ReadInt64(at, 32))
              });
            }
          }
          if (next == 0) break;
          entry += next;
        }
      }
      return found;
    }

    // Whether the process that started at that moment still has its number and runs. Get-Process
    // looks at every process of the computer to answer that, which takes 25 to 40 ms.
    public static bool Runs(int id, DateTime created) {
      IntPtr handle = OpenProcess(QueryLimited, false, id);
      if (handle == IntPtr.Zero) return false;
      try {
        uint code;
        long start, end, kernel, user;
        return GetExitCodeProcess(handle, out code) && code == StillActive &&
          GetProcessTimes(handle, out start, out end, out kernel, out user) && start == created.ToFileTime();
      } finally { CloseHandle(handle); }
    }

    static void Describe(CodexProcess item) {
      const int NoSuchProcess = 87;
      IntPtr handle = OpenProcess(QueryLimited, false, item.ProcessId);
      if (handle == IntPtr.Zero) { item.Gone = Marshal.GetLastWin32Error() == NoSuchProcess; return; }
      try {
        var path = new StringBuilder(32768);
        int size = path.Capacity;
        if (QueryFullProcessImageName(handle, 0, path, ref size)) item.ExecutablePath = path.ToString();
        int needed;
        NtQueryInformationProcess(handle, CommandLineInformation, IntPtr.Zero, 0, out needed);
        if (needed <= 0 || needed > 1 << 20) return;
        IntPtr data = Marshal.AllocHGlobal(needed);
        try {
          if (NtQueryInformationProcess(handle, CommandLineInformation, data, needed, out needed) < 0) return;
          int length = (ushort)Marshal.ReadInt16(data) / 2;
          IntPtr text = Marshal.ReadIntPtr(data, IntPtr.Size);
          if (text != IntPtr.Zero) item.CommandLine = Marshal.PtrToStringUni(text, length);
        } finally { Marshal.FreeHGlobal(data); }
      } finally {
        // Asked last: it can end while it is being read, and then tells no path.
        uint code;
        item.Gone = GetExitCodeProcess(handle, out code) && code != StillActive;
        CloseHandle(handle);
      }
    }

    // Helpers of a closing Codex end one after the other. Those that did so between
    // the list and the look at them are left out. A path that stays unreadable is not.
    public static CodexProcess[] Snapshot(string imageName) {
      var found = Find(imageName);
      foreach (var item in found) Describe(item);
      found.RemoveAll(item => item.Gone);
      return found.ToArray();
    }

    // Helper processes carry a --type switch. The parent only decides when Windows does
    // not disclose the command line of a process. One that is younger than its child only
    // has the same number as the parent had.
    public static bool IsMain(CodexProcess item, IEnumerable<CodexProcess> all) {
      if (!string.IsNullOrEmpty(item.CommandLine)) return !Switches.Starts(item.CommandLine, "--type=");
      foreach (var other in all) if (other.ProcessId == item.ParentProcessId && other.CreationDate <= item.CreationDate) return false;
      return true;
    }

    public static bool HasWindow(int process) {
      bool found = false;
      EnumWindows((window, parameter) => {
        int owner;
        GetWindowThreadProcessId(window, out owner);
        found = owner == process && IsWindowVisible(window);
        return !found;
      }, IntPtr.Zero);
      return found;
    }

    // Whether Codex has a window of its own, on screen or not: closing the last one only
    // hides it. A new Codex gets it moments before it is shown, and it is gone as soon as
    // Codex ends. Without an answer from Windows there may be one.
    public static bool OwnsWindow(int process) {
      bool found = false;
      bool complete = EnumWindows((window, parameter) => {
        int owner;
        GetWindowThreadProcessId(window, out owner);
        if (owner != process || GetWindowTextLength(window) == 0) return true;
        var name = new StringBuilder(64);
        GetClassName(window, name, name.Capacity);
        found = name.ToString() == "Chrome_WidgetWin_1";
        return !found;
      }, IntPtr.Zero);
      return found || !complete;
    }

    // The shell of this session starts right after signing in.
    internal static DateTime SignedIn() {
      var first = DateTime.MaxValue;
      foreach (string shell in new[] { "sihost.exe", "explorer.exe" })
        foreach (var item in Find(shell)) if (item.CreationDate < first) first = item.CreationDate;
      return first == DateTime.MaxValue ? DateTime.MinValue : first;
    }

    public static string Key(CodexProcess item) {
      return item.ProcessId.ToString(CultureInfo.InvariantCulture) + "@" + item.CreationDate.ToFileTime().ToString(CultureInfo.InvariantCulture);
    }

    // Main processes that are not in the given keys. Helpers never count, so a
    // starting Codex does not wake the monitor once per renderer.
    public static bool HasNewMain(string imageName, ICollection<string> known) {
      var fresh = new List<CodexProcess>();
      var all = Find(imageName);
      foreach (var item in all) if (!known.Contains(Key(item))) fresh.Add(item);
      bool found = false;
      foreach (var item in fresh) {
        Describe(item);
        if (item.Gone) continue;
        // An unreadable command line may belong to a process that is only a few
        // milliseconds old. Report it rather than hiding it from the monitor.
        if (IsMain(item, all)) found = true; else known.Add(Key(item));
      }
      return found;
    }
  }

  // Waits for a new Codex without scanning the process table all the time: one look
  // costs about 8 ms. Programs are opened from the taskbar, the Start menu, the desktop
  // or a folder, so look often only while one of those is used and right after. At other
  // times look for hidden windows as well, which costs half a millisecond: a program made
  // with Chromium has its first one 0.3 to 1 s after its start.
  public static class LaunchWatch {
    static readonly IntPtr MessageOnly = new IntPtr(-3);
    static readonly Stopwatch clock = Stopwatch.StartNew();
    static HashSet<int> owners = new HashSet<int>();
    static long looked = -3000, lively;
    static IntPtr front;
    static bool shell;
    [StructLayout(LayoutKind.Sequential)]
    struct LastInput { public uint Size; public uint Time; }
    [DllImport("user32.dll")]
    static extern bool GetLastInputInfo(ref LastInput info);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string name, string title);
    [DllImport("user32.dll")]
    static extern uint GetWindowThreadProcessId(IntPtr window, out int process);
    [DllImport("user32.dll")]
    static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int GetClassName(IntPtr window, StringBuilder name, int size);

    static bool IsShell(IntPtr window) {
      var name = new StringBuilder(64);
      GetClassName(window, name, name.Capacity);
      return Array.IndexOf(new[] { "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "Windows.UI.Core.CoreWindow", "Progman", "WorkerW",
        "CabinetWClass", "XamlExplorerHostIslandWindow" }, name.ToString()) >= 0;
    }

    static bool RecentInput() {
      var info = new LastInput { Size = (uint)Marshal.SizeOf(typeof(LastInput)) };
      return !GetLastInputInfo(ref info) || unchecked((uint)Environment.TickCount - info.Time) < 2000;
    }

    static bool NewOwner() {
      var current = new HashSet<int>();
      bool fresh = false;
      for (IntPtr window = IntPtr.Zero; (window = FindWindowEx(MessageOnly, window, "Chrome_MessageWindow", null)) != IntPtr.Zero; ) {
        int owner;
        GetWindowThreadProcessId(window, out owner);
        if (current.Add(owner) && !owners.Contains(owner)) fresh = true;
      }
      owners = current;
      return fresh;
    }

    // Milliseconds between two looks at all processes.
    static int Pause(bool input, bool shell, bool urgent) {
      if (!input) return urgent ? 900 : 3000;
      return shell || urgent ? 0 : 900;
    }

    // True as soon as a main process appears that is not in the known keys. Urgent: a new one can
    // hand its click to a running Codex within a second, wherever that click was made.
    public static bool Wait(string imageName, ICollection<string> known, int milliseconds, bool urgent) {
      long next = 0, end = clock.ElapsedMilliseconds + milliseconds;
      if (urgent) looked = -3000;
      while (true) {
        long now = clock.ElapsedMilliseconds;
        IntPtr current = GetForegroundWindow();
        if (current != front) {
          bool was = shell;
          front = current;
          shell = IsShell(current);
          if (was || shell) { lively = now + 3000; next = Math.Min(next, now); }
        }
        if (now >= next) {
          if (now < lively || NewOwner() || now - looked >= Pause(RecentInput(), shell, urgent)) {
            looked = now;
            if (CodexProcesses.HasNewMain(imageName, known)) return true;
          }
          now = clock.ElapsedMilliseconds;
          next = now + (now < lively ? 100 : 300);
        }
        if (now >= end) return false;
        Thread.Sleep((int)Math.Max(1, Math.Min(100, Math.Min(next, end) - now)));
      }
    }
  }

  // Reads the few small documents this launcher needs. The framework's own JSON
  // reader takes about a second to load on a cold start.
  static class SmallJson {
    public static Dictionary<string, object> Read(string path) {
      using (var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) {
        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0 || file.Length < 2 || file.Length > 262144) throw new InvalidDataException("Unexpected document.");
        using (var reader = new StreamReader(file, new UTF8Encoding(false, true), true)) {
          string text = reader.ReadToEnd();
          int at = 0;
          var value = Value(text, ref at, 0) as Dictionary<string, object>;
          Space(text, ref at);
          if (value == null || at != text.Length) throw new InvalidDataException("Unexpected document.");
          return value;
        }
      }
    }
    static void Space(string s, ref int i) { while (i < s.Length && (s[i] == ' ' || s[i] == '\t' || s[i] == '\r' || s[i] == '\n')) i++; }
    static object Value(string s, ref int i, int depth) {
      if (depth > 16) throw new InvalidDataException("Too deep.");
      Space(s, ref i);
      if (i >= s.Length) throw new InvalidDataException("Truncated.");
      if (s[i] == '"') return Text(s, ref i);
      if (s[i] == '{') {
        var map = new Dictionary<string, object>(StringComparer.Ordinal);
        i++; Space(s, ref i);
        if (i < s.Length && s[i] == '}') { i++; return map; }
        while (true) {
          Space(s, ref i);
          string key = Text(s, ref i);
          Space(s, ref i); Take(s, ref i, ':');
          map[key] = Value(s, ref i, depth + 1);
          Space(s, ref i);
          if (i < s.Length && s[i] == ',') { i++; continue; }
          Take(s, ref i, '}');
          return map;
        }
      }
      if (s[i] == '[') {
        var list = new List<object>();
        i++; Space(s, ref i);
        if (i < s.Length && s[i] == ']') { i++; return list; }
        while (true) {
          list.Add(Value(s, ref i, depth + 1));
          Space(s, ref i);
          if (i < s.Length && s[i] == ',') { i++; continue; }
          Take(s, ref i, ']');
          return list;
        }
      }
      int start = i;
      while (i < s.Length && ",]} \t\r\n".IndexOf(s[i]) < 0) i++;
      string word = s.Substring(start, i - start);
      if (word == "true") return true;
      if (word == "false") return false;
      if (word == "null") return null;
      double number;
      if (!double.TryParse(word, NumberStyles.Float, CultureInfo.InvariantCulture, out number)) throw new InvalidDataException("Unexpected value.");
      return number;
    }
    static void Take(string s, ref int i, char expected) {
      if (i >= s.Length || s[i] != expected) throw new InvalidDataException("Unexpected document.");
      i++;
    }
    static string Text(string s, ref int i) {
      Take(s, ref i, '"');
      var text = new StringBuilder();
      while (true) {
        if (i >= s.Length) throw new InvalidDataException("Truncated.");
        char c = s[i++];
        if (c == '"') return text.ToString();
        if (c != '\\') { text.Append(c); continue; }
        if (i >= s.Length) throw new InvalidDataException("Truncated.");
        c = s[i++];
        int plain = "\"\\/".IndexOf(c), control = "bfnrt".IndexOf(c);
        if (plain >= 0) text.Append(c);
        else if (control >= 0) text.Append("\b\f\n\r\t"[control]);
        else if (c == 'u' && i + 4 <= s.Length) { text.Append((char)int.Parse(s.Substring(i, 4), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture)); i += 4; }
        else throw new InvalidDataException("Unexpected escape.");
      }
    }
    public static string String(IDictionary<string, object> map, string key) {
      object value;
      return map != null && map.TryGetValue(key, out value) ? value as string : null;
    }
    public static long Number(IDictionary<string, object> map, string key) {
      object value;
      return map != null && map.TryGetValue(key, out value) && value is double ? (long)(double)value : 0;
    }
  }

  // Opens or shows Codex at once, before any script host is started: one hidden
  // PowerShell takes 3 to 5 s to start on a protected computer and the scripts
  // need two. Only cases that can be proven here are handled. For everything else
  // nothing is touched and launch-dream-skin.ps1 decides, exactly as before.
  // Nothing in this class ever closes a process, repairs a file or asks a question.
  public static class QuickOpen {
    public enum Choice { AskScripts, OpenConnected, OpenPlain, ShowConnected, ShowPlain }

    // The complete decision, without any I/O. Mirrors Open-DreamSkinNativeShortcut
    // and Get-DreamSkinCodexInstanceStatus; the tests compare them case by case.
    public static Choice Decide(CodexProcess[] processes, string profile, bool paused, out int port) {
      port = 0;
      int mains = 0, connected = 0;
      string line = null;
      foreach (var item in processes) {
        if (!CodexProcesses.IsMain(item, processes)) continue;
        mains++;
        line = item.CommandLine;
        int offered = ConnectedPort(line, profile);
        if (offered == 0 || (connected > 0 && offered != port)) continue;
        port = offered;
        connected++;
      }
      if (mains == 0) return processes.Length > 0 ? Choice.AskScripts : paused ? Choice.OpenPlain : Choice.OpenConnected;
      // The one with the wallpaper is meant, whatever else is open. Two with the same
      // connection: the younger is only handing a click to the older.
      if (connected > 0) return Choice.ShowConnected;
      port = 0;
      bool ordinary = mains == 1 && !string.IsNullOrWhiteSpace(line) &&
        !Switches.Mentions(line, "--remote-debugging", "--user-data-dir", "--profile-directory", "--type=", "--type ");
      return ordinary ? Choice.ShowPlain : Choice.AskScripts;
    }

    static int ConnectedPort(string line, string profile) {
      if (string.IsNullOrEmpty(line) || !Switches.Has(line, "--remote-debugging-address=127.0.0.1") || !Switches.Has(line, "--user-data-dir=" + profile)) return 0;
      int port = Switches.Number(line, "--remote-debugging-port=");
      return port >= 1024 && port <= 65535 ? port : 0;
    }

    public static string ConnectedArguments(int port, string profile) {
      string data = "--user-data-dir=" + profile;
      foreach (char c in profile) if (char.IsWhiteSpace(c)) { data = "\"" + data + "\""; break; }
      return "--remote-debugging-address=127.0.0.1 --remote-debugging-port=" + port.ToString(CultureInfo.InvariantCulture) + " " + data;
    }

    // The same rules as Test-DreamSkinExternalSourceMissing. Attributes only, no
    // content is read.
    public static bool SourcesPresent(string root) {
      string metadata = Path.Combine(root, "active-theme", "theme.json");
      if (!File.Exists(metadata)) return true;
      if (HasReparsePoint(metadata)) return false;
      var theme = SmallJson.Read(metadata);
      object value;
      if (theme.TryGetValue("sourceDependencies", out value)) {
        var list = value as List<object>;
        var single = value as Dictionary<string, object>;
        if (list == null && single != null) list = new List<object> { single };
        if (list == null || list.Count == 0 || list.Count > 4) return false;
        foreach (var entry in list) {
          var source = entry as Dictionary<string, object>;
          string path = SmallJson.String(source, "path"), stamp = SmallJson.String(source, "lastWriteTimeUtc");
          DateTime written;
          if (!SameFile(path, SmallJson.Number(source, "size")) || stamp == null ||
              !DateTime.TryParse(stamp, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out written) ||
              Math.Abs((File.GetLastWriteTimeUtc(path) - written.ToUniversalTime()).TotalMilliseconds) >= 1) return false;
        }
      }
      if (theme.TryGetValue("externalSource", out value) && value != null) {
        var source = value as Dictionary<string, object>;
        if (!SameFile(SmallJson.String(source, "path"), SmallJson.Number(source, "size"))) return false;
      }
      return true;
    }

    static bool SameFile(string path, long size) {
      if (string.IsNullOrEmpty(path) || !Path.IsPathRooted(path) || size <= 0 || HasReparsePoint(path)) return false;
      var file = new FileInfo(path);
      return file.Exists && file.Length == size;
    }

    static bool HasReparsePoint(string path) {
      for (string at = Path.GetFullPath(path); !string.IsNullOrEmpty(at); at = Path.GetDirectoryName(at)) {
        try { if ((File.GetAttributes(at) & FileAttributes.ReparsePoint) != 0) return true; }
        catch (FileNotFoundException) { }
        catch (DirectoryNotFoundException) { }
      }
      return false;
    }

    // The entry point a script verified earlier. Restoring the original look
    // removes both session records, so it also has a receipt of its own.
    static string EntryPoint(string root) {
      foreach (string name in new[] { "codex-entry.json", "state.json", "recovery-intent.json" }) {
        try {
          string path = Path.Combine(root, name);
          if (!File.Exists(path)) continue;
          var record = SmallJson.Read(path);
          string family = SmallJson.String(record, name == "codex-entry.json" ? "PackageFamilyName" : "codexPackageFamilyName");
          string id = name == "codex-entry.json" ? SmallJson.String(record, "ApplicationId") : "App";
          if (family != null && id != null && family.StartsWith("OpenAI.Codex_", StringComparison.Ordinal) && Switches.Plain(family.Substring(13), "") && Switches.Plain(id, "._-")) return family + "!" + id;
        } catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        catch (InvalidDataException) { }
        catch (FormatException) { }
        catch (DecoderFallbackException) { }
      }
      return null;
    }

    // Codex that Windows started at sign-in, or that was started for Skydive, waits in the
    // background with its window hidden. One that goes on with a queued task has none.
    // Nobody means that one by a click on the icon, and a connection cannot be added to it.
    // It is left as it is: the connected Codex has a data folder of its own, and that folder
    // decides which running Codex a click is handed to.
    static bool InBackground(CodexProcess item, string entry) {
      return !CodexProcesses.HasWindow(item.ProcessId) &&
        (Switches.Has(item.CommandLine, "--open-skydive") || Switches.Starts(item.CommandLine, "codex://threads/wake/") ||
          StartedAtSignIn(item, entry.Substring(0, entry.IndexOf('!'))));
    }

    // The same rules as Test-DreamSkinSignInLaunch.
    const string StartEntries = @"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\SystemAppData\";
    static readonly TimeSpan SignInTime = TimeSpan.FromMinutes(5);

    static bool StartedAtSignIn(CodexProcess item, string family) {
      // Windows passes nothing but the program.
      string line = item.CommandLine.Trim();
      if (line[0] == '"') { if (line.IndexOf('"', 1) != line.Length - 1) return false; }
      else foreach (char c in line) if (char.IsWhiteSpace(c)) return false;
      if (item.CreationDate - CodexProcesses.SignedIn() > SignInTime) return false;
      try {
        using (var package = Registry.CurrentUser.OpenSubKey(StartEntries + family)) {
          if (package == null) return false;
          foreach (string name in package.GetSubKeyNames())
            using (var start = package.OpenSubKey(name)) {
              // 2: on, 4: on by policy.
              object state = start == null ? null : start.GetValue("State");
              if (state is int && ((int)state == 2 || (int)state == 4)) return true;
            }
        }
      } catch (IOException) { } catch (UnauthorizedAccessException) { } catch (System.Security.SecurityException) { }
      return false;
    }

    // Whether there is a wallpaper to connect for, and nothing that needs the scripts.
    static bool CanConnect(string root, string profile) {
      return (File.Exists(Path.Combine(root, "state.json")) || File.Exists(Path.Combine(root, "recovery-intent.json"))) &&
        !DropsArguments(root) && CheckSources(root, 800) != 0 && !HasReparsePoint(profile) && !File.Exists(profile);
    }

    [ComImport, Guid("2e941141-7f97-4756-ba1d-9decde894a3d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IApplicationActivationManager {
      [PreserveSig]
      int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)] string id, [MarshalAs(UnmanagedType.LPWStr)] string arguments, uint options, out uint process);
    }
    [ComImport, Guid("45ba127d-10a8-46ea-8ab7-56ea9078943c")]
    class ApplicationActivationManager { }
    [DllImport("user32.dll")]
    static extern bool AllowSetForegroundWindow(int process);

    static int Activate(string entry, string arguments) {
      // The click belongs to this launcher. Hand its right to come to the front on.
      AllowSetForegroundWindow(-1);
      var manager = (IApplicationActivationManager)new ApplicationActivationManager();
      try {
        uint process;
        return manager.ActivateApplication(entry, arguments, 0, out process) >= 0 && process > 0 ? (int)process : 0;
      } finally { Marshal.FinalReleaseComObject(manager); }
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern int PackageFamilyNameFromFullName(string fullName, ref uint length, StringBuilder family);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    static extern int GetPackagePathByFullName(string fullName, ref uint length, StringBuilder path);

    // A matching folder name alone cannot authorize running a program from a process snapshot.
    static bool RegisteredProgram(string program, string entry) {
      string fullName = Path.GetFileName(Path.GetDirectoryName(Path.GetDirectoryName(program)));
      var family = new StringBuilder(256);
      uint size = (uint)family.Capacity;
      if (PackageFamilyNameFromFullName(fullName, ref size, family) != 0 ||
          !entry.StartsWith(family.ToString() + "!", StringComparison.OrdinalIgnoreCase)) return false;
      var folder = new StringBuilder(1024);
      size = (uint)folder.Capacity;
      return GetPackagePathByFullName(fullName, ref size, folder) == 0 &&
        string.Equals(program, Path.Combine(folder.ToString(), @"app\ChatGPT.exe"), StringComparison.OrdinalIgnoreCase);
    }

    // False where Windows does not let a program of the Store start from outside, as Windows 10 does.
    // Apart from the others, because Process is in another assembly.
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static bool StartAgain(string program, string arguments) {
      AllowSetForegroundWindow(-1);
      try { using (Process.Start(new ProcessStartInfo(program, arguments) { UseShellExecute = false })) return true; }
      catch (Win32Exception error) { if (error.NativeErrorCode != 5) throw; return false; }
    }

    static bool IsCodex(string path) {
      const string folder = @"\WindowsApps\OpenAI.Codex_", program = @"\app\ChatGPT.exe";
      int at = path.IndexOf(folder, StringComparison.OrdinalIgnoreCase), from = at + folder.Length, end = path.Length - program.Length;
      return at >= 0 && end > from && path.EndsWith(program, StringComparison.OrdinalIgnoreCase) && path.IndexOf('\\', from, end - from) < 0;
    }

    // Null when a process with that name could not be identified.
    static CodexProcess[] Codex() {
      var result = new List<CodexProcess>();
      foreach (var item in CodexProcesses.Snapshot("ChatGPT.exe")) {
        if (item.ExecutablePath == null) return null;
        if (IsCodex(item.ExecutablePath)) result.Add(item);
      }
      return result.ToArray();
    }

    [DllImport("ws2_32.dll")]
    static extern int WSAStartup(short version, byte[] data);
    [DllImport("ws2_32.dll")]
    static extern IntPtr socket(int family, int type, int protocol);
    [DllImport("ws2_32.dll")]
    static extern int setsockopt(IntPtr socket, int level, int option, ref int value, int size);
    [DllImport("ws2_32.dll")]
    static extern int bind(IntPtr socket, byte[] address, int size);
    [DllImport("ws2_32.dll")]
    static extern int closesocket(IntPtr socket);

    // Binding is the proof: a list of listeners shows neither the ranges Windows
    // keeps for itself nor a port that somebody has reserved without listening.
    // Alone on every address of this family, or somebody else is there already.
    static bool CanBind(int port, bool six) {
      IntPtr handle = socket(six ? 23 : 2, 1, 6);
      if (handle == new IntPtr(-1)) return six; // A computer without IPv6 has nobody there.
      try {
        int alone = 1;
        var address = new byte[six ? 28 : 16];
        address[0] = (byte)(six ? 23 : 2);
        address[2] = (byte)(port >> 8);
        address[3] = (byte)port;
        return setsockopt(handle, 0xFFFF, ~4, ref alone, 4) == 0 && bind(handle, address, address.Length) == 0;
      } finally { closesocket(handle); }
    }

    // Unpredictable, and below the range that outgoing connections use.
    public static int FreePort() {
      if (WSAStartup(0x0202, new byte[1024]) != 0) return 0;
      for (int attempt = 0; attempt < 64; attempt++) {
        int port = 20000 + (int)(BitConverter.ToUInt32(Guid.NewGuid().ToByteArray(), 0) % 29152);
        if (CanBind(port, false) && CanBind(port, true)) return port;
      }
      return 0;
    }

    // Tells the launch guard that this plain launch is intended. Without the
    // marker it would replace the short-lived process that hands a click over.
    static bool MarkPlainLaunch(string root) {
      if (!File.Exists(Path.Combine(root, "installed-files.json"))) return true;
      string target = Path.Combine(root, "native-launch.json"), pending = target + "." + Guid.NewGuid().ToString("N") + ".tmp";
      try {
        int id = CodexProcesses.GetCurrentProcessId();
        File.WriteAllText(pending, "{\"At\":\"" + DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture) + "\",\"ProcessId\":" + id.ToString(CultureInfo.InvariantCulture) + "}", new UTF8Encoding(false));
        if (File.Exists(target)) File.Replace(pending, target, null); else File.Move(pending, target);
        return true;
      } catch (IOException) { return false; }
      catch (UnauthorizedAccessException) { return false; }
      finally { try { File.Delete(pending); } catch (IOException) { } catch (UnauthorizedAccessException) { } }
    }

    static Mutex TakeOperation(int milliseconds) {
      string sid;
      using (var user = WindowsIdentity.GetCurrent()) sid = user.User.Value;
      var mutex = new Mutex(false, "Local\\CodexDynamicSkin." + sid + ".Operation");
      bool owned = false;
      try { owned = mutex.WaitOne(milliseconds); } catch (AbandonedMutexException) { owned = true; }
      if (owned) return mutex;
      mutex.Dispose();
      return null;
    }

    public static void Log(string root, string message) {
      try {
        string logs = Path.Combine(root, "logs");
        Directory.CreateDirectory(logs);
        File.AppendAllText(Path.Combine(logs, "quick-launch.log"), DateTime.Now.ToString("o", CultureInfo.InvariantCulture) + " " + message + Environment.NewLine);
      } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    // A few Codex and Windows combinations drop the arguments of an activation. The
    // scripts then start the verified program file itself. Leave it to them until they
    // find that a newer version keeps its arguments, and remove this note.
    const string DroppedName = "activation-arguments-dropped.txt";

    public static bool DropsArguments(string root) { return File.Exists(Path.Combine(root, DroppedName)); }

    static void RememberDropped(string root, string program) {
      try { File.WriteAllText(Path.Combine(root, DroppedName), program); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    static int Since(int start) { return unchecked(Environment.TickCount - start); }

    // Null when nobody can tell.
    static List<CodexProcess> Mains(CodexProcess[] all) {
      if (all == null) return null;
      var mains = new List<CodexProcess>();
      foreach (var item in all) if (CodexProcesses.IsMain(item, all)) mains.Add(item);
      return mains;
    }

    // Those a click with that port can have led to. What Windows does not tell may be one.
    static List<CodexProcess> Opened(List<CodexProcess> mains, int port) {
      if (mains != null && port > 0) mains.RemoveAll(item => !string.IsNullOrEmpty(item.CommandLine) && Switches.Number(item.CommandLine, "--remote-debugging-port=") != port);
      return mains;
    }

    static bool HasWindow(IEnumerable<CodexProcess> mains) {
      foreach (var item in mains) if (CodexProcesses.HasWindow(item.ProcessId)) return true;
      return false;
    }

    // What a click has led to so far. Port 0 stands for the original appearance,
    // Fresh for a Codex this click started and that has no wallpaper yet.
    public sealed class Click { public int Port; public bool Seen, Fresh; }

    // Opens or shows Codex. Null when the scripts have to decide.
    public static Click Try(string root) {
      int start = Environment.TickCount;
      string profile = Path.Combine(root, "cdp-profile"), pause = Path.Combine(root, "paused");
      string entry = EntryPoint(root);
      if (entry == null) return null;
      using (new FileStream(Path.Combine(root, ".update-gate"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.ReadWrite)) {
        int port;
        CodexProcess[] seen;
        for (int wait = 0; ; wait++) {
          seen = Codex();
          if (seen == null) return null;
          bool pausing = File.Exists(pause);
          var choice = Decide(seen, profile, pausing, out port);
          // Showing a connected window needs no lock, so a long apply cannot hold it up.
          if (choice == Choice.ShowConnected) return Show(root, entry, seen, port, profile, start);
          // Codex ends one process after the other, the main one after its last window. A
          // click handed to it then would open a Codex without the wallpaper. One that is
          // still starting looks the same, so this must not take long.
          var mains = Mains(seen);
          if (choice == Choice.ShowPlain && !pausing && InBackground(mains[0], entry)) break;
          bool closing = seen.Length > 0 && (mains.Count == 0 || (choice == Choice.ShowPlain && !pausing && !HasWindow(mains) && !CodexProcesses.OwnsWindow(mains[0].ProcessId)));
          if (!closing || wait >= 8) break;
          Thread.Sleep(250);
        }
        var operation = TakeOperation(3000);
        if (operation == null) return null;
        try {
          // Everything may have changed while waiting for the lock. Read it again.
          seen = Codex();
          if (seen == null) return null;
          var decided = Decide(seen, profile, File.Exists(pause), out port);
          bool beside = decided == Choice.ShowPlain && !File.Exists(pause) && InBackground(Mains(seen)[0], entry) && CanConnect(root, profile);
          switch (beside ? Choice.OpenConnected : decided) {
            case Choice.ShowConnected: return Show(root, entry, seen, port, profile, start);
            // No note for the launch guard: it knows that this only hands a click over.
            // If the running Codex was closing after all, the new one stays, and the guard
            // connects it like any other launch.
            case Choice.ShowPlain: return Show(root, entry, seen, 0, profile, start);
            case Choice.OpenPlain:
              if (!MarkPlainLaunch(root) || Activate(entry, "") == 0) return null;
              Log(root, "opened: original appearance, " + Since(start) + " ms");
              return new Click();
            case Choice.OpenConnected:
              if (!beside && !CanConnect(root, profile)) return null;
              Directory.CreateDirectory(profile);
              port = FreePort();
              if (port == 0) return null;
              int opened = Activate(entry, ConnectedArguments(port, profile));
              if (opened == 0) return null;
              foreach (var item in CodexProcesses.Snapshot("ChatGPT.exe")) {
                if (item.ProcessId != opened || item.CommandLine == null || Switches.Has(item.CommandLine, "--remote-debugging-port=" + port)) continue;
                // Keep that window and tell the guard to leave it alone.
                MarkPlainLaunch(root);
                RememberDropped(root, item.ExecutablePath);
                Log(root, "opened: Codex did not keep the connection arguments");
                return new Click();
              }
              Log(root, "opened: with wallpaper connection, port " + port + (beside ? ", beside one in the background, " : ", ") + Since(start) + " ms");
              // The monitor records a session only when no other Codex runs. Do not wait for that.
              return new Click { Port = port, Fresh = !beside };
            default: return null;
          }
        } finally { operation.ReleaseMutex(); operation.Dispose(); }
      }
    }

    static Click Show(string root, string entry, CodexProcess[] processes, int port, string profile, int start) {
      // A window that is on screen now can only be closed by the user from here on.
      // Without one, Codex waits in the background or is about to end.
      var mains = Opened(Mains(processes), port);
      bool visible = HasWindow(mains);
      string arguments = port > 0 ? ConnectedArguments(port, profile) : "";
      // Where Windows drops the arguments, an activation would open a Codex without the wallpaper. The
      // program that runs is started once more instead, and hands the click over just the same. Where that
      // is not allowed, it was an activation with its arguments that opened this one, and the note is old.
      bool again = false;
      if (port > 0 && DropsArguments(root)) {
        var owner = mains.Find(item => ConnectedPort(item.CommandLine, profile) == port);
        if (owner == null || !RegisteredProgram(owner.ExecutablePath, entry)) return null;
        again = StartAgain(owner.ExecutablePath, arguments);
      }
      if (!again && Activate(entry, arguments) == 0) return null;
      Log(root, "shown: " + (port > 0 ? "connected window, port " + port : "original appearance") + (again ? ", started directly, " : ", ") + Since(start) + " ms");
      return new Click { Port = port, Seen = visible };
    }

    // 1 when everything the wallpaper depends on is there, 0 when something is
    // missing, -1 when it cannot be told: a sleeping hard disk or a network path
    // can block for many seconds, and nobody should wait for that.
    public static int CheckSources(string root, int milliseconds) {
      int result = -1;
      var check = new Thread(() => { try { result = SourcesPresent(root) ? 1 : 0; } catch (Exception) { } });
      check.IsBackground = true;
      check.Start();
      return check.Join(milliseconds) ? result : -1;
    }

    static bool MonitorRuns(string root) {
      string sid, key;
      using (var user = WindowsIdentity.GetCurrent()) sid = user.User.Value;
      using (var sha = SHA256.Create()) key = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(Path.GetFullPath(root).TrimEnd('\\').ToLowerInvariant()))).Replace("-", "").Substring(0, 16);
      Mutex mutex;
      if (!Mutex.TryOpenExisting("Local\\CodexDynamicSkin." + sid + ".InstanceMonitor." + key, out mutex)) return false;
      using (mutex) {
        try { if (!mutex.WaitOne(0)) return true; } catch (AbandonedMutexException) { }
        mutex.ReleaseMutex();
        return false;
      }
    }

    static bool Held(string root, string name) {
      try { using (new FileStream(Path.Combine(root, name), FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) { } }
      catch (FileNotFoundException) { }
      catch (IOException) { return true; }
      catch (UnauthorizedAccessException) { return true; }
      return false;
    }

    // Setup is replacing files right now, this program among them.
    public static bool Installing(string root) { return Held(root, ".update-gate"); }

    static bool Updating(string root) { return Installing(root) || Held(root, ".update-session"); }

    public enum Outcome { Done, Attach, Lost }
    const int MonitorPatience = 15000;

    // Follows a click until its window was seen and somebody takes care of the
    // wallpaper: usually the running monitor, which records the session. Holds
    // nothing meanwhile, so an update can begin at any time. Lost means that Codex
    // ended before it ever showed a window: it was closing and took the click with
    // it, or it could not start. Once a window was seen, only the user closes it.
    public static Outcome Follow(string root, Click click, int milliseconds, bool attaching) {
      int start = Environment.TickCount;
      while (true) {
        if (Updating(root)) return Outcome.Done;
        var mains = Opened(Mains(Codex()), click.Port);
        if (mains != null) {
          if (mains.Count == 0) return click.Seen ? Outcome.Done : Outcome.Lost;
          if (!click.Seen) click.Seen = HasWindow(mains);
        }
        bool waiting = false;
        if (click.Port > 0 && !attaching) {
          // The monitor starts with Windows and takes some seconds. Right after signing in,
          // two more PowerShells would only slow down the Codex that is starting now.
          bool monitor = MonitorRuns(root);
          if (!monitor && Since(start) >= MonitorPatience) return Outcome.Attach;
          waiting = !monitor || (click.Fresh && !Attached(root, click.Port));
        }
        if (click.Seen && !waiting) return Outcome.Done;
        if (Since(start) >= milliseconds) return waiting ? Outcome.Attach : Outcome.Done;
        Thread.Sleep(click.Seen ? 1000 : 300);
      }
    }

    static bool Attached(string root, int port) {
      try { return SmallJson.Number(SmallJson.Read(Path.Combine(root, "state.json")), "port") == port; }
      catch (IOException) { return false; }
      catch (UnauthorizedAccessException) { return false; }
      catch (InvalidDataException) { return false; }
      catch (FormatException) { return false; }
      catch (DecoderFallbackException) { return false; }
    }
  }

  static class Program {
    [StructLayout(LayoutKind.Sequential)]
    struct JobLimits {
      public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
      public uint LimitFlags;
      public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
      public uint ActiveProcessLimit;
      public UIntPtr Affinity;
      public uint PriorityClass, SchedulingClass;
      public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount;
      public ulong ReadTransferCount, WriteTransferCount, OtherTransferCount;
      public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool SetInformationJobObject(IntPtr job, int informationClass, ref JobLimits limits, uint length);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll")]
    static extern IntPtr GetCurrentProcess();

    [StructLayout(LayoutKind.Sequential)]
    struct StartupInfo {
      public int Size;
      public IntPtr Reserved, Desktop, Title;
      public int X, Y, Width, Height, XChars, YChars, Fill, Flags;
      public short ShowWindow, ReservedSize;
      public IntPtr ReservedBytes, StdInput, StdOutput, StdError;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct ProcessInfo {
      public IntPtr Process, Thread;
      public uint ProcessId, ThreadId;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool CreateProcess(string application, StringBuilder command, IntPtr processAttributes,
      IntPtr threadAttributes, bool inheritHandles, uint flags, IntPtr environment, string directory,
      ref StartupInfo startup, out ProcessInfo process);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern uint ResumeThread(IntPtr thread);
    [DllImport("kernel32.dll")]
    static extern bool TerminateProcess(IntPtr process, uint exitCode);
    [DllImport("kernel32.dll")]
    static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool GetExitCodeProcess(IntPtr process, out uint exitCode);

    // A restored session has no work until the next apply. Consider only
    // the monitor's leading flag, never paths or PIDs from this receipt.
    // Missing, stale or unreadable hints fall back to full reconciliation.
    static bool RestoredAndIdle(string root) {
      try {
        string pause = Path.Combine(root, "paused");
        if (!File.Exists(pause)) return false;
        var receipt = new FileInfo(Path.Combine(root, "multi-instance-status.json"));
        if (!receipt.Exists || receipt.Length > 8192 ||
            (receipt.Attributes & FileAttributes.ReparsePoint) != 0) return false;
        var written = receipt.LastWriteTimeUtc;
        var age = DateTime.UtcNow - written;
        if (age < TimeSpan.Zero || age >= TimeSpan.FromHours(6) ||
            written < File.GetLastWriteTimeUtc(pause)) return false;
        using (var input = new StreamReader(receipt.FullName, Encoding.UTF8)) {
          var buffer = new char[96];
          var prefix = new string(buffer, 0, input.Read(buffer, 0, buffer.Length));
          if (!Regex.IsMatch(prefix,
              @"^\s*\{\s*""IdleAfterRestore""\s*:\s*true\s*,")) return false;
        }
        return File.Exists(pause) && !File.Exists(Path.Combine(root, "state.json")) &&
            !File.Exists(Path.Combine(root, "recovery-intent.json"));
      } catch (IOException) { return false; }
      catch (UnauthorizedAccessException) { return false; }
    }

    [DllImport("kernel32.dll")]
    static extern bool SetPriorityClass(IntPtr process, uint priority);
    [DllImport("kernel32.dll")]
    static extern bool SetProcessInformation(IntPtr process, int kind, ref int value, int size);
    [DllImport("ntdll.dll")]
    static extern int NtSetInformationProcess(IntPtr process, int kind, ref int value, int size);

    // Task Scheduler starts its tasks with a low processor, disk and memory priority.
    // Children inherit all three, and a Codex that is opened from here is a child: it
    // would stay slow for as long as it runs. The monitor itself has to notice a new
    // Codex while that very start keeps the computer busy.
    static void UseNormalPriority() {
      IntPtr self = GetCurrentProcess();
      int disk = 2, memory = 5;
      SetPriorityClass(self, 0x20);
      NtSetInformationProcess(self, 33, ref disk, 4);
      SetProcessInformation(self, 0, ref memory, 4);
    }

    static int RunMonitor(string shell, string arguments, string root) {
      UseNormalPriority();
      IntPtr job = CreateJobObject(IntPtr.Zero, null);
      if (job == IntPtr.Zero) throw new Win32Exception();
      try {
        // Keep the monitor tied to the task. Its own children retain their
        // existing lifetimes, including Codex started after user confirmation.
        const uint KillOnClose = 0x2000, SilentBreakaway = 0x1000;
        var limits = new JobLimits { LimitFlags = KillOnClose };
        uint size = (uint)Marshal.SizeOf(typeof(JobLimits));
        if (!SetInformationJobObject(job, 9, ref limits, size) ||
            !AssignProcessToJobObject(job, GetCurrentProcess())) throw new Win32Exception();

        const uint Suspended = 0x4, NoConsole = 0x08000000;
        var startup = new StartupInfo { Size = Marshal.SizeOf(typeof(StartupInfo)) };
        ProcessInfo child;
        var command = new StringBuilder("\"" + shell + "\" " + arguments);
        if (!CreateProcess(shell, command, IntPtr.Zero, IntPtr.Zero, false, Suspended | NoConsole,
            IntPtr.Zero, root, ref startup, out child)) throw new Win32Exception();
        try {
          limits.LimitFlags |= SilentBreakaway;
          if (!SetInformationJobObject(job, 9, ref limits, size) || ResumeThread(child.Thread) == uint.MaxValue) {
            int error = Marshal.GetLastWin32Error();
            TerminateProcess(child.Process, 1);
            throw new Win32Exception(error);
          }
          // The original handle survives a quick exit. Reopening by PID
          // loses ExitCode on .NET Framework and can report a clean exit as
          // a task failure, triggering repeated restarts.
          uint exitCode;
          if (WaitForSingleObject(child.Process, uint.MaxValue) != 0 ||
              !GetExitCodeProcess(child.Process, out exitCode)) throw new Win32Exception();
          return unchecked((int)exitCode);
        } finally {
          CloseHandle(child.Thread);
          CloseHandle(child.Process);
        }
      } finally {
        // The launcher belongs to this job too. Let process teardown close
        // the handle so the launcher can return the monitor's exit code.
        GC.KeepAlive(job);
      }
    }

    // Apart from Main, which would otherwise load the assembly of Process for a click
    // that never needs it.
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static void RunScripts(string shell, string arguments) {
      var info = new ProcessStartInfo(shell, arguments);
      info.UseShellExecute = false;
      info.CreateNoWindow = true;
      info.WindowStyle = ProcessWindowStyle.Hidden;
      using (Process.Start(info)) { }
    }

    [STAThread]
    static int Main(string[] args) {
      bool monitor = args.Length == 1 && args[0] == "--monitor";
      try {
        string launcherDirectory = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar);
        string root = Directory.GetParent(launcherDirectory).Parent.FullName;
        string script = Path.Combine(root, "engine", "scripts", "launch-dream-skin.ps1");
        string arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File \"" + script + "\"";
        string shell = Path.Combine(Environment.SystemDirectory, "WindowsPowerShell", "v1.0", "powershell.exe");
        if (monitor) {
          // The monitor would refuse to run anyway. Waiting for it here would keep this
          // file in use while setup wants to replace it. Setup starts the task again.
          if (RestoredAndIdle(root) || QuickOpen.Installing(root)) return 0;
          script = Path.Combine(root, "engine", "scripts", "multi-instance.ps1");
          arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File \"" + script + "\" -StateRoot \"" + root + "\"";
          return RunMonitor(shell, arguments, root);
        }
        try {
          for (int round = 0; round < 2; round++) {
            var click = QuickOpen.Try(root);
            if (click == null) break;
            var outcome = QuickOpen.Follow(root, click, 45000, false);
            if (outcome == QuickOpen.Outcome.Attach) {
              // No monitor is there to do it. Attach only: this never opens,
              // activates or closes a window.
              RunScripts(shell, arguments + " -AttachOnly");
              outcome = QuickOpen.Follow(root, click, 20000, true);
            }
            if (outcome == QuickOpen.Outcome.Done) return 0;
            // Lost twice: the scripts have fallbacks of their own.
            QuickOpen.Log(root, "Codex ended before it showed a window");
          }
        } catch (Exception error) {
          // Never lose the click. Whatever is running now is judged by the scripts.
          QuickOpen.Log(root, "quick open unavailable: " + error.GetType().Name);
        }
        RunScripts(shell, arguments);
        return 0;
      } catch {
        return 1;
      }
    }
  }
}
