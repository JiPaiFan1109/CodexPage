$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../scripts/skin-manager.ps1')
. (Join-Path $PSScriptRoot '../scripts/update-progress.ps1')
function Assert-Progress($Condition,$Message){if(!$Condition){throw $Message}}
function Update-LayoutForTest($Window){
  $Window.Content.Measure([Windows.Size]::new($Window.Width,$Window.Height))
  $Window.Content.Arrange([Windows.Rect]::new(0,0,$Window.Width,$Window.Height))
  $Window.Content.UpdateLayout()
  $Window.Dispatcher.Invoke([action]{},[Windows.Threading.DispatcherPriority]::ApplicationIdle)
  $Window.Content.UpdateLayout()
}
function Test-ProgressFrame($Window,$Bar,[int]$Percent){
  $Bar.Value=$Percent
  Update-LayoutForTest $Window
  $panel=[Windows.Media.VisualTreeHelper]::GetChild($Bar,0)
  Assert-Progress ($panel -is [DynamicSkin.IconProgress] -and !$Bar.IsIndeterminate) 'Native strip or marquee present'
  $icon=$panel.Children[0];$number=$panel.Children[1]
  Assert-Progress ($icon.Source -and $icon.ActualHeight -eq $Bar.Width) ('Missing icon in '+$Bar.Name)
  Assert-Progress ($number.Text -eq ($Percent.ToString()+'%')) 'Incorrect progress label'
  Assert-Progress ($number.TranslatePoint([Windows.Point]::new(0,0),$panel).Y -ge $icon.ActualHeight) 'Label overlaps icon'
  Assert-Progress ($number.DesiredSize.Width -le $Bar.ActualWidth) 'Percentage clipped'
  $size=[int]$Bar.Width
  $bitmap=[Windows.Media.Imaging.RenderTargetBitmap]::new($size,$size,96,96,[Windows.Media.PixelFormats]::Pbgra32)
  $bitmap.Render($icon)
  $data=[byte[]]::new($size*$size*4)
  $bitmap.CopyPixels($data,$size*4,0)
  return ,$data
}
$state=Join-Path ([IO.Path]::GetTempPath()) ('cp-progress-'+[guid]::NewGuid().ToString('N'))
$window=New-DynamicSkinManagerWindow -StateRoot $state
try{
  $c=$window.Resources['ManagerControls']
  $theme=$window.Resources['ManagerThemeController']
  $theme.ReduceMotion=$true
  $script:SkinManager=@{Window=$window;Controls=$c;StateRoot=$state;PrepareOnly=$true;Connection=@{Available=$false;Connected=$false;Message='fixture'}}
  $window.Width=900;$window.Height=525
  foreach($mode in 'Night','Day'){
    $theme.Apply(($mode -eq 'Night'),$false)
    Assert-Progress ($theme.IsNight -eq ($mode -eq 'Night')) 'Unexpected manager appearance'
    Show-DynamicManagerProgress '正在应用壁纸…'
    $bar=$c.WorkProgress
    $frames=@{}
    foreach($value in 0,25,50,75,100){$frames[$value]=Test-ProgressFrame $window $bar $value}
    $size=[int]$bar.Width
    $count=0;$wrong=0
    for($y=2;$y -lt $size;$y+=3){
      for($x=2;$x -lt $size;$x+=3){
        if([Math]::Abs($x-$size/2) -lt 3 -or [Math]::Abs($y-$size/2) -lt 3){continue}
        $i=4*($y*$size+$x)
        if($frames[100][$i+3] -lt 250){continue}
        if([Math]::Abs($frames[0][$i]-$frames[100][$i]) -lt 35){continue}
        Assert-Progress ($frames[0][$i] -eq $frames[0][$i+2]) 'The initial frame must be grey'
        $quadrant=if($x -gt $size/2){if($y -lt $size/2){25}else{50}}else{if($y -gt $size/2){75}else{100}}
        foreach($progress in 25,50,75){
          $expected=if($progress -ge $quadrant){100}else{0}
          $count++
          if([Math]::Abs($frames[$progress][$i]-$frames[$expected][$i]) -gt 4){$wrong++}
        }
      }
    }
    Assert-Progress ($count -gt 200 -and !$wrong) "$mode clockwise sector mismatches $wrong / $count"
    "PASS $mode WPF angular samples $count"
  }
  Show-DynamicManagerProgress '正在读取作品…'
  Set-DynamicManagerProgress 60
  Set-DynamicManagerProgress 20
  Assert-Progress ($bar.Value -eq 60) 'Late events caused regression'
  Set-DynamicManagerProgress 100
  Assert-Progress ($bar.Value -eq 99) 'Unverified task reached 100%'
  Close-DynamicManagerProgress $true
  Assert-Progress ($bar.Value -eq 100 -and $script:SkinManager.ProgressDismiss.IsEnabled) 'Completion frame was lost'
  Show-DynamicManagerProgress '正在导入…'
  Assert-Progress ($bar.Value -eq 0 -and !$script:SkinManager.ProgressDismiss.IsEnabled) 'A new task inherited the previous timer'
  Set-DynamicManagerProgress 40
  Close-DynamicManagerProgress $false
  Assert-Progress ($bar.Value -eq 40 -and $c.WorkOverlay.Visibility -eq 'Collapsed') 'Failed task signalled success'
  Show-DynamicManagerProgress '正在连接…' -Connection
  $null=Test-ProgressFrame $window $c.ConnectionProgress 100
  Close-DynamicManagerProgress $true
  Assert-Progress ($c.ConnectionLoading.Visibility -eq 'Collapsed') 'Connection overlay was left visible'
  $c.PreviewOverlay.Visibility='Visible'
  $c.PreviewLoading.Visibility='Visible'
  $null=Test-ProgressFrame $window $c.PreviewProgress 50
  Stop-DynamicManagerPreview
  Assert-Progress ($c.PreviewLoading.Visibility -eq 'Collapsed') 'Stopped preview retained progress'
}finally{$window.Close();$script:SkinManager=$null}
foreach($night in $true,$false){
  $install=New-DynamicUpdateProgressWindow -Night:$night
  try{
    $null=Test-ProgressFrame $install $install.FindName('InstallProgress') 75
    Assert-Progress ($install.Icon.PixelWidth -eq 256) 'Installer is missing the application artwork'
  }finally{$install.Close()}
}
'PASS WPF progress, completion, cancellation, fast restart, connection, preview and installation'
