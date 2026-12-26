# Local wallpaper storage. Call Initialize-DynamicMedia before using this module.
if(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'wallpaper-preview.ps1')) { . (Join-Path $PSScriptRoot 'wallpaper-preview.ps1') }

. (Join-Path $PSScriptRoot 'user-messages.ps1')

function Initialize-DynamicDefaultWallpapers {
  param([string]$StateRoot,[string]$InstallRoot)
  $bundle=Join-Path $InstallRoot 'engine/assets/default-wallpapers'
  $manifest=Join-Path $bundle 'manifest.json'
  if(-not [IO.File]::Exists($manifest)){return}
  Invoke-DynamicWallpaperLock $StateRoot {
    $paths=Get-DynamicWallpaperPaths $StateRoot
    $marker=Join-Path $paths.Library 'defaults.json'
    Assert-DreamSkinNoReparseComponents -Path $marker
    $state=$null
    if([IO.File]::Exists($marker)){
      $text=[IO.File]::ReadAllText($marker)
      try{$state=$text|ConvertFrom-Json}catch{}
      # A power cut can leave this file empty or cut short. It only says whether the defaults
      # were offered, so start it again instead of keeping the whole library closed for good.
      if($state -isnot [pscustomobject]){
        $state=$null
        [IO.File]::Delete($marker)
      }
    }
    if($state){
      if($state.schema -ne 1){throw '默认壁纸初始化记录无效。'}
      if($state.complete){return}
    }else{
      # An existing collection belongs to the user, including unavailable entries.
      $existing=@([IO.Directory]::EnumerateDirectories($paths.Items)).Count -gt 0 -or [IO.File]::Exists((Join-Path $paths.Library 'order.json'))
      $state=[pscustomobject]@{schema=1;complete=$existing;pending=@()}
      if($existing){Write-DreamSkinUtf8FileAtomically -Path $marker -Content ($state|ConvertTo-Json);return}
    }
    Assert-DreamSkinNoReparseComponents -Path $manifest
    $catalog=[IO.File]::ReadAllText($manifest)|ConvertFrom-Json
    $entries=@($catalog.items)
    if($catalog.schema -ne 1 -or $entries.Count -ne 3){throw '默认壁纸清单无效。'}
    foreach($entry in $entries){
      if($entry.id -cnotmatch '^[0-9a-f]{32}$' -or $entry.sha256 -cnotmatch '^[0-9a-f]{64}$' -or $entry.thumbnailSha256 -cnotmatch '^[0-9a-f]{64}$') {throw '默认壁纸清单校验值无效。'}
      $null=Assert-DynamicWallpaperName $entry.name
      if([long]$entry.size -le 0 -or [long]$entry.size -gt 128MB){throw '默认视频大小无效。'}
    }
    if(@($entries.id|Select-Object -Unique).Count -ne 3){throw '默认壁纸 ID 重复。'}
    # Since 3.9.0 the package ships only thumbnails: the default videos appear
    # as cloud wallpapers and are downloaded when the user asks for them.
    $bundled=@($entries|Where-Object {[IO.File]::Exists((Join-Path (Join-Path $bundle $_.id) 'wallpaper.mp4'))}).Count -eq $entries.Count
    if(-not $bundled){
      # cloudDefaults marks a library that starts with the defaults as cloud
      # cards. Libraries set up by earlier versions keep the user's choices.
      $state.complete=$true;$state.pending=@()
      $state|Add-Member -NotePropertyName cloudDefaults -NotePropertyValue $true -Force
      Write-DreamSkinUtf8FileAtomically -Path $marker -Content ($state|ConvertTo-Json)
      return
    }
    if(-not [IO.File]::Exists($marker)){
      $state.pending=@($entries.id)
      Write-DreamSkinUtf8FileAtomically -Path $marker -Content ($state|ConvertTo-Json)
    }
    foreach($id in @($state.pending)){
      $entry=@($entries|Where-Object id -CEQ $id)
      if($entry.Count -ne 1){throw '默认壁纸待办记录无效。'}
      $entry=$entry[0]
      $destination=Get-DynamicWallpaperDirectory $StateRoot $id
      if(-not [IO.Directory]::Exists($destination)){
        $source=Join-Path $bundle $id
        # A folder of its own for every attempt. Remove-DynamicUnfinishedImports tidies up after one that was cut short.
        $stage=Join-Path $paths.Staging ([guid]::NewGuid().ToString('N'))
        Ensure-DreamSkinManagedDirectory -Path $stage -Root $paths.Root
        try{
          foreach($file in @('wallpaper.mp4','thumbnail.png')){
            $inputPath=Join-Path $source $file
            Assert-DreamSkinNoReparseComponents -Path $inputPath
            $expected=if($file -eq 'wallpaper.mp4'){$entry.sha256}else{$entry.thumbnailSha256}
            $outputPath=Join-Path $stage $file
            [IO.File]::Copy($inputPath,$outputPath,$false)
            if((Get-FileHash -LiteralPath $outputPath -Algorithm SHA256).Hash -ine $expected){throw '默认壁纸文件校验失败。'}
          }
          if(([IO.FileInfo]::new((Join-Path $stage 'wallpaper.mp4'))).Length -ne [long]$entry.size){throw '默认壁纸大小不符。'}
          $metadata=[ordered]@{schema='codex-dynamic-skin-wallpaper/1';id=$id;name=$entry.name;kind='Video';mediaFile='wallpaper.mp4';thumbnailFile='thumbnail.png';size=[long]$entry.size;sha256=$entry.sha256;importedAtUtc=$entry.importedAtUtc;sources=@('Local')}
          Write-DreamSkinUtf8FileAtomically -Path (Join-Path $stage 'item.json') -Content ($metadata|ConvertTo-Json)
          [IO.Directory]::Move($stage,$destination)
        }finally{
          if([IO.Directory]::Exists($stage)){Assert-DreamSkinNoReparseComponents -Path $stage;Remove-Item -LiteralPath $stage -Recurse -Force}
        }
      }
      # Persist after each commit so interrupted first runs can safely resume.
      $state.pending=@($state.pending|Where-Object {$_ -cne $id})
      Write-DreamSkinUtf8FileAtomically -Path $marker -Content ($state|ConvertTo-Json)
    }
    $state.complete=$true
    Write-DreamSkinUtf8FileAtomically -Path $marker -Content ($state|ConvertTo-Json)
  }
}

