param([string]$PreviewDirectory,[string]$ArchivePath)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'support/media-runtime-cleanup.ps1')
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/skin-manager.ps1')
function Assert($condition,$message){if(!$condition){throw $message}}
function Wait-Import([scriptblock]$condition,[int]$seconds=15){
  $watch=[Diagnostics.Stopwatch]::StartNew()
  do{
    if($ui.Worker){Complete-DynamicManagerWork}
    if(& $condition){return}
    if(!$ui.Worker){throw "Import ended unexpectedly: $($c.ConfirmationMessage.Text) $($c.StatusText.Text)"}
    Start-Sleep -Milliseconds 50
  }while($watch.Elapsed.TotalSeconds -lt $seconds)
  throw "Import wait timed out ($($c.StatusText.Text), progress $($c.WorkProgress.Value))"
}
function Save-TransferScene {
  if(!$PreviewDirectory){return}
  $window.UpdateLayout()
  $button=$c.CancelMediaDownloadButton
  foreach($size in @(@(1200,700),@(900,525))){
    $window.Width=$size[0];$window.Height=$size[1]
    $null=$window.Dispatcher.Invoke([Action]{},[Windows.Threading.DispatcherPriority]::Loaded)
    $window.UpdateLayout()
    $surface=$window.Content
    Assert ([Math]::Abs($surface.ActualWidth-$size[0]) -le 1 -and [Math]::Abs($surface.ActualHeight-$size[1]) -le 1) "Unexpected transfer preview bounds $($surface.ActualWidth) x $($surface.ActualHeight)"
    $center=$button.TranslatePoint([Windows.Point]::new($button.ActualWidth/2,$button.ActualHeight/2),$surface)
    $target=$surface.InputHitTest($center)
    while($target -and $target -ne $button){$target=[Windows.Media.VisualTreeHelper]::GetParent($target)}
    Assert ($target -eq $button) 'Cancel center cannot be clicked'
    $image=[Windows.Media.Imaging.RenderTargetBitmap]::new($size[0],$size[1],96,96,[Windows.Media.PixelFormats]::Pbgra32)
    $image.Render($surface)
    $encoder=[Windows.Media.Imaging.PngBitmapEncoder]::new()
    $encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($image))
    $stream=[IO.File]::Create((Join-Path $PreviewDirectory ('converter-download-'+$size[0]+'.png')))
    try{$encoder.Save($stream)}finally{$stream.Dispose()}
  }
  $window.Width=1200;$window.Height=700
  $window.UpdateLayout()
}
$showFailure=(Get-Command Show-DynamicManagerFailure).ScriptBlock
function Show-DynamicManagerFailure {
  param($ErrorObject,$Operation)
  $script:failureDetails=$ErrorObject.ToString()
  & $script:showFailure $ErrorObject $Operation
}
$root=Join-Path ([IO.Path]::GetTempPath()) ('tool-transfer-'+[guid]::NewGuid().ToString('N'))
$local=$env:LOCALAPPDATA
$utf8=[Text.UTF8Encoding]::new($true)
try{
  $scripts=Join-Path $root 'scripts'
  $engine=Join-Path $root 'engine/scripts'
  $state=Join-Path $root 'state'
  $env:LOCALAPPDATA=Join-Path $root 'profile'
  foreach($dir in $scripts,$engine,$state,$env:LOCALAPPDATA){$null=[IO.Directory]::CreateDirectory($dir)}
  $source=Join-Path $root 'convert.mkv'
  [IO.File]::WriteAllBytes($source,[byte[]](1..100))
  $fixtureRepo=$repo.Replace("'","''")
  [IO.File]::WriteAllText((Join-Path $engine 'theme-windows.ps1'),". '$fixtureRepo/engine/scripts/theme-windows.ps1'",$utf8)
  foreach($file in 'wallpaper-library.ps1','skin-manager.ps1'){
    [IO.File]::WriteAllText((Join-Path $scripts $file),". '$fixtureRepo/scripts/$file'",$utf8)
  }
  $media=@'
. '__ROOT__/scripts/media.ps1'
$script:initFixture=(Get-Command Initialize-DynamicMedia).ScriptBlock
function Initialize-DynamicMedia {
  param($InstallRoot)
  & $script:initFixture -InstallRoot '__ROOT__'
  $script:DynamicInstallRoot=$InstallRoot
}
'@
  [IO.File]::WriteAllText((Join-Path $scripts 'media.ps1'),$media.Replace('__ROOT__',$fixtureRepo),$utf8)
  $prep=[IO.File]::ReadAllText((Join-Path $repo 'scripts/prepare-media-tools.ps1')).Replace('CodexPage-MediaTools-Download',('CodexPage-MediaTools-'+[guid]::NewGuid().ToString('N')))
  [IO.File]::WriteAllText((Join-Path $scripts 'prepare-media-tools.ps1'),$prep,$utf8)
  Copy-Item -LiteralPath (Join-Path $repo 'scripts/media-tools.ps1') -Destination $scripts
  $window=New-DynamicSkinManagerWindow -StateRoot $state
  $window.ShowInTaskbar=$false;$window.ShowActivated=$false;$window.WindowStartupLocation='Manual';$window.Left=-20000;$window.Top=-16000
  $window.Width=1200;$window.Height=700
  $c=$window.Resources['ManagerControls']
  $script:SkinManager=@{Controls=$c;Window=$window;StateRoot=$state;InstallRoot=$root;ModuleRoot=$scripts;PrepareOnly=$true
    Items=@();Busy=$false;Connection=@{Available=$true};Status=@{};Filter='All';Section='Themes';Source='Mine'
    Timer=[Windows.Threading.DispatcherTimer]::new();Favorites=@{}}
  $ui=$script:SkinManager
  Register-DynamicManagerClosingGuard $window
  $window.Show()
  $cases=@('button','corrupt','outage','reset')
  if($ArchivePath){
    $archive=Get-Item -LiteralPath $ArchivePath
    $fixed=Get-Content -LiteralPath (Join-Path $repo 'scripts/ffmpeg-runtime.json') -Raw|ConvertFrom-Json
    Assert ($archive.Length -eq $fixed.size -and (Get-FileHash -LiteralPath $ArchivePath).Hash -ieq $fixed.sha256) 'Unexpected test archive'
    $assets=Join-Path $root 'engine/assets'
    $null=[IO.Directory]::CreateDirectory($assets)
    Copy-Item -LiteralPath (Join-Path $repo 'engine/assets/demo-background.png') -Destination $assets
    $clip=Join-Path $root 'sample.gif'
    # The GIF generator must not populate the cache whose download we exercise below.
    $generator=Join-Path $root 'fixture-tools'
    $null=& (Join-Path $repo 'scripts/prepare-media-tools.ps1') -Destination $generator -ArchivePath $archive.FullName
    & (Join-Path $generator 'bin/ffmpeg.exe') -v error -nostdin -f lavfi -i testsrc2=size=64x48:rate=10:duration=1 -loop 0 $clip
    Assert (!$LASTEXITCODE -and [IO.File]::Exists($clip)) 'Could not make the isolated animated GIF'
    $cases+='conversion'
  }
  $cases+='close'
  foreach($case in $cases){
    $script:failureDetails=$null
    $ui.StateRoot=$state
    $env:LOCALAPPDATA=Join-Path $root 'profile'
    $listener=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0);$listener.Start()
    $client=$null
    try{
      $pin=@{url=('http://127.0.0.1:'+$listener.LocalEndpoint.Port+'/converter.zip');size=1MB;sha256=('a'*64);directory='converter'}
      $file=$source
      if($case -eq 'conversion'){
        $file=$clip
        $env:LOCALAPPDATA=Join-Path $root 'conversion-profile'
        $ui.StateRoot=Join-Path $root 'conversion-state'
        $null=[IO.Directory]::CreateDirectory($ui.StateRoot)
        $fixed.url=$pin.url;$pin=$fixed
      }
      [IO.File]::WriteAllText((Join-Path $scripts 'ffmpeg-runtime.json'),($pin|ConvertTo-Json),$utf8)
      Start-DynamicManagerWork Import $file
      Wait-Import {$listener.Pending()} 90
      $client=$listener.AcceptTcpClient()
      $stream=$client.GetStream()
      # Closing a socket with unread request headers can send RST, which is
      # distinguishable from EOF on a response without Content-Length.
      $stream.ReadTimeout=10000
      $headersIn=[IO.StreamReader]::new($stream,[Text.Encoding]::ASCII,$false,1024,$true)
      try{
        Assert ($headersIn.ReadLine() -match '^GET /converter\.zip HTTP/') 'Unexpected media request'
        while($headersIn.ReadLine()){}
      }finally{$headersIn.Dispose()}
      if($case -eq 'conversion'){
        # Force the worker to use the pinned byte count, without a Content-Length header.
        $headers=[Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nConnection: close`r`n`r`n")
        $stream.Write($headers,0,$headers.Length)
        $inputFile=[IO.File]::OpenRead($archive.FullName)
        try{
          $buffer=[byte[]]::new(128KB)
          foreach($level in 24,52,82,100){
            $limit=[long][Math]::Ceiling($archive.Length*$level/100.0)
            while($inputFile.Position -lt $limit){
              $count=$inputFile.Read($buffer,0,[int][Math]::Min([long]$buffer.Length,($limit-$inputFile.Position)))
              Assert ($count -gt 0) 'Incomplete fixture read'
              $stream.Write($buffer,0,$count)
            }
            Wait-Import {$c.WorkProgress.Value -eq [Math]::Min(99,$level)} 45
          }
          $client.Client.Shutdown([Net.Sockets.SocketShutdown]::Send)
        }finally{$inputFile.Dispose();$client.Dispose();$client=$null}
        Wait-Import {!$ui.Worker} 240
        Assert ($c.ConfirmationOverlay.Visibility -ne 'Visible' -and $ui.Items.Count -eq 1 -and $ui.Selected.Kind -eq 'Video' -and $ui.Selected.IsAvailable) ("No verified conversion: "+$c.StatusText.Text+" "+$script:failureDetails)
        Assert ($c.WorkProgress.Value -eq 100 -and !$c.CancelMediaDownloadButton.IsVisible) 'Completed import left the transfer open'
        $probe=Join-Path $env:LOCALAPPDATA 'CodexPage/MediaTools/ffmpeg-8.1/bin/ffprobe.exe'
        $codec=& $probe -v error -select_streams v:0 -show_entries stream=codec_name -of csv=p=0 $ui.Selected.MediaPath
        Assert ($LASTEXITCODE -eq 0 -and $codec -eq 'h264') 'The downloaded tool did not produce H.264 video'
        Write-Output ("PASS actual pinned "+$archive.Length+" byte archive, 24/52/82/99 percent, verified install and GIF to H.264")
        continue
      }
      if($case -eq 'outage'){
        $headers=[Text.Encoding]::ASCII.GetBytes("HTTP/1.1 503 Service Unavailable`r`nContent-Length: 0`r`nConnection: close`r`n`r`n")
        $stream.Write($headers,0,$headers.Length)
        $client.Dispose();$client=$null
      }elseif($case -ne 'close'){
        $headers=[Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Length: 1048576`r`nConnection: close`r`n`r`n")
        $stream.Write($headers,0,$headers.Length)
        $chunk=[byte[]]::new(256KB)
        $stream.Write($chunk,0,$chunk.Length)
        Wait-Import {$c.WorkProgress.Value -eq 25 -and $c.CancelMediaDownloadButton.IsVisible}
        $stream.Write($chunk,0,$chunk.Length)
        Wait-Import {$c.WorkProgress.Value -eq 50}
        $window.UpdateLayout()
        Assert ($c.CancelMediaDownloadButton.IsHitTestVisible -and $c.CancelMediaDownloadButton.IsEnabled -and $c.WorkCaption.Text -match '转换工具') 'No reachable cancel action'
        $button=$c.CancelMediaDownloadButton
        Assert (($button.ActualHeight-$button.Padding.Top-$button.Padding.Bottom-2) -ge $button.FontSize*1.4) 'Cancel label is clipped'
        $pt=$c.CloseWindowButton.TranslatePoint([Windows.Point]::new(8,8),$window)
        $element=$window.InputHitTest($pt)
        while($element -and $element -ne $c.CloseWindowButton){$element=[Windows.Media.VisualTreeHelper]::GetParent($element)}
        Assert ($element -eq $c.CloseWindowButton) 'Progress overlay blocked the close button'
        if($case -eq 'button'){
          Save-TransferScene
          $c.CancelMediaDownloadButton.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Button]::ClickEvent))
          Assert (!$c.CancelMediaDownloadButton.IsEnabled) 'Repeated cancellation remained enabled'
        }elseif($case -eq 'reset'){
          $client.LingerState=[Net.Sockets.LingerOption]::new($true,0)
          $client.Dispose();$client=$null
        }else{
          $stream.Write($chunk,0,$chunk.Length);$stream.Write($chunk,0,$chunk.Length)
          $client.Dispose();$client=$null
        }
      }else{
        Wait-Import {$c.CancelMediaDownloadButton.IsVisible}
        $window.Close()
      }
      Wait-Import {!$ui.Worker} 8
      Assert (!$ui.Busy -and !$c.CancelMediaDownloadButton.IsVisible -and $c.WorkProgress.Value -lt 100) 'Incomplete transfer announced success'
      if($case -eq 'corrupt'){
        Assert ($c.ConfirmationOverlay.Visibility -eq 'Visible' -and $window.IsVisible) 'Bad archive did not report a failure'
        Assert ($script:failureDetails -match 'FFmpeg archive SHA256 mismatch') 'Corrupt test did not reach the hash check'
        Complete-DynamicManagerConfirmation $false
      }elseif($case -in @('outage','reset')){
        Assert ($c.ConfirmationOverlay.Visibility -eq 'Visible' -and $c.ConfirmationMessage.Text -match '转换工具.+网络') ("Incorrect $case message: "+$c.ConfirmationMessage.Text)
        Complete-DynamicManagerConfirmation $false
      }else{
        Assert ($c.ConfirmationOverlay.Visibility -eq 'Collapsed' -and $window.IsVisible -eq ($case -eq 'button')) 'Cancel and window close had the wrong outcome'
        if($case -eq 'button'){Assert ($c.ToastMessage.Text -match '取消') 'Cancellation message missing'}
      }
      Assert (!(Test-Path (Join-Path $env:LOCALAPPDATA 'CodexPage/MediaTools/ffmpeg-8.1'))) 'Unverified cache was published'
      Assert (!(Get-ChildItem $root -Directory -Recurse -Filter 'download-*')) 'Download staging leaked'
      Assert ((Get-Item $source).Length -eq 100 -and !(Get-ChildItem $state -Recurse -File -Filter 'item.json')) 'Cancelled import changed user media or library'
      Write-Output ("PASS tool download "+$case)
    }finally{if($client){$client.Dispose()};$listener.Stop()}
  }
}finally{
  $env:LOCALAPPDATA=$local
  if($ui){$ui.Timer.Stop();if($ui.ToastTimer){$ui.ToastTimer.Stop()};if($ui.Worker){$ui.Worker.Dispose();$ui.Runspace.Dispose()};$ui.Busy=$false}
  if($window -and $window.IsVisible){$window.Close()}
  Remove-MediaRuntimeFixture -Root $root
}
