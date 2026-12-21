param([string]$PreviewDirectory)
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
function Assert($Condition,[string]$Message){if(!$Condition){throw $Message}}
function Save-ManagerScene([string]$Name){
  if(!$PreviewDirectory){return}
  $window.UpdateLayout()
  $pixels=[Windows.Media.Imaging.RenderTargetBitmap]::new([int]$window.ActualWidth,[int]$window.ActualHeight,96,96,[Windows.Media.PixelFormats]::Pbgra32)
  $pixels.Render($window)
  $encoder=[Windows.Media.Imaging.PngBitmapEncoder]::new()
  $encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($pixels))
  $stream=[IO.File]::Create((Join-Path $PreviewDirectory ($Name+'.png')))
  try{$encoder.Save($stream)}finally{$stream.Dispose()}
}
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia -InstallRoot $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1');. (Join-Path $repo 'scripts/cloud-catalog.ps1')
. (Join-Path $repo 'scripts/skin-manager.ps1');. (Join-Path $repo 'scripts/update-ui.ps1')
$state=Join-Path ([IO.Path]::GetTempPath()) ('mgr-'+[guid]::NewGuid().ToString('N'));$null=[IO.Directory]::CreateDirectory($state)
try{
$window=New-DynamicSkinManagerWindow -StateRoot $state;$c=$window.Resources['ManagerControls']
$window.ShowInTaskbar=$false;$window.ShowActivated=$false;$window.WindowStartupLocation='Manual';$window.Left=-20000;$window.Top=-16000;$window.Width=1200;$window.Height=700
$thumb=Join-Path $repo 'engine/assets/demo-background.png'
$items=@(0..39|ForEach-Object{[pscustomobject]@{Id=('{0:x32}' -f ($_+1));Name="壁纸$_";Kind='Image';Sources=@('Local');IsAvailable=$true;Size=1000;ThumbnailPath=$thumb;ImportedAtUtc=[datetime]::UtcNow.AddDays(-$_)}})
$script:SkinManager=@{Window=$window;Controls=$c;StateRoot=$state;InstallRoot=$repo;ModuleRoot=(Join-Path $repo 'scripts');Items=$items;Filter='All';Source='Mine';Section='Themes';Search='';Sort='Default';Status=@{};Busy=$false;PrepareOnly=$true;Workspace=@{Preview=$true};Connection=@{Available=$true;Connected=$true};Favorites=@{}}
$ui=$script:SkinManager
Initialize-DynamicStudioControls
$c.WallpaperList.Add_SelectionChanged({Update-DynamicManagerSelection})
$window.Show();$ui.Workspace=$null
# Same identifier bytes in both stores. The cancellation result must focus the work, even on another page.
$rows=@(0..15|ForEach-Object{@{Id=$items[$_].Id;Name="作品$_";createdAt=1000+$_}})
$ui.WorkItems=@(ConvertTo-DynamicWorkItems $rows $state $repo)
$ui.Section='Creations'
$focus='work:'+$items[3].Id
Update-DynamicManagerList $focus
Assert ($ui.Selected.Id -ceq $focus -and $c.WallpaperList.SelectedItem.Id -ceq $focus -and $ui.PageIndex -gt 0) 'Cancelled work selection was not restored across pages'
$ui.Section='Themes'
Update-DynamicManagerList $items[0].Id
Assert ($ui.PageIndex -eq 0 -and $ui.PageCount -ge 5) 'The multi-page fixture is unavailable'
function Send-Wheel([int]$Delta,[int]$Timestamp){
  $e=[Windows.Input.MouseWheelEventArgs]::new([Windows.Input.Mouse]::PrimaryDevice,$Timestamp,$Delta)
  $e.RoutedEvent=[Windows.UIElement]::PreviewMouseWheelEvent
  $c.WallpaperList.RaiseEvent($e)
  Assert $e.Handled 'Gallery wheel event leaked to a parent'
}
foreach($i in 1..4){Send-Wheel -12 (1000+10*$i)}
Assert ($ui.PageIndex -eq 0) 'Four high-resolution deltas below one detent flipped pages'
Send-Wheel -72 1050
Assert ($ui.PageIndex -eq 1) 'High resolution deltas did not accumulate to one page'
foreach($i in 1..20){Send-Wheel -12 (1050+10*$i)}
Assert ($ui.PageIndex -eq 1) 'One touchpad gesture flipped multiple pages'
Send-Wheel -80 2100;Send-Wheel -60 3000
Assert ($ui.PageIndex -eq 1) 'Separate gestures leaked their remainders'
Send-Wheel 60 3010;Send-Wheel 60 3020
Assert ($ui.PageIndex -eq 0) 'Reversing direction did not clear the old gesture'
Send-Wheel -120 3030;Send-Wheel -120 3040;Send-Wheel 120 3050
Assert ($ui.PageIndex -eq 1) 'Normal wheel detents were throttled or dropped'
# A quick swipe sends deltas above one detent too. The whole swipe is still one gesture.
$time=4000;foreach($delta in -18,-55,-130,-240,-310,-245,-160,-90,-41,-12){Send-Wheel $delta $time;$time+=9}
Assert ($ui.PageIndex -eq 2) "One quick touchpad swipe moved $($ui.PageIndex-1) pages"
$time+=400;foreach($delta in -150,-260,-70){Send-Wheel $delta $time;$time+=9}
Assert ($ui.PageIndex -eq 3) 'A second quick swipe was ignored'
Send-Wheel -240 ($time+400);Send-Wheel 120 ($time+420)
Assert ($ui.PageIndex -eq 3) 'Merged wheel detents were not recognised'
Update-DynamicManagerList $items[0].Id
$c.PreviewOverlay.Visibility='Visible'
$ui.PendingOpacity=@{Id=$items[0].Id;Value=76}
$c.WallpaperOpacitySlider.Value=76;$c.OpacityValue.Text='76%'
Close-DynamicCodexPreview
$window.UpdateLayout()
Assert ($c.ConfirmationOverlay.IsVisible -and $c.ConfirmCancelButton.Content -eq '继续调整' -and $c.ConfirmAcceptButton.IsVisible) 'Preview recovery actions are hidden'
Save-ManagerScene 'preview-recovery'
Complete-DynamicManagerConfirmation $true
Assert (!$ui.PendingOpacity -and !$c.PreviewOverlay.IsVisible) 'Discard did not return to the gallery'
$ui.Busy=$true;$ui.PendingOperation='Open'
Show-DynamicManagerProgress '正在连接…' -Connection
Register-DynamicManagerClosingGuard $window
$window.Close()
$window.UpdateLayout()
Assert ($window.IsVisible -and $c.ConnectionLoading.IsVisible) 'Close interrupted a live connection'
Assert ($c.ToastPanel.IsVisible -and $c.ToastMessage.IsVisible -and $c.ToastMessage.Text -match '连接' -and $c.ToastMessage.Text -match '最小化|关闭') 'No visible explanation for close during connection'
Save-ManagerScene 'connection-close'
$ui.Busy=$false;$ui.PendingOperation=$null
$window.Close()
Assert (!$window.IsVisible) 'Idle manager could not close'
'PASS work selection and visible feedback while connecting'
}finally{
  if($ui){$ui.Busy=$false;if($ui.ToastTimer){$ui.ToastTimer.Stop()};if($ui.ProgressDismiss){$ui.ProgressDismiss.Stop()}}
  if($window -and $window.IsVisible){$window.Close()}
  if([IO.Path]::GetFullPath($state).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'mgr-'),[StringComparison]::OrdinalIgnoreCase)){
    Remove-Item -LiteralPath $state -Recurse -Force
  }
}
