$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/media.ps1')
. (Join-Path $repo 'engine/scripts/common-windows.ps1')
. (Join-Path $repo 'engine/scripts/theme-windows.ps1')
. (Join-Path $repo 'scripts/skin-manager.ps1')
. (Join-Path $PSScriptRoot 'support/isolated-media-locks.ps1')
function Assert($condition,$message){if(!$condition){throw $message}}
function New-TestRequest {
  $script:DynamicManagerRequest=[hashtable]::Synchronized(@{Cancel=$false;CanCancel=$true;Clock=[Diagnostics.Stopwatch]::StartNew()})
  $script:SkinManager.EngineRequest=$script:DynamicManagerRequest
}
$originalLocalAppData=$env:LOCALAPPDATA
$sandbox=Join-Path ([IO.Path]::GetTempPath()) ('manager-guard-'+[guid]::NewGuid().ToString('N'))
$window=$null
try{
  $env:LOCALAPPDATA=$sandbox
  $root=Join-Path $sandbox 'CodexDynamicSkin'
  $script:DynamicInstallRoot=$root
  $engine=Join-Path $root 'engine/scripts'
  [void][IO.Directory]::CreateDirectory($engine)
  foreach($check in @(@('session',90,'check'),@('confirm',140,'prompt'),@('confirmRestore',140,'prompt'),@('confirmClose',140,'prompt'),
      @('restart',150,'connect'),@('connect',150,'connect'),@('restore',150,'restore'),@('watch',210,'media'),@('verify',210,'media'))){
    $phase,$limit,$code=$check
    Assert (!(Get-DynamicEngineDeadline $phase ($limit-0.1) 599)) "Early deadline in $phase"
    Assert ((Get-DynamicEngineDeadline $phase $limit 599) -eq "B15-$code") "Missing deadline in $phase"
    Assert ((Get-DynamicEngineDeadline $phase 0 600) -eq 'B15-total') "Missing overall deadline in $phase"
  }
  $tracker=@{Output=(Join-Path $root 'output');Video=(Join-Path $root 'injector.log');Last=0}
  [IO.File]::WriteAllText($tracker.Video,"@video:123:attached:100`n")
  $events=[Collections.Generic.List[string]]::new()
  foreach($stage in 'session','confirm','restart','confirm','restart','prepare','watch:123','confirm','declined','confirmClose','confirmRestore'){
    [IO.File]::AppendAllText($tracker.Output,"@apply:$stage`n")
    Update-DynamicApplyProgress $tracker {$events.Add($args[0])}
  }
  Assert (($events -like '@stage:*') -join ',' -eq '@stage:50,@stage:52,@stage:53,@stage:55,@stage:92') 'Repeated question changed numeric progress'
  Assert (($events -like '等待确认是否重启*').Count -eq 3 -and $events[-2] -like '等待确认是否关闭*' -and $events[-1] -like '等待确认是否恢复*') 'A repeated prompt left a stale caption'
  'PASS repeated prompts after restart and video transfer, monotonic progress and real deadline boundaries'

  $window=New-DynamicSkinManagerWindow -StateRoot $root
  $controls=@{}
  foreach($id in 'CancelApplyButton','CancelConnectionButton','EngineWaitHint','WorkOverlay','StatusText','ConnectionLabel','ConnectionProgress','ConnectionLoading'){
    $controls[$id]=$window.FindName($id)
  }
  $script:SkinManager=@{Controls=$controls;Window=$window;Busy=$true;PendingOperation='Open'}
  Register-DynamicManagerClosingGuard $window
  New-TestRequest
  $controls.ConnectionLoading.Visibility='Visible'
  $controls.StatusText.Text='等待确认是否重启 Codex…'
  Update-DynamicEngineCancel
  Assert ($controls.ConnectionLabel.Text -like '等待确认*' -and $controls.CancelConnectionButton.Visibility -eq 'Visible') 'Connection skipped prompt/cancellation'
  $controls.CancelConnectionButton.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
  Assert ($script:DynamicManagerRequest.Cancel -and $controls.CancelConnectionButton.Visibility -eq 'Collapsed') 'Connection cancel button was inert'
  $script:SkinManager.PendingOperation='Apply'
  New-TestRequest
  $script:DynamicManagerRequest.Clock=@{Elapsed=[timespan]::FromSeconds(65)}
  Update-DynamicEngineCancel
  Assert ($controls.EngineWaitHint.Text -ceq '已用 01:05' -and $controls.EngineWaitHint.Visibility -eq 'Visible') 'No sign of life during long inspection'
  Assert (Request-DynamicEngineCancel) 'Missed file check cancellation'
  $path=Join-Path $root 'video.mp4'
  [IO.File]::WriteAllBytes($path,[byte[]]::new(2MB+37))
  $hash=(Get-FileHash $path).Hash.ToLowerInvariant()
  $err=$null
  try{Get-DynamicImportHash $path -Applying}catch{$err=$_.Exception}
  Assert (Test-DynamicOperationCancelled $err) 'Media verification ignored cancellation'
  New-TestRequest
  Assert ((Get-DynamicImportHash $path -Applying) -ceq $hash) 'Incremental file check changed the digest'
  $script:DynamicManagerRequest.Clock=@{Elapsed=[timespan]::FromSeconds(181)}
  $err=$null
  try{Get-DynamicImportHash $path -Applying}catch{$err=$_.Exception}
  Assert ($err.Data['UserMessageCode'] -ceq 'B15-media') 'File check failed to time out'
  'PASS native controls and large media cancellation, timeout and retry'

  # The real engine is never started. The test child uses only the production
  # handshake/result functions and writes sentinel files inside this sandbox.
  $child=@'
param([switch]$PromptRestart,[string]$ResultToken,[switch]$FromManager,[switch]$ConnectionOnly)
$ErrorActionPreference='Stop'
. '__COMMON__'
$script:StateRoot=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
if(!$FromManager -or !$PromptRestart){throw 'Missing explicit manager context'}
$mode=[IO.File]::ReadAllText((Join-Path $StateRoot 'mode'))
[IO.File]::AppendAllText((Join-Path $StateRoot 'attempts'),"$mode`n")
$seen=Join-Path $StateRoot ('seen-'+$mode)
function Wait-ForParent {
  $until=[datetime]::UtcNow.AddSeconds(20)
  while(![IO.File]::Exists($seen)){
    if([datetime]::UtcNow -ge $until){throw 'No parent acknowledgement'}
    Start-Sleep -Milliseconds 25
  }
}
if($mode -eq 'cancel'){
  Write-Host '@apply:session'
  Wait-ForParent
}
Enter-DreamSkinManagerCommit
[IO.File]::WriteAllText((Join-Path $StateRoot ('committed-'+$mode)),'1')
if($mode -in 'stall','late-result'){
  if($mode -eq 'late-result'){Write-DreamSkinStartResult $StateRoot $ResultToken success none not-needed}
  Write-Host '@apply:session'
  Start-Sleep -Seconds 60
  throw 'The parent did not interrupt the stalled fixture'
}
if($mode -eq 'close'){
  Write-Host '@confirm:timeout'
  Write-DreamSkinStartResult $StateRoot $ResultToken failure codex-close-failed retained
  exit 1
}
Write-Host '@apply:connect'
if($mode -eq 'cooperate'){
  try{
    for($i=0;$i -lt 400;$i++){Assert-DreamSkinManagerDeadline;Start-Sleep -Milliseconds 50}
  }catch [TimeoutException]{
    [IO.File]::WriteAllText((Join-Path $StateRoot 'graceful'),'1')
    Write-DreamSkinStartResult $StateRoot $ResultToken failure internal-start-failure retained
    exit 1
  }
  throw 'Deadline did not reach the child'
}
if($mode -eq 'protected'){Wait-ForParent}
Write-DreamSkinStartResult $StateRoot $ResultToken success none not-needed
'@
  [IO.File]::WriteAllText((Join-Path $engine 'start-dream-skin.ps1'),$child.Replace('__COMMON__',(Join-Path $repo 'engine/scripts/common-windows.ps1').Replace("'","''")))
  $old=Join-Path $root 'video-theme.json'
  [IO.File]::WriteAllText($old,'{"filePath":"original"}')
  $previous=(Get-FileHash $old).Hash
  $prepared=[pscustomobject]@{Kind='Video';Path=$path;Preview=(Join-Path $repo 'engine/assets/demo-background.png');Size=(Get-Item $path).Length;Sha256=$hash}
  foreach($expected in 'B15-recovery','B16-recovery'){
    New-TestRequest
    $trial=@{Count=0}
    $err=$null
    try{
      Set-DynamicBackground $prepared $root {
        $trial.Count++
        if($trial.Count -eq 1){throw 'initial renderer failure'}
        if($expected -eq 'B16-recovery'){
          $script:DynamicManagerRequest.PromptStatus='timeout'
          throw [OperationCanceledException]::new('Prompt expired')
        }
        throw (New-DynamicEngineTimeout 'B15-media')
      }
    }catch{$err=$_.Exception}
    Assert ($trial.Count -eq 2 -and $err.Data['UserMessageCode'] -ceq $expected -and (Get-FileHash $old).Hash -ceq $previous) "Misreported recovery: $err"
  }
  'PASS restored files and distinct recovery prompt and engine deadlines'
  foreach($mode in 'cancel','close','cooperate','stall','late-result','protected'){
    New-TestRequest
    Update-DynamicEngineCancel
    [IO.File]::WriteAllText((Join-Path $root 'mode'),$mode)
    $report={
      param($message)
      if($message -notin '@stage:50','@stage:54'){return}
      if($mode -eq 'cancel'){
        $controls.CancelApplyButton.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
      }elseif($mode -eq 'protected'){
        # Race a stale enabled button against a child which already owns the ticket.
        $script:DynamicManagerRequest.CanCancel=$true
        Assert (!(Request-DynamicEngineCancel)) 'A stale cancel crossed the commit boundary'
      }else{
        $script:DynamicManagerRequest.Clock=@{Elapsed=[timespan]::FromSeconds(601)}
      }
      [IO.File]::WriteAllText((Join-Path $root ('seen-'+$mode)),'1')
    }
    $err=$null
    try{Set-DynamicBackground $prepared $root {Invoke-DynamicEngine -StateRoot $root -Report $report}}catch{$err=$_.Exception}
    if($mode -eq 'protected'){
      if($err){throw $err}
      Assert ((Get-FileHash $old).Hash -ne $previous -and !$script:DynamicManagerRequest.Cancel) 'Cannot retry after failed switch'
    }else{
      Assert ((Get-FileHash $old).Hash -ceq $previous -and !(Test-Path (Join-Path $root 'active-theme'))) "Did not roll back $mode"
      if($mode -eq 'cancel'){
        Assert ((Test-DynamicOperationCancelled $err) -and !(Test-Path (Join-Path $root 'committed-cancel'))) "Unsafe cancel: $err"
      }elseif($mode -eq 'close'){
        Assert ($err.Data['UserMessageCode'] -eq 'B16-timeout') "Missing close timeout: $err"
      }else{
        Assert ($err.Data['UserMessageCode'] -eq 'B15-total') "Missing operation timeout: $err"
        if($mode -eq 'cooperate'){Assert (Test-Path (Join-Path $root 'graceful')) 'Skipped cooperative shutdown'}
      }
    }
    Assert (@(Get-ChildItem $root -Filter 'media-rollback-*').Count -eq 0) "Leaked backup for $mode"
    Assert (@([IO.File]::ReadAllLines((Join-Path $root 'attempts'))|Where-Object {$_ -eq $mode}).Count -eq 1) "Unexpected second launch: $mode"
    Assert (!$script:DynamicManagerRequest.Gate -and !$script:DynamicManagerRequest.CanCancel) 'Request gate leaked'
    "PASS engine boundary: $mode"
  }
}finally{
  if($window){$script:SkinManager.Busy=$false;$window.Close()}
  $env:LOCALAPPDATA=$originalLocalAppData
  if(![IO.Path]::GetFullPath($sandbox).StartsWith([IO.Path]::GetFullPath([IO.Path]::GetTempPath()),[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe cleanup'}
  if(Test-Path -LiteralPath $sandbox){Remove-Item -LiteralPath $sandbox -Recurse -Force}
}
