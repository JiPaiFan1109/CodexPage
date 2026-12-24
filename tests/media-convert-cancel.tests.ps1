$ErrorActionPreference='Stop'
# Converting a long video takes minutes. It used to hold the window until the end: no button, no closing.
# The checks before and after it can hang as well, and so can the conversion of a single AVIF picture.
# Reading alone takes minutes when the file is large and the disk slow, or when OneDrive has to fetch it first.
$repo=Split-Path $PSScriptRoot -Parent
function Assert($ok,[string]$message){if(!$ok){throw $message}}
function Pump([int]$ms=40){$frame=[Windows.Threading.DispatcherFrame]::new();$timer=[Windows.Threading.DispatcherTimer]::new();$timer.Interval=[timespan]::FromMilliseconds($ms);$timer.Add_Tick({$timer.Stop();$frame.Continue=$false}.GetNewClosure());$timer.Start();[Windows.Threading.Dispatcher]::PushFrame($frame)}
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia -InstallRoot $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1');. (Join-Path $repo 'scripts/skin-manager.ps1')
$node=(Get-Command node.exe -ErrorAction Stop).Source
$mark='convert-cancel-'+[guid]::NewGuid().ToString('N')
$root=Join-Path ([IO.Path]::GetTempPath()) $mark
$state=Join-Path $root 'state';$scripts=Join-Path $root 'scripts'
# Only processes that carry the mark of this run.
function Get-Converters {Get-CimInstance Win32_Process -Filter "Name='node.exe'"|Where-Object {$_.CommandLine -like "*$mark-running*"}}
function Wait-Until([scriptblock]$Condition,[string]$What,[int]$Seconds=60){
  $watch=[Diagnostics.Stopwatch]::StartNew()
  while(!(& $Condition)){
    Assert ($watch.Elapsed.TotalSeconds -lt $Seconds) "$What did not happen ($($c.StatusText.Text))"
    Pump;if($ui.Worker){Complete-DynamicManagerWork}
  }
}
$window=$null
try{
  $null=[IO.Directory]::CreateDirectory($state);$null=[IO.Directory]::CreateDirectory($scripts)
  # The real import with a converter that answers at once, except in the step named in the file "hang".
  $utf8=[Text.UTF8Encoding]::new($true);$fill={param($text)$text.Replace('__REPO__',$repo.Replace("'","''")).Replace('__NODE__',$node.Replace("'","''")).Replace('__ROOT__',$root.Replace("'","''")).Replace('__MARK__',$mark)}
  [IO.File]::WriteAllText((Join-Path $scripts 'skin-manager.ps1'),(& $fill ". '__REPO__/scripts/skin-manager.ps1'"),$utf8)
  [IO.File]::WriteAllText((Join-Path $scripts 'wallpaper-library.ps1'),(& $fill @'
. '__REPO__/scripts/wallpaper-library.ps1'
$script:write=(Get-Command Complete-DynamicWallpaperImport).ScriptBlock
function Complete-DynamicWallpaperImport {param($StateRoot,$Prepared,$Name,$Report)[IO.File]::WriteAllText('__ROOT__/writing','');& $script:write $StateRoot $Prepared $Name $Report}
'@),$utf8)
  [IO.File]::WriteAllText((Join-Path $scripts 'media.ps1'),(& $fill @'
. '__REPO__/scripts/media.ps1'
$script:initialize=(Get-Command Initialize-DynamicMedia).ScriptBlock
function Initialize-DynamicMedia {param($InstallRoot)& $script:initialize -InstallRoot '__REPO__'}
function Get-DynamicMediaTool {param($Name,[switch]$Optional,$Report)return '__NODE__'}
$script:run=(Get-Command Invoke-DynamicMediaTool).ScriptBlock
function Invoke-DynamicMediaTool {
  param($Name,$Arguments,$OutputPath,$OutputLimit=128MB,$TimeoutSeconds=1200,$Report)
  $step=if($Name -eq 'ffmpeg'){'convert'}elseif($Arguments -contains 'packet=pts_time,duration_time'){'duration'}elseif($Arguments[-1] -like '*background.mp4'){'check'}else{'probe'}
  $hang=[IO.File]::ReadAllText('__ROOT__/hang')
  $state=if($hang -eq $step){'__MARK__-running'}else{'done'}
  & $script:run $Name @('__ROOT__/tool.mjs',$step,$state,[string]$OutputPath) -OutputPath $OutputPath -OutputLimit $OutputLimit -TimeoutSeconds $TimeoutSeconds -Report $Report
  # A click while the last tool is ending. No further tool notices it.
  if($hang -eq 'late' -and $step -eq 'convert'){$script:DynamicMediaDownload.Stop=$true}
}
# A disk that delivers nothing more. Only the check after each block or wait can end the step.
$script:active=(Get-Command Assert-DynamicImportActive).ScriptBlock
function Assert-DynamicImportActive {
  while([IO.File]::ReadAllText('__ROOT__/hang') -eq (Get-PSCallStack)[1].Command){& $script:active;Start-Sleep -Milliseconds 50}
  & $script:active
}
'@),$utf8)
  [IO.File]::WriteAllText((Join-Path $root 'tool.mjs'),@'
import { copyFileSync, writeFileSync } from 'node:fs';
const [step, state, output] = process.argv.slice(2);
const video = { codec_type: 'video', codec_name: 'h264', width: 96, height: 54 };
if (step === 'convert' && state === 'done' && output.endsWith('.png')) copyFileSync(new URL('Green.png', import.meta.url), output);
else if (step === 'convert') writeFileSync(output, 'half a video');
if (state !== 'done') setInterval(() => {}, 1000);
else if (step === 'probe') console.log(JSON.stringify({ streams: [video, { codec_type: 'audio' }] })); // Without a duration.
else if (step === 'duration') console.log('0.0,1.0\n1.0,1.0');
else if (step === 'check') console.log(JSON.stringify({ streams: [video], format: { duration: '2.0' } }));
'@)
  function Set-Hanging([string]$Step){[IO.File]::WriteAllText((Join-Path $root 'hang'),$Step)}
  Add-Type -AssemblyName System.Drawing
  $pictures=foreach($color in 'Red','Blue','Green'){
    $path=Join-Path $root "$color.png";$bitmap=[Drawing.Bitmap]::new(96,54);$graphics=[Drawing.Graphics]::FromImage($bitmap)
    try{$graphics.Clear($color);$bitmap.Save($path,[Drawing.Imaging.ImageFormat]::Png)}finally{$graphics.Dispose();$bitmap.Dispose()}
    $path
  }
  $video=Join-Path $root 'long.mkv';[IO.File]::WriteAllBytes($video,[byte[]](1..200))
  $photo=Join-Path $root 'photo.avif';[IO.File]::WriteAllText($photo,'....ftypavif and so on')
  $clip=Join-Path $root 'clip.mp4';[IO.File]::WriteAllBytes($clip,[byte[]](1..200))
  $window=New-DynamicSkinManagerWindow -StateRoot $state;$c=$window.Resources['ManagerControls']
  $window.ShowInTaskbar=$false;$window.ShowActivated=$false;$window.WindowStartupLocation='Manual';$window.Left=-20000;$window.Top=-16000;$window.Width=1200;$window.Height=700
  $script:SkinManager=@{Window=$window;Controls=$c;StateRoot=$state;InstallRoot=$repo;ModuleRoot=$scripts;Items=@();Filter='All';Source='Mine';Section='Themes';Search='';Sort='Default'
    Status=[pscustomobject]@{CurrentId=$null;Paused=$false;Error=$null};Busy=$false;PrepareOnly=$true;WorkItems=@();Favorites=@{};VisibleItems=@();Connection=[pscustomobject]@{Available=$false};Timer=[Windows.Threading.DispatcherTimer]::new()}
  $ui=$script:SkinManager
  Initialize-DynamicStudioControls;Register-DynamicManagerClosingGuard $window
  $c.WallpaperList.Add_SelectionChanged({Update-DynamicManagerSelection})
  $window.Show();Update-DynamicManagerList;Pump
  $button=$c.CancelMediaDownloadButton
  $staging=(Get-DynamicWallpaperPaths $state).Staging
  function Assert-Stopped([string]$Case){
    Assert (!@(Get-Converters).Count) "$Case left the converter running"
    Assert (!@(Get-ChildItem -LiteralPath $staging -Force).Count) "$Case left files behind"
    Assert (!$button.IsVisible -and !$c.WorkOverlay.IsHitTestVisible -and !$c.ConfirmationOverlay.IsVisible) "$Case did not return to the library: $($c.ConfirmationMessage.Text)"
  }

  # One file: whichever step takes long, the button appears, stays from step to step and ends it.
  $elapsed=0.0
  foreach($case in @('convert',$video),@('duration',$video),@('check',$video),@('convert',$photo),@('probe',$photo)){
    $what="$([IO.Path]::GetFileName($case[1])), step $($case[0])"
    Set-Hanging $case[0]
    Assert (Start-DynamicManagerImport $case[1]) "The import did not start: $what"
    Wait-Until {$button.IsVisible} "A way to cancel $what"
    Wait-Until {Assert $button.IsVisible "The button went away: $what";@(Get-Converters).Count} "The step of $what"
    Assert ($button.Content -eq '取消导入' -and $button.IsEnabled -and $c.WorkOverlay.IsHitTestVisible -and @(Get-Converters).Count -eq 1) "Wrong button: $($button.Content), $what"
    $watch=[Diagnostics.Stopwatch]::StartNew()
    $button.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
    Assert (!$button.IsEnabled -and $c.StatusText.Text -eq '正在取消导入…') "The click was not acknowledged: $what"
    Wait-Until {!$ui.Busy} "The end of $what" 15
    $elapsed=[Math]::Max($elapsed,$watch.Elapsed.TotalSeconds)
    Assert ($c.ToastMessage.Text -eq '已取消导入。' -and !@($ui.Items).Count) "Wrong result: $($c.ToastMessage.Text), $what"
    Assert-Stopped "Cancelling $what"
  }

  # The same while the file is read, copied and checked by Windows, before any tool runs. Here the window is closed instead.
  $hide={param($sender,$eventArgs)if(!$eventArgs.Cancel){$eventArgs.Cancel=$true;$script:closed++}};$script:closed=0
  $window.Add_Closing($hide)
  foreach($step in 'Get-DynamicImportHash','New-DynamicPreparedMedia','Wait-DynamicMediaTask'){
    Set-Hanging $step
    Assert (Start-DynamicManagerImport $clip) "The import did not start: $step"
    Wait-Until {$button.IsVisible} "A way to cancel $step"
    Assert ($button.Content -eq '取消导入' -and $button.IsEnabled -and !@(Get-Converters).Count) "Wrong button: $($button.Content), $step"
    $before=$script:closed;$window.Close()
    Assert ($window.IsVisible -and $script:closed -eq $before -and $c.StatusText.Text -eq '正在取消导入…') "Closing was not accepted: $step, $($c.StatusText.Text)"
    Wait-Until {!$ui.Busy} "The end of $step" 15
    Wait-Until {$script:closed -gt $before} "Closing the window after $step" 5
    Assert (!@($ui.Items).Count) "A cancelled file was imported: $step"
    Assert (!@(Get-ChildItem -LiteralPath $staging -Force).Count) "Cancelling $step left files behind"
  }
  $window.Remove_Closing($hide)

  # A click that comes while the last tool is ending still counts.
  Set-Hanging 'late'
  Assert (Start-DynamicManagerImport $photo) 'The import with a late click did not start'
  Wait-Until {!$ui.Busy} 'The end of the import with a late click'
  Assert ($c.ToastMessage.Text -eq '已取消导入。' -and !@($ui.Items).Count) "A late click was ignored: $($c.ToastMessage.Text)"
  Assert-Stopped 'A late click'

  # Several files: the finished picture stays, the running conversion does not hold up the end.
  Set-Hanging 'convert'
  Assert (Start-DynamicManagerImport @($pictures[0],$video,$pictures[1])) 'The batch did not start'
  Wait-Until {@(Get-Converters).Count} 'The conversion in the batch'
  Assert ($button.Content -eq '停止导入' -and $button.IsEnabled) "Wrong batch button: $($button.Content)"
  $button.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
  Wait-Until {!$ui.Busy} 'The end of the stopped batch' 15
  Assert ($c.ToastMessage.Text -match '已导入 1 张壁纸，2 个未处理。$' -and @($ui.Items).Count -eq 1 -and $ui.Items[0].IsAvailable) "Wrong batch result: $($c.ToastMessage.Text) $($c.ConfirmationMessage.Text)"
  Assert-Stopped 'Stopping a batch'

  # Most files need the tools for a moment only. The button must not flash up for that.
  $ui.Busy=$true;$ui.PendingOperation='Import';$c.WorkOverlay.Visibility='Visible'
  $ui.MediaDownload=@{Batch=$false;Stop=$false;Converting=[Diagnostics.Stopwatch]::StartNew()}
  Show-DynamicImportStop;Assert (!$button.IsVisible) 'The button flashed up for a short check'
  Start-Sleep -Milliseconds 700
  Show-DynamicImportStop;Assert $button.IsVisible 'A longer check cannot be cancelled'
  $ui.Busy=$false;$ui.MediaDownload=$null;Close-DynamicManagerProgress $false

  # Writing to the library is short and must not be interrupted. Holding its lock makes it wait here.
  Set-Hanging 'none';Remove-Item -LiteralPath (Join-Path $root 'writing')
  Invoke-DynamicWallpaperLock $state {
    Assert (Start-DynamicManagerImport $photo) 'The import that is written did not start'
    Wait-Until {Test-Path -LiteralPath (Join-Path $root 'writing')} 'The library write'
    Assert (!(Request-DynamicImportStop) -and !$ui.MediaDownload.Stop) 'The library write can be cancelled'
    $window.Close()
    Assert ($window.IsVisible -and !$ui.MediaDownload.Close -and $c.StatusText.Text -like '正在保存或应用更改*') "Closing interrupted the library write: $($c.StatusText.Text)"
  }
  Wait-Until {!$ui.Busy} 'The end of the library write'
  Assert ($window.IsVisible -and @($ui.Items|Where-Object {$_.Name -eq 'photo' -and $_.IsAvailable}).Count -eq 1) "The converted picture was not imported: $($c.ToastMessage.Text) $($c.ConfirmationMessage.Text)"
  Assert-Stopped 'Importing a converted picture'

  # Closing the window ends the tool first, even before there is a button.
  Set-Hanging 'probe'
  Assert (Start-DynamicManagerImport $video) 'The last import did not start'
  Wait-Until {$ui.MediaDownload.Converting} 'The last check'
  $window.Close();Assert $window.IsVisible 'The window closed before the tool ended'
  Wait-Until {!$ui.Busy} 'The end before closing' 15
  Assert (!$window.IsVisible) 'The window stayed open'
  Assert-Stopped 'Closing the window'
  'PASS every step of a conversion can be cancelled within {0:N1} s, alone, in a batch and by closing the window; the library write cannot' -f $elapsed
}finally{
  Get-Converters|ForEach-Object {Stop-Process -Id $_.ProcessId -Force}
  if($window -and $window.IsVisible){if($ui){$ui.Busy=$false;$ui.MediaDownload=$null};$window.Close()}
  foreach($name in 'ToastTimer','ProgressDismiss','DropTimer'){if($ui.$name){$ui.$name.Stop()}}
  $script:SkinManager=$null
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'convert-cancel-'),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $root)){Remove-Item -LiteralPath $root -Recurse -Force}
}
