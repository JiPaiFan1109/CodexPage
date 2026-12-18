. (Join-Path $PSScriptRoot 'user-messages.ps1')
function New-DynamicUpdateProgressWindow {
  param([switch]$Night)
  Add-Type -AssemblyName PresentationFramework,PresentationCore,WindowsBase,System.Xaml
  if(-not ('DynamicSkin.IconProgress' -as [type])){
    Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'icon-progress.cs'))) -ReferencedAssemblies @(
      [Windows.Window].Assembly.Location,[Windows.Media.Brush].Assembly.Location,
      [Windows.DependencyObject].Assembly.Location,[Windows.Markup.IQueryAmbient].Assembly.Location)
  }
  $reader=[Xml.XmlReader]::Create((Join-Path $PSScriptRoot 'update-progress.xaml'))
  try{$window=[Windows.Markup.XamlReader]::Load($reader)}finally{$reader.Dispose()}
  $icon=Join-Path $PSScriptRoot 'skin-manager.ico'
  if(!(Test-Path -LiteralPath $icon)){$icon=Join-Path (Split-Path $PSScriptRoot -Parent) 'appearance/skin-manager.ico'}
  $bitmap=$null
  if(Test-Path -LiteralPath $icon -PathType Leaf){
    try{
      $decoder=[Windows.Media.Imaging.BitmapDecoder]::Create([uri]$icon,'PreservePixelFormat','OnLoad')
      $bitmap=$decoder.Frames|Sort-Object PixelWidth -Descending|Select-Object -First 1
      $bitmap.Freeze()
      $window.Icon=$bitmap
    }catch{$bitmap=$null} # A damaged optional icon must not block a verified update.
  }
  $window.Resources['IconProgressTemplate']=[DynamicSkin.IconProgress]::TemplateFor($bitmap)
  if($Night){
    $window.Background='#101B2B'
    $window.Foreground='#E7EEF9'
    $window.Resources['MutedBrush']=[Windows.Media.BrushConverter]::new().ConvertFromString('#B0C0D5')
    $window.FindName('CopyInstallProblem').Foreground=$window.Foreground
  }
  $wordmark=Join-Path $PSScriptRoot 'codexpage-wordmark.png'
  if(-not(Test-Path -LiteralPath $wordmark)){$wordmark=Join-Path (Split-Path $PSScriptRoot -Parent) 'appearance/codexpage-wordmark.png'}
  if(Test-Path -LiteralPath $wordmark){
    $frame=[Windows.Media.Imaging.BitmapFrame]::Create([uri]$wordmark,[Windows.Media.Imaging.BitmapCreateOptions]::PreservePixelFormat,[Windows.Media.Imaging.BitmapCacheOption]::OnLoad)
    $frame.Freeze();$window.FindName('UpdateWordmark').Source=$frame
    $window.FindName('UpdateWordmark').Visibility='Visible';$window.FindName('UpdateHeading').Text='正在更新'
    if($Night){
      $logo=$window.FindName('UpdateWordmark')
      $fill=[Windows.Media.LinearGradientBrush]::new()
      $fill.EndPoint=[Windows.Point]::new(1,0)
      $fill.GradientStops.Add([Windows.Media.GradientStop]::new([Windows.Media.ColorConverter]::ConvertFromString('#E6EEF9'),0.5644))
      $fill.GradientStops.Add([Windows.Media.GradientStop]::new([Windows.Media.ColorConverter]::ConvertFromString('#39ACF4'),0.5645))
      $logo.OpacityMask=[Windows.Media.ImageBrush]::new($frame)
      $logo.OpacityMask.Stretch='Uniform'
      $logo.Source=[Windows.Media.DrawingImage]::new([Windows.Media.GeometryDrawing]::new($fill,$null,[Windows.Media.RectangleGeometry]::new([Windows.Rect]::new(0,0,$logo.Width,$logo.Height))))
    }
  }
  return $window
}

