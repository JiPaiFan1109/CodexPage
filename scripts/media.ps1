. (Join-Path $PSScriptRoot 'user-messages.ps1')
function Initialize-DynamicMedia {
  param([Parameter(Mandatory)][string]$InstallRoot)
  $script:DynamicInstallRoot = [IO.Path]::GetFullPath($InstallRoot)
  $engineScripts = Join-Path $script:DynamicInstallRoot 'engine/scripts'
  foreach ($file in @('config-utf8.ps1','common-windows.ps1','theme-windows.ps1')) {
    $source = [IO.File]::ReadAllText((Join-Path $engineScripts $file))
    $source = $source.Replace('$PSScriptRoot', ("'" + $engineScripts.Replace("'", "''") + "'"))
    $definitions = [scriptblock]::Create($source)
    . $definitions
  }
  # All helpers share this initialization scope. Export once after loading so
  # they survive the return without rescanning/copying earlier helpers twice.
  foreach ($function in Get-ChildItem Function: | Where-Object Name -match 'DreamSkin') {
    Set-Item -Path ('Function:script:' + $function.Name) -Value $function.ScriptBlock
  }
}

. (Join-Path $PSScriptRoot 'media-tools.ps1')

function Write-DynamicImportFailure {
  param([string]$StateRoot,[string]$Stage,$Failure)
  # Keep only the latest failure, without media paths, messages or source text.
  # Diagnostics must never replace the original error or bypass path guards.
  try {
    $directory=Join-Path ([IO.Path]::GetFullPath($StateRoot)) 'diagnostics'
    Ensure-DreamSkinManagedDirectory -Path $directory -Root $StateRoot
    $path=Join-Path $directory 'import-failure.json'
    Assert-DreamSkinNoReparseComponents -Path $path
    $exceptions=@();$exception=$Failure.Exception
    while($exception -and $exceptions.Count -lt 8){
      $exceptions+=@{Type=$exception.GetType().FullName;HResult=$exception.HResult}
      $exception=$exception.InnerException
    }
    # FullyQualifiedErrorId can contain the exception message, even when it
    # looks like a canonical identifier. Type and HResult are sufficient here.
    $record=@{Schema=1;Utc=[datetime]::UtcNow.ToString('o');Stage=$Stage;Exceptions=$exceptions;Script=[IO.Path]::GetFileName($Failure.InvocationInfo.ScriptName);Line=$Failure.InvocationInfo.ScriptLineNumber}
    Write-DreamSkinUtf8FileAtomically -Path $path -Content ($record|ConvertTo-Json -Depth 5)
  }catch{}
}

function Wait-DynamicMediaTask {
  param($Task,$Operation,[scriptblock]$Report,[ValidateRange(1,600)][int]$TimeoutSeconds=60)
  $watch=[Diagnostics.Stopwatch]::StartNew()
  while(-not $Task.IsCompleted){
    try{
      Assert-DynamicImportActive
      if($watch.Elapsed.TotalSeconds -ge $TimeoutSeconds){throw [TimeoutException]::new('媒体读取超时，请检查文件或磁盘后重试。')}
    }catch{
      $failure=$_
      try{$Operation.Cancel()}catch{}
      throw $failure
    }
    if($Report){& $Report '正在读取文件，请稍候…'}
    # Most of these finish within milliseconds. A thumbnail waits for five of them.
    $null=([IAsyncResult]$Task).AsyncWaitHandle.WaitOne(200)
  }
  return $Task.GetAwaiter().GetResult()
}

function Wait-DynamicWinRT {
  param($Operation, [type]$ResultType, [switch]$Progress, [scriptblock]$Report)
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $arity = 1; if ($Progress) { $arity = 2 }
  $method = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetGenericArguments().Count -eq $arity -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation*' } | Select-Object -First 1
  if ($Progress) { $method = $method.MakeGenericMethod($ResultType, [double]) } else { $method = $method.MakeGenericMethod($ResultType) }
  $task = $method.Invoke($null, @($Operation))
  return Wait-DynamicMediaTask $task $Operation $Report
}

function Convert-DynamicVideo {
  param([string]$SourcePath, [string]$TargetPath, [scriptblock]$Report)
  $null=Get-DynamicMediaTool ffmpeg -Report $Report
  Convert-DynamicExtendedVideo $SourcePath $TargetPath $Report
}

