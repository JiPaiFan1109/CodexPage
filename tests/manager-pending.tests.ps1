$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/manager/work.ps1')
. (Join-Path $PSScriptRoot '../scripts/manager/dialogs.ps1')
. (Join-Path $PSScriptRoot '../scripts/update-ui.ps1')
$script:SkinManager=@{Busy=$true;ReadyUpdateStage='fake';Controls=@{}}
Show-DynamicManagerFailure 'failed' Update
Start-DynamicUpdateHandoff 'fake'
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
