$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
. (Join-Path $PSScriptRoot '../engine/scripts/multi-instance.ps1')
# Only the private, sleeping test program is ever a candidate. Pin it for the
# whole test, including a rejected timestamp and the final real process exit.
$root = Join-Path ([IO.Path]::GetTempPath()) ('guard-probe-' + [guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($root)
$exe = Join-Path $root 'GuardFixture.exe'
$script:fixture = $null
$script:stops = 0
function Get-DreamSkinLastInputUtc { return [datetime]::UtcNow.AddMinutes(-2) }
function Stop-Process {
  param([Diagnostics.Process]$InputObject, [switch]$Force, $ErrorAction)
  if (!$script:fixture -or $script:fixture.HasExited -or $InputObject.Id -ne $script:fixture.Id -or
      $InputObject.StartTime -ne $script:fixture.StartTime -or $InputObject.Path -ine $exe) {
    throw 'Refusing anything except the owned fixture'
  }
  $script:stops++
  Microsoft.PowerShell.Management\Stop-Process -InputObject $InputObject -Force -ErrorAction Stop
}
try {
  Initialize-DreamSkinLaunchGuardProbe
  Add-Type -TypeDefinition 'public static class GuardFixture { public static void Main() { System.Threading.Thread.Sleep(45000); } }' -OutputType WindowsApplication -OutputAssembly $exe
  $before = [CodexPage.LaunchGuardProbe]::CurrentIds('GuardFixture')
  $script:fixture = Start-Process -FilePath $exe -WindowStyle Hidden -PassThru
  $null = $script:fixture.Handle
  $record = Get-CimInstance -ClassName Win32_Process -Filter ("ProcessId=" + $script:fixture.Id) -ErrorAction Stop
  if (!$record -or $record.ExecutablePath -ine $exe -or $record.ParentProcessId -ne $PID) { throw 'Invalid fixture identity' }
  if (![CodexPage.LaunchGuardProbe]::WaitForNewProcess('GuardFixture', $before, 1800, 300)) {
    throw 'A new process between the monitor snapshot and the wait was lost'
  }
  if ([CodexPage.LaunchGuardProbe]::WaitForNewProcess('GuardFixture', [int[]]@($before + $script:fixture.Id), 320, 100)) {
    throw 'Existing process caused a busy loop'
  }
  $stale = [pscustomobject]@{ProcessId=$record.ProcessId;CreationDate=$record.CreationDate.AddSeconds(-1);ExecutablePath=$exe}
  if ((Stop-DreamSkinUnconnectedCodex -Process $stale -Processes @()) -or $script:fixture.HasExited -or $script:stops) {
    throw 'Stale fixture identity accepted'
  }
  if (!(Stop-DreamSkinUnconnectedCodex -Process $record -Processes @()) -or !$script:fixture.WaitForExit(3000) -or $script:stops -ne 1) {
    throw 'The owned hidden program was not identified and replaced correctly'
  }
  'PASS verified a real hidden Windows process handle, WMI birth time, stale identity refusal and owned exit'
  $script:fixture.Dispose()
  $script:fixture = $null
  $script:fixture = Start-Process -FilePath $exe -WindowStyle Hidden -PassThru
  $null = $script:fixture.Handle
  $script:tick = [datetime]::UtcNow
  function Get-Date { $script:tick = $script:tick.AddSeconds(16); return $script:tick }
  function Get-DreamSkinCodexProcesses {
    param($Codex)
    if ($Codex.Executable -ine $exe) { throw 'Unexpected target' }
    $row = Get-CimInstance -ClassName Win32_Process -Filter ("ProcessId=" + $script:fixture.Id) -ErrorAction Stop
    if ($row) {
      if ($row.ExecutablePath -ine $exe -or $row.ParentProcessId -ne $PID) { throw 'Unexpected process identity' }
      return $row
    }
  }
  $target = [pscustomobject]@{Executable=$exe}
  $approved = @(Get-DreamSkinCodexProcesses $target)
  if ($approved.Count -ne 1) { throw 'Missing test process' }
  $mismatch = $false
  try { Stop-DreamSkinCodex -Codex $target -ExpectedProcesses @($stale) -AllowForce } catch { $mismatch = $true }
  if (!$mismatch -or $script:fixture.HasExited -or $script:stops -ne 1) { throw 'Restart targeted a different process' }
  Stop-DreamSkinCodex -Codex $target -ExpectedProcesses $approved -AllowForce
  if (!$script:fixture.WaitForExit(3000) -or $script:stops -ne 2) { throw 'Approved session was not stopped by handle' }
  'PASS confirmed restart checked the original snapshot against a real pinned Windows handle'
}finally{
  if ($script:fixture) {
    if (!$script:fixture.HasExited) { $script:fixture.Kill(); $null=$script:fixture.WaitForExit(3000) }
    $script:fixture.Dispose()
  }
  if (Test-Path -LiteralPath $exe) { Remove-Item -LiteralPath $exe -Force }
  [IO.Directory]::Delete($root, $false)
}
