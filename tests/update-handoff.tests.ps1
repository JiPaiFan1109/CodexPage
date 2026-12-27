$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/skin-manager.ps1')
. (Join-Path $repo 'scripts/update-ui.ps1')
Add-Type -AssemblyName PresentationFramework
function Save-DynamicManagerOpacity {}
function Stop-DynamicManagerPreview {}
function Test-DynamicManagerDraftSaved {return ($script:mode -ne 'close-veto')}
function Show-DynamicManagerConfirmation {
  # Simulate a stale action left by the confirmation, before the helper shutdown path runs.
  $script:SkinManager.Controls.HeaderImportCodeButton.IsEnabled=$true
}
function Show-DynamicManagerFailure {param($ErrorObject,$Operation);$script:failure=Get-DynamicUserFailure $ErrorObject $Operation}
function Assert($value,$message){if(-not $value){throw ($script:mode+': '+$message)}}
$stage=Join-Path ([IO.Path]::GetTempPath()) ('handoff-'+[guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($stage)
$ready=Join-Path $stage 'ui-ready'
function Start-Process {
  param($FilePath,$ArgumentList,$WorkingDirectory,[switch]$NoNewWindow,[switch]$PassThru)
  $script:starts++
  Assert ($WorkingDirectory -eq $stage -and $NoNewWindow -and $PassThru) 'Helper must use its staging directory and avoid allocating a console'
  Assert (![IO.File]::Exists($ready)) 'A stale marker was left over'
  if($script:mode -eq 'launch-error'){throw 'Fixture launch failure'}
  if($script:mode -in 'success','dead-ready','close-veto'){[IO.File]::WriteAllText($ready,'ready')}
  $p=[pscustomobject]@{HasExited=($script:mode -eq 'dead-ready');ExitCode=23;Handle=[IntPtr]::Zero}
  $p|Add-Member ScriptMethod Dispose {$script:disposed++}
  $p|Add-Member ScriptMethod Kill {
    $script:stops++
    $script:disabledAtStop=!$script:SkinManager.Controls.HeaderImportCodeButton.IsEnabled
    if($script:mode -eq 'stop-failure' -and $script:stops -eq 1){throw 'expected refusal'}
    if($script:mode -ne 'stop-pending'){$this.HasExited=$true}
  }
  return $p
}
try{
  [IO.File]::WriteAllText((Join-Path $stage 'VERSION'),'1.2.0')
  foreach($script:mode in @('success','launch-error','dead-ready','close-veto','late-ready','cancel','stop-pending','stop-failure','early-exit')){
    $script:starts=0;$script:stops=0;$script:disposed=0;$script:closed=$false;$script:failure=$null
    $window=New-DynamicSkinManagerWindow
    $window.Add_Closed({$script:closed=$true})
    $controls=@{}
    [regex]::Matches([IO.File]::ReadAllText((Join-Path $repo 'scripts/skin-manager.xaml')),'x:Name="([^"]+)"')|ForEach-Object{$controls[$_.Groups[1].Value]=$window.FindName($_.Groups[1].Value)}
    $script:SkinManager=@{Window=$window;Busy=$false;UpdateClosing=$false;UpdateOperation='Download';UpdateManual=$true;InstallRoot=$stage;StateRoot=$stage;Controls=$controls;PrepareOnly=$true;Workspace=@{State=@{}}
      Selected=@{Kind='Theme';Work=@{Id='local'};IsAvailable=$true};Status=@{};Connection=@{Available=$false}}
    $ui=$script:SkinManager
    Initialize-DynamicUpdateUI
    Register-DynamicManagerClosingGuard $window
    $ui.AvailableUpdate=@{version='1.2.1'}
    $ui.UpdateQueue=[Collections.Concurrent.ConcurrentQueue[string]]::new()
    $ui.UpdateWorker=[PowerShell]::Create();$ui.UpdateRunspace=[RunspaceFactory]::CreateRunspace();$ui.UpdateRunspace.Open()
    $ui.UpdateWorker.Runspace=$ui.UpdateRunspace
    $null=$ui.UpdateWorker.AddScript('param($stage) [pscustomobject]@{Stage=$stage}').AddArgument($stage)
    $ui.UpdateAsync=$ui.UpdateWorker.BeginInvoke()
    Assert ($ui.UpdateAsync.AsyncWaitHandle.WaitOne(10000)) 'Fixture worker timeout'
    [IO.File]::WriteAllText($ready,'old')
    $ui.MonitorRequest=@{Active=$true}
    Complete-DynamicUpdateWork
    Assert (!$ui.MonitorRequest.Active) 'The update helper raced an outstanding monitor wake'
    if($script:mode -in 'late-ready','cancel','stop-pending','stop-failure','early-exit'){
      Assert ($ui.Busy -and $ui.UpdateHandoff -and $ui.UpdateTimer.IsEnabled -and !$script:closed) 'Waiting state lost'
      Assert ($ui.ReadyUpdateStage -eq $stage) 'Verified download must reach the helper'
      Start-DynamicUpdateHandoff $stage
      Invoke-DynamicManagerPending
      Assert (!$ui.PendingHandoff -and $script:starts -eq 1) 'Duplicate attempt queued or launched'
      $window.Close()
      Assert (!$script:closed -and $ui.Controls.UpdateDialogHint.Text -match '取消等待') 'Close guard bypassed'
      foreach($elapsed in @(16,61,180)){
        $ui.UpdateHandoff.Watch=@{Elapsed=[timespan]::FromSeconds($elapsed)}
        Complete-DynamicUpdateWork
        Update-DynamicManagerButtons
        Assert ($ui.Controls.UpdateStageDetail.Text -match ('已等待 '+$elapsed+' 秒')) 'Wait indication did not advance'
        Assert ($ui.Controls.InstallUpdateButton.Content -eq '取消等待' -and $ui.Controls.InstallUpdateButton.IsEnabled) 'Waiting must remain cancellable'
        Assert ($ui.Busy -and !$script:closed -and !$script:stops -and !$script:failure) 'Slow startup was treated as failure'
      }
      if($script:mode -eq 'late-ready'){
        [IO.File]::WriteAllText($ready,'ready')
      }elseif($script:mode -eq 'early-exit'){
        $ui.UpdateHandoff.Process.ExitCode=$null
        $ui.UpdateHandoff.Process.HasExited=$true
      }else{
        $click=[Windows.Controls.Button]::ClickEvent
        $controls.InstallUpdateButton.RaiseEvent([Windows.RoutedEventArgs]::new($click))
        if($script:mode -in 'stop-pending','stop-failure'){
          # A marker that races with cancellation must never close the manager.
          [IO.File]::WriteAllText($ready,'ready')
          Complete-DynamicUpdateWork
          Assert (!$controls.HeaderImportCodeButton.IsEnabled -and !$controls.HeroShareButton.IsEnabled) 'Actions enabled before helper exit'
          Assert ($ui.Busy -and !$script:closed -and !$script:disposed) 'Guard released before child exit'
          if($script:mode -eq 'stop-pending'){
            Assert (!$controls.InstallUpdateButton.IsEnabled) 'Repeated cancellation allowed during exit'
            $ui.UpdateHandoff.Process.HasExited=$true
          }else{
            Assert ($controls.InstallUpdateButton.IsEnabled) 'Cancellation cannot be retried'
            $controls.InstallUpdateButton.RaiseEvent([Windows.RoutedEventArgs]::new($click))
          }
        }
      }
      Complete-DynamicUpdateWork
    }
    Assert ($script:starts -eq 1 -and !$ui.UpdateHandoff -and !$ui.UpdateTimer.IsEnabled) 'Handoff started twice or left polling active'
    Assert ($script:disposed -eq [int]($script:mode -ne 'launch-error')) 'Handle release count is wrong'
    if($script:mode -in 'success','late-ready'){
      Assert ($script:closed -and $ui.UpdateClosing -and !$script:stops -and !$script:failure) 'Ready helper must close manager through the real guard'
      Start-DynamicUpdateHandoff $stage
      Assert ($script:starts -eq 1) 'Accepted helper launched a second time'
    }else{
      Assert (!$script:closed -and !$ui.Busy -and !$ui.UpdateClosing -and !$ui.ReadyUpdateStage) 'Failure must permit a fresh signed retry'
      Assert ($controls.ImportButton.IsEnabled -and $controls.HeaderImportCodeButton.IsEnabled -and
        $controls.HeroShareButton.IsEnabled -and $controls.ContextShareButton.IsEnabled) 'Actions stayed disabled after helper exit'
      if($script:mode -in 'cancel','stop-pending','stop-failure'){
        Assert (!$script:failure -and $ui.UpdateDialogMode -eq 'Message' -and $ui.Controls.UpdateDialogHeading.Text -eq '已取消更新') 'Cancellation was shown as failure'
        Assert ($script:stops -eq (1+[int]($script:mode -eq 'stop-failure'))) 'Cancellation count is wrong'
      }elseif($script:mode -eq 'close-veto'){
        Assert $script:disabledAtStop 'Veto did not refresh busy actions before stopping helper'
        Assert ($script:stops -eq 1 -and $script:failure.Code -eq 'G21') 'Unsaved draft not protected'
      }else{
        $expected=if($script:mode -eq 'launch-error'){'G18'}else{'G20'}
        Assert ($script:failure.Code -eq $expected -and $script:failure.Message -notmatch '背景强度') 'Unrelated draft suggestion or wrong failure category'
        Assert (!$script:stops) 'Exited child must not be killed'
        if($script:mode -eq 'early-exit'){
          Assert ($script:failure.Exception.Message -match '无法读取退出码，已等待 180000 ms') 'Missing exit code was silently replaced or left blank'
        }elseif($script:mode -eq 'dead-ready'){
          Assert ($script:failure.Exception.Message -match '退出码 23，已等待') 'Premature exit with a marker must include the exit code'
        }
      }
      $label=$script:mode
      $script:mode='cleanup'
      $window.Close()
      $script:mode=$label
    }
    'PASS handoff '+$script:mode
  }
}finally{
  if($ui.UpdateTimer){$ui.UpdateTimer.Stop()}
  if($ui.UpdateStartupTimer){$ui.UpdateStartupTimer.Stop()}
  if($script:SkinManager){$script:SkinManager.Busy=$false}
  if($window -and !$script:closed){$window.Close()}
  foreach($file in @($ready,(Join-Path $stage 'VERSION'))){if([IO.File]::Exists($file)){[IO.File]::Delete($file)}}
  [IO.Directory]::Delete($stage)
}
