param([string]$NodeRuntimePath,[string]$PreviewDirectory)
$ErrorActionPreference='Stop'
# A cloud that stops answering used to hold the whole manager for minutes. Downloading a theme,
# importing a code and sharing can now be stopped, also by closing the window, and leave nothing half done.
# That includes the wait for the cloud to confirm a share that has arrived completely.
$repo=Split-Path $PSScriptRoot -Parent
function Assert($ok,[string]$message){if(!$ok){throw $message}}
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia -InstallRoot $repo
. (Join-Path $repo 'scripts/skin-manager.ps1');. (Join-Path $repo 'prototypes/minecodex-host/workspace-view.ps1')
function Test-DynamicManagerMotionEnabled {return $false}
$node=if($NodeRuntimePath){(Resolve-Path -LiteralPath $NodeRuntimePath).Path}else{(Get-Command node.exe -ErrorAction Stop).Source}
$root=Join-Path ([IO.Path]::GetTempPath()) ('manager-transfer-'+[guid]::NewGuid().ToString('N'));$data=Join-Path $root 'minecodex';$null=[IO.Directory]::CreateDirectory((Join-Path $data 'works'))
$info=[Diagnostics.ProcessStartInfo]::new()
$info.FileName=$node;$info.Arguments='"'+(Join-Path $repo 'tests/support/cloud-share-stall.mjs')+'"'
$info.UseShellExecute=$false;$info.CreateNoWindow=$true;$info.RedirectStandardInput=$true;$info.RedirectStandardOutput=$true
$server=[Diagnostics.Process]::Start($info)
$window=$poll=$null
try{
  $ready=$server.StandardOutput.ReadLine()|ConvertFrom-Json
  [IO.File]::WriteAllText((Join-Path $data 'cloud.json'),('{"v":1,"urls":["'+$ready.url+'"]}'),[Text.UTF8Encoding]::new($false))
  $window=New-DynamicSkinManagerWindow -StateRoot $root;$c=$window.Resources['ManagerControls']
  $window.ShowInTaskbar=$false;$window.ShowActivated=$false;$window.WindowStartupLocation='Manual';$window.Left=-20000;$window.Top=-16000
  $workspace=Initialize-MineCodexWorkspace -Window $window -StateRoot $root -NodeRuntime $node -SdkDirectory $root
  $script:SkinManager=@{Window=$window;Controls=$c;StateRoot=$root;InstallRoot=$repo;Items=@();Filter='All';Source='Mine';Section='Themes';Search='';Sort='Default'
    Status=[pscustomobject]@{CurrentId=$null;Paused=$false;Error=$null};Busy=$false;PrepareOnly=$true;WorkItems=@();Favorites=@{};VisibleItems=@();Connection=[pscustomobject]@{Available=$true};Workspace=$workspace}
  $ui=$script:SkinManager
  Initialize-DynamicStudioControls
  $c.WallpaperList.Add_SelectionChanged({Update-DynamicManagerSelection})
  Register-DynamicManagerClosingGuard $window
  $script:keepOpen=$false;$script:closes=0
  $window.Add_Closing({param($sender,$e)if($script:keepOpen -and !$e.Cancel){$script:closes++;$e.Cancel=$true}})
  $own=& $workspace.CreateWork
  $png=Join-Path $root 'picture.png';[IO.File]::WriteAllBytes($png,[byte[]](137,80,78,71,13,10,26,10)+[byte[]]::new(64))
  $pictured=& $workspace.CopyWork ([pscustomobject]@{Kind='Image';IsAvailable=$true;MediaPath=$png;Name='带图片的作品';Sha256=(Get-FileHash -LiteralPath $png).Hash.ToLowerInvariant()})
  $window.Show();Import-DynamicWorkCatalog
  $theme=@($ui.WorkItems|Where-Object IsCloud)[0];$work=@($ui.WorkItems|Where-Object Id -eq ('work:'+$own.id))[0];$photo=@($ui.WorkItems|Where-Object Id -eq ('work:'+$pictured.id))[0]
  # The cloud stand-in confirms nothing, and it only accepts an upload with an author.
  $script:author=''
  function Show-MineCodexShareDialog {@{author=$script:author;key=('k'*24)}}
  $script:copied=$null;function Set-MineCodexClipboardText {param($Text)$script:copied=$Text}
  function Get-Partial {@(Get-ChildItem -LiteralPath $data -Recurse -File -Filter *.tmp)}
  # Works on the real worker processes of this test only.
  function Get-Workers {@(Get-CimInstance Win32_Process -Filter "Name='node.exe'"|Where-Object {$_.CommandLine -like ('*editor-worker.mjs*'+(Split-Path $root -Leaf)+'*')})}

  $script:shots=0
  function Save-Preview {
    if(!$PreviewDirectory){return}
    $null=[IO.Directory]::CreateDirectory($PreviewDirectory);$script:shots++
    $image=[Windows.Media.Imaging.RenderTargetBitmap]::new([int]$window.ActualWidth,[int]$window.ActualHeight,96,96,[Windows.Media.PixelFormats]::Pbgra32);$image.Render($window.Content)
    $encoder=[Windows.Media.Imaging.PngBitmapEncoder]::new();$encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($image))
    $stream=[IO.File]::Create((Join-Path $PreviewDirectory ('transfer-{0:00}.png' -f $script:shots)));try{$encoder.Save($stream)}finally{$stream.Dispose()}
  }
  $script:act=$null;$script:seen=$null;$script:partial=0;$script:needText=''
  $poll=[Windows.Threading.DispatcherTimer]::new();$poll.Interval=[timespan]::FromMilliseconds(40)
  $poll.Add_Tick({
    if(!$script:act -or !$ui.Busy){return}
    if($script:giveUp.Elapsed.TotalSeconds -gt 50){$script:act=$null;$script:seen='nothing to cancel';Get-Workers|ForEach-Object {Stop-Process -Id $_.ProcessId -Force};return}
    if($script:needPartial -and !(Get-Partial).Count){return}
    if($c.StatusText.Text -notmatch $script:needText){return}
    if(!$c.CancelMediaDownloadButton.IsVisible -or !$c.CancelMediaDownloadButton.IsEnabled){return}
    $script:partial=(Get-Partial).Count
    $script:seen=[string]$c.CancelMediaDownloadButton.Content
    $script:reachable=$c.WorkOverlay.IsHitTestVisible
    $script:watch=[Diagnostics.Stopwatch]::StartNew()
    if($script:act -eq 'click'){Save-Preview}
    $how=$script:act;$script:act=$null
    if($how -eq 'click'){$c.CancelMediaDownloadButton.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))}
    else{$window.Close()}
  })
  $poll.Start()
  function Invoke-Cancelled([string]$How,[string]$Action,$Item,[string]$Code,[string]$At){
    $script:act=$How;$script:seen=$script:watch=$null;$script:needPartial=$Action -ne 'Share';$script:needText=$At;$script:giveUp=[Diagnostics.Stopwatch]::StartNew()
    $c.ToastMessage.Text=''
    Invoke-DynamicWorkAction $Action $Item $Code
    Assert ($script:watch) ("${Action}: "+$script:seen)
    if($How -eq 'click'){$window.UpdateLayout();Save-Preview}
    # Reading the works again starts a process, which takes seconds on a busy computer. Requests wait for 60 s.
    Assert ($script:watch.Elapsed.TotalSeconds -lt 15 -and !$ui.Busy) ("$Action kept the manager waiting for "+$script:watch.Elapsed.TotalSeconds+' s')
    Assert (!(Get-Workers).Count) "$Action left its worker running"
    Assert (!(Get-Partial).Count) "$Action left unfinished files"
    Assert (@(Get-ChildItem -LiteralPath (Join-Path $data 'works') -Filter *.json).Count -eq 2) "$Action added a work"
    "$Action stopped after $([int]$script:watch.ElapsedMilliseconds) ms"
  }
  foreach($case in @('Download',$theme,'','取消下载','已取消下载'),@('Adopt',$null,'CP-7K2QX9M4ABCDEF','取消导入','已取消导入'),@('Share',$work,'','取消上传','已取消上传')){
    Invoke-Cancelled click $case[0] $case[1] $case[2]
    Assert ($script:seen -eq $case[3] -and $script:reachable) ('Wrong button: '+$script:seen)
    Assert ($c.ToastMessage.Text -match $case[4]) ('Wrong notice: '+$c.ToastMessage.Text)
    Assert ($c.WorkOverlay.Visibility -eq 'Collapsed' -and !$c.WorkOverlay.IsHitTestVisible -and $c.WallpaperList.IsEnabled) 'The manager stayed covered'
    if($case[0] -ne 'Share'){Assert ($script:partial) ($case[0]+' was stopped before a file was started')}
  }
  # Everything has arrived, only the answer of the cloud is missing. Nobody can tell then whether the
  # share exists. A work without pictures gets there at once.
  $script:author='小王'
  foreach($case in @($work,'等待云端确认'),@($photo,'不会复制 CodexPage 码')){
    Invoke-Cancelled click Share $case[0] '' $case[1]
    Assert ($script:seen -eq '停止等待' -and $script:reachable) ('Wrong button while waiting: '+$script:seen)
    Assert ($c.ToastMessage.Text -match '已停止等待.*分享可能已经生成.*没有复制') ('Wrong notice after waiting: '+$c.ToastMessage.Text)
    Assert ($c.WorkOverlay.Visibility -eq 'Collapsed' -and $c.WallpaperList.IsEnabled) 'The manager stayed covered after waiting'
  }
  $script:keepOpen=$true
  Invoke-Cancelled close Share $photo '' '等待云端确认'
  $script:keepOpen=$false
  Assert ($script:closes -eq 1) 'The window stayed open after the wait stopped'
  Assert (!$script:copied) 'A cancelled share replaced the clipboard'
  Update-DynamicManagerList $theme.Id
  Assert ($c.WallpaperList.SelectedItem.DownloadVisibility -eq 'Visible') 'The cancelled theme cannot be downloaded again'

  # After the last byte the work is being saved. Stopping then would lose finished work, so it is not offered.
  $real=$workspace.DownloadTheme;$script:late=@{}
  $workspace.DownloadTheme={
    param($key,$progress,$shouldStop)
    $null=& $progress ([pscustomobject]@{stage='download';done=1;total=2})
    $script:late.before=$c.CancelMediaDownloadButton.IsVisible
    $null=& $progress ([pscustomobject]@{stage='download';done=2;total=2})
    $script:late.after=$c.CancelMediaDownloadButton.IsVisible
    $window.Close();$script:late.open=$window.IsVisible;$script:late.text=$c.StatusText.Text;$script:late.stop=[bool](& $shouldStop)
    [pscustomobject]@{id='f'*32}
  }
  Invoke-DynamicWorkAction Download $theme
  Assert ($script:late.before -and !$script:late.after -and $script:late.open -and !$script:late.stop -and $script:late.text -match '最后一步') ('The last step can be interrupted: '+($script:late|ConvertTo-Json -Compress))
  Assert ($c.ToastMessage.Text -match '主题已下载') 'The finished download was reported as cancelled'
  $workspace.DownloadTheme=$real

  # Cancelled in the moment the last part arrives: the cloud may already be asked to finish.
  $real=$workspace.ShareWork;$script:late=@{}
  $workspace.ShareWork={
    param($item,$options,$progress,$shouldStop)
    $null=& $progress ([pscustomobject]@{stage='upload';done=1;total=2})
    $c.CancelMediaDownloadButton.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
    $null=& $progress ([pscustomobject]@{stage='upload';done=2;total=2})
    $script:late.enabled=$c.CancelMediaDownloadButton.IsEnabled;$script:late.text=$c.StatusText.Text
    if(& $shouldStop){throw [OperationCanceledException]::new('已取消。')}
    [pscustomobject]@{code='CP-7K2QX9M4ABCDEF'}
  }
  Invoke-DynamicWorkAction Share $photo
  Assert (!$script:late.enabled -and $script:late.text -match '正在取消' -and !$script:copied -and $c.ToastMessage.Text -match '分享可能已经生成') ('A click during the last part was not honest: '+$c.ToastMessage.Text)
  # The code arrives together with the click, before the manager has looked at that click. Whoever stopped waiting,
  # or closed the window, was told that nothing gets copied.
  $workspace.ShareWork={
    param($item,$options,$progress)
    $null=& $progress ([pscustomobject]@{stage='upload';done=0;total=0})
    if($script:late.how -eq 'click'){$c.CancelMediaDownloadButton.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))}
    else{$window.Close()}
    [pscustomobject]@{code='CP-7K2QX9M4ABCDEF'}
  }
  $script:keepOpen=$true;$script:closes=0
  foreach($how in 'click','close'){
    $script:late=@{how=$how};$c.ToastMessage.Text=''
    Invoke-DynamicWorkAction Share $photo
    Assert (!$script:copied) "The clipboard was replaced after the user stopped waiting ($how)"
    Assert ($c.WorkOverlay.Visibility -eq 'Collapsed' -and !$ui.Busy) "The manager stayed busy ($how)"
    if($how -eq 'click'){Assert ($c.ToastMessage.Text -match '分享可能已经生成.*没有复制') ('Wrong notice for a code that came too late: '+$c.ToastMessage.Text)}
  }
  $script:keepOpen=$false
  Assert ($script:closes -eq 1) 'Closing the window did not stop waiting for the code'
  # A confirmed share offers nothing to stop while the works are read again.
  $workspace.ShareWork={
    param($item,$options,$progress)
    $null=& $progress ([pscustomobject]@{stage='upload';done=0;total=0})
    $script:late.waiting=[string]$c.CancelMediaDownloadButton.Content
    [pscustomobject]@{code='CP-7K2QX9M4ABCDEF'}
  }
  $list=$workspace.ListWorks;$workspace.ListWorks={$script:late.button=$c.CancelMediaDownloadButton.IsVisible;& $list}
  Invoke-DynamicWorkAction Share $photo
  Assert ($script:late.waiting -eq '停止等待' -and !$script:late.button) 'The button outlived the wait'
  Assert ($script:copied -eq 'CP-7K2QX9M4ABCDEF' -and $c.ToastMessage.Text -match '已复制') 'The confirmed share was not copied'
  $workspace.ShareWork=$real;$workspace.ListWorks=$list

  Invoke-Cancelled close Adopt $null 'CP-7K2QX9M4ABCDEF'
  Assert (!$window.IsVisible) 'The window stayed open after the import stopped'
  'PASS cancelling downloads, imports and shares, also while a share waits for its confirmation, protected last step, closing meanwhile, no leftovers'
}finally{
  if($poll){$poll.Stop()}
  if($ui){$ui.Busy=$false;foreach($name in 'ToastTimer','ProgressDismiss','DropTimer','SearchTimer'){if($ui.$name){$ui.$name.Stop()}}}
  if($window -and $window.IsVisible){$window.Close()}
  $script:SkinManager=$null
  try{$server.StandardInput.Close();if(!$server.WaitForExit(5000)){$server.Kill()}}catch{}
  $server.Dispose()
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'manager-transfer-'),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $root)){Remove-Item -LiteralPath $root -Recurse -Force}
}
