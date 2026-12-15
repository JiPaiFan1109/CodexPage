param([string]$PreviewDirectory)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/skin-manager.ps1')
function Assert-Quality($ok,[string]$message){if(-not $ok){throw $message}}
function Wait-QualityUi([int]$ms){
  $frame=[Windows.Threading.DispatcherFrame]::new()
  $timer=[Windows.Threading.DispatcherTimer]::new();$timer.Interval=[timespan]::FromMilliseconds($ms)
  $timer.Add_Tick({$timer.Stop();$frame.Continue=$false}.GetNewClosure())
  $timer.Start();[Windows.Threading.Dispatcher]::PushFrame($frame)
}
function Save-QualityPreview([string]$name,[double]$scale=1) {
  $window.UpdateLayout()
  Assert-Quality ($panel.ActualHeight -lt 620 -and $panel.ActualWidth -eq 570) 'Unexpected settings size'
  if(-not $PreviewDirectory){return}
  [void][IO.Directory]::CreateDirectory($PreviewDirectory)
  $drawing=[Windows.Media.DrawingVisual]::new();$ctx=$drawing.RenderOpen()
  $w=[math]::Ceiling($panel.ActualWidth*$scale);$h=[math]::Ceiling($panel.ActualHeight*$scale)
  $ctx.DrawRectangle([Windows.Media.VisualBrush]::new($panel),$null,[Windows.Rect]::new(0,0,$w,$h));$ctx.Close()
  $bitmap=[Windows.Media.Imaging.RenderTargetBitmap]::new($w,$h,96,96,[Windows.Media.PixelFormats]::Pbgra32)
  $bitmap.Render($drawing)
  $png=[Windows.Media.Imaging.PngBitmapEncoder]::new()
  $png.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
  $stream=[IO.File]::Create((Join-Path $PreviewDirectory ($name+'.png')))
  try{$png.Save($stream)}finally{$stream.Dispose()}
}
$root=Join-Path ([IO.Path]::GetTempPath()) ('codexpage-quality-'+[guid]::NewGuid().ToString('N'))
$pref=Join-Path $root 'animation-quality.json'
$status=Join-Path $root 'animation-quality-status.json'
$window=$null
try {
  $window=New-DynamicSkinManagerWindow -StateRoot $root
  $window.WindowStartupLocation='Manual';$window.Left=-16000;$window.Top=-16000
  $window.ShowActivated=$false;$window.ShowInTaskbar=$false
  $window.Show()
  $panel=$window.FindName('SettingsPanel')
  $hint=$window.FindName('QualityHint')
  $undo=$window.FindName('QualityUndo')
  $check=$window.FindName('QualityRecheck')
  $panel.Visibility='Visible';Wait-QualityUi 60
  Assert-Quality ($window.FindName('QualityFine').IsChecked -and -not $check.IsEnabled -and -not $undo.IsEnabled -and !(Test-Path $root)) 'Older installations must keep original rendering without writes'
  $panel.Visibility='Collapsed'
  [void][IO.Directory]::CreateDirectory($root)
  [IO.File]::WriteAllText($pref,'{"schema":1,"mode":"auto","revision":"initial"}')
  $panel.Visibility='Visible';Wait-QualityUi 50
  Assert-Quality ($window.FindName('QualityAuto').IsChecked -and $check.IsEnabled -and !$undo.IsEnabled) ('Fresh default failed '+$hint.Text)
  $click=[Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent)
  $check.RaiseEvent($click)
  $saved=Read-DynamicQualityFile $root 'animation-quality.json'
  Assert-Quality ($saved.mode -eq 'auto' -and $saved.revision -ne 'initial') ('Recheck failed '+$hint.Text)
  $report=@{schema=1;revision=$saved.revision;at=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds();level='balanced';reason='relief'}
  [IO.File]::WriteAllText($status,($report|ConvertTo-Json -Compress))
  Wait-QualityUi 2200
  Assert-Quality ($hint.Text -like '当前均衡*') ('Live report missing '+$hint.Text)
  $window.FindName('UpdateText').Text='版本 '+(Get-Content -LiteralPath (Join-Path $PSScriptRoot '../VERSION') -Raw).Trim()
  Save-QualityPreview 'auto' 1.5
  foreach($mode in 'Balanced','Fine','Auto','Balanced','Eco'){
    $choice=$window.FindName('Quality'+$mode)
    $peer=[Windows.Automation.Peers.RadioButtonAutomationPeer]::new($choice)
    $peer.GetPattern([Windows.Automation.Peers.PatternInterface]::SelectionItem).Select()
    Assert-Quality ($choice.IsChecked -and (Read-DynamicQualityFile $root 'animation-quality.json').mode -eq $mode) ('Selection failed '+$mode+' '+$hint.Text)
  }
  Assert-Quality ($undo.IsEnabled -and -not $check.IsEnabled) 'Manual controls invalid'
  $window.Resources['ManagerThemeController'].ReduceMotion=$true
  $window.FindName('ThemeToggle').IsChecked=$true
  Wait-QualityUi 50
  Save-QualityPreview 'night-eco' 1.5
  Save-QualityPreview 'night-small' .625
  $undo.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
  Assert-Quality ($window.FindName('QualityAuto').IsChecked -and !$undo.IsEnabled) 'Undo failed'
  $window.FindName('QualityBalanced').IsChecked=$true
  $panel.Visibility='Collapsed';$panel.Visibility='Visible'
  Assert-Quality ($window.FindName('QualityBalanced').IsChecked -and !$undo.IsEnabled) 'Reopen lost saved preference'
  $locked=[IO.File]::Open($pref,'Open','ReadWrite','None')
  try{$window.FindName('QualityEco').IsChecked=$true}finally{$locked.Dispose()}
  Assert-Quality ($window.FindName('QualityBalanced').IsChecked -and $hint.Text -like '*保存失败*') ('Save failure did not roll back '+$hint.Text)
  $window.FindName('QualityFine').IsChecked=$true
  Assert-Quality ((Read-DynamicQualityFile $root 'animation-quality.json').mode -eq 'fine') 'Cannot retry after failure'
  $panel.Visibility='Collapsed';[IO.File]::WriteAllText($pref,'{corrupt')
  $panel.Visibility='Visible'
  Assert-Quality ($hint.Text -like '无法读取*' -and [IO.File]::ReadAllText($pref) -eq '{corrupt') 'Invalid preference was silently overwritten'
  $window.FindName('QualityAuto').IsChecked=$true
  Assert-Quality ((Read-DynamicQualityFile $root 'animation-quality.json').mode -eq 'auto') 'Failed to recover'
  'PASS native settings selection, auto detection, persistence, restore, write failure, corrupt state and night theme'
}finally{
  if($window){$window.Close()}
  if((Split-Path -Leaf $root) -match '^codexpage-quality-[0-9a-f]{32}$' -and (Test-Path -LiteralPath $root) -and
      (Split-Path -Parent (Resolve-Path -LiteralPath $root).Path) -eq [IO.Path]::GetTempPath().TrimEnd('\')){
    Remove-Item -LiteralPath $root -Recurse -Force
  }
}
