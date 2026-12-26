$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/skin-manager.ps1')
function Assert($Value,$Message){if(-not $Value){throw $Message}}

function Test-DynamicManagerDraftSaved {return !$script:veto}
function Show-DynamicManagerConfirmation {}
$window=$null
try{
  $window=New-DynamicSkinManagerWindow
  $window.ShowActivated=$false;$window.ShowInTaskbar=$false
  $window.WindowStartupLocation='Manual';$window.Left=-10000;$window.Top=-10000
  $c=$window.Resources['ManagerControls']
  $script:SkinManager=@{Window=$window;Busy=$true;UpdateClosing=$false;Controls=$c;Status=@{};Workspace=@{State=@{}}
    Selected=@{Kind='Theme';Work=@{Id='local'};IsAvailable=$true};PrepareOnly=$true}
  Register-DynamicManagerClosingGuard $window
  $window.Show()
  $window.Close()
  $window.Dispatcher.Invoke([action]{})
  Assert $window.IsVisible 'A normal close must remain blocked while a task is busy'
  Assert (-not [string]::IsNullOrWhiteSpace([string]$script:SkinManager.Controls.StatusText.Text)) 'Blocked close must explain why the window stayed open'

  $script:SkinManager.Busy=$false
  $script:SkinManager.UpdateClosing=$true
  Update-DynamicManagerButtons
  Assert (!$c.ImportButton.IsEnabled -and !$c.HeaderImportCodeButton.IsEnabled -and !$c.HeroShareButton.IsEnabled) 'Closing left actions enabled'
  $script:veto=$true
  $window.Close()
  Assert ($window.IsVisible -and !$script:SkinManager.UpdateClosing -and $c.ImportButton.IsEnabled -and
    $c.HeaderImportCodeButton.IsEnabled -and $c.HeroShareButton.IsEnabled -and $c.ContextShareButton.IsEnabled) 'Draft veto left stale buttons'

  $script:veto=$false
  $script:SkinManager.Busy=$true
  $script:SkinManager.UpdateClosing=$true
  $window.Close()
  $window.Dispatcher.Invoke([action]{})
  Assert (-not $window.IsVisible) 'The upgrade-owned close must bypass the busy guard'
  'PASS busy close guard and upgrade close bypass'
}finally{
  $script:veto=$false
  if($script:SkinManager){$script:SkinManager.Busy=$false}
  if($window -and $window.IsVisible){$window.Close()}
  $script:SkinManager=$null
}