function Convert-DynamicWindowsVideo {
  param([string]$SourcePath, [string]$TargetPath, [scriptblock]$Report)
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
  $null = [Windows.Media.Transcoding.MediaTranscoder,Windows.Media.Transcoding,ContentType=WindowsRuntime]
  $null = [Windows.Media.MediaProperties.MediaEncodingProfile,Windows.Media,ContentType=WindowsRuntime]
  $inputFile = Wait-DynamicWinRT ([Windows.Storage.StorageFile]::GetFileFromPathAsync($SourcePath)) ([Windows.Storage.StorageFile])
  $properties = Wait-DynamicWinRT ($inputFile.Properties.GetVideoPropertiesAsync()) ([Windows.Storage.FileProperties.VideoProperties,Windows.Storage,ContentType=WindowsRuntime])
  $seconds = $properties.Duration.TotalSeconds
  if ($seconds -le 0 -or $properties.Width -le 0 -or $properties.Height -le 0) { throw '无法读取视频时长或尺寸。' }
  $bitrate = [Math]::Min(4000000, [Math]::Floor(96MB * 8 / ($seconds + 1)))
  if ($bitrate -lt 400000) { throw '视频过长，请缩短视频后重试；不会自动截断。' }
  $scale = [Math]::Min(1.0, [Math]::Min(1920 / $properties.Width, 1080 / $properties.Height))
  [IO.File]::WriteAllBytes($TargetPath, [byte[]]@())
  $outputFile = Wait-DynamicWinRT ([Windows.Storage.StorageFile]::GetFileFromPathAsync($TargetPath)) ([Windows.Storage.StorageFile])
  $profile = [Windows.Media.MediaProperties.MediaEncodingProfile]::CreateMp4([Windows.Media.MediaProperties.VideoEncodingQuality]::HD1080p)
  $profile.Audio = $null
  $profile.Video.FrameRate.Numerator = 30; $profile.Video.FrameRate.Denominator = 1
  $profile.Video.Width = [uint32]([Math]::Max(2, [Math]::Floor($properties.Width * $scale / 2) * 2))
  $profile.Video.Height = [uint32]([Math]::Max(2, [Math]::Floor($properties.Height * $scale / 2) * 2))
  $profile.Video.Bitrate = [uint32]$bitrate
  $transcoder = New-Object Windows.Media.Transcoding.MediaTranscoder
  $prepared = Wait-DynamicWinRT ($transcoder.PrepareFileTranscodeAsync($inputFile, $outputFile, $profile)) ([Windows.Media.Transcoding.PrepareTranscodeResult])
  if (-not $prepared.CanTranscode) { throw ('Windows 无法解码此视频：' + $prepared.FailureReason + '。请先导出为 H.264 MP4 后重试。') }
  $operation = $prepared.TranscodeAsync()
  $method = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetGenericArguments().Count -eq 1 -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncActionWithProgress*' } | Select-Object -First 1
  $task = $method.MakeGenericMethod([double]).Invoke($null, @($operation))
  while (-not $task.IsCompleted) {
    if ((Get-Item -LiteralPath $TargetPath).Length -gt 128MB) { $operation.Cancel(); throw '转换后视频超过 128 MiB，请缩短视频后重试。' }
    if ($Report) { & $Report '正在转换视频，完成后以静音方式播放…' }
    Start-Sleep -Milliseconds 200
  }
  $task.GetAwaiter().GetResult()
}

function Test-DynamicVideoDirectImport {
  param([string]$Path)
  if([IO.Path]::GetExtension($Path) -ine '.mp4' -or (Get-Item -LiteralPath $Path).Length -gt 128MB){return $false}
  try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $null=[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
    $null=[Windows.Media.MediaProperties.MediaEncodingProfile,Windows.Media,ContentType=WindowsRuntime]
    $file=Wait-DynamicWinRT ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Path)) ([Windows.Storage.StorageFile])
    $profile=Wait-DynamicWinRT ([Windows.Media.MediaProperties.MediaEncodingProfile]::CreateFromFileAsync($file)) ([Windows.Media.MediaProperties.MediaEncodingProfile])
    $video=$profile.Video
    return ($profile.Container.Subtype -eq 'MPEG4' -and $video.Subtype -eq 'H264' -and $video.Width -gt 0 -and $video.Width -le 1920 -and $video.Height -gt 0 -and $video.Height -le 1080 -and $video.FrameRate.Denominator -gt 0 -and ($video.FrameRate.Numerator/$video.FrameRate.Denominator) -le 60 -and ($null -eq $profile.Audio -or $profile.Audio.Subtype -eq 'AAC'))
  }catch{
    if(Test-DynamicOperationCancelled $_.Exception){throw}
    return $false
  }
}

