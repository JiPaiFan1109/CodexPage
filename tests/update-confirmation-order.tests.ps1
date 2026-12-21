param([string]$PreviewDirectory)
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/skin-manager.ps1')
. (Join-Path $repo 'scripts/update-ui.ps1')
function Save-DynamicManagerOpacity {}
function Stop-DynamicManagerPreview {}
function Start-Process {
  $script:starts++
  [pscustomobject]@{HasExited=$false;Handle=1}
}
$root=Join-Path ([IO.Path]::GetTempPath()) ('modal-'+[guid]::NewGuid().ToString('N'))
$null=[IO.Directory]::CreateDirectory($root)
[IO.File]::WriteAllText((Join-Path $root 'VERSION'),'4.1.2')
$window=New-DynamicSkinManagerWindow;$c=@{}
[regex]::Matches([IO.File]::ReadAllText((Join-Path $repo 'scripts/skin-manager.xaml')),'x:Name="([^"]+)"')|ForEach-Object{$c[$_.Groups[1].Value]=$window.FindName($_.Groups[1].Value)}
$script:SkinManager=@{Window=$window;Controls=$c;InstallRoot=$root;StateRoot=$root;PrepareOnly=$true;Busy=$false;Selected=$null;Status=@{};Connection=@{Available=$false};PendingFailures=[Collections.Generic.Queue[object]]::new()}
Initialize-DynamicUpdateUI
$ui=$script:SkinManager
function Finish-UpdateFixture($Op,$Manifest,$Stage){
  $w=[PowerShell]::Create();$s=[RunspaceFactory]::CreateRunspace();$s.Open();$w.Runspace=$s
  $null=$w.AddScript('param($m,$s) [pscustomobject]@{Manifest=$m;Stage=$s}').AddArgument($Manifest).AddArgument($Stage)
  $ui.UpdateOperation=$Op;$ui.UpdateManual=$false;$ui.UpdateWorker=$w;$ui.UpdateRunspace=$s
  $ui.UpdateQueue=[Collections.Concurrent.ConcurrentQueue[string]]::new();$ui.UpdateCancellation=@{Cancel=$false}
  $ui.UpdateAsync=$w.BeginInvoke();$null=$ui.UpdateAsync.AsyncWaitHandle.WaitOne(5000)
  if($Op -eq 'Download'){Set-DynamicUpdateProgress '下载完成，正在检查安装文件…' 99}
  Complete-DynamicUpdateWork
}
function Show-OrderFixture([string]$Phase,$Button) {
  # Check the actionable surface at button center without activating a window.
  $surface=$window.Content
  $window.FindName('UpdateDialogCard').BeginAnimation([Windows.UIElement]::OpacityProperty,$null)
  foreach($size in @(@(1440,840),@(900,525))){
    $surface.Measure([Windows.Size]::new($size[0],$size[1]))
    $surface.Arrange([Windows.Rect]::new(0,0,$size[0],$size[1]))
    $surface.UpdateLayout()
    $bitmap=[Windows.Media.Imaging.RenderTargetBitmap]::new($size[0],$size[1],96,96,[Windows.Media.PixelFormats]::Pbgra32)
    $bitmap.Render($surface)
    if($PreviewDirectory){
      $encoder=[Windows.Media.Imaging.PngBitmapEncoder]::new()
      $encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
      $stream=[IO.File]::Create((Join-Path $PreviewDirectory ($Phase+'-'+$size[0]+'.png')))
      try{$encoder.Save($stream)}finally{$stream.Dispose()}
    }
    $point=$Button.TranslatePoint([Windows.Point]::new($Button.ActualWidth/2,$Button.ActualHeight/2),$surface)
    # VisualTreeHelper includes geometry retained by collapsed elements.
    # Mirror UIElement input filtering in this disconnected visual tree.
    $result=@{}
    $filter=[Windows.Media.HitTestFilterCallback]{
      param($visual)
      if($visual -is [Windows.UIElement] -and ($visual.Visibility -ne 'Visible' -or !$visual.IsHitTestVisible)){
        return [Windows.Media.HitTestFilterBehavior]::ContinueSkipSelfAndChildren
      }
      return [Windows.Media.HitTestFilterBehavior]::Continue
    }
    $found=[Windows.Media.HitTestResultCallback]{
      param($match)
      $result.Hit=$match.VisualHit
      return [Windows.Media.HitTestResultBehavior]::Stop
    }
    [Windows.Media.VisualTreeHelper]::HitTest($surface,$filter,$found,[Windows.Media.PointHitTestParameters]::new($point))
    $hit=$result.Hit
    if(!$Button.IsEnabled -or !$hit -or ($hit -ne $Button -and !$Button.IsAncestorOf($hit))){
      $parents=while($hit){
        "$($hit.GetType().Name)($($hit.Name),$($hit.Visibility))"
        $hit=[Windows.Media.VisualTreeHelper]::GetParent($hit)
      }
      throw "Blocked $($Button.Name) in $Phase at $($size[0]) point $point / width $($Button.ActualWidth) by $parents"
    }
  }
}
$m=@{version='4.2.0';notes='1. 测试'}
$script:accepted=0;$script:starts=0
try{
  Show-DynamicManagerConfirmation -Title '连接 Codex 未完成' -Message '请重新连接。' -AcceptText '重新连接' -Action {$script:accepted++}
  Finish-UpdateFixture Check $m ''
  if($c.UpdateBanner.Visibility -eq 'Visible' -or $c.ConfirmationOverlay.Visibility -ne 'Visible'){throw 'Automatic update masked a confirmation'}
  Show-OrderFixture 'confirmation' $c.ConfirmCancelButton
  Complete-DynamicManagerConfirmation $false
  if($c.UpdateBanner.Visibility -ne 'Visible' -or $ui.UpdateDialogMode -ne 'Notice'){throw 'Automatic notice was lost'}
  Show-OrderFixture 'notice' $c.InstallUpdateButton
  if($script:accepted){throw 'Confirmation was accepted without permission'}
  $ui.UpdateOperation='Download'
  Set-DynamicUpdateProgress '下载中' 60
  $c.InstallUpdateButton.Content='取消下载'
  Show-DynamicManagerConfirmation -Title '调整尚未保存' -Message '请重试。' -AcceptText '重试' -Action {$script:accepted++}
  Show-OrderFixture 'during-download' $c.ConfirmCancelButton
  if($c.UpdateBanner.Parent.Visibility -ne 'Collapsed'){throw 'Download controls remain behind the confirmation'}
  Complete-DynamicManagerConfirmation $false
  if($c.UpdateBanner.Parent.Visibility -ne 'Visible' -or $c.UpdateBanner.Visibility -ne 'Visible' -or $c.UpdateProgress.Value -ne 60 -or $c.UpdateDialogHint.Text -match '尚未下载'){
    throw 'Unfinished download did not resume after user confirmation'
  }
  Show-OrderFixture 'download-resumed' $c.InstallUpdateButton
  Show-DynamicManagerConfirmation -Title '调整尚未保存' -Message '请重试。' -AcceptText '重试' -Action {$script:accepted++}
  $stage=Join-Path $root 'stage'
  Finish-UpdateFixture Download $m $stage
  if($c.UpdateBanner.Visibility -eq 'Visible' -or $ui.PendingHandoff -ne $stage -or $script:starts){throw 'Handoff obscured or bypassed the confirmation'}
  Show-OrderFixture 'waiting-handoff' $c.ConfirmAcceptButton
  Invoke-DynamicManagerPending
  if($script:starts -or $script:accepted){throw 'Unexpected implicit decision'}
  Complete-DynamicManagerConfirmation $false
  Invoke-DynamicManagerPending
  if($script:starts -ne 1 -or !$ui.UpdateHandoff -or $ui.PendingHandoff -or $script:accepted){throw 'Handoff was lost or duplicated'}
  $ui.UpdateTimer.Stop();$ui.UpdateHandoff=$null;$ui.Busy=$false
  $ui.PendingOpacity=@{Value=1}
  Show-DynamicManagerConfirmation -Title '强度未保存' -Message '请重试。' -AcceptText '放弃' -Action {$script:accepted++}
  Start-DynamicUpdateHandoff $stage
  Complete-DynamicManagerConfirmation $false
  if(!$ui.PendingOpacity -or $script:accepted -or $script:starts -ne 1 -or $c.UpdateBanner.Visibility -eq 'Visible'){throw 'Pending changes must stay editable'}
  'PASS deferred notice, mid-download confirmation, exactly one handoff and retained edits'
}finally{
  $ui.UpdateTimer.Stop();$ui.PendingHandoff=$null;$ui.UpdateHandoff=$null;$window.Close()
  Remove-Item -LiteralPath (Join-Path $root 'VERSION') -Force
  Remove-Item -LiteralPath $root -Force
}
