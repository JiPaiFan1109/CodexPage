# Regression: the MineCodex editor hides the manager while it is open. Hiding a ShowDialog window ends
# the modal loop, so returning from the editor used to close the whole manager.
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia -InstallRoot $repo
. (Join-Path $repo 'scripts/skin-manager.ps1')
$original=${function:New-DynamicSkinManagerWindow}
function New-DynamicSkinManagerWindow {
  $window=& $original
  $window.ShowActivated=$false;$window.ShowInTaskbar=$false;$window.WindowStartupLocation='Manual';$window.Left=-10000;$window.Top=-10000
  return $window
}
function Start-DynamicManagerStartup {}
$global:HiddenModalProbe=@{reshown=$false;stillAliveAfterEditor=$false;closedByTest=$false}
$root=Join-Path ([IO.Path]::GetTempPath()) ('manager-hidden-modal-'+[guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($root)|Out-Null
try{
  $global:HiddenModalProbe.timers=@()
  $init={param($window)
    $p=$global:HiddenModalProbe;$p.window=$window
    $p.first=[Windows.Threading.DispatcherTimer]::new();$p.first.Interval=[timespan]::FromMilliseconds(300)
    $p.first.Add_Tick({
      $p=$global:HiddenModalProbe;$p.first.Stop()
      # Same sequence as opening and closing the editor: hide, run a nested frame, show again.
      $p.window.Hide()
      $p.frame=[Windows.Threading.DispatcherFrame]::new()
      $p.inner=[Windows.Threading.DispatcherTimer]::new();$p.inner.Interval=[timespan]::FromMilliseconds(300)
      $p.inner.Add_Tick({$global:HiddenModalProbe.inner.Stop();$global:HiddenModalProbe.frame.Continue=$false})
      $p.inner.Start()
      [Windows.Threading.Dispatcher]::PushFrame($p.frame)
      $p.window.Show();$p.reshown=$true
      $p.later=[Windows.Threading.DispatcherTimer]::new();$p.later.Interval=[timespan]::FromMilliseconds(500)
      $p.later.Add_Tick({$p=$global:HiddenModalProbe;$p.later.Stop();$p.stillAliveAfterEditor=$p.window.IsVisible;$p.closedByTest=$true;$p.window.Close()})
      $p.later.Start()
    })
    $p.first.Start()
  }
  Show-DynamicSkinManager -InstallRoot $repo -StateRoot $root -PrepareOnly -WindowInitializer $init
  if(!$global:HiddenModalProbe.reshown){throw 'Manager was never re-shown after the editor.'}
  if(!$global:HiddenModalProbe.closedByTest -or !$global:HiddenModalProbe.stillAliveAfterEditor){throw 'Manager exited after returning from the editor.'}
  'manager-hidden-modal: ok'
}finally{Remove-Item -LiteralPath $root -Recurse -Force -ErrorAction SilentlyContinue}
