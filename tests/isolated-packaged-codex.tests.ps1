param([string]$IsolatedHostHelper = (Join-Path $PSScriptRoot '../tools/isolated-host/common.ps1'))
$ErrorActionPreference = 'Stop'
if (!(Test-Path -LiteralPath $IsolatedHostHelper -PathType Leaf)) {
  throw 'This developer-only test requires tools/isolated-host/common.ps1. Pass -IsolatedHostHelper with the trusted local helper path.'
}
. (Get-Item -LiteralPath $IsolatedHostHelper).FullName
# An external helper loads its own engine. Exercise this checkout's argument and path handling.
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')

$root = Join-Path ([IO.Path]::GetTempPath()) ('minecodex package fixture ' + [guid]::NewGuid().ToString('N'))
$null = [IO.Directory]::CreateDirectory($root)
$paths = [pscustomobject]@{ Profile = (Join-Path $root 'profile'); StateRoot = $root; CodexHome = (Join-Path $root 'temp-home') }
$install = [pscustomobject]@{ Executable = (Join-Path $root 'ChatGPT.exe'); PackageFamilyName = 'fixture'; ApplicationId = 'app' }
$sessionHome = Join-Path $root 'persistent-home'
$script:launches = 0
$script:ambiguous = $false

function Invoke-CommandInDesktopPackage {
  [CmdletBinding()]
  param($PackageFamilyName, $AppId, $Command, [Alias('Args')]$LauncherArguments)
  $script:launches++
  if ($PackageFamilyName -ne 'fixture' -or $AppId -ne 'app' -or [IO.Path]::GetFileName($Command) -ne 'cmd.exe') {
    throw 'Unexpected package launch arguments.'
  }
  $expected = '/d /c "' + (Join-Path $root 'package-launch.cmd') + '"'
  if ($LauncherArguments -cne $expected) { throw 'The launcher path was not quoted.' }
  'Mock package output must not contaminate the process return value.'
}

function Get-CimInstance($ClassName, $Filter) {
  if ($ClassName -ne 'Win32_Process' -or $Filter -ne "Name = 'ChatGPT.exe'") { throw 'Unexpected process query.' }
  $profileToken = '"--user-data-dir=' + $paths.Profile + '"'
  $validArgs = $profileToken + ' --remote-debugging-address=127.0.0.1 --remote-debugging-port=0'
  $now = [DateTime]::UtcNow.AddSeconds(1)
  foreach ($fixture in @(
    @{ id = 1; date = $now; command = ($profileToken + ' --remote-debugging-port=9222') },
    @{ id = 2; date = $now; command = ($validArgs + ' --type=renderer') },
    @{ id = 3; date = $now.AddMinutes(-2); command = $validArgs },
    @{ id = 4; date = $now; command = $validArgs }
  )) {
    [pscustomobject]@{ ProcessId = $fixture.id; ExecutablePath = $install.Executable; CreationDate = $fixture.date; CommandLine = $fixture.command }
  }
  if ($script:ambiguous) {
    [pscustomobject]@{ ProcessId = 5; ExecutablePath = $install.Executable; CreationDate = $now; CommandLine = $validArgs }
  }
}

function Get-Process {
  [CmdletBinding()]
  param([int]$Id)
  if ($Id -ne 4) { throw 'Selected an unrelated process.' }
  [pscustomobject]@{ Id = $Id }
}

try {
  $selected = @(Start-IsolatedPackagedCodex $install $paths $sessionHome @('OPENAI_API_KEY', 'CODEX_HOME'))
  if ($selected.Count -ne 1 -or $selected[0].Id -ne 4) { throw 'The launcher did not return exactly one matching process.' }
  $batch = [IO.File]::ReadAllText((Join-Path $root 'package-launch.cmd'))
  foreach ($expectedLine in @(
    'set "OPENAI_API_KEY="', ('set "CODEX_HOME=' + $sessionHome + '"'),
    ('set "CODEX_SQLITE_HOME=' + (Join-Path $paths.CodexHome 'sqlite') + '"'),
    ('set "CODEX_ELECTRON_USER_DATA_PATH=' + $paths.Profile + '"'), ('"--user-data-dir=' + $paths.Profile + '"')
  )) {
    if (!$batch.Contains($expectedLine)) { throw "The generated launcher is missing $expectedLine" }
  }
  try { Start-IsolatedPackagedCodex $install $paths ($sessionHome + '&invalid') @(); throw 'Unsafe value accepted.' }
  catch { if ($_.Exception.Message -notmatch 'cannot pass safely') { throw } }
  if ($script:launches -ne 1) { throw 'An unsafe value reached the launch call.' }
  $script:ambiguous = $true
  try { Start-IsolatedPackagedCodex $install $paths $sessionHome @(); throw 'Ambiguous roots accepted.' }
  catch { if ($_.Exception.Message -notmatch 'More than one') { throw } }
  'PASS packaged launch quoting, environment, stale and unrelated processes, and ambiguity'
} finally {
  Remove-Item -LiteralPath (Join-Path $root 'package-launch.cmd') -Force -ErrorAction SilentlyContinue
  Remove-Item -LiteralPath $root -Force
}
