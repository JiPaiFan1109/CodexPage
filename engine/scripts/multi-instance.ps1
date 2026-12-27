[CmdletBinding()]
param([Alias('StateRoot')][string]$MonitorStateRoot)

function Get-DreamSkinInstanceMonitorMutexName {
  param([string]$StateRoot)
  $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $normalized = [IO.Path]::GetFullPath($StateRoot).TrimEnd('\').ToLowerInvariant()
  $sha = [Security.Cryptography.SHA256]::Create()
  try {
    $rootKey = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($normalized))).Replace('-', '').Substring(0, 16)
  } finally { $sha.Dispose() }
  return "Local\CodexDynamicSkin.$sid.InstanceMonitor.$rootKey"
}

function Assert-DreamSkinInstanceMonitorRoot {
  param([string]$StateRoot)
  if (-not (Test-DreamSkinPathEqual $StateRoot (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent))) {
    throw 'The instance monitor state root must match its installation directory.'
  }
}

function Start-DreamSkinInstanceMonitor {
  param([string]$StateRoot)
  Assert-DreamSkinInstanceMonitorRoot $StateRoot
  $taskModule = Join-Path $PSScriptRoot 'background-task.ps1'
  if ((Test-Path -LiteralPath $taskModule) -and (Test-Path -LiteralPath (Join-Path $StateRoot 'installed-files.json'))) {
    try {
      . $taskModule
      $null = Enable-DreamSkinBackgroundTask $StateRoot -Start
      return
    } catch { Write-Warning ('Windows monitor registration failed; using session-only fallback: ' + $_.Exception.Message) }
  }
  # Reopening the manager should reuse the existing supervisor, including paths
  # with a trailing separator. The child also owns this mutex for race safety.
  $existing = $null
  if ([Threading.Mutex]::TryOpenExisting((Get-DreamSkinInstanceMonitorMutexName $StateRoot), [ref]$existing)) {
    $available = $false
    try {
      try { $available = $existing.WaitOne(0) } catch [Threading.AbandonedMutexException] { $available = $true }
      if (-not $available) { return }
    } finally {
      if ($available) { $existing.ReleaseMutex() }
      $existing.Dispose()
    }
  }
  $scriptPath = Join-Path $PSScriptRoot 'multi-instance.ps1'
  $args = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ' + (ConvertTo-DreamSkinProcessArgument $scriptPath) +
    ' -StateRoot ' + (ConvertTo-DreamSkinProcessArgument $StateRoot)
  Start-Process (Join-Path $PSHOME 'powershell.exe') -ArgumentList $args -NoNewWindow | Out-Null
}

function Write-DreamSkinInstanceStatus {
  param($Status, [hashtable]$Workers, [string]$StateRoot)
  $self = [Diagnostics.Process]::GetCurrentProcess()
  try {
    $started = $self.StartTime.ToUniversalTime()
    # Keep the first report latency on later heartbeats. This is a local
    # diagnostic only, never a signal to replace a process or restart a task.
    if ($null -eq $script:DreamSkinFirstReportMs) {
      $script:DreamSkinFirstReportMs = [long][Math]::Max(0.0, ([datetime]::UtcNow - $started).TotalMilliseconds)
    }
    $Status | Add-Member -NotePropertyName Monitor -NotePropertyValue @{
      Id = $PID; StartedAt = $started.ToString('o'); Executable = $self.MainModule.FileName
      FirstReportMilliseconds = $script:DreamSkinFirstReportMs
      Script = (Join-Path $PSScriptRoot 'multi-instance.ps1'); StateRoot = [IO.Path]::GetFullPath($StateRoot).TrimEnd('\')
    }
  } finally { $self.Dispose() }
  $Status | Add-Member -NotePropertyName Workers -NotePropertyValue @($Workers.Values | ForEach-Object {
      @{ Id = $_.Process.Id; StartedAt = (Get-DreamSkinProcessStartedAt $_.Process.Id); Port = $_.Endpoint.Port; BrowserId = $_.Endpoint.BrowserId }
    })
  Write-DreamSkinUtf8FileAtomically -Path (Join-Path $StateRoot 'multi-instance-status.json') -Content ($Status | ConvertTo-Json -Depth 5)
}

$script:DreamSkinCodexQueryRetry = [datetime]::MinValue
function Initialize-DreamSkinCodexQuery {
  if ('CodexDynamicSkin.CodexProcesses' -as [type]) { return }
  # Security software may block the compiler. Do not start it again in every round.
  if ([datetime]::UtcNow -lt $script:DreamSkinCodexQueryRetry) { throw 'The native process query is not available.' }
  $script:DreamSkinCodexQueryRetry = [datetime]::UtcNow.AddMinutes(10)
  Add-Type -Path (Join-Path $PSScriptRoot 'quick-launcher.cs') -ReferencedAssemblies 'System', 'System.Core' -ErrorAction Stop
}

# The one place where the monitor looks at processes. The members are those of
# Win32_Process; the provider itself, 0.3 to 0.9 s per question, is the fallback.
function Get-DreamSkinCodexSnapshot {
  try {
    Initialize-DreamSkinCodexQuery
    return @([CodexDynamicSkin.CodexProcesses]::Snapshot('ChatGPT.exe'))
  } catch { }
  # Other people signed in to this computer have a Codex of their own.
  $session = [Diagnostics.Process]::GetCurrentProcess().SessionId
  return @(Get-CimInstance Win32_Process -Filter "Name = 'ChatGPT.exe' AND SessionId = $session" -ErrorAction Stop)
}

function Get-DreamSkinProcessKey {
  # A process number is reused, a number with its start time is not.
  param($Process)
  $created = $Process.CreationDate
  if ($created -is [datetime]) { $created = $created.ToFileTime() }
  return "$($Process.ProcessId)@$created"
}

function ConvertFrom-DreamSkinStartedAt {
  param([string]$StartedAt)
  return [datetime]::Parse($StartedAt, [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::RoundtripKind)
}

# Whether a recorded helper still runs. $Checked names those whose program was compared before:
# after that their number and start are enough, and asking for them takes no time.
function Test-DreamSkinHelperRuns {
  param([hashtable]$Checked, [int]$ProcessId, [string]$StartedAt, [string]$Path)
  $key = "$ProcessId|$StartedAt"
  if ($Checked.ContainsKey($key)) {
    try { return [CodexDynamicSkin.CodexProcesses]::Runs($ProcessId, (ConvertFrom-DreamSkinStartedAt $StartedAt)) } catch { }
  }
  $process = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
  if (!$process -or !(Test-DreamSkinPathEqual $process.Path $Path) -or (Get-DreamSkinProcessStartedAt $ProcessId) -cne $StartedAt) { return $false }
  $Checked[$key] = $true
  return $true
}

# What the watcher of a session says about the wallpaper. Silent: nothing for 90 seconds.
function Get-DreamSkinSessionReport {
  param([hashtable]$Session)
  $seen = Read-DreamSkinProgressMarker $Session.Log "@session:$($Session.Id):(visible|hidden|sign-in)"
  if ($seen) { return $seen.Groups[1].Value }
  if ([datetime]::UtcNow -gt $Session.Started.AddSeconds(90)) { return 'silent' }
}

# Whether another round would find what the last one left: the same processes run, nothing was
# applied, and the watcher of a new session said nothing new.
function Test-DreamSkinUnchanged {
  param([hashtable]$Calm)
  try {
    foreach ($process in $Calm.Processes) { if (![CodexDynamicSkin.CodexProcesses]::Runs($process.Id, $process.Started)) { return $false } }
    if ($Calm.Session -and (Get-DreamSkinSessionReport $Calm.Session) -cne $Calm.Session.Reported) { return $false }
    return [string]::Equals([IO.File]::ReadAllText($Calm.StatePath), $Calm.State)
  } catch { return $false }
}

function Get-DreamSkinInstanceEndpoints {
  param([object[]]$Installs, [object[]]$Processes, [hashtable]$Cache)
  $seen = @{}; $result = @()
  foreach ($install in $Installs) {
    $matching = @($Processes | Where-Object { Test-DreamSkinPathEqual $_.ExecutablePath $install.Executable })
    foreach ($process in @(Get-DreamSkinCodexMainProcesses $matching)) {
      $match = [regex]::Match([string]$process.CommandLine, '(?:^|\s)"?--remote-debugging-port(?:=|\s+)([0-9]{4,5})"?(?=\s|$)')
      if (-not $match.Success) { continue }
      $port = [int]$match.Groups[1].Value
      if ($port -lt 1024 -or $port -gt 65535 -or $seen.ContainsKey($port)) { continue }
      $cacheKey = "$($process.ProcessId)|$($process.CreationDate)|$port|$($install.Executable)"
      $identity = $null
      if ($Cache -and $Cache.ContainsKey($cacheKey) -and $Cache[$cacheKey].Until -gt [datetime]::UtcNow) { $identity = $Cache[$cacheKey].Identity }
      else {
        $identity = Get-DreamSkinVerifiedCdpIdentity -Port $port -Codex $install
        if ($null -ne $Cache -and $identity) { $Cache[$cacheKey] = @{ Identity = $identity; Until = [datetime]::UtcNow.AddSeconds(10) } }
      }
      if (-not $identity) { continue }
      $seen[$port] = $true
      $result += [pscustomobject]@{ Key = ([string]$port + ':' + $identity.BrowserId); Port = $port; BrowserId = $identity.BrowserId; Codex = $install }
    }
  }
  return $result
}

function Stop-DreamSkinInstanceWorker {
  param($Worker, [switch]$Remove)
  # Only this supervisor's child Process object is ever stopped. No Codex process is terminated here.
  if (-not $Worker.Process.HasExited) { $Worker.Process.Kill(); $Worker.Process.WaitForExit(3000) | Out-Null }
  if ($Remove) {
    $identity = Get-DreamSkinVerifiedCdpIdentity -Port $Worker.Endpoint.Port -Codex $Worker.Endpoint.Codex
    if ($identity -and $identity.BrowserId -ceq $Worker.Endpoint.BrowserId) {
      $null = Invoke-DreamSkinNative -FilePath $Worker.Node -ArgumentList @(
        $Worker.Injector, '--remove', '--port', [string]$Worker.Endpoint.Port, '--browser-id', $Worker.Endpoint.BrowserId, '--timeout-ms', '3000'
      ) -DiscardStderr
    }
  }
  $Worker.Process.Dispose()
}

# Reported in the status file only. Codex updates and plain launches are now
# handled by the launch guard instead of a restart prompt.
function Get-DreamSkinUpdateRecoveryCandidate {
  param($State, [object[]]$Installs, [object[]]$Processes)
  if (-not $State.codexVersion -or -not $State.codexPackageFamilyName) { return $null }
  $registered = @($Processes | Where-Object { $p = $_; @($Installs | Where-Object { Test-DreamSkinPathEqual $_.Executable $p.ExecutablePath }).Count -gt 0 })
  $main = @(Get-DreamSkinCodexMainProcesses $registered)
  if ($main.Count -ne 1) { return $null }
  $process = $main[0]
  if (-not $process.CreationDate -or $process.CommandLine -match '--remote-debugging-port') { return $null }
  $install = @($Installs | Where-Object { Test-DreamSkinPathEqual $_.Executable $process.ExecutablePath })[0]
  if ($install.PackageFamilyName -cne $State.codexPackageFamilyName -or -not $install.Version) { return $null }
  $identity = "$($process.ProcessId)|$($process.CreationDate)|$($install.Executable)"
  $sha = [Security.Cryptography.SHA256]::Create()
  try { $key = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($identity))).Replace('-', '').ToLowerInvariant() } finally { $sha.Dispose() }
  return [pscustomobject]@{ Key = $key; Version = $install.Version; ProcessId = $process.ProcessId; HostUpdated = ($install.Version -ne $State.codexVersion) }
}

# ---------------------------------------------------------------------------
# Launch guard (TASK-117)
#
# Codex only exposes the wallpaper connection when it is started with a
# debugging port, and the port cannot be opened later. Taskbar pins, the Start
# menu app list, codex:// links, sign-in app restore and Codex's own restart
# after an update all start Codex without it. The guard notices such a launch
# within about a second, while the window is still appearing and before the
# user can have done anything in it, and replaces it with a connected instance.
# A process that is older, or that the user may already have used, is never
# stopped and never produces a prompt.
# ---------------------------------------------------------------------------

$script:DreamSkinLaunchGuardHiddenSeconds = 10
# Right after signing in, the monitor itself needs a while before it can look. A plain
# start creates its window, hidden or not, after some 9 s, later on a busy computer, and
# keeps it until it ends. Without one it is still starting. A link can be work without
# any window, so a start with a request keeps the short time.
$script:DreamSkinLaunchGuardPlainSeconds = 30
$script:DreamSkinLaunchGuardWindow = [TimeSpan]::FromMinutes(10)
$script:DreamSkinLaunchGuardLimit = 3
$script:DreamSkinSignInUtc = $null
# How long a wallpaper waits for its video server before the picture is shown.
$script:DreamSkinVideoHoldSeconds = 12