function Show-DynamicUpdateInstallProgress {
  param([string]$Root,[string]$Stage,[string]$TargetVersion,[int]$ParentId,[string]$ReadyPath,[switch]$Night)
  $window=New-DynamicUpdateProgressWindow -Night:$Night
  $status=$window.FindName('InstallStatus');$bar=$window.FindName('InstallProgress')
  $detail=$window.FindName('InstallDetail');$button=$window.FindName('ReturnButton')
  $detail.Text='壁纸库与设置会保留，完成后自动打开 CodexPage。安装期间可最小化；点击关闭也会最小化，不会强行中断写入。'
  $queue=New-Object 'System.Collections.Concurrent.ConcurrentQueue[object]'
  $worker=[PowerShell]::Create();$runspace=[RunspaceFactory]::CreateRunspace();$runspace.Open();$worker.Runspace=$runspace
  $body={
    param($Stage,$Root,$TargetVersion,$ParentId,$Queue)
    $ErrorActionPreference='Stop'
    . (Join-Path $Stage 'user-messages.ps1')
    . (Join-Path $Stage 'finish-update.ps1')
    try{
      Invoke-DynamicUpdateInstall $Root $Stage $TargetVersion $ParentId {
        param($Message,$Percent)
        $Queue.Enqueue(@{Text=[string]$Message;Percent=$Percent})
      }
      [pscustomobject]@{Success=$true;Message=('已更新至 '+$TargetVersion+'。壁纸收藏和设置已保留。')}
    }catch{$failure=Get-DynamicUserFailure $_.Exception Update;$details=Write-DynamicMessageDiagnostic $Root $failure;[pscustomobject]@{Success=$false;Message=$failure.Message;Details=$details}}
  }
  $null=$worker.AddScript($body.ToString()).AddArgument($Stage).AddArgument($Root).AddArgument($TargetVersion).AddArgument($ParentId).AddArgument($queue)
  $state=@{Done=$false;Result=$null;Async=$null;CompletedAt=$null}
  $timer=New-Object Windows.Threading.DispatcherTimer
  $timer.Interval=[timespan]::FromMilliseconds(150)
  $window.Add_ContentRendered({
    if($state.Async -or $state.Done){return}
    try{
      if($ReadyPath){[IO.File]::WriteAllText($ReadyPath,'ready')}
      $state.Async=$worker.BeginInvoke();$timer.Start()
    }catch{
      $failure=Get-DynamicUserFailure $_.Exception Update;$state.Result=[pscustomobject]@{Success=$false;Message=$failure.Message;Details=(Write-DynamicMessageDiagnostic $Root $failure)}
      $state.Done=$true
      $window.Close()
    }
  }.GetNewClosure())
  $window.Add_Closing({param($sender,$e) if(-not $state.Done){$e.Cancel=$true;$sender.WindowState='Minimized'}}.GetNewClosure())
  $window.FindName('CopyInstallProblem').Add_Click({try{[Windows.Clipboard]::SetText($window.FindName('InstallProblemDetails').Text);$window.FindName('CopyInstallProblem').Content='已复制'}catch{$window.FindName('CopyInstallProblem').Content='复制失败，可选中文字复制'}}.GetNewClosure())
  $button.Add_Click({
    if($state.Done){$window.Close()}
    else{
      $log=Join-Path $Stage 'install.log'
      if(Test-Path $log){Start-Process -FilePath (Join-Path $env:SystemRoot 'System32/notepad.exe') -ArgumentList ('"'+$log+'"')}
      else{$detail.Text='安装日志尚未生成，安装进程仍在运行。可最小化窗口继续工作。'}
    }
  }.GetNewClosure())
  $timer.Add_Tick({
    $report=$null
    while($queue.TryDequeue([ref]$report)){
      $message=$report.Text
      $status.Text=$message
      if($null -ne $report.Percent){$bar.Value=[Math]::Max([int]$bar.Value,[Math]::Min(99,[int]$report.Percent))}
      if($message.StartsWith('安装仍在进行')){$detail.Text='安装耗时较长，可最小化窗口继续工作。请勿重复安装或强制结束安装进程。';$button.Content='查看安装日志';$button.Visibility='Visible'}
    }
    if($state.Done){
      if($state.Result.Success -and ([datetime]::UtcNow-$state.CompletedAt).TotalSeconds -ge 1.5){$window.Close()}
      return
    }
    if(-not $state.Async.IsCompleted){return}
    try{
      $result=$worker.EndInvoke($state.Async)|Select-Object -Last 1
      if(-not $result){
        if($worker.HadErrors){throw ([string]$worker.Streams.Error[0])}
        throw '安装程序未返回结果。'
      }
      if($worker.HadErrors -and $result.Success){throw ([string]$worker.Streams.Error[0])}
      $state.Result=$result
    }catch{$failure=Get-DynamicUserFailure $_.Exception Update;$state.Result=[pscustomobject]@{Success=$false;Message=$failure.Message;Details=(Write-DynamicMessageDiagnostic $Root $failure)}}
    $state.Done=$true;$state.CompletedAt=[datetime]::UtcNow;$button.Content='返回 CodexPage';$button.Visibility='Collapsed'
    if($state.Result.Success){
      $bar.Value=100;$window.FindName('UpdateHeading').Text='更新完成'
      $status.Text='已更新至 '+$TargetVersion;$detail.Text='正在重新打开 CodexPage…'
    }else{
      $bar.Visibility='Collapsed';$window.FindName('UpdateHeading').Text='更新未完成'
      $status.Text=$state.Result.Message;$detail.Text='关闭此窗口后会尝试打开 CodexPage；如无法打开，请重新下载安装。';$button.Content='关闭';$button.Visibility='Visible'
      if($state.Result.Details){$window.FindName('InstallProblemDetails').Text=$state.Result.Details;$window.FindName('InstallProblemExpander').Visibility='Visible'}
    }
  }.GetNewClosure())
  try{$null=$window.ShowDialog();return $state.Result}
  finally{$timer.Stop();$worker.Dispose();$runspace.Dispose()}
}
