$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/manager/work.ps1')
. (Join-Path $PSScriptRoot '../scripts/manager/dialogs.ps1')
. (Join-Path $PSScriptRoot '../scripts/update-ui.ps1')
$script:SkinManager=@{Busy=$true;ReadyUpdateStage='fake';Controls=@{}}
Show-DynamicManagerFailure 'failed' Update
$script:SkinManager.MonitorRequest=@{Active=$true}
Start-DynamicUpdateHandoff 'fake'
if($script:SkinManager.MonitorRequest.Active){throw 'A queued update did not cancel monitor recovery'}
Start-DynamicManagerWork LibrarySync 'abc'
function Show-DynamicManagerFailure {param($Err,$Op) $script:seen+=$Err}
function Start-DynamicUpdateHandoff {param($Stage) $script:seen+=$Stage}
function Start-DynamicManagerWork {param($Op,$Id) $script:seen+=$Id}
$script:seen=''
Invoke-DynamicManagerPending
if($seen){throw 'Ran while busy'}
$script:SkinManager.Busy=$false
1..4|ForEach-Object {Invoke-DynamicManagerPending}
if($seen -ne 'failedfakeabc'){throw 'Lost or repeated pending action'}

# Cancelling a modal share releases Busy and should resume an already verified update
# on this turn, without waiting for the three second source timer.
. (Join-Path $PSScriptRoot '../scripts/manager/work-actions.ps1')
function Test-DynamicManagerDraftSaved {return $true}
function Close-DynamicStudioMenus {}
function Update-DynamicManagerButtons {}
function Show-MineCodexShareDialog {param($Owner,$Name,$Info)
  if(!$script:SkinManager.Busy){throw 'Share did not own Busy'}
  $script:SkinManager.PendingHandoff=$script:SkinManager.ReadyUpdateStage='ready'
  return $null
}
$script:SkinManager.Workspace=@{State=@{};ShareInfo={@{}};ShareWork={throw 'Unexpected upload'}}
$script:SkinManager.Controls=@{WallpaperList=@{};WorkProgress=@{};StatusText=@{}}
Invoke-DynamicWorkAction Share @{IsAvailable=$true;Work=@{Id='test'};Id='work:test';Name='local'}
if($script:SkinManager.Busy -or $script:SkinManager.PendingHandoff -or $seen -cne 'failedfakeabcready'){throw 'Share cancellation stranded the update'}
Invoke-DynamicManagerPending
if($seen -cne 'failedfakeabcready'){throw 'Duplicate handoff'}

# Windows PowerShell 5.1 can mark a caught cancellation as HadErrors without
# returning any stream errors. Only a structured cancellation may use that case.
function Update-DynamicManagerConnectionBadge {}
function Update-DynamicManagerList {}
function Show-DynamicManagerToast {param($Message,$Kind) $script:notice=$Kind}
function Show-DynamicManagerFailure {param($Err,$Op) $script:notice=$Err.Message}
foreach($mode in 'cancel','error','empty'){
  $script:notice=''
  $messages=@()
  if($mode -eq 'error'){$messages=@([pscustomobject]@{Exception=[Exception]::new('real failure')})}
  $worker=[pscustomobject]@{HadErrors=$true;Streams=@{Error=$messages};Receipt=@{Cancelled=($mode -ne 'empty');Message='cancelled';Items=@();Status=@{}}}
  $worker|Add-Member ScriptMethod EndInvoke {param($async) $this.Receipt}
  $worker|Add-Member ScriptMethod Dispose {}
  $timer=[pscustomobject]@{}
  $timer|Add-Member ScriptMethod Stop {}
  $controls=@{WorkOverlay=@{Visibility='Visible'};WorkProgress=@{Value=48};StatusText=@{Text=''}}
  $script:SkinManager=@{Busy=$true;PendingOperation='Apply';ProbePause=120;Controls=$controls;Timer=$timer;Async=@{IsCompleted=$true};
    Queue=[Collections.Concurrent.ConcurrentQueue[string]]::new();Worker=$worker;Runspace=$worker}
  Complete-DynamicManagerWork
  if($script:SkinManager.Busy -or $controls.WorkOverlay.Visibility -ne 'Collapsed' -or $controls.WorkProgress.Value -eq 100){throw 'Unsuccessful apply did not release its overlay'}
  # The checks of the connection have become rare while Codex showed no window. After an operation they start over.
  $next=($script:SkinManager.ConnectionProbeAfter-[datetime]::UtcNow).TotalSeconds
  if($script:SkinManager.ProbePause -ne 15 -or $next -gt 15 -or $next -lt 5){throw "The next check after an operation comes in $next s, then every $($script:SkinManager.ProbePause) s"}
  if($mode -eq 'cancel' -and $script:notice -ne 'Info'){throw 'A cancelled apply became a false failure'}
  if($mode -eq 'error' -and $script:notice -ne 'real failure'){throw 'Cancellation hid an actual worker error'}
  if($mode -eq 'empty' -and (!$script:notice -or $script:notice -eq 'Info')){throw 'Unexplained worker errors must still fail'}
}
'PASS apply cancellation releases progress, preserving real errors'