function Initialize-DreamSkinLaunchGuardProbe {
  if ('CodexPage.LaunchGuardProbe' -as [type]) { return }
  Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
namespace CodexPage {
  public static class LaunchGuardProbe {
    [StructLayout(LayoutKind.Sequential)] struct LastInputInfo { public uint Size; public uint Time; }
    [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LastInputInfo info);
    delegate bool EnumWindowsProc(IntPtr window, IntPtr parameter);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc callback, IntPtr parameter);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr window);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, System.Text.StringBuilder name, int size);

    // Other people signed in to this computer have a Codex of their own. The lists of known ones leave it out as well.
    static HashSet<int> Snapshot(string name) {
      var ids = new HashSet<int>();
      int session;
      using (var self = Process.GetCurrentProcess()) session = self.SessionId;
      foreach (var process in Process.GetProcessesByName(name)) { if (process.SessionId == session) ids.Add(process.Id); process.Dispose(); }
      return ids;
    }

    // Full process snapshots are expensive on busy Windows desktops.
    // After two quiet seconds, check for renewed activity without enumerating
    // the process table on every tick. No input content is read or stored.
    public static bool WaitForNewProcess(string name, int[] known, int timeoutMilliseconds, int pollMilliseconds) {
      var baseline = new HashSet<int>(known ?? new int[0]);
      var watch = Stopwatch.StartNew();
      int tick = Math.Max(pollMilliseconds, 50);
      bool quiet = false;
      long next = 0;
      while (watch.ElapsedMilliseconds < timeoutMilliseconds) {
        bool idle = (DateTime.UtcNow - LastInputUtc()).TotalSeconds > 2;
        if ((quiet && !idle) || watch.ElapsedMilliseconds >= next) {
          foreach (var id in Snapshot(name)) if (!baseline.Contains(id)) return true;
          next = watch.ElapsedMilliseconds + (idle ? 3L * tick : tick);
        }
        quiet = idle;
        long remaining = Math.Min(next, timeoutMilliseconds) - watch.ElapsedMilliseconds;
        if (remaining > 0) Thread.Sleep((int)Math.Min(quiet ? Math.Min(tick, 100) : tick, remaining));
      }
      return false;
    }

    public static void WaitForSession(string root, int timeoutMilliseconds) {
      var state = System.IO.Path.Combine(root, "state.json");
      var recovery = System.IO.Path.Combine(root, "recovery-intent.json");
      var watch = Stopwatch.StartNew();
      while (!System.IO.File.Exists(state) && !System.IO.File.Exists(recovery)) {
        long remaining = timeoutMilliseconds - watch.ElapsedMilliseconds;
        if (remaining <= 0) return;
        Thread.Sleep((int)Math.Min(300, remaining));
      }
    }

    public static int[] CurrentIds(string name) { var ids = Snapshot(name); var result = new int[ids.Count]; ids.CopyTo(result); return result; }

    public static DateTime LastInputUtc() {
      var info = new LastInputInfo(); info.Size = (uint)Marshal.SizeOf(typeof(LastInputInfo));
      if (!GetLastInputInfo(ref info)) return DateTime.UtcNow;
      uint idle = unchecked((uint)Environment.TickCount - info.Time);
      return DateTime.UtcNow.AddMilliseconds(-(double)idle);
    }

    public static bool HasVisibleWindow(int processId) {
      bool found = false;
      bool complete = EnumWindows((window, parameter) => {
        uint owner; GetWindowThreadProcessId(window, out owner);
        if (owner == (uint)processId && IsWindowVisible(window)) { found = true; return false; }
        return true;
      }, IntPtr.Zero);
      return found || !complete;
    }

    // A window of Codex itself, on screen or not: closing the last one only hides it.
    // See CodexProcesses.OwnsWindow in quick-launcher.cs.
    public static bool OwnsWindow(int processId, bool unknown) {
      bool found = false;
      bool complete = EnumWindows((window, parameter) => {
        uint owner; GetWindowThreadProcessId(window, out owner);
        if (owner != (uint)processId || GetWindowTextLength(window) == 0) return true;
        var name = new System.Text.StringBuilder(64);
        GetClassName(window, name, name.Capacity);
        found = name.ToString() == "Chrome_WidgetWin_1";
        return !found;
      }, IntPtr.Zero);
      return found || (!complete && unknown);
    }
  }
}
'@
}

function Get-DreamSkinLastInputUtc {
  Initialize-DreamSkinLaunchGuardProbe
  return [CodexPage.LaunchGuardProbe]::LastInputUtc()
}

function Test-DreamSkinProcessHasVisibleWindow {
  param([int]$ProcessId)
  Initialize-DreamSkinLaunchGuardProbe
  return [CodexPage.LaunchGuardProbe]::HasVisibleWindow($ProcessId)
}

function Test-DreamSkinProcessOwnsWindow {
  # Whatever cannot be found out counts as a window, or as $Unknown.
  param([int]$ProcessId, [bool]$Unknown = $true)
  try { Initialize-DreamSkinLaunchGuardProbe; return [CodexPage.LaunchGuardProbe]::OwnsWindow($ProcessId, $Unknown) } catch { return $Unknown }
}

function Get-DreamSkinSignInUtc {
  # The shell of this session starts right after signing in.
  if (!$script:DreamSkinSignInUtc) {
    $session = [Diagnostics.Process]::GetCurrentProcess().SessionId
    $script:DreamSkinSignInUtc = @(Get-Process -Name sihost, explorer -ErrorAction SilentlyContinue | Where-Object { $_.SessionId -eq $session } |
      ForEach-Object { try { $_.StartTime.ToUniversalTime() } catch { } } | Sort-Object)[0]
  }
  return $script:DreamSkinSignInUtc
}