function Get-DynamicImageExtension {
  # Browsers and chat programs often save a picture under the extension of another format.
  # Everything after this step goes by the extension, so take it from the content.
  param([IO.Stream]$Stream, [string]$Extension)
  $head = [byte[]]::new(12)
  $null = $Stream.Read($head, 0, $head.Length)
  $Stream.Position = 0
  switch -Regex -CaseSensitive ([Text.Encoding]::GetEncoding(28591).GetString($head)) {
    '^\x89PNG\r\n' { return '.png' }
    '^\xFF\xD8\xFF' { if ($Extension -eq '.jpeg') { return $Extension }; return '.jpg' }
    '^RIFF[\s\S]{4}WEBP' { return '.webp' }
    '^[\s\S]{4}ftypavi[fs]' { return '.avif' }
  }
  if ($Extension -eq '.jfif') { return '.jpg' }
  return $Extension
}

function New-DynamicPreparedMedia {
  param([Parameter(Mandatory)][string]$SourcePath, [ValidateSet('Image','Video')][string]$Kind, [Parameter(Mandatory)][string]$StateRoot, [scriptblock]$Report, [string]$PreparationRoot)
  $source = [IO.Path]::GetFullPath($SourcePath)
  if([IO.Path]::GetExtension($source) -in @('.gif','.apng')){$Kind='Video'}
  $limit = 10MB; if ($Kind -eq 'Video') { $limit = 2GB }
  $file = Get-Item -LiteralPath $source -ErrorAction Stop
  Assert-DynamicImportFileSize $file $limit
  # The user chose this file and it is only read, so it may lie behind a folder link or in OneDrive.
  $ext = $file.Extension.ToLowerInvariant()
  if ($Kind -eq 'Image' -and $ext -notin @('.png','.jpg','.jpeg','.jfif','.webp','.bmp','.tif','.tiff','.avif')) { throw '图片支持 PNG、JPEG、WebP、BMP、TIFF、AVIF。' }
  if ($Kind -eq 'Video' -and $ext -notin @('.mp4','.mov','.m4v','.wmv','.avi','.mkv','.webm','.gif','.apng','.flv','.mpg','.mpeg','.ts','.m2ts','.ogv')) { throw '不支持此媒体扩展名。' }
  $mediaRoot = Join-Path ([IO.Path]::GetFullPath($StateRoot)) 'media'
  if ($PreparationRoot) {
    $mediaRoot = [IO.Path]::GetFullPath($PreparationRoot)
    $allowedRoot = [IO.Path]::GetFullPath($StateRoot).TrimEnd('\') + '\'
    if (-not $mediaRoot.StartsWith($allowedRoot, [StringComparison]::OrdinalIgnoreCase)) { throw '媒体暂存目录必须位于状态目录内。' }
  }
  $directory = Join-Path $mediaRoot ([guid]::NewGuid().ToString('N'))
  Ensure-DreamSkinManagedDirectory -Path $directory -Root $StateRoot
  try {
  # One locked handle and a bounded buffer prevent growth or replacement during copy.
  $inputStream = [IO.File]::Open($source, 'Open', 'Read', 'Read')
  try {
    if ($inputStream.Length -gt $limit) { throw '媒体大小在复制前发生变化。' }
    if ($Kind -eq 'Image') { $ext = Get-DynamicImageExtension $inputStream $ext }
    $snapshot = Join-Path $directory ('source' + $ext)
    $output = [IO.File]::Create($snapshot)
    try { $buffer = New-Object byte[] 1MB; $total = 0L; while (($count = $inputStream.Read($buffer,0,$buffer.Length)) -gt 0) { Assert-DynamicImportActive; $total += $count; if ($total -gt $limit) { throw '媒体超过大小限制。' }; $output.Write($buffer,0,$count) } } finally { $output.Dispose() }
  } finally { $inputStream.Dispose() }
  $sourceSha256=Get-DynamicImportHash $snapshot
  if ($Kind -eq 'Image') {
    $ready=$snapshot
    if($ext -in @('.bmp','.tif','.tiff','.avif')){
      $ready=Join-Path $directory 'converted.png'
      if($ext -eq '.avif'){$null=Get-DynamicMediaTool ffmpeg -Report $Report}
      Convert-DynamicExtendedImage $snapshot $ready
      Remove-Item -LiteralPath $snapshot -Force
    }else{Assert-DreamSkinImageFile -Path $snapshot}
    $preview=$ready
  }
  else {
    $ready = Join-Path $directory 'background.mp4'
    if(Test-DynamicVideoDirectImport $snapshot){
      if($Report){& $Report '正在保存视频，无需转换…'}
      try { Move-Item -LiteralPath $snapshot -Destination $ready }
      catch { Write-DynamicImportFailure $StateRoot 'video-rename' $_;throw }
    }else{Convert-DynamicVideo -SourcePath $snapshot -TargetPath $ready -Report $Report}
    $preview = Join-Path $script:DynamicInstallRoot 'engine/assets/demo-background.png'
    Assert-DreamSkinImageFile -Path $preview
  }
  $length = (Get-Item -LiteralPath $ready).Length
  if ($Kind -eq 'Video') { $limit = 128MB }
  if ($length -le 0 -or $length -gt $limit) { throw '准备后的媒体超出大小限制（视频最大 128 MiB）。' }
  if ($Kind -eq 'Video' -and (Test-Path -LiteralPath $snapshot)) { Remove-Item -LiteralPath $snapshot -Force }
  return [pscustomobject]@{ Kind=$Kind; Path=$ready; Preview=$preview; Size=$length; SourceSha256=$sourceSha256; Sha256=(Get-FileHash -LiteralPath $ready -Algorithm SHA256).Hash.ToLowerInvariant() }
  } catch {
    $failure = $_
    Assert-DreamSkinNoReparseComponents -Path $directory
    if (Test-Path -LiteralPath $directory) { Remove-Item -LiteralPath $directory -Recurse -Force }
    throw $failure
  }
}

function Test-DynamicOperationCancelled {
  param([System.Exception]$Exception)
  while($null -ne $Exception){
    if($Exception -is [OperationCanceledException]){return $true}
    $Exception=$Exception.InnerException
  }
  return $false
}

function Set-DynamicBackground {
  param([Parameter(Mandatory)]$Prepared, [Parameter(Mandatory)][string]$StateRoot, [Parameter(Mandatory)][scriptblock]$Apply)
  # Serialize managers across the unlocked engine-start phase. The engine uses
  # its own Operation mutex, which must not be held while starting its process.
  $mutex = [Threading.Mutex]::new($false, (Get-DreamSkinMediaManagerMutexName))
  $acquired = $false
  try {
    try { $acquired = $mutex.WaitOne(10000) } catch [Threading.AbandonedMutexException] { $acquired = $true }
    if (-not $acquired) { throw '另一个背景管理操作正在进行，请稍后重试。' }
    Invoke-DynamicBackgroundTransaction -Prepared $Prepared -StateRoot $StateRoot -Apply $Apply
  } finally { if ($acquired) { $mutex.ReleaseMutex() }; $mutex.Dispose() }
}

# A snapshot is only kept while it may still be needed to restore the previous
# background. Once that background is back in place (or was never changed), the
# copy is removed; earlier versions left one directory behind per cancelled or
# failed apply.
function Remove-DynamicRollbackSnapshot {
  param([string]$Backup, [string]$Root)
  try {
    if (-not (Test-Path -LiteralPath $Backup)) { return }
    Assert-DreamSkinNoReparseComponents -Path $Backup
    foreach($entry in Get-ChildItem -LiteralPath $Backup -Recurse -Force -ErrorAction Stop){
      Assert-DreamSkinNoReparseComponents -Path $entry.FullName
    }
    Remove-DreamSkinManagedDirectoryVerified -Path $Backup -Root $Root
  } catch {
    # A locked backup must not turn a verified apply into a rollback or retry.
    Write-Warning ('临时备份未能清理：'+$Backup+'；'+$_.Exception.Message)
  }
}

function Invoke-DynamicBackgroundTransaction {
  param([Parameter(Mandatory)]$Prepared, [Parameter(Mandatory)][string]$StateRoot, [Parameter(Mandatory)][scriptblock]$Apply)
  $root = [IO.Path]::GetFullPath($StateRoot)
  $active = Join-Path $root 'active-theme'; $video = Join-Path $root 'video-theme.json'
  $backup = Join-Path $root ('media-rollback-' + [guid]::NewGuid().ToString('N'))
  $lock = Enter-DreamSkinOperationLock -TimeoutMilliseconds 20000
  $mutating = $false
  try {
    Ensure-DreamSkinManagedDirectory -Path $backup -Root $root
    Assert-DreamSkinNoReparseComponents -Path $active
    Assert-DreamSkinNoReparseComponents -Path $video
    $hadActive = Test-Path -LiteralPath $active
    $hadVideo = Test-Path -LiteralPath $video
    if ($hadActive) { Copy-Item -LiteralPath $active -Destination (Join-Path $backup 'active-theme') -Recurse }
    if ($hadVideo) { Copy-Item -LiteralPath $video -Destination (Join-Path $backup 'video-theme.json') }
    if ((Get-Item -LiteralPath $Prepared.Path).Length -ne $Prepared.Size -or (Get-FileHash -LiteralPath $Prepared.Path -Algorithm SHA256).Hash.ToLowerInvariant() -ne $Prepared.Sha256) { throw '准备好的媒体已改变，请重新选择。' }
    $mutating = $true
    $theme=$null
    if($Prepared.Kind -eq 'Image' -and $null -ne $Prepared.ImageOpacity){
      $opacity=[double]$Prepared.ImageOpacity
      if([double]::IsNaN($opacity) -or $opacity -lt 0 -or $opacity -gt 1){throw '壁纸透明度无效。'}
      $theme=[pscustomobject]@{schemaVersion=1;id='custom';name='本地背景';appearance='auto';imageOpacity=$opacity;imageShade=1}
      if($null -ne $Prepared.ImageShade){$theme.imageShade=[Math]::Max(0.0,[Math]::Min(1.0,[double]$Prepared.ImageShade))}
    }
    if($Prepared.SourceDependencies){
      if(Test-DreamSkinSourceDependenciesMissing $Prepared.SourceDependencies){throw 'Steam 源文件已改变或丢失，请刷新壁纸库。'}
      if(-not $theme){$theme=[pscustomobject]@{schemaVersion=1;id='custom';name='Steam 转换壁纸';appearance='auto'}}
      $theme|Add-Member -NotePropertyName sourceDependencies -NotePropertyValue @($Prepared.SourceDependencies) -Force
      $theme|Add-Member -NotePropertyName steamCacheId -NotePropertyValue $Prepared.SteamCacheId -Force
    }
    if($Prepared.External){
      if(-not $theme){$theme=[pscustomobject]@{schemaVersion=1;id='custom';name='Steam 壁纸';appearance='auto'}}
      $theme|Add-Member -NotePropertyName externalSource -NotePropertyValue ([pscustomobject]@{kind=$Prepared.Kind;path=$Prepared.Path;size=$Prepared.Size;sha256=$Prepared.Sha256}) -Force
    }
    $null = Set-DreamSkinActiveTheme -ImagePath $Prepared.Preview -Theme $theme -Name '本地背景' -StateRoot $root -ReferenceImage:($Prepared.External -and $Prepared.Kind -eq 'Image')
    if ($Prepared.Kind -eq 'Video') {
      Write-DreamSkinUtf8FileAtomically -Path $video -Content (([ordered]@{schema='codex-dream-skin-video/1'; filePath=$Prepared.Path; expectedSize=$Prepared.Size; expectedSha256=$Prepared.Sha256} | ConvertTo-Json -Compress))
    } else { Remove-Item -LiteralPath $video -Force -ErrorAction SilentlyContinue }
  } catch {
    if ($mutating) {
      Assert-DreamSkinNoReparseComponents -Path $active
      Assert-DreamSkinNoReparseComponents -Path $video
      if (Test-Path -LiteralPath $active) { Remove-Item -LiteralPath $active -Recurse -Force }
      if ($hadActive) { Copy-Item -LiteralPath (Join-Path $backup 'active-theme') -Destination $active -Recurse }
      if ($hadVideo) { Copy-Item -LiteralPath (Join-Path $backup 'video-theme.json') -Destination $video -Force } else { Remove-Item -LiteralPath $video -Force -ErrorAction SilentlyContinue }
    }
    # Reached only when the previous files are back (or were never touched).
    Remove-DynamicRollbackSnapshot -Backup $backup -Root $root
    throw
  } finally { Exit-DreamSkinOperationLock -Mutex $lock }
  try { & $Apply } catch {
    $failure = $_
    # A start from the shortcut can hold the lock for half a minute.
    try { $lock = Enter-DreamSkinOperationLock -TimeoutMilliseconds 60000 } catch {
      # Keep $backup: it is the only copy of the previous wallpaper. The new one is still
      # selected, so this is no clean cancellation either.
      $cause = if(Test-DynamicOperationCancelled $failure.Exception){$null}else{$failure.Exception}
      $unrestored = [InvalidOperationException]::new("新背景应用失败：$failure；原壁纸未能恢复：$_",$cause)
      $unrestored.Data['UserMessageCode'] = 'B08'
      throw $unrestored
    }
    try {
      Assert-DreamSkinNoReparseComponents -Path $active
      Assert-DreamSkinNoReparseComponents -Path $video
      if (Test-Path -LiteralPath $active) { Remove-Item -LiteralPath $active -Recurse -Force }
      if ($hadActive) { Copy-Item -LiteralPath (Join-Path $backup 'active-theme') -Destination $active -Recurse }
      if ($hadVideo) { Copy-Item -LiteralPath (Join-Path $backup 'video-theme.json') -Destination $video -Force } else { Remove-Item -LiteralPath $video -Force -ErrorAction SilentlyContinue }
      Remove-DynamicRollbackSnapshot -Backup $backup -Root $root
    } finally { Exit-DreamSkinOperationLock -Mutex $lock }
    # Consent was refused, or Codex did not close, before the engine changed the running session.
    # Or Windows does not let it open Codex, and would not for the previous wallpaper either.
    # Restoring its files is sufficient; applying again would ask to restart twice.
    if((Test-DynamicOperationCancelled $failure.Exception) -or $failure.Exception.Message -match 'codex-close-failed|cdp-direct-access-denied'){throw $failure}
    try { & $Apply } catch { throw "新背景应用失败：$failure；旧配置已恢复，但重新应用失败：$_。请使用打开 Codex 重试。" }
    throw $failure
  }
  Remove-DynamicRollbackSnapshot -Backup $backup -Root $root
}

function Update-DynamicApplyProgress {
  param([hashtable]$Tracker, [scriptblock]$Report)
  if (!$Tracker.Watcher) {
    $record = Read-DreamSkinProgressMarker $Tracker.Output '@apply:(session|prepare|video|verify|watch:([0-9]+))'
    if (!$record) { return }
    switch ($record.Groups[1].Value) {
      'session' { $next=50; $label='正在检查 Codex 窗口…' }
      'prepare' { $next=55; $label='正在切换壁纸…' }
      'video'   { $next=60; $label='正在准备视频…' }
      'verify'  { $next=90; $label='正在检查壁纸显示…' }
      default   { $Tracker.Watcher=$record.Groups[2].Value }
    }
  }
  if ($Tracker.Watcher) {
    # Only this attempt's engine can identify the current watcher. Never use
    # an earlier transfer or a background monitor's progress as a success signal.
    $next=62; $label='正在加载视频…'
    $record = Read-DreamSkinVideoProgress $Tracker.Video $Tracker.Watcher
    if ($record) {
      $percent = $record.Percent
      switch ($record.Phase) {
        'read'     { $next=63+[int][Math]::Floor(10*$percent/100); $label='正在读取视频…' }
        'upload'   { $next=74+[int][Math]::Floor(16*$percent/100); $label='正在传输视频…' }
        'attached' { $next=92; $label='正在检查视频播放…' }
      }
    }
  }
  if ($next -gt $Tracker.Last) {
    $Tracker.Last = $next
    & $Report ('@stage:' + $next)
    & $Report $label
  }
}

function Invoke-DynamicEngine {
  param([switch]$Restore, [string]$StateRoot, [switch]$ConnectionOnly, [hashtable]$RestoreStatus, [switch]$AutomaticConnection, [scriptblock]$Report)
  if($AutomaticConnection -and !$ConnectionOnly){throw 'Automatic launch is only available for connection checks.'}
  if($Restore -and $ConnectionOnly){throw '恢复操作不能使用仅连接模式。'}
  $expected = [IO.Path]::GetFullPath($script:DynamicInstallRoot)
  if ([IO.Path]::GetFullPath($StateRoot).TrimEnd('\') -ine $expected.TrimEnd('\')) { throw '真实操作必须使用当前安装目录及其状态目录。' }
  $name = 'start-dream-skin.ps1'; if ($Restore) { $name = 'restore-dream-skin.ps1' }
  $arguments = @('-NoProfile','-ExecutionPolicy','RemoteSigned','-File',(ConvertTo-DreamSkinProcessArgument (Join-Path $script:DynamicInstallRoot ('engine/scripts/' + $name))))
  $token = [guid]::NewGuid().ToString('N')
  if($AutomaticConnection){$arguments += '-AutomaticConnection'}
  else{$arguments += '-PromptRestart'}
  $arguments += @('-ResultToken', $token)
  if($ConnectionOnly){$arguments += '-ConnectionOnly'}
  $logs = Join-Path $StateRoot 'logs'
  Assert-DreamSkinNoReparseComponents -Path $logs
  [void][IO.Directory]::CreateDirectory($logs)
  $attempt = 'manager-' + $token
  $outputPath = Join-Path $logs ($attempt + '-output.log')
  $process = Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList $arguments -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput $outputPath `
    -RedirectStandardError (Join-Path $logs ($attempt + '-error.log'))
  # Windows PowerShell 5.1 can lose ExitCode for redirected Start-Process
  # children unless the handle is retained before they exit. A null code
  # otherwise rejects a verified success and rolls the wallpaper back.
  $null = $process.Handle
  $tracker = @{ Output=$outputPath; Video=(Join-Path $StateRoot 'injector.log'); Last=0 }
  $poll = 0
  while (-not $process.HasExited) {
    if ($Report -and $tracker.Last -lt 92 -and ($poll++ % 3) -eq 0) { Update-DynamicApplyProgress $tracker $Report }
    if ([Environment]::UserInteractive -and ('System.Windows.Forms.Application' -as [type])) { [Windows.Forms.Application]::DoEvents() }
    Start-Sleep -Milliseconds 100
  }
  $process.WaitForExit(); $process.Refresh()
  # The engine writes a bounded result even when its process exits unsuccessfully.
  # Read it first so the manager can explain the cause instead of showing only an exit code.
  try { $result = Read-DreamSkinStartResult -StateRoot $StateRoot -Token $token } catch {
    if($Restore){throw "恢复未完成：restore-result-missing ($($process.ExitCode))"}
    if($process.ExitCode -ne 0){throw "应用操作失败（退出码 $($process.ExitCode)）。请查看安装目录中的日志。"}
    throw
  }
  if ($AutomaticConnection -and $process.ExitCode -eq 0 -and $result.outcome -eq 'failure' -and
      $result.category -in @('restart-required','superseded') -and $result.appearanceRecovery -eq 'retained') {return $false}
  if ($Restore -and $result.outcome -eq 'failure' -and $result.category -eq 'cancelled' -and $process.ExitCode -eq 0) { return $false }
  if ($Restore -and $null -ne $RestoreStatus -and $result.outcome -eq 'failure' -and
    $result.category -in @('restore-relaunch-failed','restore-session-uncertain') -and $result.appearanceRecovery -eq 'restored' -and
    (Test-DreamSkinPaused -StateRoot $StateRoot) -and
    -not (Test-Path -LiteralPath (Join-Path $StateRoot 'state.json')) -and
    -not (Test-Path -LiteralPath (Join-Path $StateRoot 'recovery-intent.json'))) {
    # The engine committed the original appearance. Never repeat a close or
    # activation just because we could not identify the newly opened window.
    if($result.category -eq 'restore-session-uncertain'){$RestoreStatus.SessionUncertain=$true}
    else{$RestoreStatus.ReopenFailed=$true}
    return $true
  }
  if (-not $Restore -and $result.outcome -eq 'failure' -and $result.category -eq 'cancelled') {
    throw [OperationCanceledException]::new('已取消操作，原有外观未改变。')
  }
  # Nobody is signed in to Codex: what was chosen stays, and appears after that.
  $signIn = $result.category -eq 'sign-in-required' -and -not $Restore
  if ($result.outcome -eq 'pending' -and ($ConnectionOnly -or $signIn) -and $process.ExitCode -eq 0) { return }
  if ($result.outcome -ne 'success') {
    if ($Restore) { throw ('恢复未完成：' + $result.category) }
    throw ('应用失败：' + $result.category)
  }
  if ($Restore -and $process.ExitCode -ne 0) { throw "恢复未完成：restore-exit ($($process.ExitCode))" }
  if ($process.ExitCode -ne 0) { throw "应用操作失败（退出码 $($process.ExitCode)）。请查看安装目录中的日志。" }
  if ($Restore) { return $true }
}
