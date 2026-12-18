$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/skin-manager.ps1')
. (Join-Path $repo 'scripts/update-ui.ps1')
Add-Type -AssemblyName PresentationFramework
$stage=Join-Path ([IO.Path]::GetTempPath()) ('slow-window-'+[guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($stage)
$script:failed=$null
$script:closed=$false
$script:slowNotice=$false
$script:pulses=0
function Update-DynamicManagerButtons {}
function Save-DynamicManagerOpacity {}
function Stop-DynamicManagerPreview {}
function Test-DynamicManagerDraftSaved {return $true}
function Show-DynamicManagerFailure {param($ErrorObject,$Operation);$script:failed=$ErrorObject.Message}
$window=$null
$observer=$null
try{
  # Only the private fixture runs in the child. No installer or live application is launched.
  $fixture=@'
param([string]$InstallRoot,[string]$Version,[int]$ManagerProcessId,[string]$ReadyPath)
$ErrorActionPreference='Stop'
if($PSScriptRoot -ne $InstallRoot -or $Version -ne '1.0.1' -or $ManagerProcessId -le 0 -or $ReadyPath -ine (Join-Path $PSScriptRoot 'ui-ready')){exit 3}
Start-Sleep -Seconds 17
[IO.File]::WriteAllText($ReadyPath,'ready')
$clock=[Diagnostics.Stopwatch]::StartNew()
while($clock.Elapsed.TotalSeconds -lt 45 -and -not [IO.File]::Exists((Join-Path $PSScriptRoot 'done'))){Start-Sleep -Milliseconds 100}
'@
  [IO.File]::WriteAllText((Join-Path $stage 'finish-update.ps1'),$fixture,[Text.UTF8Encoding]::new($true))
  [IO.File]::WriteAllText((Join-Path $stage 'VERSION'),'1.0.0')
  $window=New-DynamicSkinManagerWindow
  $script:SkinManager=@{Window=$window;InstallRoot=$stage;StateRoot=$stage;PrepareOnly=$true;Controls=@{StatusText=$window.FindName('StatusText')};Busy=$false;UpdateClosing=$false}
  $ui=$script:SkinManager
  Initialize-DynamicUpdateUI
  Register-DynamicManagerClosingGuard $window
  $ui.AvailableUpdate=@{version='1.0.1'}
  $window.Add_Closed({$script:closed=$true})

  # Windows PowerShell 5.1 can report HasExited with an empty ExitCode.
  # Use a real short-lived helper before retrying in the same manager.
  $early=Join-Path $stage 'early'
  [void][IO.Directory]::CreateDirectory($early)
  [IO.File]::WriteAllText((Join-Path $early 'finish-update.ps1'),'Start-Sleep -Milliseconds 300; exit 23')
  $ui.ReadyUpdateStage=$early
  Start-DynamicUpdateHandoff $early
  $timeout=[Diagnostics.Stopwatch]::StartNew()
  while($ui.UpdateHandoff -and $timeout.Elapsed.TotalSeconds -lt 90){
    Start-Sleep -Milliseconds 150
    Complete-DynamicUpdateWork
  }
  if($script:failed -notmatch '安装窗口已退出，退出码 23，已等待 [0-9]+ ms' -or $script:closed -or $ui.Busy -or
      $ui.UpdateHandoff -or $ui.UpdateTimer.IsEnabled -or $ui.ReadyUpdateStage){throw 'Early helper exit must retain its exit code and permit another attempt'}
  'PASS real pre-install helper exit 23 preserved and manager ready for retry'
  $script:failed=$null
  $ui.ReadyUpdateStage=$stage
  $watch=[Diagnostics.Stopwatch]::StartNew()
  $frame=[Windows.Threading.DispatcherFrame]::new()
  $observer=[Windows.Threading.DispatcherTimer]::new()
  $observer.Interval=[timespan]::FromMilliseconds(200)
  $observer.Add_Tick({
    $script:pulses++
    if($ui.UpdateHandoff -and $watch.Elapsed.TotalSeconds -ge 15 -and $ui.Controls.InstallUpdateButton.IsEnabled -and
        $ui.Controls.InstallUpdateButton.Content -eq '取消等待' -and $ui.Controls.UpdateStageDetail.Text -match '已等待'){
      $script:slowNotice=$true
    }
    if($script:closed -or $script:failed -or $watch.Elapsed.TotalSeconds -ge 120){$frame.Continue=$false}
  })
  $observer.Start()
  Start-DynamicUpdateHandoff $stage
  $returned=$watch.Elapsed.TotalMilliseconds
  if(!$script:closed -and !$script:failed){[Windows.Threading.Dispatcher]::PushFrame($frame)}
  if($script:failed -or !$script:closed){throw ('Window not accepted after '+[int]$watch.Elapsed.TotalMilliseconds+' ms: '+$script:failed)}
  if($returned -ge 15000 -or !$script:slowNotice -or $script:pulses -lt 5 -or !$ui.UpdateClosing -or $ui.UpdateHandoff -or $ui.UpdateTimer.IsEnabled){throw 'Waiting for the child must keep the dispatcher responsive and stop after handoff'}
  if([IO.File]::ReadAllText((Join-Path $stage 'ui-ready')) -cne 'ready'){throw 'Manager closed before the update window was ready'}
  'PASS delayed process handoff. Waited '+[int]$watch.Elapsed.TotalMilliseconds+' ms, returned to dispatcher in '+[int]$returned+' ms, pulses '+$script:pulses
}finally{
  if($observer){$observer.Stop()}
  if($ui.UpdateTimer){$ui.UpdateTimer.Stop()}
  if($ui.UpdateStartupTimer){$ui.UpdateStartupTimer.Stop()}
  [IO.File]::WriteAllText((Join-Path $stage 'done'),'ok')
  if($window -and !$script:closed){$ui.Busy=$false;$window.Close()}
}