function Test-DreamSkinSignInLaunch {
  # People can let Windows start Codex when they sign in. It then stays in the
  # background. A connected one would put a window in front of them instead.
  param($Process, $Install, [string]$Entries = 'HKCU:\Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\SystemAppData')
  try {
    if ("$($Process.CommandLine)" -notmatch '^\s*(?:"[^"]+"|\S+)\s*$') { return $false }
    $signIn = Get-DreamSkinSignInUtc
    if (!$signIn -or (ConvertTo-DreamSkinUtcTime $Process.CreationDate) -gt $signIn.AddMinutes(5)) { return $false }
    # Windows keeps the switch for every start entry of a package. 2: on, 4: on by policy.
    return @(Get-ChildItem -LiteralPath ($Entries + '\' + $Install.PackageFamilyName) -ErrorAction Stop | Where-Object { $_.GetValue('State') -in 2, 4 }).Count -gt 0
  } catch { return $false }
}

# The launcher asks the same before it opens one beside it, see InBackground in quick-launcher.cs.
function Test-DreamSkinBackgroundLaunch {
  param($Process, [object[]]$Installs)
  if ((Test-DreamSkinCommandLineToken "$($Process.CommandLine)" '--open-skydive') -or "$($Process.CommandLine)" -cmatch '[\s"]codex://threads/wake/') { return $true }
  $install = @($Installs | Where-Object { Test-DreamSkinPathEqual $_.Executable $Process.ExecutablePath })[0]
  return [bool]($install -and (Test-DreamSkinSignInLaunch $Process $install))
}

function Wait-DreamSkinCodexLaunch {
  # Known: keys of the main processes already seen, see Get-DreamSkinProcessKey.
  # Urgent: see LaunchWatch.
  param([int[]]$KnownProcessIds, [int]$TimeoutMilliseconds, [int]$PollMilliseconds = 300, $Known, [switch]$Urgent)
  if ($TimeoutMilliseconds -le 0) { return $false }
  if ($null -ne $Known -and ('CodexDynamicSkin.LaunchWatch' -as [type])) {
    try { return [CodexDynamicSkin.LaunchWatch]::Wait('ChatGPT.exe', $Known, $TimeoutMilliseconds, [bool]$Urgent) } catch { }
  }
  try {
    Initialize-DreamSkinLaunchGuardProbe
    return [CodexPage.LaunchGuardProbe]::WaitForNewProcess('ChatGPT', [int[]]@($KnownProcessIds), $TimeoutMilliseconds, $PollMilliseconds)
  } catch {
    Start-Sleep -Milliseconds $TimeoutMilliseconds
    return $false
  }
}

# A connected Codex opens its port about a second after it starts, but its first
# page several seconds later. Ask that one port, without the operation lock and
# without looking at every process: the manager and the installer may go first.
function Wait-DreamSkinEndpointReady {
  param([int]$Port, [int]$ProcessId, $Known, [int]$TimeoutMilliseconds)
  $deadline = [datetime]::UtcNow.AddMilliseconds($TimeoutMilliseconds)
  while ([datetime]::UtcNow -lt $deadline) {
    # The older probe also wakes for every helper of the starting Codex, so do not
    # use it here: this wait would end at once, again and again.
    if (!('CodexDynamicSkin.LaunchWatch' -as [type])) { Start-Sleep -Seconds 1 }
    # Somebody has just opened Codex and may well click again.
    elseif (Wait-DreamSkinCodexLaunch -TimeoutMilliseconds 400 -Known $Known -Urgent) { return }
    try {
      if ($ProcessId -gt 0 -and !(Get-Process -Id $ProcessId -ErrorAction SilentlyContinue)) { return }
      # Windows takes seconds to refuse a connection that nobody accepts yet.
      if (@(Get-DreamSkinPortListeners -Port $Port).Count -and @(Get-DreamSkinCdpTargets -Port $Port).Count) { return }
    } catch { return }
  }
}

function Get-DreamSkinCodexProcessIds {
  try {
    Initialize-DreamSkinLaunchGuardProbe
    return @([CodexPage.LaunchGuardProbe]::CurrentIds('ChatGPT'))
  } catch { return @() }
}

function ConvertTo-DreamSkinUtcTime {
  param($Value)
  if ($null -eq $Value -or "$Value" -eq '') { return $null }
  if ($Value -is [datetime]) { return $Value.ToUniversalTime() }
  try { return [datetime]::Parse("$Value", [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::RoundtripKind).ToUniversalTime() } catch { return $null }
}

function Get-DreamSkinNativeLaunchUtc {
  param([string]$StateRoot)
  $path = Join-Path $StateRoot 'native-launch.json'
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { return $null }
  try { return ConvertTo-DreamSkinUtcTime ((Read-DreamSkinUtf8File $path | ConvertFrom-Json).At) } catch { return $null }
}

function Get-DreamSkinLaunchForwardUrl {
  param([string]$CommandLine)
  $match = [regex]::Match("$CommandLine", '(?:^|\s)--single-argument\s+"?(codex://[^\s"]{0,2000})"?\s*$')
  if (-not $match.Success) { return $null }
  $url = $match.Groups[1].Value
  if ($url -cnotmatch '^codex://[A-Za-z0-9\-._~:/?#\[\]@!$&''()*+,;=%]{0,2000}$') { return $null }
  # Codex goes on with a queued task for this one and opens no window. Ending it would interrupt that task.
  if ($url -cmatch '^codex://threads/wake(?:[/?#]|$)') { return $null }
  return $url
}

# Only replace requests that can be replayed exactly. Windows may add one
# update marker before the link. Everything after --single-argument belongs
# to that link, so leave an ambiguous launch in its original process.
# Three more have one fixed form each: a task of the jump list, "Open project"
# in the menu of a folder, and a link to chatgpt.com that Windows hands to Codex.
# Codex writes two tasks, as encodeURIComponent of {"kind":"new-chat"} and of
# {"kind":"chat","accountId":"","conversationId":"","projectId":null} with its ids.
function Get-DreamSkinLaunchRequest {
  param([string]$CommandLine)
  $id = '%22(?:[A-Za-z0-9\-_.!~*''()]|%(?!22|5C)[2-7][0-9A-F]){1,256}%22'
  $task = '%7B%22kind%22%3A%22(?:new-chat%22|chat%22%2C%22accountId%22%3A' + $id + '%2C%22conversationId%22%3A' + $id + '%2C%22projectId%22%3A(?:null|' + $id + '))%7D'
  $fixed = [regex]::Match($CommandLine, '^\s*(?:"[^"]+"|[^\s"]+)\s+(?:(?<shell>--chatgpt-shell=' + $task + ')|--open-project\s+"(?<folder>(?:[A-Za-z]:\\|\\\\[^\\/?.*"<>|\s][^\\/?*"<>|]*\\)[^/?*"<>|\x00-\x1f]*)"|--app-uri-handler\s+--single-argument\s+(?<site>"?)(?<url>https://chatgpt\.com/[A-Za-z0-9\-._~:/?#\[\]@!$&''()*+,;=%]{0,2000})\k<site>)\s*$')
  if ($fixed.Success) {
    $replay = @()
    if ($fixed.Groups['shell'].Success) { $replay = @($fixed.Groups['shell'].Value) }
    elseif ($fixed.Groups['url'].Success) { $replay = @('--app-uri-handler', '--single-argument', $fixed.Groups['url'].Value) }
    else {
      # Backslashes before a quotation mark are written twice, as in "C:\\". One alone would end the folder differently.
      $folder = $fixed.Groups['folder'].Value
      $end = $folder.Length - $folder.TrimEnd('\').Length
      if ($end % 2) { return $null }
      $replay = @('--open-project', $folder.Substring(0, $folder.Length - $end / 2))
    }
    return [pscustomobject]@{ Forward = $true; Replay = $replay }
  }
  $match = [regex]::Match($CommandLine, '^\s*(?:"[^"]+"|[^\s"]+)(?:\s+(?<attempt>--codex-update-attempt=[0-9A-Za-z-]{1,64}))?(?:\s+(?<link>--single-argument\s+(?:"[^"]+"|[^\s"]+)))?\s*$')
  if (!$match.Success) { return $null }
  $forward = Get-DreamSkinLaunchForwardUrl $match.Groups['link'].Value
  if ($match.Groups['link'].Success -and !$forward) { return $null }
  $replay = @($match.Groups['attempt'].Value | Where-Object { $_ })
  if ($forward) { $replay += '--single-argument', $forward }
  return [pscustomobject]@{ Forward = [bool]$forward; Replay = $replay }
}

function Get-DreamSkinLaunchPatience {
  param([string]$CommandLine)
  $request = Get-DreamSkinLaunchRequest $CommandLine
  if ($request -and !$request.Replay.Count) { return $script:DreamSkinLaunchGuardPlainSeconds }
  return $script:DreamSkinLaunchGuardHiddenSeconds
}

# Pure decision function; every input is passed in so tests can cover each rule.
function Get-DreamSkinLaunchGuardDecision {
  param(
    $Process,
    $State,
    [datetime]$Now,
    $NativeLaunchUtc,
    [AllowEmptyCollection()][datetime[]]$History = @(),
    [bool]$Paused,
    # On screen or hidden.
    [bool]$HasWindow,
    # A Codex with the ordinary profile was already running.
    [bool]$HasOwner
  )
  if ($Paused) { return 'paused' }
  if (-not $State) { return 'no-wallpaper' }
  if ("$($Process.CommandLine)" -match '--remote-debugging-port') { return 'connected' }
  $created = ConvertTo-DreamSkinUtcTime $Process.CreationDate
  if (-not $created) { return 'unknown-age' }
  $native = ConvertTo-DreamSkinUtcTime $NativeLaunchUtc
  $age = ($Now.ToUniversalTime() - $created).TotalSeconds
  # CodexPage itself opens Codex without wallpaper after a failed start or a
  # restore. Those launches are intentional and must not be replaced again.
  if ($native -and $created -ge $native.AddSeconds(-2) -and $created -le $native.AddSeconds(30)) { return 'intentional-native' }
  # Clicking the icon again starts a process that only hands the click to the
  # running Codex. Replacing it would open a second Codex beside the first. Such a
  # process is gone in a moment and never shows a window; anything else is in use.
  if ($HasOwner) { return $(if (!$HasWindow -and $age -ge 0 -and $age -le $script:DreamSkinLaunchGuardHiddenSeconds) { 'handoff' } else { 'in-use' }) }
  $recent = @($History | Where-Object { $_.ToUniversalTime() -gt $Now.ToUniversalTime().Subtract($script:DreamSkinLaunchGuardWindow) })
  if ($recent.Count -ge $script:DreamSkinLaunchGuardLimit) { return 'throttled' }
  # Keyboard and mouse are no sign of use. Windows only tells when they were used last,
  # not where, and the hand that clicked the icon usually still moves the mouse. Without
  # a window of its own, nothing can have gone to this Codex. With one it is never closed.
  if ($age -lt 0 -or $age -gt (Get-DreamSkinLaunchPatience $Process.CommandLine) -or $HasWindow) { return 'in-use' }
  if ([string]::IsNullOrWhiteSpace($Process.CommandLine) -or
      $Process.CommandLine -match '(?i)--(?:remote-debugging|user-data-dir|profile-directory|type[= ])') { return 'other-profile' }
  # Anything else, such as a file, a profile or an option of a newer Codex, could get lost.
  if (!(Get-DreamSkinLaunchRequest $Process.CommandLine)) { return 'other-profile' }
  return 'replace'
}

function Write-DreamSkinLaunchGuardLog {
  param([string]$LogDirectory, [string]$Message, [string]$Name = 'launch-guard.log')
  try {
    $path = Join-Path $LogDirectory $Name
    if ((Test-Path -LiteralPath $path -PathType Leaf) -and (Get-Item -LiteralPath $path -ErrorAction Stop).Length -ge 256KB) {
      Move-Item -LiteralPath $path -Destination ($path + '.1') -Force -ErrorAction Stop
    }
    [IO.File]::AppendAllText($path, [datetime]::UtcNow.ToString('o') + ' ' + $Message.Replace("`r", ' ').Replace("`n", ' ') + [Environment]::NewLine)
  } catch { }
}

function Test-DreamSkinWallpaperSourceMissing {
  # Only a definite answer counts. A sleeping disk must not hold up the launch,
  # and a file that is busy for a moment gets a second chance.
  param([string]$StateRoot)
  try {
    if ([CodexDynamicSkin.QuickOpen]::CheckSources($StateRoot, 800) -ne 0) { return $false }
    Start-Sleep -Milliseconds 300
    return [CodexDynamicSkin.QuickOpen]::CheckSources($StateRoot, 800) -eq 0
  } catch { return $false }
}

function Test-DreamSkinArgumentsDropped {
  # The command line of a process is fixed when it starts. Only a readable one
  # without the port proves that Windows did not pass the arguments on.
  param([int]$ProcessId, [int]$Port)
  if ($ProcessId -le 0) { return $false }
  $row = @(Get-DreamSkinCodexSnapshot | Where-Object { [int]$_.ProcessId -eq $ProcessId })[0]
  return [bool]($row -and $row.CommandLine -and !(Test-DreamSkinCommandLineToken $row.CommandLine "--remote-debugging-port=$Port"))
}

function Test-DreamSkinActivationDropsArguments {
  # Noted by the launcher or the guard for one version of Codex.
  param([string]$StateRoot, $Install)
  try { return (Test-DreamSkinPathEqual ([IO.File]::ReadAllText((Join-Path $StateRoot 'activation-arguments-dropped.txt')).Trim()) $Install.Executable) } catch { return $false }
}

# Codex that is opened again with the same profile hands over to the one that runs, and that one shows its window.
function Show-DreamSkinWallpaperWindow {
  param([string]$StateRoot, $Codex, [int]$Port, [string]$ProfilePath, [AllowEmptyCollection()][string[]]$Request = @())
  $arguments = @('--remote-debugging-address=127.0.0.1', "--remote-debugging-port=$Port", "--user-data-dir=$ProfilePath") + $Request
  # Without its arguments, an activation shows or opens a Codex without the wallpaper instead. Windows 10 does not let
  # the program itself start: there it was an activation with its arguments that opened this one, and the note is old.
  if (Test-DreamSkinActivationDropsArguments $StateRoot $Codex) {
    try { $null = Start-DreamSkinCodexDirect -Codex $Codex -Arguments $arguments; return }
    catch { if ((Get-DreamSkinDirectLaunchFailureKind -Exception $_.Exception) -ne 'access-denied') { throw } }
  }
  $null = Start-DreamSkinCodex -Codex $Codex -Arguments $arguments
}

function Test-DreamSkinUpdateGateBusy {
  param([string]$StateRoot)
  try {
    $gate = [IO.File]::Open((Join-Path $StateRoot '.update-gate'), [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::ReadWrite)
    $gate.Dispose()
    return $false
  } catch { return $true }
}

function Get-DreamSkinGuardUtcNow { return [DateTime]::UtcNow }

function Stop-DreamSkinUnconnectedCodex {
  # MainOnly: the caller opens another profile and does not have to wait until
  # the last helper of this one is gone.
  param($Process, [object[]]$Processes, [switch]$MainOnly)
  # Pin each process handle before checking identity so a reused PID cannot
  # redirect the operation. A child without a verifiable identity is left alone.
  $mainId=[int]$Process.ProcessId
  $created = ConvertTo-DreamSkinUtcTime $Process.CreationDate
  if (!$created) { return $false }
  $children = @()
  foreach ($child in $Processes) {
    if ([int]$child.ParentProcessId -ne $mainId -or !(Test-DreamSkinPathEqual $child.ExecutablePath $Process.ExecutablePath)) { continue }
    $since = ConvertTo-DreamSkinUtcTime $child.CreationDate
    # Older than its parent: that was another process with the same number.
    if ($since -and $since -lt $created) { continue }
    # Codex starts only helpers from its own program. Anything else may be the Codex that follows it.
    if (!$since -or !(Test-DreamSkinHelperCommandLine $child.CommandLine -Known)) { return $false }
    $children += $child
  }
  $pinned = @()
  try {
    foreach ($candidate in @($Process) + $children) {
      $live = Get-Process -Id ([int]$candidate.ProcessId) -ErrorAction SilentlyContinue
      if (!$live) {
        if ($candidate.ProcessId -eq $mainId) { return $false }
        continue
      }
      $pinned += $live
      $expected = ConvertTo-DreamSkinUtcTime $candidate.CreationDate
      $null = $live.Handle
      if (!$expected -or [Math]::Abs(($live.StartTime.ToUniversalTime() - $expected).TotalMilliseconds) -gt 10 -or
          !(Test-DreamSkinPathEqual $live.Path $candidate.ExecutablePath)) { return $false }
    }
    $age = ((Get-DreamSkinGuardUtcNow) - $created).TotalSeconds
    if ($age -lt 0 -or $age -gt (Get-DreamSkinLaunchPatience $Process.CommandLine)) { return $false }
    # The app might have got its first window since the monitor sampled it. Fail
    # closed on every ambiguous observation, and look at the main process last,
    # right before it is stopped.
    foreach ($live in @($pinned | Select-Object -Skip 1) + $pinned[0]) {
      if ((Test-DreamSkinProcessHasVisibleWindow $live.Id) -or (Test-DreamSkinProcessOwnsWindow $live.Id)) { return $false }
    }
    if ($pinned[0].HasExited) { return $false }
    Stop-Process -InputObject $pinned[0] -Force -ErrorAction Stop
    foreach ($live in $pinned | Select-Object -Skip 1) {
      # Once the browser exits, a child racing to exit must not cancel
      # the replacement and leave the user with no window.
      try { if (!$live.HasExited) { Stop-Process -InputObject $live -Force -ErrorAction SilentlyContinue } } catch { }
    }
    if ($MainOnly -and $pinned[0] -is [Diagnostics.Process]) {
      # The same handle tells at once when it is gone, and whether it was stopped
      # here. A process that had already finished handed its click to another one.
      if ($pinned[0].WaitForExit(3000) -and $pinned[0].ExitCode -ne -1) { return $false }
      # Stopped, but still being torn down: the connected Codex must follow anyway.
      return $true
    }
  } catch { return $false }
  finally {
    foreach ($live in $pinned) {
      if ($live -is [IDisposable]) { $live.Dispose() }
    }
  }
  # Wait for the browser process and its children so that a check for remaining
  # processes does not see a half-closed instance.
  $ids = @([int]$Process.ProcessId) + @($children | ForEach-Object { [int]$_.ProcessId })
  $deadline = [datetime]::UtcNow.AddSeconds(5)
  while ([datetime]::UtcNow -lt $deadline) {
    if (-not @($ids | Where-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue }).Count) { return $true }
    Start-Sleep -Milliseconds 100
  }
  return -not (Get-Process -Id ([int]$Process.ProcessId) -ErrorAction SilentlyContinue)
}

# Opens the connected Codex right away: the user just clicked an icon and is
# waiting for a window. The monitor attaches the wallpaper itself afterwards.
# Another PowerShell would compete with the starting Codex for 10 to 20 s.
function Start-DreamSkinLaunchGuardConnection {
  # Replay: what the replaced launch asked for. It must stay last.
  param([string]$StateRoot, [AllowNull()][string[]]$Replay, $Install, $State, $Managed)
  $port = 0
  # A connected Codex may still run in the background. Its profile lock then
  # receives this request, and only its own port ever answers.
  if ($Managed) { $port = $Managed.Port }
  elseif ($State.port -and [int]$State.port -ge 1024 -and (Test-DreamSkinPortAvailable -Port ([int]$State.port))) { $port = [int]$State.port }
  if (-not $port) { $port = Select-DreamSkinRandomPort }
  $arguments = @('--remote-debugging-address=127.0.0.1', "--remote-debugging-port=$port", ('--user-data-dir=' + (Join-Path $StateRoot 'cdp-profile')))
  if ($Replay) { $arguments += $Replay }
  $opened = Start-DreamSkinCodex -Codex $Install -Arguments $arguments
  return [pscustomobject]@{ Port = $port; ProcessId = [int]"$(@($opened)[-1])" }
}

# Two clicks in a row start two processes with the same request. An ordinary Codex in the background
# would take the second click and show its window. The one that opens now answers both.
function Stop-DreamSkinSecondClick {
  param([string]$StateRoot, $State, $Process, $Request, [hashtable]$Guard, [string]$LogDirectory)
  try {
    $created = ConvertTo-DreamSkinUtcTime $Process.CreationDate
    $processes = @(Get-DreamSkinCodexSnapshot)
    foreach ($other in @(Get-DreamSkinCodexMainProcesses $processes)) {
      $key = "$($other.ProcessId)|$($other.CreationDate)"
      $since = ConvertTo-DreamSkinUtcTime $other.CreationDate
      $same = Get-DreamSkinLaunchRequest $other.CommandLine
      # -ceq takes two spellings of one letter for the same. As names of folders they are two.
      if ($Guard.Seen.ContainsKey($key) -or ($Guard.UnknownAge -and $Guard.UnknownAge[[int]$other.ProcessId]) -or
          !$since -or [Math]::Abs(($since - $created).TotalSeconds) -gt 2 -or
          !$same -or ![string]::Equals(($same.Replay -join "`n"), ($Request.Replay -join "`n")) -or !(Test-DreamSkinPathEqual $other.ExecutablePath $Process.ExecutablePath) -or
          (Get-DreamSkinLaunchGuardDecision -Process $other -State $State -Now (Get-DreamSkinGuardUtcNow) -NativeLaunchUtc (Get-DreamSkinNativeLaunchUtc $StateRoot)) -ne 'replace' -or
          !(Stop-DreamSkinUnconnectedCodex $other $processes -MainOnly)) { continue }
      $Guard.Seen[$key] = 'again'
      Write-DreamSkinLaunchGuardLog $LogDirectory "pid=$($other.ProcessId) decision=again"
    }
  } catch { }
}

# Record unknown birth times as soon as a snapshot succeeds, before Store
# discovery or other fallible work. A later read must not turn a process
# of uncertain age into a new launch. Only a full snapshot can clear an ID.
function Protect-DreamSkinUnknownLaunchAges {
  param([hashtable]$Guard, [object[]]$Processes)
  if (!$Guard.UnknownAge) { $Guard.UnknownAge = @{} }
  foreach ($process in $Processes) {
    if ($process.CreationDate -isnot [datetime] -and !(ConvertTo-DreamSkinUtcTime $process.CreationDate)) {
      $Guard.UnknownAge[[int]$process.ProcessId] = $true
    }
  }
}

# Called by the monitor while it holds the operation lock, so no apply,
# restore or start is in progress at the same time.
function Invoke-DreamSkinLaunchGuard {
  param(
    [string]$StateRoot,
    $State,
    [object[]]$Installs,
    [object[]]$Processes,
    [hashtable]$Guard,
    [string]$LogDirectory,
    [datetime]$Now = [datetime]::UtcNow
  )
  if (-not $Guard.ContainsKey('Seen')) { $Guard.Seen = @{} }
  if (-not $Guard.ContainsKey('History')) { $Guard.History = @() }
  if (-not $Guard.ContainsKey('Redirects')) { $Guard.Redirects = @() }
  $Guard.Recheck = $false
  # This guard is also called directly, without the outer monitor loop.
  Protect-DreamSkinUnknownLaunchAges $Guard $Processes
  # The monitor has finished validating the keys and IDs by this point.
  foreach ($id in @($Guard.UnknownAge.Keys)) {
    if ($Processes.ProcessId -notcontains $id) { $Guard.UnknownAge.Remove($id) }
  }
  $registered = @($Processes | Where-Object { $p = $_; @($Installs | Where-Object { Test-DreamSkinPathEqual $_.Executable $p.ExecutablePath }).Count -gt 0 })
  # Helpers of a Codex that is just closing have lost their parent. They are no launches.
  $main = @(Get-DreamSkinCodexMainProcesses $registered | Where-Object { "$($_.CommandLine)" -notmatch '--remote-debugging-port' -and !(Test-DreamSkinHelperCommandLine $_.CommandLine) })
  $managed = @(Get-DreamSkinManagedMain -StateRoot $StateRoot -Processes $registered | Sort-Object { $_.Process.CreationDate })[0]
  # Windows can notify the monitor before the path and arguments are readable.
  # An incomplete snapshot can only schedule a short recheck, never a launch.
  $unknown = @(if (@($Processes | Where-Object { !$_.ExecutablePath }).Count) {
    Get-DreamSkinCodexMainProcesses $Processes | Where-Object { !$_.ExecutablePath }
  })
  $live = @{}
  if (!$Guard.Details) { $Guard.Details = @{} }
  foreach ($process in ($main + $unknown)) {
    $key = "$($process.ProcessId)|$($process.CreationDate)"
    $live[$key] = $true
    if ($Guard.UnknownAge[[int]$process.ProcessId]) { $Guard.Seen[$key] = 'unknown-age' }
  }
  foreach ($key in @($Guard.Seen.Keys)) { if (-not $live.ContainsKey($key)) { $Guard.Seen.Remove($key) } }
  foreach ($key in @($Guard.Details.Keys)) { if (-not $live.ContainsKey($key)) { $Guard.Details.Remove($key) } }
  # Somebody has opened the Codex that Windows started. From now on a click means that one.
  # After signing in, the monitor often comes late and has noted something else than 'startup'.
  # What Skydive shows on the screen by itself is no sign of that.
  foreach ($process in $main) {
    $key = "$($process.ProcessId)|$($process.CreationDate)"
    if ($Guard.Seen[$key] -and $Guard.Seen[$key] -ne 'shown' -and !(Test-DreamSkinCommandLineToken "$($process.CommandLine)" '--open-skydive') -and
        (Test-DreamSkinProcessHasVisibleWindow ([int]$process.ProcessId))) { $Guard.Seen[$key] = 'shown' }
  }
  $result = $null
  foreach ($process in ($main + $unknown)) {
    $key = "$($process.ProcessId)|$($process.CreationDate)"
    if ($Guard.Seen.ContainsKey($key)) { continue }
    if (!$process.ExecutablePath -or [string]::IsNullOrWhiteSpace($process.CommandLine)) {
      $created = ConvertTo-DreamSkinUtcTime $process.CreationDate
      $age = if ($created) { ($Now.ToUniversalTime() - $created).TotalSeconds }
      $safeToWait = $State -and $created -and $age -ge 0 -and $age -lt 3 -and $Guard.Details[$key] -lt 6 -and
        ![IO.File]::Exists((Join-Path $StateRoot 'paused'))
      if ($safeToWait) {
        try {
          $safeToWait = !(Test-DreamSkinProcessHasVisibleWindow ([int]$process.ProcessId)) -and
                        !(Test-DreamSkinProcessOwnsWindow ([int]$process.ProcessId))
        } catch { $safeToWait = $false }
      }
      if ($safeToWait) { $Guard.Details[$key]++; $Guard.Recheck = $true }
      else { $Guard.Seen[$key] = 'unidentified' }
      continue
    }
    # A later complete snapshot goes through every original eligibility check.
    $install = @($Installs | Where-Object { Test-DreamSkinPathEqual $_.Executable $process.ExecutablePath })[0]
    if ($State -and $State.codexPackageFamilyName -and $install.PackageFamilyName -cne $State.codexPackageFamilyName) {
      $Guard.Seen[$key] = 'other-package'; continue
    }
    $paused = Test-Path -LiteralPath (Join-Path $StateRoot 'paused')
    $window = $true
    try { $window = (Test-DreamSkinProcessHasVisibleWindow ([int]$process.ProcessId)) -or (Test-DreamSkinProcessOwnsWindow ([int]$process.ProcessId)) } catch { }
    # An older process with the ordinary profile owns that profile. An unreadable
    # command line counts as one: it is never safe to assume that nobody is there.
    # With a connected Codex beside it, the click belongs to that one, and nothing
    # new is opened.
    $created = ConvertTo-DreamSkinUtcTime $process.CreationDate
    $older = @(if ($created) { $Processes | Where-Object {
        $other = $_
        $since = ConvertTo-DreamSkinUtcTime $other.CreationDate
        $since -and $since -lt $created -and "$($other.CommandLine)" -notmatch '(?i)(?:^|\s)"?--(?:type|user-data-dir)=' -and
          ("$($other.ExecutablePath)" -match '(?i)\\WindowsApps\\OpenAI\.Codex_[^\\]+\\app\\ChatGPT\.exe$' -or
            @($Installs | Where-Object { Test-DreamSkinPathEqual $_.Executable $other.ExecutablePath }).Count)
      } })
    # One that Windows or Skydive started in the background has its window hidden from the
    # beginning. Nobody means that one by a click, and what it does there must not be
    # disturbed. Without such a start, a hidden window is one that somebody has closed. As
    # soon as a window was shown, it is one like any other, and so is one that may only be
    # starting.
    $background = [int[]]@($older | Where-Object {
        $seen = $Guard.Seen["$($_.ProcessId)|$($_.CreationDate)"]
        $quiet = $seen -ne 'shown' -and ($seen -eq 'startup' -or (Test-DreamSkinBackgroundLaunch $_ $Installs))
        $patience = if ($quiet) { 20 } else { 60 }
        (ConvertTo-DreamSkinUtcTime $_.CreationDate) -lt $created.AddSeconds(-$patience) -and
          !(Test-DreamSkinProcessHasVisibleWindow ([int]$_.ProcessId)) -and ($quiet -or !(Test-DreamSkinProcessOwnsWindow ([int]$_.ProcessId)))
      } | ForEach-Object { $_.ProcessId })
    $owner = $older.Count -gt $background.Count
    # A second click can be delivered to an older window whose path or
    # creation time is temporarily unreadable. Wait for that handoff.
    $possibleOwner = ($Guard.UnknownAge.Count -and @($main | Where-Object { $Guard.UnknownAge[[int]$_.ProcessId] }).Count) -or
      @($unknown | Where-Object {
        $since = ConvertTo-DreamSkinUtcTime $_.CreationDate
        (!$since -or $since -le $created) -and !(Test-DreamSkinHelperCommandLine $_.CommandLine)
      }).Count -gt 0
    [datetime[]]$history = @()
    if (!$managed) { $history = @($Guard.History) }
    $decision = Get-DreamSkinLaunchGuardDecision -Process $process -State $State -Now $Now `
      -NativeLaunchUtc (Get-DreamSkinNativeLaunchUtc $StateRoot) -History $history -Paused $paused `
      -HasWindow $window -HasOwner ($possibleOwner -or ($owner -and !$managed))
    if ($decision -eq 'handoff') {
      # Normally gone within a second. If the older Codex was just closing, this
      # one stays and becomes an ordinary launch, so look again soon.
      $Guard.Recheck = $true
      $result = [pscustomobject]@{ Decision = $decision; ProcessId = $process.ProcessId; At = $Now.ToString('o') }
      continue
    }
    # Windows starts it once. When that one has ended, whoever opens Codex is a person.
    $signIn = $decision -in 'replace', 'in-use' -and !$Guard.SignIn -and !$managed -and !$older.Count -and (Test-DreamSkinSignInLaunch $process $install)
    if ($signIn) { $Guard.SignIn = $true }
    if ($decision -eq 'replace') {
      if ($signIn) { $decision = 'startup' }
      elseif (Test-DreamSkinUpdateGateBusy $StateRoot) { $decision = 'updating' }
      elseif (Test-DreamSkinActivationDropsArguments $StateRoot $install) { $decision = 'arguments-dropped' }
      # Nothing could be shown. Keep the window the user just opened; the source,
      # often a Steam folder on another disk, may be back for the next launch.
      elseif (!$managed -and (Test-DreamSkinWallpaperSourceMissing $StateRoot)) { $decision = 'source-missing' }
      elseif ($managed -and @($Guard.Redirects | Where-Object { $_ -gt $Now.ToUniversalTime().Subtract($script:DreamSkinLaunchGuardWindow) }).Count -ge 10) { $decision = 'throttled' }
    }
    $Guard.Seen[$key] = $decision
    if ($decision -ne 'replace') {
      Write-DreamSkinLaunchGuardLog $LogDirectory ("pid=$($process.ProcessId) decision=$decision")
      $result = [pscustomobject]@{ Decision = $decision; ProcessId = $process.ProcessId; At = $Now.ToString('o') }
      continue
    }
    $request = Get-DreamSkinLaunchRequest $process.CommandLine
    if (!$request) { continue }
    if (-not (Stop-DreamSkinUnconnectedCodex $process $Processes -MainOnly)) {
      $Guard.Seen[$key] = 'stop-failed'
      Write-DreamSkinLaunchGuardLog $LogDirectory ("pid=$($process.ProcessId) decision=stop-failed")
      $result = [pscustomobject]@{ Decision = 'stop-failed'; ProcessId = $process.ProcessId; At = $Now.ToString('o') }
      continue
    }
    Stop-DreamSkinSecondClick $StateRoot $State $process $request $Guard $LogDirectory
    # Bringing a running, connected Codex to the front is not another restart.
    if ($managed) { $Guard.Redirects = @(@($Guard.Redirects | Select-Object -Last 20) + $Now.ToUniversalTime()) }
    else { $Guard.History = @(@($Guard.History) + $Now.ToUniversalTime()) }
    try {
      $opened = Start-DreamSkinLaunchGuardConnection -StateRoot $StateRoot -Replay $request.Replay -Install $install -State $State -Managed $managed
      $decision = if ($managed) { 'redirected' } else { 'replaced' }
      $elapsed = [long]([datetime]::UtcNow - $created).TotalMilliseconds
      if (!$managed -and (Test-DreamSkinArgumentsDropped -ProcessId $opened.ProcessId -Port $opened.Port)) {
        # This Codex would be replaced again and again. Leave it alone from now on.
        try { [IO.File]::WriteAllText((Join-Path $StateRoot 'activation-arguments-dropped.txt'), "$($install.Executable)") } catch { }
        $decision = 'arguments-dropped'
      }
      Write-DreamSkinLaunchGuardLog $LogDirectory ("pid=$($process.ProcessId) decision=$decision forward=$($request.Forward) port=$($opened.Port) noticed=$([long]($Now.ToUniversalTime() - $created).TotalMilliseconds)ms after=${elapsed}ms")
      $result = [pscustomobject]@{ Decision = $decision; ProcessId = $process.ProcessId; At = $Now.ToString('o'); Port = $opened.Port }
      if ($decision -ne 'arguments-dropped') { $Guard.Opened = @{ ProcessId = $opened.ProcessId; At = [datetime]::UtcNow; Install = $install; Replay = $request.Replay; Handed = [bool]$managed; Again = $false; Beside = $background } }
    } catch {
      # Never leave the user without Codex: open it the ordinary way. An activation
      # can also report an error although Windows is already starting the program.
      Write-DreamSkinLaunchGuardLog $LogDirectory ("pid=$($process.ProcessId) decision=start-failed error=$($_.Exception.Message)")
      try {
        # One with the wallpaper runs already: ask for its window once more.
        if ($managed) { $null = Start-DreamSkinLaunchGuardConnection -StateRoot $StateRoot -Replay $request.Replay -Install $install -State $State -Managed $managed }
        elseif ($install -and !@(Get-DreamSkinRunningCodex $install -Except $background).Count) {
          $null = Start-DreamSkinCodex -Codex $install -Arguments @($request.Replay)
        }
      } catch { Write-DreamSkinLaunchGuardLog $LogDirectory 'decision=second-start-failed' }
      $result = [pscustomobject]@{ Decision = 'start-failed'; ProcessId = $process.ProcessId; At = $Now.ToString('o') }
    }
    break
  }
  return $result
}

# PowerShell takes 0.8 s for the first replacement and 0.2 s for the next ones. Most days have only
# one or two, so practise before the first click comes. Windows numbers processes in steps of four:
# number 2 does not exist, and without it the guard ends before it closes or opens anything.
function Initialize-DreamSkinLaunchGuard {
  param([string]$StateRoot, $State, [object[]]$Installs)
  $program = $Installs[0].Executable
  $nobody = [pscustomobject]@{ ProcessId = 2; ParentProcessId = 0; ExecutablePath = $program; CommandLine = "`"$program`""; CreationDate = [datetime]::Now }
  $null = Test-DreamSkinSignInLaunch $nobody $Installs[0]
  $null = Invoke-DreamSkinLaunchGuard -StateRoot $StateRoot -State $State -Installs $Installs -Processes @($nobody) -Guard @{ SignIn = $true } -LogDirectory ''
}

# Main processes of any Codex. An update moves the program to another folder, and a
# process that is just starting or ending may not tell its path. Every doubt counts
# as a running Codex: a second window is worse than a click that has to be repeated.
# Except: Codex in the background that never had a window.
function Get-DreamSkinRunningCodex {
  param($Install, [AllowEmptyCollection()][object[]]$Processes = @(Get-DreamSkinCodexSnapshot), [int[]]$Except = @())
  return @($Processes | Where-Object { $Except -notcontains [int]$_.ProcessId -and !(Test-DreamSkinHelperCommandLine $_.CommandLine) -and (!$_.ExecutablePath -or
        "$($_.ExecutablePath)" -match '(?i)\\WindowsApps\\OpenAI\.Codex_[^\\]+\\app\\ChatGPT\.exe$' -or (Test-DreamSkinPathEqual $_.ExecutablePath $Install.Executable)) })
}

# The guard stopped what the user had opened, so it also answers for the window. A
# Codex that is just closing takes a request with it, and a new one can end at once.
# Open it again then, first connected, after that the ordinary way. A window that
# was seen ends this duty: from then on only the user closes it.
function Restore-DreamSkinLostLaunch {
  param([string]$StateRoot, $State, [object[]]$Processes, [hashtable]$Guard, [string]$LogDirectory)
  $opened = $Guard.Opened
  if (!$opened) { return }
  $age = ([datetime]::UtcNow - $opened.At).TotalSeconds
  $main = @(Get-DreamSkinRunningCodex $opened.Install $Processes -Except @($opened.Beside | Where-Object { $_ }))
  if ($main.Count) {
    # Handing a click over needs a moment longer until it is known who stays.
    $shown = @($main | Where-Object { Test-DreamSkinProcessHasVisibleWindow ([int]$_.ProcessId) }).Count
    if ($age -gt 15 -or ($shown -and (!$opened.Handed -or $age -gt 3))) { $Guard.Opened = $null }
    return
  }
  if ($age -gt 15 -or (Test-Path -LiteralPath (Join-Path $StateRoot 'paused')) -or (Test-DreamSkinUpdateGateBusy $StateRoot)) { $Guard.Opened = $null; return }
  if (!$opened.Again) {
    try {
      $next = Start-DreamSkinLaunchGuardConnection -StateRoot $StateRoot -Replay $opened.Replay -Install $opened.Install -State $State
      $opened.ProcessId = $next.ProcessId; $opened.At = [datetime]::UtcNow; $opened.Again = $true; $opened.Handed = $false
      Write-DreamSkinLaunchGuardLog $LogDirectory "decision=reopened port=$($next.Port)"
      return $next
    } catch { Write-DreamSkinLaunchGuardLog $LogDirectory 'decision=connected-retry-failed' }
  }
  $Guard.Opened = $null
  try {
    # Activation can report a failure while Windows is already opening the app.
    if (@(Get-DreamSkinRunningCodex $opened.Install -Except @($opened.Beside | Where-Object { $_ })).Count) { return }
    $null = Start-DreamSkinCodex -Codex $opened.Install -Arguments @($opened.Replay | Where-Object { $_ })
    Write-DreamSkinLaunchGuardLog $LogDirectory 'decision=reopened-plain'
  } catch {
    Write-DreamSkinLaunchGuardLog $LogDirectory "decision=reopen-failed error=$($_.Exception.Message)"
  }
}

function Remove-DreamSkinOrphanWatchers {
  [CmdletBinding(DefaultParameterSetName='All')]
  param(
    [Parameter(Mandatory,Position=0)][string]$StateRoot,
    [Parameter(Mandatory,ParameterSetName='Endpoint')][ValidateRange(1024,65535)][int]$TargetPort,
    [Parameter(Mandatory,ParameterSetName='Endpoint')][ValidateNotNullOrEmpty()][string]$TargetBrowserId
  )
  $scoped = $PSCmdlet.ParameterSetName -eq 'Endpoint'
  $path = Join-Path $StateRoot 'multi-instance-status.json'
  $status = Read-DreamSkinStateDocument -Path $path -InstanceStatus
  Resolve-DreamSkinArchivedHelpers -StateRoot $StateRoot -TargetPort $TargetPort -TargetBrowserId $TargetBrowserId
  if (!$status) { return }
  foreach ($orphan in @($status.Workers)) {
    if (-not $orphan.Id -or -not $orphan.StartedAt -or -not $orphan.Port -or -not $orphan.BrowserId) { continue }
    if ($scoped -and ("$($orphan.Port)" -cne "$TargetPort" -or "$($orphan.BrowserId)" -cne $TargetBrowserId)) { continue }
    $startedAt = $orphan.StartedAt
    if ($startedAt -is [datetime]) { $startedAt = $startedAt.ToUniversalTime().ToString('o') }
    try {
      $null = Stop-DreamSkinRecordedInjector -State ([pscustomobject]@{
          injectorPid = $orphan.Id; injectorStartedAt = $startedAt; port = $orphan.Port; browserId = $orphan.BrowserId
          nodePath = (Join-Path $StateRoot 'engine/runtime/node/node.exe'); injectorPath = (Join-Path $PSScriptRoot 'injector.mjs')
        })
    } catch {
      # Never start a competing writer if a live owner's identity is uncertain.
      if ($scoped) { throw }
      Write-Warning ('Unverified orphan was preserved: ' + $_.Exception.Message)
    }
  }
}

function Write-DreamSkinMonitorError {
  param([string]$LogDirectory, [string]$Message)
  try {
    $path = Join-Path $LogDirectory 'monitor-error.log'
    if ((Test-Path -LiteralPath $path -PathType Leaf) -and (Get-Item -LiteralPath $path -ErrorAction Stop).Length -ge 1MB) {
      Move-Item -LiteralPath $path -Destination ($path + '.1') -Force -ErrorAction Stop
    }
    $entry = $Message.Replace("`r", ' ').Replace("`n", ' ')
    if ($entry.Length -gt 8192) { $entry = $entry.Substring(0, 8192) }
    [IO.File]::AppendAllText($path, [datetime]::UtcNow.ToString('o') + ' ' + $entry + [Environment]::NewLine)
  } catch { }
}

# Removes files that earlier versions left behind indefinitely (review item 3.2).
function Invoke-DreamSkinStateCleanup {
  param([string]$StateRoot)
  $retainedRemoved = 0
  try {
    $legacyNotice = Join-Path $StateRoot 'update-recovery-notice.json'
    if (Test-Path -LiteralPath $legacyNotice -PathType Leaf) { Remove-Item -LiteralPath $legacyNotice -Force -ErrorAction SilentlyContinue }
    $cleanup = Join-Path $PSScriptRoot 'state-cleanup.ps1'
    if (Test-Path -LiteralPath $cleanup -PathType Leaf) {
      . $cleanup
      $retainedRemoved = Remove-DreamSkinExpiredStateFiles -StateRoot $StateRoot
    }
  } catch { }
  return $retainedRemoved
}

function Test-DreamSkinMediaChangeInProgress {
  # The manager releases the operation lock to start the engine, but owns
  # MediaManager through commit/rollback. Never wait on it under Operation.
  $mutex = [Threading.Mutex]::new($false, (Get-DreamSkinMediaManagerMutexName))
  $acquired = $false
  try {
    try { $acquired = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $acquired = $true }
    return -not $acquired
  } finally {
    if ($acquired) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
  }
}

# Node belongs to this installation, but it is only started after its signature
# was checked. Hashing 90 MB takes seconds, so remember which file was checked.
function Get-DreamSkinFileStamp {
  param([string]$Path)
  $file = [IO.FileInfo]::new($Path)
  if ($file.Exists) { return "$($file.Length)|$($file.CreationTimeUtc.Ticks)|$($file.LastWriteTimeUtc.Ticks)" }
}

# Checks ahead of time and beside the watch: right after signing in, somebody may
# open Codex while this is still reading.
function Start-DreamSkinMonitorNodeCheck {
  param([string]$Path, [hashtable]$Trust)
  $stamp = Get-DreamSkinFileStamp $Path
  if (!$stamp -or $Trust.Stamp -ceq $stamp -or $Trust.Check) { return }
  $shell = [powershell]::Create()
  $null = $shell.AddScript('param($Module,$Path) $ErrorActionPreference="Stop"; . $Module; Assert-DreamSkinTrustedNodeImage -Path $Path; "trusted"').AddArgument((Join-Path $PSScriptRoot 'common-windows.ps1')).AddArgument($Path)
  $Trust.Check = @{ Shell = $shell; Stamp = $stamp; Result = $shell.BeginInvoke() }
}

function Assert-DreamSkinMonitorNode {
  param([string]$Path, [hashtable]$Trust)
  $stamp = Get-DreamSkinFileStamp $Path
  if (!$stamp -or $Trust.Stamp -ceq $stamp) { return }
  $check = $Trust.Check; $Trust.Check = $null
  if ($check) {
    # Finished or nearly so. Anything but the expected answer is asked again below.
    try { if (@($check.Shell.EndInvoke($check.Result)) -ccontains 'trusted' -and $check.Stamp -ceq $stamp) { $Trust.Stamp = $stamp } } catch { } finally { $check.Shell.Dispose() }
    if ($Trust.Stamp -ceq $stamp) { return }
  }
  Assert-DreamSkinTrustedNodeImage -Path $Path
  $Trust.Stamp = $stamp
}

# The start script repairs the active theme and refreshes the built-in one after an
# update. People who always open Codex from the Start menu never run that script.
function Repair-DreamSkinActiveTheme {
  param([string]$StateRoot)
  if (-not (Get-Command Initialize-DreamSkinThemeStore -ErrorAction SilentlyContinue)) { return }
  $engine = Split-Path $PSScriptRoot -Parent
  try {
    # Two small files show whether anything has to be done. The full check starts Node several times.
    $active = Read-DreamSkinUtf8File (Join-Path $StateRoot 'active-theme/theme.json')
    $bundled = Read-DreamSkinUtf8File (Join-Path $engine 'assets/theme.json')
    if ($active -ceq $bundled -or ($active | ConvertFrom-Json).id -cne ($bundled | ConvertFrom-Json).id) { return }
  } catch { }
  $null = Initialize-DreamSkinThemeStore -SkillRoot $engine -StateRoot $StateRoot
}

# Attaches the wallpaper to the connected Codex of this installation and records
# it as the current session, exactly like the start script after its own launch.
# The manager, restore and upgrades all rely on that record. The caller holds the
# operation lock and has just verified the endpoint.
function Connect-DreamSkinManagedSession {
  # Worker: a watcher of this monitor that already shows the wallpaper in this window.
  # It was started with the same arguments and only has to be recorded.
  param([string]$StateRoot, $State, $Endpoint, [string]$Node, [string]$Injector, [bool]$Video, $Worker)
  $null = Stop-DreamSkinRecordedInjector -State $State
  $arguments = @((ConvertTo-DreamSkinProcessArgument $Injector), '--watch', '--port', [string]$Endpoint.Port, '--browser-id', $Endpoint.BrowserId,
    '--theme-dir', (ConvertTo-DreamSkinProcessArgument (Join-Path $StateRoot 'active-theme')),
    '--pause-file', (ConvertTo-DreamSkinProcessArgument (Join-Path $StateRoot 'paused')))
  if ($Video) { $arguments += @('--video-state', (ConvertTo-DreamSkinProcessArgument (Join-Path $StateRoot 'video-ready.json'))) }
  $child = if ($Worker) { $Worker.Process } else {
    Start-Process $Node -ArgumentList $arguments -NoNewWindow -PassThru `
      -RedirectStandardOutput (Join-Path $StateRoot 'injector.log') -RedirectStandardError (Join-Path $StateRoot 'injector-error.log')
  }
  try {
    $next = New-DreamSkinSessionState -StateRoot $StateRoot -Codex $Endpoint.Codex -Port $Endpoint.Port -BrowserId $Endpoint.BrowserId `
      -InjectorId $child.Id -InjectorPath $Injector -NodePath $Node -NodeVersion $State.nodeVersion -Video $(if ($Video) { $State })
    # The manager waits for a hidden window. It goes on waiting until the watcher tells what it sees. A new Codex
    # starts afresh: what was noted about the one before says nothing about its window.
    if ($State.renderingPending -and ($Worker -or $State.browserId -ceq $Endpoint.BrowserId)) {
      $next | Add-Member -NotePropertyName renderingPending -NotePropertyValue $true -Force
    }
    # Antivirus software and the manager open this file for a moment now and then.
    # An unrecorded watcher would be started twice and would block the next upgrade.
    for ($attempt = 1; ; $attempt++) {
      try { Write-DreamSkinState -Path (Join-Path $StateRoot 'state.json') -State $next; break }
      catch { if ($attempt -ge 5) { throw }; Start-Sleep -Milliseconds 120 }
    }
  } catch {
    if (!$Worker -and $child -is [Diagnostics.Process]) {
      if (!$child.HasExited) { $child.Kill(); $null = $child.WaitForExit(3000) }
      $child.Dispose()
    }
    throw
  }
  if ($child -is [IDisposable]) { $child.Dispose() }
  return $next
}

# Seconds until the next look at the Store registration. Without a result, such as after an
# uninstall, ask less and less often: each look lists every Store app of the user.
function Get-DreamSkinInstallRefreshPause {
  param([int]$Missing)
  if ($Missing) { return [Math]::Min(300, 15 * $Missing) }
  return 300
}

function Invoke-DreamSkinInstanceMonitor {
  param([string]$StateRoot, [int]$MaxCycles = 0, [int]$PollMilliseconds = 5000)
  $mutex = [Threading.Mutex]::new($false, (Get-DreamSkinInstanceMonitorMutexName $StateRoot))
  $acquired = $false
  try { $acquired = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $acquired = $true }
  if (-not $acquired) { $mutex.Dispose(); return }
  $script:DreamSkinFirstReportMs = $null
  $workers = @{}; $failures = @{}; $lastState = $null; $lastError = $null; $endpointCache = @{}; $installRefresh = [datetime]::MinValue
  $failedRounds = 0
  $lastVideoAvailable = $null; $videoRetryAt = [datetime]::MinValue
  $guard = @{}; $lastGuard = $null; $unrelated = @{}; $installs = @(); $missing = 0; $woken = $false
  # The connected Codex whose first page is awaited, and the session this monitor attached.
  $pending = $null; $session = $null; $attachKey = $null; $attachRetry = [datetime]::MinValue; $attachFailures = 0
  $trust = @{}; $helpers = @{}; $statusText = $null; $statusDue = [datetime]::MinValue
  # The video server this monitor started and that has not finished checking its file.
  $videoStart = $null; $themeChecked = $false; $practised = $false
  $logDir = Join-Path $StateRoot 'logs/multi-instance'; [IO.Directory]::CreateDirectory($logDir) | Out-Null
  $cleanupPending = $true
  $nextHousekeeping = [datetime]::MinValue
  # Compile everything a replacement needs now, not between closing and reopening Codex.
  try { Initialize-DreamSkinLaunchGuardProbe; Initialize-DreamSkinPackageLauncher } catch { }
  try { Initialize-DreamSkinCodexQuery; $null = Get-DreamSkinPortListeners -Port 1024; $null = Get-DreamSkinSignInUtc } catch { }
  try {
    $cycle = 0
    while ($MaxCycles -eq 0 -or $cycle -lt $MaxCycles) {
      $cycle++
      $operation = $null
      $state = $null; $endpoints = @(); $knownIds = $null; $knownKeys = $null; $waitForSession = $false; $soon = $false; $calm = $null; $unavailable = @()
      try {
        try { $operation = Enter-DreamSkinOperationLock -TimeoutMilliseconds 0 } catch { Start-Sleep -Seconds 2; continue }
        if (Test-DreamSkinMediaChangeInProgress) {
          Exit-DreamSkinOperationLock $operation
          $operation = $null
          if ($PollMilliseconds -gt 0) { Start-Sleep -Milliseconds 500 }
          continue
        }
        if ($cleanupPending) { Remove-DreamSkinOrphanWatchers $StateRoot; $cleanupPending = $false }
        if ([datetime]::UtcNow -ge $nextHousekeeping) {
          $null = Invoke-DreamSkinStateCleanup $StateRoot
          $nextHousekeeping = [datetime]::UtcNow.AddHours(6)
        }
        $state = Read-DreamSkinState -Path (Join-Path $StateRoot 'state.json')
        $fromIntent = !$state
        if ($fromIntent) { $state = Read-DreamSkinRecoveryIntent -StateRoot $StateRoot }
        # The first report can arrive after the session file was lost. An older
        # opt-in must not start a second watcher on the page we just attached.
        # A restore removes both records and always supersedes this memory.
        if ($fromIntent -and $state -and $session.Record -and
            ($state.injectorPid -ne $session.Id -or $state.injectorStartedAt -cne $session.Record.injectorStartedAt -or
             $state.browserId -cne $session.Record.browserId -or $state.port -ne $session.Record.port) -and
            (Test-DreamSkinHelperRuns $helpers $session.Id $session.Record.injectorStartedAt $session.Record.nodePath)) {
          if ($state.injectorPid -ne $session.Id -and $state.injectorPid -and
              (Test-DreamSkinHelperRuns $helpers $state.injectorPid $state.injectorStartedAt $session.Record.nodePath)) {
            throw 'Two live wallpaper sessions disagree. Waiting for a consistent record.'
          }
          $state = $session.Record
        }
        Resolve-DreamSkinArchivedHelpers -StateRoot $StateRoot -Workers $workers
        if (-not $state) {
          foreach ($key in @($workers.Keys)) { Stop-DreamSkinInstanceWorker $workers[$key] -Remove; $workers.Remove($key) }
          $lastState = $null
          $guard = @{}; $pending = $null; $session = $null; $attachKey = $null
          $waitForSession = ![IO.File]::Exists((Join-Path $StateRoot 'state.json')) -and
            ![IO.File]::Exists((Join-Path $StateRoot 'recovery-intent.json'))
          $lastVideoAvailable = $null; $videoRetryAt = [datetime]::MinValue
          # Publish this flag first, under the same lock as restore/apply,
          # only after watcher cleanup. The task shim can then avoid keeping
          # an idle PowerShell process alive on a deliberately restored install.
          $restored = $waitForSession -and [IO.File]::Exists((Join-Path $StateRoot 'paused'))
          $status = [pscustomobject]@{ IdleAfterRestore = $restored; UpdatedAt = [datetime]::UtcNow.ToString('o'); Enabled = $false; VerifiedConnections = 0; AdditionalWatchers = 0; Ports = @(); ProcessesWithoutConnection = @() }
          Write-DreamSkinInstanceStatus $status $workers $StateRoot
          if ($restored) { return }
        } else {
          # All instances follow the same committed theme; a new apply restarts children with new video metadata.
          $revisionPath = Join-Path $StateRoot 'state.json'
          if (-not (Test-Path -LiteralPath $revisionPath)) { $revisionPath = Join-Path $StateRoot 'recovery-intent.json' }
          $revision = [IO.File]::ReadAllText($revisionPath)
          if ($lastState -and $revision -cne $lastState) {
            foreach ($key in @($workers.Keys)) { Stop-DreamSkinInstanceWorker $workers[$key]; $workers.Remove($key) }
            $videoRetryAt = [datetime]::MinValue
          }
          $lastState = $revision
          # Looking up the Store registration takes up to a second. Do it while
          # nothing is happening, not between a click and the window.
          if ([datetime]::UtcNow -ge $installRefresh -and (!$installs.Count -or !$woken)) {
            $installs = @(Get-DreamSkinRegisteredCodexInstalls)
            $missing = if ($installs.Count) { 0 } else { $missing + 1 }
            $installRefresh = [datetime]::UtcNow.AddSeconds((Get-DreamSkinInstallRefreshPause $missing))
          }
          foreach ($cacheKey in @($endpointCache.Keys)) { if ($endpointCache[$cacheKey].Until -lt [datetime]::UtcNow) { $endpointCache.Remove($cacheKey) } }
          $processes = @(Get-DreamSkinCodexSnapshot)
          Protect-DreamSkinUnknownLaunchAges $guard $processes
          # Record the same snapshot used by the guard. A launch during
          # endpoint validation must wake us, not become part of the baseline.
          $knownKeys = [Collections.Generic.HashSet[string]]::new()
          foreach ($process in $processes) { $null = $knownKeys.Add((Get-DreamSkinProcessKey $process)) }
          # Publish the IDs last, only once both views of this snapshot are complete.
          $knownIds = [int[]]@($processes | ForEach-Object { $_.ProcessId })
          # A Codex update installs a new package path; discover it immediately.
          # Another program with the same file name must not repeat that forever.
          $unknown = @($processes | ForEach-Object { "$($_.ExecutablePath)" } | Where-Object { $_ } | Select-Object -Unique | Where-Object {
              $path = $_; @($installs | Where-Object { Test-DreamSkinPathEqual $_.Executable $path }).Count -eq 0 })
          if (@($unknown | Where-Object { !$unrelated.ContainsKey($_) -or [datetime]::UtcNow -ge $unrelated[$_].Until }).Count) {
            $installs = @(Get-DreamSkinRegisteredCodexInstalls); $endpointCache.Clear(); $installRefresh = [datetime]::UtcNow.AddSeconds((Get-DreamSkinInstallRefreshPause ([int]($installs.Count -eq 0))))
            foreach ($path in $unknown) {
              if (@($installs | Where-Object { Test-DreamSkinPathEqual $_.Executable $path }).Count) { $unrelated.Remove($path); continue }
              $step = if ($unrelated.ContainsKey($path)) { [Math]::Min(600, $unrelated[$path].Step * 12) } else { 5 }
              $unrelated[$path] = @{ Step = $step; Until = [datetime]::UtcNow.AddSeconds($step) }
            }
          }
          if ($installs.Count) { Write-DreamSkinEntryReceipt -StateRoot $StateRoot -Codex $installs[0] }
          # Other programs, such as the separate ChatGPT app, share the file name.
          $codexProcesses = @($processes | Where-Object { $candidate = $_; @($installs | Where-Object { Test-DreamSkinPathEqual $_.Executable $candidate.ExecutablePath }).Count -gt 0 })
          # A new process hands its click to one of these within a second, so notice it at once.
          $unavailable = @(Get-DreamSkinCodexMainProcesses $codexProcesses | Where-Object { $_.CommandLine -notmatch '--remote-debugging-port(?:=|\s+)\d+' } | ForEach-Object { $_.ProcessId })
          $reopened = if ($guard.Opened) { Restore-DreamSkinLostLaunch -StateRoot $StateRoot -State $state -Processes $processes -Guard $guard -LogDirectory $logDir }
          # Handle a fresh unconnected launch before the slower endpoint checks.
          $guardResult = Invoke-DreamSkinLaunchGuard -StateRoot $StateRoot -State $state -Installs $installs -Processes $processes -Guard $guard -LogDirectory $logDir
          if ($guardResult) { $lastGuard = $guardResult }
          if ($reopened -or ($guardResult -and $guardResult.Decision -in 'replaced', 'redirected')) {
            # Its first page appears in a few seconds. Release the operation lock
            # until then; a click on a running Codex needs nothing more.
            if ($reopened -or $guardResult.Decision -eq 'replaced') { $pending = @{ Port = $guardResult.Port; ProcessId = 0; Until = [datetime]::UtcNow.AddSeconds(60) } }
            if ($reopened) { $pending.Port = $reopened.Port }
            if ($guard.Opened -and !$guard.Opened.Handed) { $pending.ProcessId = [int]$guard.Opened.ProcessId }
            $soon = $true
            $status = [pscustomobject]@{ UpdatedAt = [datetime]::UtcNow.ToString('o'); Enabled = $true; RecoveryState = 'reconnecting'; HostUpdateDetected = $false; VideoFallback = $false; VerifiedConnections = 0; AdditionalWatchers = $workers.Count; Ports = @(); ProcessesWithoutConnection = @(); LaunchGuard = $lastGuard }
            try { Write-DreamSkinInstanceStatus $status $workers $StateRoot; $statusText = $null } catch { Write-DreamSkinMonitorError $logDir $_.Exception.Message }
          } else {
            $endpoints = @(Get-DreamSkinInstanceEndpoints $installs $processes $endpointCache)
            # Its first page answered, so the Codex that was opened again is running.
            # From here on only the user closes it.
            if ($guard.Opened -and !$guard.Opened.Handed -and $endpoints.Count) { $guard.Opened = $null }
            $managed = @(Get-DreamSkinManagedMain -StateRoot $StateRoot -Processes $codexProcesses)
            # Another click on the icon starts a second process that hands it to the first
            # one and ends. Look again in a moment instead of judging this one.
            $handing = $managed.Count -gt 1 -and @($managed | ForEach-Object { $_.Port } | Select-Object -Unique).Count -eq 1 -and
              @($managed | Where-Object { (ConvertTo-DreamSkinUtcTime $_.Process.CreationDate) -gt [datetime]::UtcNow.AddSeconds(-15) }).Count -gt 0
            if ($handing) { $soon = $true }
            elseif ($managed.Count -eq 1 -and @($endpoints | Where-Object { $_.Port -eq $managed[0].Port }).Count -eq 0) {
              $opening = Get-DreamSkinProcessKey $managed[0].Process
              if (!$pending -or $pending.Port -ne $managed[0].Port -or ($pending.Key -and $pending.Key -cne $opening)) {
                $pending = @{ Port = $managed[0].Port; Until = [datetime]::UtcNow.AddSeconds(60) }
              }
              $pending.Key = $opening
              $pending.ProcessId = [int]$managed[0].Process.ProcessId
            } elseif ($managed.Count -or !$pending -or $pending.ProcessId -or [datetime]::UtcNow -ge $pending.Until) { $pending = $null }
            $node = Join-Path $StateRoot 'engine/runtime/node/node.exe'; $injector = Join-Path $PSScriptRoot 'injector.mjs'
            $paused = [IO.File]::Exists((Join-Path $StateRoot 'paused'))
            $videoAvailable = $false; $videoStarting = $false
            if ($state.videoPid -and ($endpoints.Count -gt 0 -or $managed.Count)) {
              $videoAlive = Test-DreamSkinHelperRuns $helpers $state.videoPid $state.videoStartedAt $node
              $videoAvailable = $videoAlive
              if ($videoStart -and (-not $videoAlive -or $videoStart.Id -ne [int]$state.videoPid)) {
                if (-not $videoAlive) { Write-DreamSkinMonitorError $logDir 'Video unavailable; using image background while retrying: the server ended during startup.' }
                $videoStart = $null
              }
              if ($videoStart) {
                $ready = try { Read-DreamSkinVideoReadiness -Path (Get-DreamSkinVideoPaths $StateRoot).Ready } catch { $null }
                if ($ready -and [int]$ready.pid -eq $videoStart.Id) { $videoStart = $null }
                else {
                  $videoAvailable = $false; $videoStarting = $true
                  if ([datetime]::UtcNow -ge $videoStart.Until) {
                    $null = Stop-DreamSkinRecordedVideo -State $state
                    $videoStart = $null; $videoStarting = $false; $videoRetryAt = [datetime]::UtcNow.AddSeconds(15)
                    Write-DreamSkinMonitorError $logDir 'Video unavailable; using image background while retrying: the server did not become ready in time.'
                  }
                }
              } elseif (!$paused -and -not $videoAlive -and [datetime]::UtcNow -ge $videoRetryAt) {
                $videoRetryAt = [datetime]::UtcNow.AddSeconds(15)
                $server = $null
                try {
                  # Recover the shared video service after logout/reboot without reopening any Codex window.
                  # It starts as soon as Codex does and has several seconds until the first page. Record it at
                  # once instead of waiting for it with the operation lock: whoever is next can then stop it.
                  if (-not (Get-Command Open-DreamSkinVideoServer -ErrorAction SilentlyContinue)) { . (Join-Path $PSScriptRoot 'video-windows.ps1') }
                  $videoPaths = Get-DreamSkinVideoPaths $StateRoot
                  Assert-DreamSkinMonitorNode $node $trust
                  $server = Open-DreamSkinVideoServer -NodePath $node -ServerScript $videoPaths.Server -ConfigPath $videoPaths.Config -ReadyPath $videoPaths.Ready -StdoutPath $videoPaths.Stdout -StderrPath $videoPaths.Stderr
                  $serverStarted = Get-DreamSkinProcessStartedAt $server.Id
                  if (-not $serverStarted) { throw 'Video process start time could not be recorded.' }
                  $null = Stop-DreamSkinRecordedInjector -State $state
                  $state.videoPid = $server.Id; $state.videoStartedAt = $serverStarted
                  Write-DreamSkinState -Path (Join-Path $StateRoot 'state.json') -State $state
                  Write-DreamSkinRecoveryIntent -StateRoot $StateRoot -State $state
                  $lastState = [IO.File]::ReadAllText((Join-Path $StateRoot 'state.json'))
                  $videoStart = @{ Id = [int]$server.Id; Until = [datetime]::UtcNow.AddSeconds(60); Hold = [datetime]::UtcNow.AddSeconds($script:DreamSkinVideoHoldSeconds) }
                  $videoStarting = $true
                } catch {
                  if ($server -and -not $server.HasExited) {
                    Stop-Process -InputObject $server -Force -ErrorAction SilentlyContinue
                    [void]$server.WaitForExit(5000)
                  }
                  Write-DreamSkinMonitorError $logDir ('Video unavailable; using image background while retrying: ' + $_.Exception.Message)
                }
              }
            }
            # A picture first and the video a moment later would install everything twice.
            $holdForVideo = $videoStarting -and [datetime]::UtcNow -lt $videoStart.Hold
            if ($videoStarting) { $soon = $true }
            if ($null -ne $lastVideoAvailable -and $lastVideoAvailable -ne $videoAvailable) {
              foreach ($key in @($workers.Keys)) { Stop-DreamSkinInstanceWorker $workers[$key]; $workers.Remove($key) }
            }
            if (!$paused -and $state.videoPid -and -not $videoAvailable -and $endpoints.Count -gt 0) {
              $null = Stop-DreamSkinRecordedInjector -State $state
            }
            $lastVideoAvailable = $videoAvailable
            # The previous watcher can outlive its browser. Even a port may be reused.
            # Only count it for the exact browser it was started for.
            $primaryAlive = @($endpoints | Where-Object { $_.Port -eq $state.port -and $_.BrowserId -ceq $state.browserId }).Count -gt 0 -and
              (Test-DreamSkinHelperRuns $helpers $state.injectorPid $state.injectorStartedAt $node)
            if ($session -and ($session.Id -ne [int]$state.injectorPid -or $session.Record.browserId -cne $state.browserId -or $session.Record.injectorStartedAt -cne $state.injectorStartedAt)) { $session = $null }
            $single = $managed.Count -eq 1 -and $endpoints.Count -eq 1 -and $endpoints[0].Port -eq $managed[0].Port
            if ($single -and $attachKey -cne $endpoints[0].Key) {
              # A failure on an earlier window must not delay the next launch.
              $attachKey = $endpoints[0].Key; $attachFailures = 0; $attachRetry = [datetime]::MinValue
            }
            # The only Codex is the connected one of this installation: make it the
            # current session. Anything else, such as a second Codex or a port somebody
            # else opened, gets a worker below. When the other one is gone, that worker
            # becomes the session.
            $canRecord = $single -and (!$primaryAlive -or $fromIntent) -and
                [datetime]::UtcNow -ge $attachRetry -and
                !$paused -and
                (Get-DreamSkinCodexInstanceStatus -Processes $codexProcesses -Port $managed[0].Port -ProfilePath (Join-Path $StateRoot 'cdp-profile')).IsExclusive -and
                [bool]$state.videoPid -eq (Test-Path -LiteralPath (Join-Path $StateRoot 'video-theme.json') -PathType Leaf) -and
                (!$state.videoPid -or $videoAvailable) -and
                !(Test-DreamSkinPendingAppearanceTransaction -BackupPath (Join-Path $StateRoot 'config.before-dream-skin.toml'))
            if ($canRecord -and $primaryAlive) {
              # The active record was lost. Verify the saved process, its arguments,
              # the package and video before reusing it. Never start a duplicate.
              if (!(Get-Command Get-DreamSkinFastResumeCandidate -ErrorAction SilentlyContinue)) { . (Join-Path $PSScriptRoot 'fast-resume.ps1') }
              $live = Get-DreamSkinFastResumeCandidate -StateRoot $StateRoot -Codex $endpoints[0].Codex -RecoveryState $state
              if ($live -and $live.port -eq $endpoints[0].Port -and $live.browserId -ceq $endpoints[0].BrowserId -and
                  $live.injectorPid -eq $state.injectorPid -and ![IO.File]::Exists((Join-Path $StateRoot 'state.json'))) {
                $state = $live
                Write-DreamSkinState -Path (Join-Path $StateRoot 'state.json') -State $state
                $fromIntent = $false
                $lastState = [IO.File]::ReadAllText((Join-Path $StateRoot 'state.json'))
              }
            } elseif ($canRecord) {
              if ($session -and $session.Record.browserId -ceq $endpoints[0].BrowserId) {
                if ([datetime]::UtcNow -lt $session.Started.AddSeconds(30)) { $attachFailures++ } else { $attachFailures = 0 }
              }
              try {
                Assert-DreamSkinMonitorNode $node $trust
                # Two watchers must never write to one page.
                $key = $endpoints[0].Key
                if ($workers.ContainsKey($key) -and $workers[$key].Process.HasExited) { Stop-DreamSkinInstanceWorker $workers[$key]; $workers.Remove($key) }
                $worker = $workers[$key]
                $state = Connect-DreamSkinManagedSession -StateRoot $StateRoot -State $state -Endpoint $endpoints[0] -Node $node -Injector $injector -Video ([bool]$state.videoPid) -Worker $worker
                $workers.Remove($key)
                $session = @{ Id = [int]$state.injectorPid; Record = $state; Started = [datetime]::UtcNow; Reported = $null; Log = $(if ($worker) { $worker.Log } else { Join-Path $StateRoot 'injector.log' }) }
                $primaryAlive = $true
                $fromIntent = $false
              } catch {
                # A temporary worker is promoted in place after a failed write.
                $attachFailures++
                Write-DreamSkinMonitorError $logDir ('The session could not be attached: ' + $_.Exception.Message)
              }
              $attachRetry = [datetime]::UtcNow.AddSeconds(@(0, 5, 10, 30, 60)[[Math]::Min(4, $attachFailures)])
              if ($primaryAlive) {
                # The commit succeeded. A lock on the next read must not create
                # a second watcher when only this cache entry is unavailable.
                $lastState = try { [IO.File]::ReadAllText((Join-Path $StateRoot 'state.json')) } catch { $null }
                # Refresh an existing opt-in right away. A sharing violation on the
                # secondary file cannot invalidate an already running primary.
                if ([IO.File]::Exists((Join-Path $StateRoot 'recovery-intent.json'))) {
                  try { Write-DreamSkinRecoveryIntent -StateRoot $StateRoot -State $state }
                  catch { Write-DreamSkinMonitorError $logDir ('Recovery record not refreshed: ' + $_.Exception.Message) }
                }
                $born = ConvertTo-DreamSkinUtcTime $managed[0].Process.CreationDate
                Write-DreamSkinLaunchGuardLog $logDir ("codex=$($managed[0].Process.ProcessId) port=$($endpoints[0].Port) watcher=$($state.injectorPid) after=" + $(if ($born) { "$([long]([datetime]::UtcNow - $born).TotalMilliseconds)ms" } else { 'unknown' })) 'attach.log'
              }
            }
            if (!$paused -and !$fromIntent -and $primaryAlive -and $session -and $session.Reported -ne 'visible' -and
                [int]$state.injectorPid -eq $session.Id -and [IO.File]::Exists((Join-Path $StateRoot 'state.json'))) {
              # The watcher says when the wallpaper is installed, and whether the window was visible.
              # A hidden one, and a page that asks to sign in, leave a check to the manager.
              $report = Get-DreamSkinSessionReport $session
              if ($report -and $report -ne $session.Reported) {
                $state | Add-Member -NotePropertyName renderingPending -NotePropertyValue ($report -ne 'visible') -Force
                Write-DreamSkinState -Path (Join-Path $StateRoot 'state.json') -State $state
                $lastState = [IO.File]::ReadAllText((Join-Path $StateRoot 'state.json'))
                if ($report -ne 'silent') { Write-DreamSkinRecoveryIntent -StateRoot $StateRoot -State $state }
                $session.Reported = $report
                Write-DreamSkinLaunchGuardLog $logDir "watcher=$($session.Id) wallpaper=$report" 'attach.log'
              }
            }
            $wanted = @{}
            foreach ($endpoint in $endpoints) {
              if ($primaryAlive -and $endpoint.Port -eq $state.port -and $endpoint.BrowserId -ceq $state.browserId) { continue }
              $wanted[$endpoint.Key] = $endpoint
            }
            foreach ($key in @($workers.Keys)) {
              if (-not $wanted.ContainsKey($key) -or $workers[$key].Process.HasExited) {
                Stop-DreamSkinInstanceWorker $workers[$key]; $workers.Remove($key)
                $failures[$key] = [datetime]::UtcNow.AddSeconds(5)
              }
            }
            foreach ($key in $wanted.Keys) {
              if ($paused -or $holdForVideo -or $handing -or $workers.ContainsKey($key) -or ($failures.ContainsKey($key) -and [datetime]::UtcNow -lt $failures[$key])) { continue }
              $endpoint = $wanted[$key]
              $args = @((ConvertTo-DreamSkinProcessArgument $injector), '--watch', '--port', [string]$endpoint.Port, '--browser-id', $endpoint.BrowserId,
                '--theme-dir', (ConvertTo-DreamSkinProcessArgument (Join-Path $StateRoot 'active-theme')),
                '--pause-file', (ConvertTo-DreamSkinProcessArgument (Join-Path $StateRoot 'paused')))
              if ($videoAvailable) { $args += @('--video-state', (ConvertTo-DreamSkinProcessArgument (Join-Path $StateRoot 'video-ready.json'))) }
              Assert-DreamSkinMonitorNode $node $trust
              $log = Join-Path $logDir ('watcher-' + $endpoint.Port.ToString() + '.log')
              $child = Start-Process $node -ArgumentList $args -NoNewWindow -PassThru `
                -RedirectStandardOutput $log `
                -RedirectStandardError (Join-Path $logDir ('watcher-' + $endpoint.Port.ToString() + '-error.log'))
              $workers[$key] = @{ Process = $child; Endpoint = $endpoint; Node = $node; Injector = $injector; Log = $log }
            }
            $updateCandidate = Get-DreamSkinUpdateRecoveryCandidate $state $installs $processes
            $recoveryState = if ($unavailable.Count -gt 0 -or ($pending -and [datetime]::UtcNow -ge $pending.Until)) { 'connection-required' }
              elseif ($pending) { 'reconnecting' } elseif ($endpoints.Count -eq 0) { 'waiting-for-codex' } else { 'monitoring' }
            $status = [pscustomobject]@{
              UpdatedAt = [datetime]::UtcNow.ToString('o'); Enabled = $true; RecoveryState = $recoveryState
              HostUpdateDetected = [bool]($updateCandidate -and $updateCandidate.HostUpdated)
              VideoFallback = [bool]($state.videoPid -and -not $videoAvailable -and $endpoints.Count -gt 0)
              VerifiedConnections = $endpoints.Count; AdditionalWatchers = $workers.Count
              Ports = @($endpoints | ForEach-Object { $_.Port }); ProcessesWithoutConnection = $unavailable
            }
            if (!$themeChecked -and !$woken -and !$codexProcesses.Count) {
              $themeChecked = $true
              try { Repair-DreamSkinActiveTheme $StateRoot } catch { Write-DreamSkinMonitorError $logDir ('The active theme could not be checked: ' + $_.Exception.Message) }
            }
            if ($lastGuard) { $status | Add-Member -NotePropertyName LaunchGuard -NotePropertyValue $lastGuard }
            # Nothing reads the clock in this file. Write it when something changed.
            $text = ($status | Select-Object -Property * -ExcludeProperty UpdatedAt | ConvertTo-Json -Depth 5 -Compress) + (@($workers.Values | ForEach-Object { $_.Process.Id }) -join ',')
            if ($text -cne $statusText -or [datetime]::UtcNow -ge $statusDue) {
              # A file that is busy for a moment must not stop the watch for launches.
              try { Write-DreamSkinInstanceStatus $status $workers $StateRoot; $statusText = $text; $statusDue = [datetime]::UtcNow.AddSeconds(60) }
              catch { Write-DreamSkinMonitorError $logDir $_.Exception.Message }
            }
            # The only Codex is connected and has everything it needs. Nothing here waits for another
            # round, as a second one would: its first page takes seconds to answer. Another program of
            # that name may be a Codex as well, until its path is known and Windows was asked again.
            if ($recoveryState -eq 'monitoring' -and $managed.Count -eq 1 -and @(Get-DreamSkinCodexMainProcesses $codexProcesses).Count -eq 1 -and
                !@(Get-DreamSkinCodexMainProcesses $processes | Where-Object { !$_.ExecutablePath }).Count -and
                !$wanted.Count -and !$guard.Opened -and (!$state.videoPid -or $videoAvailable) -and $statusText -ceq $text) {
              $until = @([datetime]::UtcNow.AddSeconds(30)) + @($unknown | Where-Object { $unrelated.ContainsKey($_) } | ForEach-Object { $unrelated[$_].Until })
              $calm = @{ StatePath = (Join-Path $StateRoot 'state.json'); State = $lastState; Until = @($until | Sort-Object)[0]
                # Its window can stay hidden for hours, such as after signing in.
                Session = $(if ($session -and $session.Id -eq [int]$state.injectorPid -and $session.Reported -ne 'visible') { $session })
                Processes = @(@{ Id = [int]$managed[0].Process.ProcessId; Started = $managed[0].Process.CreationDate }
                  @{ Id = [int]$state.injectorPid; Started = (ConvertFrom-DreamSkinStartedAt $state.injectorStartedAt) }
                  if ($videoAvailable) { @{ Id = [int]$state.videoPid; Started = (ConvertFrom-DreamSkinStartedAt $state.videoStartedAt) } }) }
            }
          }
        }
        $failedRounds = 0
        $lastError = $null
      } catch {
        $failedRounds = [Math]::Min(3, $failedRounds + 1)
        $message = $_.Exception.Message
        if ($message -ne $lastError) { Write-DreamSkinMonitorError $logDir $message; $lastError = $message }
      } finally { if ($operation) { Exit-DreamSkinOperationLock $operation } }
      if ($failedRounds -and $PollMilliseconds -gt 0) {
        # An error must not hide a new launch for an entire idle interval.
        # No snapshot: retry the read after 1, 2, then 3 seconds. Never watch
        # from an earlier cycle or treat a failed query as an empty desktop.
        $woken = $false
        if ($null -eq $knownIds -or [IO.File]::Exists((Join-Path $StateRoot 'paused'))) {
          Start-Sleep -Milliseconds (1000 * $failedRounds)
        } else {
          # Drop the operation lock before backing off. Use the original
          # snapshot so that a process born during the delay still wakes us.
          Start-Sleep -Milliseconds 1000
          if (![IO.File]::Exists((Join-Path $StateRoot 'paused'))) {
            $woken = [bool](Wait-DreamSkinCodexLaunch -KnownProcessIds $knownIds -Known $knownKeys -TimeoutMilliseconds 2000 -Urgent)
          }
        }
        continue
      }
      $delay = $PollMilliseconds
      if ($PollMilliseconds -gt 0 -and (-not $state -or $endpoints.Count -eq 0)) { $delay = [Math]::Max($delay, 15000) }
      # A process that hands its click over is gone in a moment, or it stays.
      if ($soon -or $guard.Recheck -or ($guard.Opened -and $guard.Opened.Handed)) { $delay = [Math]::Min($delay, 500) }
      $woken = $false
      if ($delay -gt 0) {
        if ($waitForSession) {
          # Restored or disabled: no process scan until a new session exists.
          try { [CodexPage.LaunchGuardProbe]::WaitForSession($StateRoot, $delay) }
          catch { Start-Sleep -Milliseconds $delay }
        } elseif ($null -ne $knownIds) {
          if ([IO.File]::Exists((Join-Path $StateRoot 'paused'))) {
            # Nothing is replaced during a pause, so nobody has to watch for launches.
            $until = [datetime]::UtcNow.AddMilliseconds($delay)
            while ([datetime]::UtcNow -lt $until -and [IO.File]::Exists((Join-Path $StateRoot 'paused'))) { Start-Sleep -Milliseconds ([int][Math]::Min(500, $delay)) }
          } elseif ($pending -and [datetime]::UtcNow -lt $pending.Until) {
            Wait-DreamSkinEndpointReady -Port $pending.Port -ProcessId $pending.ProcessId -Known $knownKeys -TimeoutMilliseconds $delay
            $woken = $true
          } else {
            if (!$trust.Stamp) { try { Start-DreamSkinMonitorNodeCheck (Join-Path $StateRoot 'engine/runtime/node/node.exe') $trust } catch { } }
            if (!$practised -and $installs.Count -and $delay -ge $PollMilliseconds) {
              $practised = $true
              try { Initialize-DreamSkinLaunchGuard $StateRoot $state $installs } catch { }
            }
            do { $woken = [bool](Wait-DreamSkinCodexLaunch -KnownProcessIds $knownIds -TimeoutMilliseconds $delay -Known $knownKeys -Urgent:($unavailable.Count -gt 0)) }
            while (!$woken -and $calm -and [datetime]::UtcNow -lt $calm.Until -and (Test-DreamSkinUnchanged $calm))
          }
        } else {
          # No usable session and no process snapshot to watch.
          Start-Sleep -Milliseconds $delay
        }
      }
    }
  } finally {
    foreach ($key in @($workers.Keys)) { Stop-DreamSkinInstanceWorker $workers[$key] }
    if ($trust.Check) { try { $trust.Check.Shell.Stop(); $trust.Check.Shell.Dispose() } catch { } }
    $mutex.ReleaseMutex(); $mutex.Dispose()
  }
}

if ($MyInvocation.InvocationName -ne '.') {
  # Scheduled retries must not resurrect a monitor while setup owns the files.
  $entryRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
  try { $entryGate = [IO.File]::Open((Join-Path $entryRoot '.update-gate'), [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::ReadWrite, [IO.FileShare]::ReadWrite) } catch { exit 0 }
  try {
    # Also when an older launcher started this: a task runs below normal priority,
    # and everything opened from here, Codex included, would inherit that.
    try { $self = [Diagnostics.Process]::GetCurrentProcess(); $self.PriorityClass = 'Normal'; $self.Dispose() } catch { }
    . (Join-Path $PSScriptRoot 'common-windows.ps1')
    foreach ($module in 'theme-windows.ps1', 'video-windows.ps1') {
      $module = Join-Path $PSScriptRoot $module
      if (Test-Path -LiteralPath $module -PathType Leaf) { . $module }
    }
    $ErrorActionPreference = 'Continue'
    # Keep CLI defaults out of the importing caller's scope.
    if (-not $MonitorStateRoot) { $MonitorStateRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent }
    Assert-DreamSkinInstanceMonitorRoot $MonitorStateRoot
  } finally { $entryGate.Dispose() }
  Invoke-DreamSkinInstanceMonitor $MonitorStateRoot
}
