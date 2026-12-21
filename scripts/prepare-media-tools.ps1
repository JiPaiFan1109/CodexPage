[CmdletBinding()]
param([Parameter(Mandatory)][string]$Destination,[string]$ArchivePath,[scriptblock]$Report,[hashtable]$Cancellation)
$ErrorActionPreference='Stop'
$pin=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'ffmpeg-runtime.json') -Raw|ConvertFrom-Json
$target=[IO.Path]::GetFullPath($Destination)
. (Join-Path $PSScriptRoot '../engine/scripts/theme-windows.ps1')
. (Join-Path $PSScriptRoot 'media-tools.ps1')
Assert-DreamSkinNoReparseComponents -Path $target

# Windows cannot rename a folder while any file inside it is open. Real-time
# scanners keep new or just-started programs open for several seconds.
function Move-DynamicMediaRuntime {
  param([string]$From,[string]$To,[int]$WaitSeconds=45)
  $clock=[Diagnostics.Stopwatch]::StartNew()
  while($true){
    try{[IO.Directory]::Move($From,$To);return}
    catch{
      $cause=$_.Exception.GetBaseException()
      if(($cause.HResult -band 0xffff) -notin 5,32,33){throw}
      if($clock.Elapsed.TotalSeconds -ge $WaitSeconds){
        $failure=[IO.IOException]::new('转换工具的文件一直被其他程序占用。',$cause)
        $failure.Data['UserMessageCode']='D13'
        throw $failure
      }
    }
    Start-Sleep -Milliseconds 250
  }
}

$mutex=[Threading.Mutex]::new($false,'Local\CodexPage-MediaTools-Download')
$locked=$false;$temp=$null;$backup=$null;$committed=$false
try{
  $waiting=[Diagnostics.Stopwatch]::StartNew()
  do{
    Assert-DynamicMediaDownloadActive $Cancellation
    try{$locked=$mutex.WaitOne(200)}catch [Threading.AbandonedMutexException]{$locked=$true}
  }while(!$locked -and $waiting.Elapsed.TotalMinutes -lt 10)
  Assert-DynamicMediaDownloadActive $Cancellation
  if(-not $locked){throw '等待媒体组件下载超时，请稍后重试。'}
  if(Test-DynamicMediaRuntime $target){return $target}
  if(Test-Path -LiteralPath $target){
    $managedCache=[IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'CodexPage/MediaTools/ffmpeg-8.1'))
    if($target -ine $managedCache -and -not (Test-Path -LiteralPath (Join-Path $target 'codexpage-source.json') -PathType Leaf)){
      throw 'Refusing to replace an existing directory that is not a media component cache.'
    }
  }
  $parent=Split-Path $target -Parent
  [void][IO.Directory]::CreateDirectory($parent)
  $temp=Join-Path $parent ('download-'+[guid]::NewGuid().ToString('N'))
  [void][IO.Directory]::CreateDirectory($temp)
  if(-not $ArchivePath){
    [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
    $ArchivePath=Join-Path $temp 'runtime.zip'
    if($Cancellation){
      Receive-DynamicMediaArchive $pin.url $ArchivePath $pin.size $Report $Cancellation
    }else{
      # The standalone preparation command uses PowerShell's own progress and Ctrl+C handling.
      try { Invoke-WebRequest -UseBasicParsing -Uri $pin.url -OutFile $ArchivePath -TimeoutSec 300 }
      catch { throw '固定版本的 FFmpeg 下载失败，请稍后重试或联系维护者更新校验清单。' }
    }
  }
  if((Get-Item -LiteralPath $ArchivePath).Length -gt 256MB -or (Get-FileHash -LiteralPath $ArchivePath -Algorithm SHA256).Hash -ine $pin.sha256){throw 'FFmpeg archive SHA256 mismatch.'}
  Assert-DynamicMediaDownloadActive $Cancellation
  if($Report){& $Report '正在准备转换工具…'}
  Expand-Archive -LiteralPath $ArchivePath -DestinationPath (Join-Path $temp 'unpacked')
  $source=Join-Path (Join-Path $temp 'unpacked') $pin.directory
  foreach($relative in @('bin/ffmpeg.exe','bin/ffprobe.exe','LICENSE.txt')){
    if(-not (Test-Path -LiteralPath (Join-Path $source $relative) -PathType Leaf)){throw "FFmpeg distribution is incomplete: $relative"}
  }
  $binFiles=@(Get-ChildItem -LiteralPath (Join-Path $source 'bin') -File|Where-Object Extension -in @('.exe','.dll')|ForEach-Object {[pscustomobject]@{name=$_.Name;size=$_.Length}})
  $pin|Add-Member -NotePropertyName binFiles -NotePropertyValue $binFiles -Force
  $pin|ConvertTo-Json -Depth 4|Set-Content -LiteralPath (Join-Path $source 'codexpage-source.json') -Encoding UTF8
  if(-not (Test-DynamicMediaRuntime $source)){throw 'Downloaded media runtime is incomplete.'}
  # From here the cache replacement must either commit or restore its backup.
  if($Cancellation){
    $Cancellation.CanCancel=$false
    Assert-DynamicMediaDownloadActive $Cancellation
  }
  Assert-DreamSkinNoReparseComponents -Path $target
  if(Test-Path -LiteralPath $target){
    Assert-DynamicMediaReplacement $target $source
    $backup=Join-Path $temp 'previous-runtime'
    Move-DynamicMediaRuntime $target $backup
    Assert-DynamicMediaReplacement $backup $source
  }
  Move-DynamicMediaRuntime $source $target
  $committed=$true
  return $target
}finally{
  try{
  if(!$committed -and $backup -and (Test-Path -LiteralPath $backup)){
    if(Test-Path -LiteralPath $target){
      # A different directory appeared. Never discard the previous one.
      $temp=$null
    }else{Move-DynamicMediaRuntime $backup $target}
  }
  if($temp -and [IO.Path]::GetFullPath($temp).StartsWith($parent+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){
    # The same scanners can delay this removal. Leftovers must neither fail a
    # ready converter nor replace the reason a preparation stopped.
    for($attempt=0;$attempt -lt 40 -and [IO.Directory]::Exists($temp);$attempt++){
      try{[IO.Directory]::Delete($temp,$true)}catch{Start-Sleep -Milliseconds 250}
    }
  }
  }finally{
  if($locked){$mutex.ReleaseMutex()};$mutex.Dispose()
  }
}