function Get-DynamicWallpaperPaths {
  param([string]$StateRoot)
  $root = [IO.Path]::GetFullPath($StateRoot).TrimEnd('\')
  $library = Join-Path $root 'wallpaper-library'
  foreach ($path in @($root,$library,(Join-Path $library 'items'),(Join-Path $library 'staging'))) {
    Ensure-DreamSkinManagedDirectory -Path $path -Root $root
  }
  [pscustomobject]@{ Root=$root; Library=$library; Items=(Join-Path $library 'items'); Staging=(Join-Path $library 'staging') }
}

function Remove-DynamicUnfinishedImports {
  # An import that was cut short, for example by a power failure, leaves its working folder
  # behind, up to 2 GB. It holds nothing but copies. A recent one may still be in use.
  param([string]$StateRoot)
  $limit=[datetime]::UtcNow.AddDays(-1)
  $recent={param($entry) $entry.LastWriteTimeUtc -gt $limit -or $entry.CreationTimeUtc -gt $limit}
  # The names that each kind of import writes in there. Any other file is not ours, so its folder stays.
  # Versions up to 4.2.0 named the folders of cloud and packaged wallpapers after the wallpaper.
  $entry='thumbnail\.png|item\.json|\.item\.json\.\d+\.[0-9a-f]{32}\.tmp'
  $picture='png|jpg|jpeg|webp'
  $names=@{
    ''="source\.($picture|avif|bmp|tif|tiff|mp4|mov|m4v|wmv|avi|mkv|webm|gif|apng|flv|mpg|mpeg|ts|m2ts|ogv)|converted\.png|background\.mp4|wallpaper\.($picture|mp4)|$entry"
    'cloud-'="wallpaper\.($picture|mp4)|$entry"
    'default-'="wallpaper\.mp4|$entry"
  }
  # Not being able to tidy up must not keep the library closed.
  try{$directories=[IO.DirectoryInfo]::new((Get-DynamicWallpaperPaths $StateRoot).Staging).GetDirectories()}catch{return}
  foreach($directory in $directories){
    if($directory.Name -cnotmatch '^(cloud-|default-|)[0-9a-f]{32}$'){continue}
    $known='^('+$names[$Matches[1]]+')$'
    if($directory.Attributes -band [IO.FileAttributes]::ReparsePoint -or (& $recent $directory)){continue}
    try{
      $entries=$directory.GetFileSystemInfos()
      if(@($entries|Where-Object {$_ -isnot [IO.FileInfo] -or $_.Name -cnotmatch $known -or $_.Attributes -band [IO.FileAttributes]::ReparsePoint -or (& $recent $_)}).Count){continue}
      foreach($file in $entries){$file.Delete()}
      $directory.Delete()
    }catch{}
  }
}

function Invoke-DynamicWallpaperLock {
  param([string]$StateRoot,[scriptblock]$Action,[ValidateRange(0,60000)][int]$TimeoutMilliseconds=10000,
        [switch]$WaitForRelease,[hashtable]$Cancellation)
  $canonical = [IO.Path]::GetFullPath($StateRoot).TrimEnd('\').ToLowerInvariant()
  $hasher = [Security.Cryptography.SHA256]::Create()
  try { $digest = ([BitConverter]::ToString($hasher.ComputeHash([Text.Encoding]::UTF8.GetBytes($canonical)))).Replace('-','') } finally { $hasher.Dispose() }
  $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $mutex = [Threading.Mutex]::new($false,"Local\CodexDynamicSkin.$sid.Wallpapers.$digest")
  $held=$false
  try {
    # Only a verified background download can opt into a cancellable wait.
    # Keep the original timeouts (including zero for UI writes) for every other caller.
    $interval=if($WaitForRelease){200}else{$TimeoutMilliseconds}
    do{
      if($Cancellation -and $Cancellation.Cancel){throw [OperationCanceledException]::new()}
      try { $held=$mutex.WaitOne($interval) } catch [Threading.AbandonedMutexException] { $held=$true }
    }while(!$held -and $WaitForRelease)
    if($Cancellation -and $Cancellation.Cancel){throw [OperationCanceledException]::new()}
    if(-not $held){ throw [TimeoutException]::new('另一个壁纸管理操作正在进行，请稍后重试。') }
    & $Action
  } finally { if($held){$mutex.ReleaseMutex()}; $mutex.Dispose() }
}

function Assert-DynamicWallpaperName {
  param([string]$Name)
  $value=$Name.Trim()
  $count=0
  for($i=0;$i -lt $value.Length;$i++) {
    if([char]::IsControl($value[$i])){throw '壁纸名称不能含控制字符。'}
    if([char]::IsHighSurrogate($value[$i])) {
      if($i+1 -ge $value.Length -or -not [char]::IsLowSurrogate($value[$i+1])){throw '壁纸名称含无效字符。'}
      $i++
    } elseif([char]::IsLowSurrogate($value[$i])) { throw '壁纸名称含无效字符。' }
    $count++
  }
  if($count -lt 1 -or $count -gt 120){throw '壁纸名称长度须为 1 至 120 个字符。'}
  return $value
}

function Get-DynamicWallpaperDirectory {
  param([string]$StateRoot,[string]$Id)
  if($Id -cnotmatch '^[0-9a-f]{32}$'){throw '壁纸 ID 无效。'}
  $paths=Get-DynamicWallpaperPaths $StateRoot
  $directory=Join-Path $paths.Items $Id
  Assert-DreamSkinNoReparseComponents -Path $directory
  return $directory
}

function Read-DynamicWallpaperItem {
  param([string]$Directory,[string]$Id)
  $item=[pscustomobject]@{Id=$Id;Name='不可用壁纸';Kind='Unknown';MediaPath=$null;ThumbnailPath=$null;Size=0L;Sha256=$null;ImportedAtUtc=[datetime]::MinValue;IsAvailable=$false;Error=$null;DiskSize=0L;Sources=@('Local');Transparency=0;PreviewLevel=50;External=$false;SourceBound=$false;SourceDependencies=@();ConversionMode=$null}
  try {
    Assert-DreamSkinNoReparseComponents -Path $Directory
    $json=Join-Path $Directory 'item.json'
    Assert-DreamSkinNoReparseComponents -Path $json
    # Find-DynamicWallpaperByHash leaves out larger ones as well.
    if([IO.FileInfo]::new($json).Length -gt 1MB){throw '壁纸元数据格式无效。'}
    $entry=[IO.File]::ReadAllText($json) | ConvertFrom-Json -ErrorAction Stop
    if($entry.schema -cne 'codex-dynamic-skin-wallpaper/1' -or $entry.id -cne $Id -or $entry.kind -cnotin @('Image','Video')){throw '壁纸元数据格式无效。'}
    $item.Name=Assert-DynamicWallpaperName ([string]$entry.name)
    $item.Kind=$entry.kind
    if($entry.PSObject.Properties['transparency']){
      $value=[double]$entry.transparency
      if([double]::IsNaN($value) -or $value -lt 0 -or $value -gt 100){throw '壁纸透明度无效。'}
      $item.Transparency=[int][Math]::Round($value)
    }
    $item.PreviewLevel=50+[int][Math]::Round($item.Transparency/2.0)
    if($entry.PSObject.Properties['previewLevel']){
      $level=[double]$entry.previewLevel
      if([double]::IsNaN($level) -or $level -lt 0 -or $level -gt 100){throw '背景强度无效。'}
      $item.PreviewLevel=[int][Math]::Round($level)
    }
    if($entry.sources){$item.Sources=@($entry.sources|Where-Object {$_ -in @('Local','WallpaperEngine')}|Select-Object -Unique)}
    $pattern='^wallpaper\.(png|jpg|jpeg|webp)$'; if($entry.kind -eq 'Video'){$pattern='^wallpaper\.mp4$'}
    if([string]$entry.mediaFile -cnotmatch $pattern -or $entry.thumbnailFile -cne 'thumbnail.png'){throw '壁纸文件路径无效。'}
    if([string]$entry.sha256 -cnotmatch '^[0-9a-f]{64}$'){throw '壁纸校验值无效。'}
    $item.Size=[long]$entry.size
    $limit=10MB; if($entry.kind -eq 'Video'){$limit=128MB}
    if($item.Size -le 0 -or $item.Size -gt $limit){throw '壁纸大小无效。'}
    $item.ImportedAtUtc=[datetime]::Parse([string]$entry.importedAtUtc,[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::RoundtripKind).ToUniversalTime()
    $item.MediaPath=Join-Path $Directory $entry.mediaFile
    if($entry.storage -eq 'SteamReference'){
      $item.External=$true
      if(-not [IO.Path]::IsPathRooted([string]$entry.sourcePath) -or $item.Sources -notcontains 'WallpaperEngine'){throw 'Steam 壁纸引用无效。'}
      $item.MediaPath=[IO.Path]::GetFullPath([string]$entry.sourcePath)
    }
    if($entry.storage -eq 'SteamCache'){
      $item.SourceBound=$true;$item.SourceDependencies=@($entry.sourceDependencies);$item.ConversionMode=$entry.conversionMode
      if($item.Sources -notcontains 'WallpaperEngine' -or (Test-DreamSkinSourceDependenciesMissing $item.SourceDependencies)){throw 'Steam 源文件已改变或丢失，请刷新壁纸库。'}
    }
    $item.ThumbnailPath=Join-Path $Directory $entry.thumbnailFile
    foreach($file in @($item.MediaPath,$item.ThumbnailPath)){Assert-DreamSkinNoReparseComponents -Path $file}
    # Fresh FileInfo instances avoid repeated provider lookups without caching
    # availability across refreshes. Path guards above still run on every read.
    $mediaFile=[IO.FileInfo]::new($item.MediaPath)
    if(-not $mediaFile.Exists -or $mediaFile.Length -ne $item.Size){throw '壁纸文件丢失或大小已改变。'}
    $item.Sha256=$entry.sha256
    if(-not [IO.File]::Exists($item.ThumbnailPath)){$item.ThumbnailPath=$null}
    $item.IsAvailable=$true
  } catch { $item.Error=$_.Exception.Message }
  # Only count immediate, non-reparse files. Never follow untrusted subdirectories.
  # Disk accounting is optional: a denied/deleted directory must not abort the gallery.
  try{
    Assert-DreamSkinNoReparseComponents -Path $Directory
    foreach($file in ([IO.DirectoryInfo]::new($Directory)).EnumerateFiles()){
      if(($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0){$item.DiskSize += $file.Length}
    }
  }catch{$item.DiskSize=0L}
  return $item
}

function Get-DynamicWallpaperItem {
  param([string]$StateRoot,[string]$Id)
  $directory=Get-DynamicWallpaperDirectory $StateRoot $Id
  Read-DynamicWallpaperItem $directory $Id
}

function Get-DynamicWallpaperItems {
  param([string]$StateRoot)
  $paths=Get-DynamicWallpaperPaths $StateRoot
  $items=@(foreach($directory in Get-ChildItem -LiteralPath $paths.Items -Directory -Force){
    if($directory.Name -cmatch '^[0-9a-f]{32}$'){
      if(($directory.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){
        [pscustomobject]@{Id=$directory.Name;Name='不可用壁纸';Kind='Unknown';MediaPath=$null;ThumbnailPath=$null;Size=0;Sha256=$null;ImportedAtUtc=[datetime]::MinValue;IsAvailable=$false;Error='壁纸目录不能是重解析点。';DiskSize=0}
      } else {
        $entry=Read-DynamicWallpaperItem $directory.FullName $directory.Name
        # External files can disappear after an unsubscribe or library unmount.
        # Hide stale references; never delete anything in the Steam library.
        if((-not $entry.External -and -not $entry.SourceBound) -or $entry.IsAvailable){$entry}
      }
    }
  }) | Sort-Object ImportedAtUtc -Descending
  $orderFile=Join-Path $paths.Library 'order.json'
  $ranks=@{}
  if(Test-Path -LiteralPath $orderFile){
    Assert-DreamSkinNoReparseComponents -Path $orderFile
    try{
      if((Get-Item -LiteralPath $orderFile).Length -le 1MB){
        $saved=[IO.File]::ReadAllText($orderFile)|ConvertFrom-Json
        foreach($id in @($saved.ids)){if($id -cmatch '^[0-9a-f]{32}$' -and -not $ranks.ContainsKey($id)){$ranks[$id]=$ranks.Count}}
      }
    }catch{}
  }
  @($items|Sort-Object @{Expression={if($ranks.ContainsKey($_.Id)){$ranks[$_.Id]}else{-1}}},@{Expression='ImportedAtUtc';Descending=$true})
}

function Find-DynamicWallpaperByHash {
  # Importing asks this twice per file. Reading every entry in full takes seconds in a
  # library of several hundred, so only entries that name the hash are read and verified.
  param([string]$StateRoot,[string]$Kind,[string]$Sha256,[switch]$IncludeSource)
  foreach($directory in [IO.DirectoryInfo]::new((Get-DynamicWallpaperPaths $StateRoot).Items).EnumerateDirectories()){
    if($directory.Name -cnotmatch '^[0-9a-f]{32}$' -or $directory.Attributes -band [IO.FileAttributes]::ReparsePoint){continue}
    # A linked or oversized record may lie outside the library or take minutes to read, so leave it
    # out unread. Get-DynamicWallpaperPaths has already checked the folders above this one.
    $record=[IO.FileInfo]::new((Join-Path $directory.FullName 'item.json'))
    if(!$record.Exists -or $record.Attributes -band [IO.FileAttributes]::ReparsePoint -or $record.Length -gt 1MB){continue}
    try{$text=[IO.File]::ReadAllText($record.FullName)}catch{continue}
    if(!$text.Contains($Sha256)){continue}
    $item=Read-DynamicWallpaperItem $directory.FullName $directory.Name
    if(!$item.IsAvailable -or $item.External -or $item.SourceBound -or $item.Kind -ne $Kind){continue}
    if($item.Sha256 -ne $Sha256 -and !($IncludeSource -and ($text|ConvertFrom-Json).sourceSha256 -eq $Sha256)){continue}
    if((Get-FileHash -LiteralPath $item.MediaPath -Algorithm SHA256).Hash.ToLowerInvariant() -eq $item.Sha256){return $item}
  }
}

function Switch-DynamicWallpaperOrder {
  param([string]$StateRoot,[string]$FirstId,[string]$SecondId)
  Invoke-DynamicWallpaperLock $StateRoot {
    $items=@(Get-DynamicWallpaperItems $StateRoot)
    $ids=@($items|ForEach-Object {$_.Id})
    $first=[array]::IndexOf($ids,$FirstId);$second=[array]::IndexOf($ids,$SecondId)
    if($first -lt 0 -or $second -lt 0){throw '壁纸已被移除，请按 F5 刷新后重试。'}
    if($first -eq $second){return}
    $ids[$first]=$SecondId;$ids[$second]=$FirstId
    $path=Join-Path (Get-DynamicWallpaperPaths $StateRoot).Library 'order.json'
    Assert-DreamSkinNoReparseComponents -Path $path
    Write-DreamSkinUtf8FileAtomically -Path $path -Content (@{schema=1;ids=$ids}|ConvertTo-Json)
  }
}

function Set-DynamicWallpaperTransparency {
  param([string]$StateRoot,[string]$Id,[ValidateRange(0,100)][int]$Transparency)
  Invoke-DynamicWallpaperLock $StateRoot {
    $item=Get-DynamicWallpaperItem $StateRoot $Id
    if(-not $item.IsAvailable -or $item.Kind -ne 'Image'){throw '仅可调整可用的图片壁纸。'}
    $path=Join-Path (Get-DynamicWallpaperDirectory $StateRoot $Id) 'item.json'
    $entry=[IO.File]::ReadAllText($path)|ConvertFrom-Json
    $entry|Add-Member -NotePropertyName transparency -NotePropertyValue $Transparency -Force
    Write-DreamSkinUtf8FileAtomically -Path $path -Content ($entry|ConvertTo-Json)
    Get-DynamicWallpaperItem $StateRoot $Id
  }
}

function Set-DynamicWallpaperPreviewLevel {
  param([string]$StateRoot,[string]$Id,[ValidateRange(0,100)][int]$Level,[int]$LockTimeoutMilliseconds=10000)
  Invoke-DynamicWallpaperLock $StateRoot -TimeoutMilliseconds $LockTimeoutMilliseconds -Action {
    $item=Get-DynamicWallpaperItem $StateRoot $Id
    if(-not $item.IsAvailable -or $item.Kind -ne 'Image'){throw '仅可调整可用的图片壁纸。'}
    $path=Join-Path (Get-DynamicWallpaperDirectory $StateRoot $Id) 'item.json'
    $entry=[IO.File]::ReadAllText($path)|ConvertFrom-Json
    $entry|Add-Member -NotePropertyName previewLevel -NotePropertyValue $Level -Force
    Write-DreamSkinUtf8FileAtomically -Path $path -Content ($entry|ConvertTo-Json)
    Get-DynamicWallpaperItem $StateRoot $Id
  }
}

function Rename-DynamicWallpaper {
  param([string]$StateRoot,[string]$Id,[string]$Name)
  $newName=Assert-DynamicWallpaperName $Name
  Invoke-DynamicWallpaperLock $StateRoot {
    $item=Get-DynamicWallpaperItem $StateRoot $Id
    if(-not $item.IsAvailable){throw $item.Error}
    $directory=Get-DynamicWallpaperDirectory $StateRoot $Id
    $json=Join-Path $directory 'item.json'
    $entry=[IO.File]::ReadAllText($json) | ConvertFrom-Json
    $entry.name=$newName
    Write-DreamSkinUtf8FileAtomically -Path $json -Content ($entry | ConvertTo-Json)
    Get-DynamicWallpaperItem $StateRoot $Id
  }
}

function Complete-DynamicWallpaperImport {
  param([string]$StateRoot,$Prepared,[string]$Name,[scriptblock]$Report)
  $paths=Get-DynamicWallpaperPaths $StateRoot
  $directory=[IO.Path]::GetFullPath((Split-Path $Prepared.Path -Parent))
  if(-not $directory.StartsWith($paths.Staging+'\',[StringComparison]::OrdinalIgnoreCase)){throw '导入暂存位置无效。'}
  $displayName=Assert-DynamicWallpaperName $Name
  Invoke-DynamicWallpaperLock $StateRoot {
    $existing=if(-not $Prepared.SourceDependencies){Find-DynamicWallpaperByHash $StateRoot $Prepared.Kind $Prepared.Sha256}
    if($existing){
      $source='Local';if($Prepared.ImportSource){$source=$Prepared.ImportSource}
      return [pscustomobject]@{Item=(Add-DynamicWallpaperSource $StateRoot $existing.Id $source);AlreadyExists=$true}
    }
    $id=[guid]::NewGuid().ToString('N')
    $extension=[IO.Path]::GetExtension($Prepared.Path).ToLowerInvariant()
    $mediaName='wallpaper'+$extension
    $destination=Join-Path $directory $mediaName
    try { Move-Item -LiteralPath $Prepared.Path -Destination $destination }
    catch { Write-DynamicImportFailure $StateRoot 'media-rename' $_;throw }
    # A prepared image is the media itself; no second full-size copy is retained.
    $entry=[ordered]@{schema='codex-dynamic-skin-wallpaper/1';id=$id;name=$displayName;kind=$Prepared.Kind;mediaFile=$mediaName;thumbnailFile='thumbnail.png';size=$Prepared.Size;sha256=$Prepared.Sha256;importedAtUtc=[datetime]::UtcNow.ToString('o')}
    if($Prepared.SourceSha256){$entry.sourceSha256=$Prepared.SourceSha256}
    $entry.sources=@('Local');if($Prepared.ImportSource){$entry.sources=@($Prepared.ImportSource)}
    if($Prepared.SourceDependencies){
      $entry.storage='SteamCache';$entry.sourceDependencies=@($Prepared.SourceDependencies);$entry.conversionMode=$Prepared.ConversionMode
    }
    if(Get-Command New-DynamicWallpaperThumbnail -ErrorAction SilentlyContinue){
      if(-not (New-DynamicWallpaperThumbnail $destination $Prepared.Kind (Join-Path $directory 'thumbnail.png')) -and $Report){& $Report '媒体已保存，缩略图暂不可用。'}
    }
    Write-DreamSkinUtf8FileAtomically -Path (Join-Path $directory 'item.json') -Content ($entry|ConvertTo-Json)
    Assert-DreamSkinNoReparseComponents -Path $directory
    $target=Join-Path $paths.Items $id
    try { Move-Item -LiteralPath $directory -Destination $target }
    catch { Write-DynamicImportFailure $StateRoot 'entry-commit' $_;throw }
    [pscustomobject]@{Item=(Get-DynamicWallpaperItem $StateRoot $id);AlreadyExists=$false}
  }
}

function Add-DynamicWallpaperSource {
  param([string]$StateRoot,[string]$Id,[ValidateSet('Local','WallpaperEngine')][string]$Source)
  Invoke-DynamicWallpaperLock $StateRoot {
    $item=Get-DynamicWallpaperItem $StateRoot $Id
    if(-not $item.IsAvailable){throw $item.Error}
    if($item.Sources -notcontains $Source){
      $path=Join-Path (Get-DynamicWallpaperDirectory $StateRoot $Id) 'item.json'
      $entry=[IO.File]::ReadAllText($path)|ConvertFrom-Json
      $entry|Add-Member -NotePropertyName sources -NotePropertyValue @(@($item.Sources)+$Source|Select-Object -Unique) -Force
      Write-DreamSkinUtf8FileAtomically -Path $path -Content ($entry|ConvertTo-Json)
    }
    Get-DynamicWallpaperItem $StateRoot $Id
  }
}

function Import-DynamicWallpaper {
  param([string]$SourcePath,[ValidateSet('Image','Video')][string]$Kind,[string]$StateRoot,[scriptblock]$Report,[ValidateSet('Local','WallpaperEngine')][string]$Source='Local')
  if([IO.Path]::GetExtension($SourcePath) -in @('.gif','.apng')){$Kind='Video'}
  $paths=Get-DynamicWallpaperPaths $StateRoot
  $sourceInfo=Get-Item -LiteralPath $SourcePath -ErrorAction Stop
  $sourceLimit=10MB;if($Kind -eq 'Video'){$sourceLimit=2GB}
  Assert-DynamicImportFileSize $sourceInfo $sourceLimit
  $prepared=$null
  try {
    # Reading alone can take minutes: up to 2 GB from a slow disk or from OneDrive. Everything
    # until Complete-DynamicMediaConversion can be cancelled, because the library stays as it is.
    if($script:DynamicMediaDownload){$script:DynamicMediaDownload.Converting=[Diagnostics.Stopwatch]::StartNew()}
    $sourceHash=Get-DynamicImportHash $sourceInfo.FullName
    $existing=Find-DynamicWallpaperByHash $StateRoot $Kind $sourceHash -IncludeSource
    if($existing){
      Complete-DynamicMediaConversion
      return [pscustomobject]@{Item=(Add-DynamicWallpaperSource $StateRoot $existing.Id $Source);AlreadyExists=$true}
    }
    $prepared=New-DynamicPreparedMedia -SourcePath $SourcePath -Kind $Kind -StateRoot $StateRoot -PreparationRoot $paths.Staging -Report $Report
    $prepared|Add-Member -NotePropertyName ImportSource -NotePropertyValue $Source
    $name=[IO.Path]::GetFileNameWithoutExtension($SourcePath)
    # Long source filenames still produce a usable editable display name.
    if($name.Length -gt 120){$name=$name.Substring(0,120);if([char]::IsHighSurrogate($name[$name.Length-1])){$name=$name.Substring(0,$name.Length-1)}}
    Complete-DynamicMediaConversion
    Complete-DynamicWallpaperImport $StateRoot $prepared $name $Report
  } finally {
    if($script:DynamicMediaDownload){$script:DynamicMediaDownload.Converting=$null}
    if($prepared){
      $directory=[IO.Path]::GetFullPath((Split-Path $prepared.Path -Parent))
      if($directory.StartsWith($paths.Staging+'\',[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $directory)){
        Assert-DreamSkinNoReparseComponents -Path $directory
        Remove-Item -LiteralPath $directory -Recurse -Force
      }
    }
  }
}

function Import-DynamicWallpaperBatch {
  # Import files one after another. A file that cannot be used must not cost the
  # others, so its reason is collected instead of ending the batch.
  param([string[]]$Paths,[string]$StateRoot,[scriptblock]$Report,[hashtable]$Cancellation)
  $total=$Paths.Count
  $outcome=[pscustomobject]@{Total=$total;FirstId=$null;Added=0;Known=0;Failed=@();Skipped=0;Cancelled=$false}
  # Files that need no conversion still import after the converter could not be prepared.
  $script:DynamicMediaBatch=@{ToolFailure=$null}
  try{
  for($index=0;$index -lt $total;$index++){
    if($Cancellation -and $Cancellation.Stop){$outcome.Skipped=$total-$index;break}
    $path=$Paths[$index]
    $step=$Report
    if($Report -and $total -gt 1){
      $place='（{0}/{1}）' -f ($index+1),$total
      & $Report ('@stage:'+(20+[int][Math]::Floor(70*$index/$total)))
      & $Report ($place+'正在导入…')
      # Transfer progress of the converter keeps its own format.
      $step={param($message) if([string]$message -like '@*'){& $Report $message}else{& $Report ($place+$message)}}.GetNewClosure()
    }
    try{
      $result=Import-DynamicWallpaper $path (Get-DynamicImportKind $path) $StateRoot $step
      if(!$outcome.FirstId){$outcome.FirstId=$result.Item.Id}
      if($result.AlreadyExists){$outcome.Known++}else{$outcome.Added++}
    }catch{
      # A single file explains its own failure, unless others were skipped with it.
      if($total -eq 1 -and !($Cancellation -and $Cancellation.Ignored)){throw}
      if(Test-DynamicOperationCancelled $_.Exception){
        # Stopping during a conversion ends the batch like stopping between two files.
        $outcome.Cancelled=!$Cancellation.Stop;$outcome.Skipped=$total-$index
        break
      }
      $failure=Get-DynamicUserFailure $_.Exception Import
      $null=Write-DynamicMessageDiagnostic $StateRoot $failure
      $outcome.Failed+=[pscustomobject]@{Name=[IO.Path]::GetFileName($path);Message=$failure.Message}
      # The remaining files would fail for the same reason.
      if($failure.Code -eq 'disk-full'){$outcome.Skipped=$total-$index-1;break}
    }
  }
  }finally{$script:DynamicMediaBatch=$null}
  return $outcome
}

function Read-DynamicCurrentVideo {
  param([string]$StateRoot)
  $path=Join-Path $StateRoot 'video-theme.json'
  Assert-DreamSkinNoReparseComponents -Path $path
  if(-not (Test-Path -LiteralPath $path -PathType Leaf)){return $null}
  $video=[IO.File]::ReadAllText($path)|ConvertFrom-Json -ErrorAction Stop
  if($video.schema -cne 'codex-dream-skin-video/1' -or -not [IO.Path]::IsPathRooted([string]$video.filePath) -or [long]$video.expectedSize -le 0 -or [long]$video.expectedSize -gt 128MB -or [string]$video.expectedSha256 -cnotmatch '^[0-9a-f]{64}$'){throw '当前视频背景配置无效。'}
  Assert-DreamSkinNoReparseComponents -Path $video.filePath
  return $video
}

function Get-DynamicWallpaperStatus {
  param([string]$StateRoot,[object[]]$Items)
  $status=[pscustomobject]@{Paused=$false;CurrentId=$null;HasExternalCurrent=$false;Error=$null}
  try {
    if(Test-DreamSkinExternalSourceMissing -StateRoot $StateRoot){$status.Paused=$true;return $status}
    $status.Paused=Test-DreamSkinPaused -StateRoot $StateRoot
    $video=Read-DynamicCurrentVideo $StateRoot
    if($status.Paused){return $status}
    if(-not $PSBoundParameters.ContainsKey('Items')){$Items=@(Get-DynamicWallpaperItems $StateRoot)}
    $items=@($Items|Where-Object IsAvailable)
    if($video){
      $matches=@($items|Where-Object { $_.Kind -eq 'Video' -and $_.MediaPath -ieq [IO.Path]::GetFullPath($video.filePath) -and $_.Sha256 -eq $video.expectedSha256 })
    } else {
      $active=Join-Path $StateRoot 'active-theme'
      if(-not (Test-Path -LiteralPath $active -PathType Container)){return $status}
      $theme=Read-DreamSkinTheme -ThemeDirectory $active -SkipImageMetadata
      $hash=(Get-FileHash -LiteralPath $theme.ImagePath -Algorithm SHA256).Hash.ToLowerInvariant()
      $matches=@($items|Where-Object { $_.Kind -eq 'Image' -and $_.Sha256 -eq $hash -and $(if($theme.Theme.externalSource){$_.External -and $_.MediaPath -ieq $theme.ImagePath}elseif($theme.Theme.steamCacheId){$_.SourceBound -and $_.Id -eq $theme.Theme.steamCacheId}else{-not $_.External -and -not $_.SourceBound}) })
    }
    if($matches.Count){$status.CurrentId=$matches[0].Id}else{$status.HasExternalCurrent=$true}
  }catch{$status.Error=$_.Exception.Message}
  return $status
}

function Use-DynamicWallpaper {
  param([string]$StateRoot,[string]$Id,[scriptblock]$Apply,[scriptblock]$Report)
  Invoke-DynamicWallpaperLock $StateRoot {
    $item=Get-DynamicWallpaperItem $StateRoot $Id
    if(-not $item.IsAvailable){throw $item.Error}
    Assert-DreamSkinNoReparseComponents -Path $item.MediaPath
    if((Get-FileHash -LiteralPath $item.MediaPath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $item.Sha256){throw '壁纸文件内容已改变，请重新导入。'}
    if($Report){& $Report '@stage:42'; & $Report '正在检查壁纸预览…'}
    $preview=$item.MediaPath
    if($item.Kind -eq 'Image'){Assert-DreamSkinImageFile -Path $item.MediaPath}
    else {
      $preview=Join-Path $script:DynamicInstallRoot 'engine/assets/demo-background.png'
      if($item.ThumbnailPath){
        try {Assert-DreamSkinImageFile -Path $item.ThumbnailPath; $preview=$item.ThumbnailPath} catch { }
      }
    }
    foreach($source in @($item.SourceDependencies)){
      if((Get-FileHash -LiteralPath $source.path -Algorithm SHA256).Hash.ToLowerInvariant() -ne $source.sha256){throw 'Steam 源文件内容已改变，请刷新壁纸库。'}
    }
    $prepared=[pscustomobject]@{Kind=$item.Kind;Path=$item.MediaPath;Preview=$preview;Size=$item.Size;Sha256=$item.Sha256;External=$item.External;SourceDependencies=$item.SourceDependencies;SteamCacheId=$item.Id;ImageOpacity=(1-[Math]::Max(0.0,($item.PreviewLevel-50)/50.0));ImageShade=([Math]::Min(1.0,$item.PreviewLevel/50.0))}
    if($Report){& $Report '@stage:45'; & $Report '正在准备壁纸配置…'}
    Set-DynamicBackground -Prepared $prepared -StateRoot $StateRoot -Apply $Apply
    return $item
  }
}

function Get-DynamicWallpaperDeleteSnapshot {
  param([string]$Directory)
  Assert-DreamSkinNoReparseComponents -Path $Directory
  $order={switch($_.Name){'item.json'{2}'thumbnail.png'{1}default{0}}}
  $files=@(Get-ChildItem -LiteralPath $Directory -Force -ErrorAction Stop|Sort-Object $order,Name)
  $mediaCount=0
  $stamp=foreach($file in $files){
    if($file.PSIsContainer){throw '壁纸目录含未知子目录，不能自动删除。'}
    Assert-DreamSkinNoReparseComponents -Path $file.FullName
    if($file.Name -notin 'item.json','thumbnail.png'){
      if($file.Name -notmatch '^wallpaper\.(png|jpg|jpeg|webp|mp4)$' -or $mediaCount){throw '壁纸目录含未知文件，不能自动删除。'}
      $mediaCount++
    }
    '{0}:{1}:{2}' -f $file.Name,$file.Length,$file.LastWriteTimeUtc.Ticks
  }
  [pscustomobject]@{Files=$files;Stamp=($stamp -join '|')}
}

function Remove-DynamicWallpaperDirectory {
  param([string]$Directory)
  # A player, thumbnail reader or metadata writer can keep any file busy.
  # Reserve every file before removing the first one. FileShare.Delete allows
  # our deletes while keeping new readers and writers out until we finish.
  $clock=[Diagnostics.Stopwatch]::StartNew()
  $expected=$null
  while([IO.Directory]::Exists($Directory)){
    try{
      $snapshot=Get-DynamicWallpaperDeleteSnapshot $Directory
      if($null -eq $expected){$expected=$snapshot.Stamp}
      if($snapshot.Stamp -cne $expected){throw '壁纸目录内容发生变化，不能自动删除。'}
      $held=@()
      try{
        foreach($file in $snapshot.Files){
          $held+=[IO.File]::Open($file.FullName,'Open','Read','Delete')
        }
        # A retry may wait several seconds. Never expand it to a different set of files.
        if((Get-DynamicWallpaperDeleteSnapshot $Directory).Stamp -cne $expected){throw '壁纸目录内容发生变化，不能自动删除。'}
        foreach($file in $snapshot.Files){Remove-Item -LiteralPath $file.FullName -Force -ErrorAction Stop}
        $expected=''
      }finally{foreach($stream in $held){$stream.Dispose()}}
      # A newly created file or folder is outside the checked inventory.
      [IO.Directory]::Delete($Directory,$false)
    }catch{
      # 145: a file that another program is still closing keeps the folder in use.
      $code=$_.Exception.GetBaseException().HResult -band 0xffff
      if($code -notin 5,32,33,145 -or $clock.Elapsed.TotalSeconds -ge 15){throw}
      Start-Sleep -Milliseconds 200
    }
  }
}

function Remove-DynamicWallpaper {
  param([string]$StateRoot,[string]$Id)
  Invoke-DynamicWallpaperLock $StateRoot {
    $directory=Get-DynamicWallpaperDirectory $StateRoot $Id
    # Only this entry matters here. Reading the whole library would take seconds.
    $status=Get-DynamicWallpaperStatus $StateRoot -Items @(Get-DynamicWallpaperItem $StateRoot $Id)
    if($status.Error){throw ('无法确认当前背景，暂不能删除：'+$status.Error)}
    if($status.CurrentId -eq $Id){throw '请先应用其他壁纸或恢复原始外观，再删除当前壁纸。'}
    $video=Read-DynamicCurrentVideo $StateRoot
    if($video -and [IO.Path]::GetFullPath($video.filePath).StartsWith($directory+'\',[StringComparison]::OrdinalIgnoreCase)){throw '视频背景仍引用此壁纸，请先切换或在 CodexPage 恢复原始外观。'}
    if(Test-Path -LiteralPath $directory){
      Remove-DynamicWallpaperDirectory $directory
    }
  }
}

function Restore-DynamicWallpaperAppearance {
  param([string]$StateRoot,[scriptblock]$Restore)
  Invoke-DynamicWallpaperLock $StateRoot {
    $hasSession=(Test-Path -LiteralPath (Join-Path $StateRoot 'state.json')) -or (Test-Path -LiteralPath (Join-Path $StateRoot 'recovery-intent.json'))
    $hasTheme=(Test-Path -LiteralPath (Join-Path $StateRoot 'active-theme')) -or (Test-Path -LiteralPath (Join-Path $StateRoot 'video-theme.json'))
    # Without a record there is nothing to do, unless that Codex is still open.
    if(-not $hasSession -and -not (Test-DreamSkinWallpaperCodexOpen -StateRoot $StateRoot)){
      if(Test-DreamSkinPaused -StateRoot $StateRoot){return $true}
      if(-not $hasTheme){
        # The user explicitly chose the original appearance even on an empty
        # installation. Remember it for the next shortcut and library open.
        Set-DreamSkinPaused -Paused $true -StateRoot $StateRoot | Out-Null
        return $true
      }
    }
    $restored = & $Restore
    if ($restored -eq $false) { return $false }
    # Older engines and alternate restore callbacks may leave this to the manager.
    if(-not (Test-DreamSkinPaused -StateRoot $StateRoot)){
      Set-DreamSkinPaused -Paused $true -StateRoot $StateRoot|Out-Null
    }
    $video=Read-DynamicCurrentVideo $StateRoot
    if($video){
      $paths=Get-DynamicWallpaperPaths $StateRoot
      if([IO.Path]::GetFullPath($video.filePath).StartsWith($paths.Items+'\',[StringComparison]::OrdinalIgnoreCase)){
        Remove-Item -LiteralPath (Join-Path $StateRoot 'video-theme.json') -Force
      }
    }
    return $true
  }
}

function Save-DynamicCurrentWallpaper {
  param([string]$StateRoot,[scriptblock]$Report)
  Invoke-DynamicWallpaperLock $StateRoot {
    $video=Read-DynamicCurrentVideo $StateRoot
    if(-not $video){
      $theme=Read-DreamSkinTheme -ThemeDirectory (Join-Path $StateRoot 'active-theme')
      $result=Import-DynamicWallpaper $theme.ImagePath Image $StateRoot $Report
      if(-not $result.AlreadyExists){$result.Item=Rename-DynamicWallpaper $StateRoot $result.Item.Id '当前图片背景'}
      return $result
    }
    if(-not (Test-Path -LiteralPath $video.filePath -PathType Leaf) -or (Get-Item -LiteralPath $video.filePath).Length -ne $video.expectedSize -or (Get-FileHash -LiteralPath $video.filePath -Algorithm SHA256).Hash.ToLowerInvariant() -ne $video.expectedSha256){throw '当前视频丢失或内容已改变，无法保存。'}
    $paths=Get-DynamicWallpaperPaths $StateRoot
    $directory=Join-Path $paths.Staging ([guid]::NewGuid().ToString('N'))
    Ensure-DreamSkinManagedDirectory -Path $directory -Root $StateRoot
    try {
      $copy=Join-Path $directory 'background.mp4'
      Copy-Item -LiteralPath $video.filePath -Destination $copy
      $hash=(Get-FileHash -LiteralPath $copy -Algorithm SHA256).Hash.ToLowerInvariant()
      if($hash -ne $video.expectedSha256 -or (Get-Item -LiteralPath $copy).Length -ne $video.expectedSize){throw '当前视频在保存时发生变化。'}
      $prepared=[pscustomobject]@{Kind='Video';Path=$copy;Size=[long]$video.expectedSize;Sha256=$hash}
      Complete-DynamicWallpaperImport $StateRoot $prepared '当前视频背景' $Report
    }finally{
      if(Test-Path -LiteralPath $directory){Assert-DreamSkinNoReparseComponents -Path $directory;Remove-Item -LiteralPath $directory -Recurse -Force}
    }
  }
}

function Test-DynamicCurrentImportPromptDismissed {
  param([string]$StateRoot)
  $paths=Get-DynamicWallpaperPaths $StateRoot
  $path=Join-Path $paths.Library 'preferences.json'
  Assert-DreamSkinNoReparseComponents -Path $path
  if(-not (Test-Path -LiteralPath $path)){return $false}
  try {return (([IO.File]::ReadAllText($path)|ConvertFrom-Json).currentImportPromptDismissed -eq $true)}catch{return $false}
}

function Set-DynamicCurrentImportPromptDismissed {
  param([string]$StateRoot)
  Invoke-DynamicWallpaperLock $StateRoot {
    $paths=Get-DynamicWallpaperPaths $StateRoot
    $path=Join-Path $paths.Library 'preferences.json'
    Assert-DreamSkinNoReparseComponents -Path $path
    Write-DreamSkinUtf8FileAtomically -Path $path -Content '{"currentImportPromptDismissed":true}'
  }
}
