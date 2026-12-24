$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
function Assert($ok,[string]$message){if(!$ok){throw $message}}
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia -InstallRoot $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1')
. (Join-Path $repo 'scripts/skin-manager.ps1')
Add-Type -AssemblyName System.Drawing
$root=Join-Path ([IO.Path]::GetTempPath()) ('batch-converter-'+[guid]::NewGuid().ToString('N'))
$local=$env:LOCALAPPDATA;$install=$script:DynamicInstallRoot
try{
  $state=Join-Path $root 'state';$env:LOCALAPPDATA=Join-Path $root 'profile'
  foreach($dir in $state,$env:LOCALAPPDATA,(Join-Path $root 'scripts')){$null=[IO.Directory]::CreateDirectory($dir)}
  # Only the download itself is replaced. It counts its calls and fails like a lost connection.
  $calls=Join-Path $root 'calls.txt'
  $prepare=Join-Path $root 'scripts/prepare-media-tools.ps1'
  $head="param(`$Destination,`$Report,`$Cancellation)`n[IO.File]::AppendAllText('"+$calls.Replace("'","''")+"','x')`n"
  $script:DynamicInstallRoot=$root
  $videos=@(foreach($n in 1..3){$path=Join-Path $root "clip$n.mkv";[IO.File]::WriteAllBytes($path,[byte[]](1..(100+$n)));$path})
  $picture=Join-Path $root 'picture.png'
  $bitmap=[Drawing.Bitmap]::new(96,54);try{$bitmap.Save($picture,[Drawing.Imaging.ImageFormat]::Png)}finally{$bitmap.Dispose()}

  foreach($case in @(
    @{Name='network';Throw="throw [Net.WebException]::new('offline',[Net.WebExceptionStatus]::ConnectFailure)";Text='网络'},
    @{Name='verification';Throw="throw 'FFmpeg archive SHA256 or size invalid.'";Text='校验|安全'})){
    [IO.File]::WriteAllText($prepare,$head+$case.Throw,[Text.UTF8Encoding]::new($true))
    [IO.File]::WriteAllText($calls,'')
    $result=Import-DynamicWallpaperBatch @($videos[0],$videos[1],$picture,$videos[2]) $state
    Assert ([IO.File]::ReadAllText($calls) -ceq 'x') "$($case.Name): the converter was prepared again for every file"
    Assert (@($result.Failed).Count -eq 3 -and ($result.Added+$result.Known) -eq 1 -and !$result.Skipped) "$($case.Name): wrong batch result"
    Assert (@($result.Failed.Message|Sort-Object -Unique).Count -eq 1 -and $result.Failed[0].Message -match $case.Text) "$($case.Name): reasons differ"
    # A later attempt starts afresh.
    $null=Import-DynamicWallpaperBatch @($videos[0],$videos[1]) $state
    Assert ([IO.File]::ReadAllText($calls) -ceq 'xx') "$($case.Name): a later batch did not try again"
  }

  # Stopped while the first file was still read: no converter is downloaded for it any more.
  [IO.File]::WriteAllText($calls,'')
  $script:DynamicMediaDownload=@{Batch=$true;Stop=$false;Cancel=$false;CanCancel=$false;Converting=$null;Request=$null}
  try{
    $stopped=Import-DynamicWallpaperBatch @($videos[0],$picture) $state {param($message)if($message -like '*正在导入*'){$script:DynamicMediaDownload.Stop=$true}} $script:DynamicMediaDownload
    Assert ([IO.File]::ReadAllText($calls) -ceq '') 'The converter was downloaded after the user had stopped the import'
    Assert ($stopped.Skipped -eq 2 -and !$stopped.Cancelled -and !@($stopped.Failed).Count) "Wrong result of a stopped batch: $($stopped|ConvertTo-Json -Compress)"
    $failure=$null;try{$null=Get-DynamicMediaTool ffmpeg}catch{$failure=$_.Exception}
    Assert ($failure -is [OperationCanceledException] -and [IO.File]::ReadAllText($calls) -ceq '' -and !$script:DynamicMediaDownload.CanCancel) "A stopped import still asked for the converter: $failure"
  }finally{$script:DynamicMediaDownload=$null}

  $damaged=Get-DynamicUserFailure ([InvalidOperationException]::new("媒体转换失败：[matroska,webm @ 0] EBML header parsing failed`nclip.mkv: Invalid data found when processing input")) Import
  Assert ($damaged.Code -ceq 'D15-damaged') "A damaged file was explained as $($damaged.Code)"
  'PASS one converter failure per batch, other files imported, later retry, no download after stopping and damaged file message'
}finally{
  $env:LOCALAPPDATA=$local;$script:DynamicInstallRoot=$install
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'batch-converter-'),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $root)){Remove-Item -LiteralPath $root -Recurse -Force}
}
