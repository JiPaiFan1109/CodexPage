$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/media.ps1')
. (Join-Path $repo 'engine/scripts/common-windows.ps1')
. (Join-Path $repo 'engine/scripts/theme-windows.ps1')
# Exercise the real redirected child-process boundary in Windows PowerShell 5.1.
# Losing its exit handle used to turn a successful apply into a wallpaper rollback.
$sandbox=Join-Path ([IO.Path]::GetTempPath()) ('media-result-'+[guid]::NewGuid().ToString('N'))
. (Join-Path $PSScriptRoot 'support/isolated-media-locks.ps1')
$originalLocalAppData=$env:LOCALAPPDATA
try {
  $env:LOCALAPPDATA=$sandbox
  $root=Join-Path $sandbox 'CodexDynamicSkin'
  $script:DynamicInstallRoot=$root
  $engine=Join-Path $root 'engine/scripts'
  [void][IO.Directory]::CreateDirectory($engine)
  $fixture=@'
param([switch]$PromptRestart,[string]$ResultToken,[switch]$ConnectionOnly,[switch]$AutomaticConnection,[switch]$FromManager)
$root=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Start-Sleep -Milliseconds 350
$mode=[IO.File]::ReadAllText((Join-Path $root 'fixture-mode'))
if($mode -eq 'progress'){
  if(!$FromManager){throw 'Interactive engine lost its manager window'}
  function Wait-Stage($percent) {
    $deadline=[datetime]::UtcNow.AddSeconds(15)
    while(![IO.File]::Exists((Join-Path $root "seen-$percent"))){
      if([datetime]::UtcNow -ge $deadline){throw "Manager missed stage $percent"}
      Start-Sleep -Milliseconds 50
    }
  }
  Write-Host '@apply:session'
  Wait-Stage 50
  Write-Host '@apply:confirm'
  Wait-Stage 52
  Write-Host '@apply:restart'
  Wait-Stage 53
  Write-Host '@apply:video'
  Wait-Stage 60
  $log=Join-Path $root 'injector.log'
  [IO.File]::WriteAllText($log, "@video:123:attached:100`n@video:456:read:50`n@video:456:attached:100")
  Write-Host '@apply:watch:456'
  Wait-Stage 68
  [IO.File]::WriteAllText($log, "@video:456:upload:75`n@video:123:attached:100`n")
  Wait-Stage 86
  [IO.File]::AppendAllText($log, "@video:456:attached:100`n")
  Wait-Stage 92
}
if($mode -eq 'missing'){exit 7}
if($mode -eq 'deferred'){
  if($FromManager -or $PromptRestart -or !$AutomaticConnection -or !$ConnectionOnly){throw 'Unexpected automatic launch policy'}
  $json=@{schemaVersion=1;token=$ResultToken;outcome='failure';category='restart-required';appearanceRecovery='retained'}|ConvertTo-Json -Compress
  [IO.File]::WriteAllText((Join-Path $root ('.start-result-'+$ResultToken+'.json')),$json)
  exit 0
}
if(!$PromptRestart -or $AutomaticConnection){throw 'Explicit requests must keep consent'}
$outcome='success';$category='none'
if($mode -eq 'cancelled'){
  Write-Host '@confirm:timeout'
  $outcome='failure';$category='cancelled'
}
if($mode -eq 'failure'){$outcome='failure';$category='cdp-launch-failed'}
if($mode -like 'pending*'){$outcome='pending'}
if($mode -like 'sign-in*'){$outcome='pending';$category='sign-in-required'}
if($mode -eq 'pending-connect' -and -not $ConnectionOnly){throw 'Connection-only mode was not forwarded'}
$json=@{schemaVersion=1;token=$ResultToken;outcome=$outcome;category=$category;appearanceRecovery='not-needed'}|ConvertTo-Json -Compress
[IO.File]::WriteAllText((Join-Path $root ('.start-result-'+$ResultToken+'.json')),$json)
if($mode -in @('nonzero','pending-nonzero','sign-in-nonzero')){exit 7}
exit 0
'@
  foreach($name in @('start-dream-skin.ps1','restore-dream-skin.ps1')){
    [IO.File]::WriteAllText((Join-Path $engine $name),$fixture)
  }
  [IO.File]::WriteAllText((Join-Path $root 'fixture-mode'),'success')
  $preview=Join-Path $repo 'engine/assets/demo-background.png'
  foreach($name in @('earth','campfire')){
    $path=Join-Path $root ($name+'.mp4')
    [IO.File]::WriteAllText($path,$name)
    $prepared=[pscustomobject]@{Kind='Video';Path=$path;Preview=$preview;Size=(Get-Item $path).Length;Sha256=(Get-FileHash $path).Hash.ToLowerInvariant()}
    Set-DynamicBackground -Prepared $prepared -StateRoot $root -Apply {Invoke-DynamicEngine -StateRoot $root}
  }
  $null=Initialize-DreamSkinThemeStore -SkillRoot (Join-Path $repo 'engine') -StateRoot $root
  $saved=[IO.File]::ReadAllText((Join-Path $root 'video-theme.json'))|ConvertFrom-Json
  if($saved.filePath -ne (Join-Path $root 'campfire.mp4')){throw 'Successful switch reverted to earth on startup initialization'}
  if(@(Get-ChildItem $root -Filter '.start-result-*.json').Count -ne 2){throw 'Successful switches unexpectedly triggered a rollback apply'}
  'PASS earth to campfire persists through startup initialization without rollback'
  [IO.File]::WriteAllText((Join-Path $root 'fixture-mode'),'progress')
  $script:DynamicManagerRequest=@{PromptStatus=$null}
  $events=[Collections.Generic.List[string]]::new()
  Invoke-DynamicEngine -StateRoot $root -Report {
    param($value)
    $events.Add($value)
    if($value -match '^@stage:(\d+)$'){[IO.File]::WriteAllText((Join-Path $root ('seen-'+$Matches[1])), '')}
  }
  if(($events -like '@stage:*') -join ',' -ne '@stage:50,@stage:52,@stage:53,@stage:60,@stage:68,@stage:86,@stage:92'){
    throw "Wrong progress, stale watcher, partial line or early success: $($events -join ', ')"
  }
  'PASS live progress survives redirected output and ignores stale or incomplete records'
  [IO.File]::WriteAllText((Join-Path $root 'fixture-mode'),'success')
  if((Invoke-DynamicEngine -StateRoot $root -Restore) -ne $true){throw 'Successful restore was rejected'}
  'PASS redirected successful apply and restore retain success'
  [IO.File]::WriteAllText((Join-Path $root 'fixture-mode'),'deferred')
  if((Invoke-DynamicEngine -StateRoot $root -ConnectionOnly -AutomaticConnection) -ne $false){throw 'Deferred restart was presented as a connection'}
  [IO.File]::WriteAllText((Join-Path $root 'fixture-mode'),'success')
  foreach($mode in @('nonzero','missing','failure','cancelled')){
    [IO.File]::WriteAllText((Join-Path $root 'fixture-mode'),$mode)
    $failure=$null
    try {Invoke-DynamicEngine -StateRoot $root} catch {$failure=$_}
    if(-not $failure){throw "Accepted unsuccessful child: $mode"}
    if($mode -in @('nonzero','missing') -and $failure.Exception.Message -notmatch '7'){throw 'Lost actual nonzero exit code'}
    if($mode -eq 'failure' -and $failure.Exception.Message -notmatch 'cdp-launch-failed'){throw 'Lost structured failure reason'}
    if($mode -eq 'cancelled' -and -not(Test-DynamicOperationCancelled $failure.Exception)){throw 'Lost cancellation semantics'}
    "PASS $mode"
  }
  if($script:DynamicManagerRequest.PromptStatus -ne 'timeout'){throw 'Lost timeout feedback after cancelled apply'}
  if((Invoke-DynamicEngine -StateRoot $root -Restore) -ne $false){throw 'Cancelled restore was not preserved'}
  [IO.File]::WriteAllText((Join-Path $root 'fixture-mode'),'pending-connect')
  Invoke-DynamicEngine -StateRoot $root -ConnectionOnly
  if($script:DynamicManagerRequest.PromptStatus){throw 'Stale cancellation feedback was reused'}
  [IO.File]::WriteAllText((Join-Path $root 'fixture-mode'),'pending')
  foreach($restore in @($false,$true)){
    $failure=$null
    try{Invoke-DynamicEngine -StateRoot $root -Restore:$restore}catch{$failure=$_}
    if(-not $failure){throw 'Apply/restore accepted pending as a committed result'}
  }
  [IO.File]::WriteAllText((Join-Path $root 'fixture-mode'),'pending-nonzero')
  $failure=$null
  try{Invoke-DynamicEngine -StateRoot $root -ConnectionOnly}catch{$failure=$_}
  if(-not $failure){throw 'Pending connection accepted a failing process'}
  'PASS pending is only accepted for a successful connection-only child; apply/restore remain strict'
  # Nobody is signed in to Codex. The wallpaper that was chosen stays, and nothing is applied a second time.
  [IO.File]::WriteAllText((Join-Path $root 'fixture-mode'),'sign-in')
  $before=@(Get-ChildItem $root -Filter '.start-result-*.json').Count
  $path=Join-Path $root 'earth.mp4'
  $prepared=[pscustomobject]@{Kind='Video';Path=$path;Preview=$preview;Size=(Get-Item $path).Length;Sha256=(Get-FileHash $path).Hash.ToLowerInvariant()}
  Set-DynamicBackground -Prepared $prepared -StateRoot $root -Apply {Invoke-DynamicEngine -StateRoot $root}
  $saved=[IO.File]::ReadAllText((Join-Path $root 'video-theme.json'))|ConvertFrom-Json
  if($saved.filePath -ne $path){throw 'The wallpaper was taken back because nobody is signed in'}
  if(@(Get-ChildItem $root -Filter '.start-result-*.json').Count -ne $before+1){throw 'It was applied more than once'}
  Invoke-DynamicEngine -StateRoot $root -ConnectionOnly
  foreach($mode in 'restore','sign-in-nonzero'){
    if($mode -ne 'restore'){[IO.File]::WriteAllText((Join-Path $root 'fixture-mode'),$mode)}
    $failure=$null
    try{Invoke-DynamicEngine -StateRoot $root -Restore:($mode -eq 'restore')}catch{$failure=$_}
    if(-not $failure){throw "Signing in excused $mode"}
  }
  'PASS a Codex that waits for somebody to sign in keeps the wallpaper that was chosen'
} finally {
  $env:LOCALAPPDATA=$originalLocalAppData
  $resolved=[IO.Path]::GetFullPath($sandbox)
  $tempRoot=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')+'\'
  if(-not $resolved.StartsWith($tempRoot,[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe fixture cleanup'}
  if(Test-Path -LiteralPath $resolved){Remove-Item -LiteralPath $resolved -Recurse -Force}
}
