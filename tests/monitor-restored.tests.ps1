$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot '../engine/scripts'
$root = Join-Path ([IO.Path]::GetTempPath()) ('monitor-restored-' + [guid]::NewGuid().ToString('N'))
$scripts = Join-Path $root 'engine/scripts'
$launcher = Join-Path $root 'engine/launcher'
$exe = Join-Path $launcher 'CodexDynamicSkinLauncher.exe'
$pause = Join-Path $root 'paused'
$receipt = Join-Path $root 'multi-instance-status.json'
$ran = Join-Path $root 'monitor-ran'
function Invoke-TestMonitor {
  param([int]$ExpectedExit=0)
  $proc = Start-Process -FilePath $exe -ArgumentList '--monitor' -WindowStyle Hidden -PassThru
  try {
    $null=$proc.Handle
    if (!$proc.WaitForExit(30000)) {
      $proc.Kill()
      $null=$proc.WaitForExit(5000)
      throw 'The restored monitor did not release the PowerShell host'
    }
    if ($proc.ExitCode -ne $ExpectedExit) { throw "Monitor shim failed for '$Case', exit [$($proc.ExitCode)], receipt $([IO.File]::Exists($receipt)), marker $([IO.File]::Exists($ran))" }
  } finally { $proc.Dispose() }
}
function Assert-TestLaunch([bool]$Expected,[string]$Case) {
  if ([IO.File]::Exists($ran)) { [IO.File]::Delete($ran) }
  Invoke-TestMonitor
  if ([IO.File]::Exists($ran) -ne $Expected) { throw "Unexpected launch decision for $Case" }
}
try {
  [void][IO.Directory]::CreateDirectory($scripts)
  [void][IO.Directory]::CreateDirectory($launcher)
  $compiler = Join-Path $env:SystemRoot 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
  & $compiler /nologo /target:winexe /optimize+ ("/out:$exe") (Join-Path $source 'quick-launcher.cs')
  if ($LASTEXITCODE) { throw 'Cannot build the monitor shim' }
  foreach ($name in 'config-utf8','loopback-http','multi-instance','state-cleanup') {
    Copy-Item -LiteralPath (Join-Path $source ($name+'.ps1')) -Destination $scripts
  }
  $common=[IO.File]::ReadAllText((Join-Path $source 'common-windows.ps1'))
  $lock='Local\CodexDynamicSkin.$sid.Operation'
  if (!$common.Contains($lock)) { throw 'Update isolated operation lock fixture' }
  $guard=@'
function Stop-Process { throw 'No process may be stopped' }
function Start-Process { throw 'No app launch' }
function Get-CimInstance { throw 'No session to discover' }
function Start-DreamSkinCodex { throw 'No activation' }
'@
  [IO.File]::WriteAllText((Join-Path $scripts 'common-windows.ps1'),$common.Replace($lock,('Local\CodexPage.Tests.'+[guid]::NewGuid().ToString('N')))+[Environment]::NewLine+$guard,[Text.UTF8Encoding]::new($true))
  [IO.File]::WriteAllText($pause,'paused')
  Invoke-TestMonitor
  $json = [IO.File]::ReadAllText($receipt)
  $idle = $json | ConvertFrom-Json
  if (!$idle.IdleAfterRestore -or $idle.Enabled -or @($idle.Workers).Count -ne 0 -or
      [IO.File]::Exists((Join-Path $root 'logs/multi-instance/monitor-error.log'))) { throw 'Invalid idle status' }
  if (Get-Process -Id $idle.Monitor.Id -ErrorAction SilentlyContinue) { throw 'Monitor process still running' }
  if ($null -eq $idle.Monitor.FirstReportMilliseconds -or $idle.Monitor.FirstReportMilliseconds -lt 0 -or
      $idle.Monitor.FirstReportMilliseconds -gt 30000) { throw 'Missing first supervisor report latency' }
  Write-Output "Isolated idle monitor first report: $($idle.Monitor.FirstReportMilliseconds) ms"
  # From here on the child only records invocation. Synthetic active sessions
  # are never passed to a real Codex startup or supervisor.
  [IO.File]::WriteAllText((Join-Path $scripts 'multi-instance.ps1'),'param([string]$StateRoot); [IO.File]::WriteAllText((Join-Path $StateRoot "monitor-ran"),"ran")')
  Assert-TestLaunch $false 'fresh idle receipt'
  foreach ($file in 'state.json','recovery-intent.json') {
    [IO.File]::WriteAllText((Join-Path $root $file),'{}')
    Assert-TestLaunch $true $file
    [IO.File]::Delete((Join-Path $root $file))
  }
  [IO.File]::Delete($pause)
  Assert-TestLaunch $true 'explicit resume'
  # Setup starts replacing files: the minute task must not keep the launcher in use.
  $gate = [IO.File]::Open((Join-Path $root '.update-gate'),'OpenOrCreate','ReadWrite','None')
  try { Assert-TestLaunch $false 'running setup' } finally { $gate.Dispose() }
  Assert-TestLaunch $true 'finished setup'
  [IO.File]::WriteAllText($pause,'paused')
  [IO.File]::SetLastWriteTimeUtc($receipt,[DateTime]::UtcNow.AddMinutes(-1))
  Assert-TestLaunch $true 'newer pause'
  [IO.File]::SetLastWriteTimeUtc($pause,[DateTime]::UtcNow.AddDays(-1))
  [IO.File]::SetLastWriteTimeUtc($receipt,[DateTime]::UtcNow.AddHours(-7))
  Assert-TestLaunch $true 'periodic maintenance'
  [IO.File]::SetLastWriteTimeUtc($receipt,[DateTime]::UtcNow.AddHours(1))
  Assert-TestLaunch $true 'future receipt'
  [IO.File]::WriteAllText($receipt,'{"Enabled":false,"Workers":[]}')
  Assert-TestLaunch $true 'legacy receipt'
  [IO.File]::WriteAllText($receipt,'{"IdleAfterRestore":false,"Enabled":true}')
  Assert-TestLaunch $true 'active receipt'
  [IO.File]::WriteAllText($receipt,$json+[Environment]::NewLine+(' '*8192))
  Assert-TestLaunch $true 'oversize'
  [IO.File]::WriteAllText($receipt,$json)
  Assert-TestLaunch $false 'repeated task tick'
  [IO.File]::Delete($pause)
  [IO.File]::WriteAllText((Join-Path $scripts 'multi-instance.ps1'),'param([string]$StateRoot); exit 23')
  Invoke-TestMonitor -ExpectedExit 23
  'PASS actual monitor powers down after restore and checks the next activation, recovery, and maintenance cycle'
}finally{
  if([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($root)) -ine [IO.Path]::GetTempPath().TrimEnd('\')){throw 'Unexpected cleanup target'}
  if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force }
}
