$ErrorActionPreference='Stop'
$source=Join-Path $PSScriptRoot '../engine/scripts'
. (Join-Path $source 'launch-dream-skin.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ('codexpage-shortcut-'+[guid]::NewGuid().ToString('N'))
$scripts=Join-Path $root 'engine/scripts'
[void][IO.Directory]::CreateDirectory($scripts)
function Assert-Shortcut($value,[string]$message){if(!$value){throw $message}}
$log=Join-Path $root 'steps'
$modePath=Join-Path $root 'mode'
$paused=Join-Path $root 'paused'
$session=Join-Path $root 'state.json'
function Set-Fixture([string]$mode){
  [IO.File]::WriteAllText($modePath,$mode)
  [IO.File]::WriteAllText($log,'')
}
function Assert-Steps([string]$steps){
  Assert-Shortcut ([IO.File]::ReadAllText($log) -ceq $steps) ('Unexpected shortcut actions, expected '+$steps)
}
try {
  # Real shortcut supervisor, child, locks and decision code. The Store, process
  # enumeration and all activation/close/prompt calls are test doubles.
  foreach($file in 'loopback-http','config-utf8','launch-dream-skin','start-dream-skin'){
    Copy-Item -LiteralPath (Join-Path $source ($file+'.ps1')) -Destination $scripts
  }
  $fixtures=@'
$script:qaRoot=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
function Record-Step([string]$step){[IO.File]::AppendAllText((Join-Path $script:qaRoot 'steps'),$step)}
function Get-DreamSkinCodexInstall {return [pscustomobject]@{Executable='fixture';Version='test'}}
function Get-DreamSkinRegisteredCodexInstalls {Get-DreamSkinCodexInstall}
function Get-DreamSkinCodexProcesses {
  param($Codex)
  $mode=[IO.File]::ReadAllText((Join-Path $script:qaRoot 'mode'))
  if($mode -eq 'closed'){return @()}
  if($mode -eq 'managed'){$line='ChatGPT.exe --remote-debugging-port=5111'}
  elseif($mode -eq 'custom'){$line='ChatGPT.exe --user-data-dir="X:\different"'}
  elseif($mode -eq 'unknown'){$line=$null}
  elseif($mode -in 'own','beside'){$line='ChatGPT.exe --remote-debugging-address=127.0.0.1 --remote-debugging-port=5111 --user-data-dir='+(Join-Path $script:qaRoot 'cdp-profile')}
  else{$line='ChatGPT.exe'}
  $main=[pscustomobject]@{ProcessId=11;ParentProcessId=3;CommandLine=$line}
  $child=[pscustomobject]@{ProcessId=12;ParentProcessId=11;CommandLine='ChatGPT.exe --type=renderer'}
  if($mode -eq 'mixed'){return @($main,$child,[pscustomobject]@{ProcessId=13;ParentProcessId=7;CommandLine='ChatGPT.exe --remote-debugging-port=6123'})}
  if($mode -eq 'beside'){return @($main,$child,[pscustomobject]@{ProcessId=13;ParentProcessId=7;CommandLine='ChatGPT.exe'})}
  return @($main,$child)
}
function Test-DreamSkinPaused {param($StateRoot);return (Test-Path -LiteralPath (Join-Path $StateRoot 'paused'))}
function Test-DreamSkinExternalSourceMissing {param($StateRoot);return $false}
function Start-DreamSkinCodex {param($Codex,$Arguments)
  if($Arguments -or $Codex.Version -ne 'test'){Record-Step 'D';throw 'Unexpected profile change'}
  Record-Step 'A';return 11
}
function Show-DreamSkinWallpaperWindow {param($StateRoot,$Codex,$Port,$ProfilePath,$Request)
  if($ProfilePath -cne (Join-Path $script:qaRoot 'cdp-profile') -or $Request){throw 'Another window was asked for'}
  Record-Step "W$Port"
}
function Get-DreamSkinNodeRuntime {Record-Step 'N';throw 'Node must not be needed to reopen a native window'}
function Read-DreamSkinRecoveryIntent {return $null}
function Read-DreamSkinState {param($Path);Record-Step 'R';return $null}
function Confirm-DreamSkinRestart {Record-Step 'P';throw 'No prompt expected'}
function Stop-DreamSkinCodex {Record-Step 'X';throw 'No close expected'}
function Set-DreamSkinPaused {Record-Step 'S';throw 'No pause changes expected'}
'@
  $common=[IO.File]::ReadAllText((Join-Path $source 'common-windows.ps1'))
  $lock='Local\CodexDynamicSkin.$sid.Operation'
  Assert-Shortcut ($common.Contains($lock)) 'Operation lock fixture needs an update'
  $common=$common.Replace($lock,('Local\CodexPage.Tests.'+[IO.Path]::GetFileName($root)))
  [IO.File]::WriteAllText((Join-Path $scripts 'common-windows.ps1'),$common+[environment]::NewLine+$fixtures,[Text.UTF8Encoding]::new($true))
  foreach($file in 'theme-windows','localization-windows','video-windows','fast-resume','existing-session','multi-instance'){
    [IO.File]::WriteAllText((Join-Path $scripts ($file+'.ps1')),'# isolated host')
  }
  [IO.File]::WriteAllText($paused,'keep')
  foreach($mode in 'plain','closed'){
    Set-Fixture $mode
    $quick=Invoke-DynamicQuickLauncher -ScriptRoot $scripts
    Assert-Shortcut $quick 'A restored shortcut went through a full connection'
    Assert-Steps 'A'
    Assert-Shortcut (!(Test-Path -LiteralPath (Join-Path $root 'logs'))) 'Expected restore was logged as a startup failure'
    Assert-Shortcut (([IO.File]::ReadAllText($paused) -ceq 'keep') -and !(Test-Path -LiteralPath $session)) 'Shortcut changed restored state'
  }
  # Slow path repeats the check after taking the operation lock. An existing
  # ordinary window without a CDP endpoint is activated, never force-restarted.
  Set-Fixture 'plain'
  Start-DynamicFullLauncher -ScriptRoot $scripts
  Assert-Steps 'A'
  [IO.File]::WriteAllText($session,'stale')
  # Only our own Codex is shown while the wallpaper is paused, whatever else is open.
  foreach($mode in 'custom','managed','mixed','unknown','own','beside'){
    Set-Fixture $mode
    Start-DynamicFullLauncher -ScriptRoot $scripts
    Assert-Steps $(if($mode -in 'own','beside'){'W5111'}else{''})
    Assert-Shortcut (([IO.File]::ReadAllText($paused) -ceq 'keep') -and ([IO.File]::ReadAllText($session) -ceq 'stale')) 'A separate profile was changed'
  }
  # The launcher has opened that window a moment ago.
  Set-Fixture 'own'
  Start-DynamicFullLauncher -ScriptRoot $scripts -AttachOnly
  Assert-Steps ''
  [IO.File]::Delete($paused)
  [IO.File]::Delete($session)
  Set-Fixture 'plain'
  Start-DynamicFullLauncher -ScriptRoot $scripts
  Assert-Steps 'A'
  foreach($file in Get-ChildItem -LiteralPath (Join-Path $root 'logs') -Filter '*-error.log'){
    Assert-Shortcut (!$file.Length) 'Native shortcut went through error recovery'
  }
  . (Join-Path $scripts 'common-windows.ps1')
  Assert-Shortcut (!(Open-DreamSkinNativeShortcut -Codex (Get-DreamSkinCodexInstall) -Processes @() -Paused $false)) 'A regular wallpaper cold start was bypassed'
  foreach($expected in 'restart-required','superseded'){
    Set-Fixture 'plain'
    if($expected -eq 'superseded'){[IO.File]::WriteAllText($paused,'keep')}
    $id=[guid]::NewGuid().ToString('N')
    & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File (Join-Path $scripts 'start-dream-skin.ps1') -ConnectionOnly -AutomaticConnection -ResultToken $id | Out-Null
    Assert-Shortcut ($LASTEXITCODE -eq 0) 'Automatic manager connection should defer'
    $result=Read-DreamSkinStartResult -StateRoot $root -Token $id
    Assert-Shortcut ($result.outcome -eq 'failure' -and $result.category -eq $expected -and $result.appearanceRecovery -eq 'retained') 'Incorrect automatic connection result'
    Assert-Steps ''
  }
  'PASS restored shortcut with closed, live, paused, stale, mixed and foreign profiles, no prompt or termination'
}finally{
  if([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($root)) -ine [IO.Path]::GetTempPath().TrimEnd('\')){throw 'Unexpected cleanup target'}
  if(Test-Path -LiteralPath $root){Remove-Item -LiteralPath $root -Recurse -Force}
}
