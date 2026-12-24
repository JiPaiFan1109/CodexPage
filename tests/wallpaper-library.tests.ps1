$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../scripts/media.ps1')
Initialize-DynamicMedia -InstallRoot (Join-Path $PSScriptRoot '..')
$libraryScript = Join-Path $PSScriptRoot '../scripts/wallpaper-library.ps1'
if (-not (Test-Path $libraryScript)) { throw 'Wallpaper library is not implemented.' }
. $libraryScript
function Assert($Condition,$Message) { if (-not $Condition) { throw $Message } }
function Reject([scriptblock]$Action) { $rejected=$false; try { & $Action } catch { $rejected=$true }; Assert $rejected 'Unsafe operation was accepted' }
$root = Join-Path ([IO.Path]::GetTempPath()) ('wallpaper-library-' + [guid]::NewGuid().ToString('N'))
try {
  $ids = @('11111111111111111111111111111111','22222222222222222222222222222222','33333333333333333333333333333333','44444444444444444444444444444444')
  foreach ($id in $ids) {
    $dir = Join-Path $root "wallpaper-library/items/$id"
    [IO.Directory]::CreateDirectory($dir) | Out-Null
    [IO.File]::WriteAllBytes((Join-Path $dir 'wallpaper.png'),[byte[]]@(1,2,3))
    $metadata = @{schema='codex-dynamic-skin-wallpaper/1';id=$id;name='中文壁纸';kind='Image';mediaFile='wallpaper.png';thumbnailFile='thumbnail.png';size=3;sha256=(Get-FileHash (Join-Path $dir 'wallpaper.png')).Hash.ToLowerInvariant();importedAtUtc='2026-10-11T00:00:00Z'}
    [IO.File]::WriteAllText((Join-Path $dir 'item.json'),($metadata | ConvertTo-Json),(New-Object Text.UTF8Encoding($false)))
  }
  [IO.File]::WriteAllText((Join-Path $root "wallpaper-library/items/$($ids[2])/item.json"),'{broken')
  Remove-Item -LiteralPath (Join-Path $root "wallpaper-library/items/$($ids[3])/wallpaper.png")
  $items = @(Get-DynamicWallpaperItems $root)
  Assert ($items.Count -eq 4) 'Corrupt item hid other items'
  Assert (@($items | Where-Object IsAvailable).Count -eq 2) 'Missing files or malformed metadata accepted'
  Assert (@(Get-DynamicWallpaperItems $root).Count -eq 4) 'Library did not persist'
  $old = Get-DynamicWallpaperItem $root $ids[0]
  $renamed = Rename-DynamicWallpaper $root $ids[0] ('星空' * 50)
  Assert ($renamed.Name.Length -eq 100 -and $renamed.MediaPath -eq $old.MediaPath -and $renamed.Sha256 -eq $old.Sha256) 'Rename changed media'
  Reject { Rename-DynamicWallpaper $root $ids[0] ('星' * 121) }
  Reject { Rename-DynamicWallpaper $root $ids[0] "bad`nname" }
  Reject { Get-DynamicWallpaperItem $root '../escape' }
  $path = Join-Path $root "wallpaper-library/items/$($ids[1])/item.json"
  $original = [IO.File]::ReadAllText($path)
  foreach ($unsafe in @('../other.png','C:\other.png','sub/file.png')) {
    $entry = $original | ConvertFrom-Json; $entry.mediaFile=$unsafe
    [IO.File]::WriteAllText($path,($entry | ConvertTo-Json))
    Assert (-not (Get-DynamicWallpaperItem $root $ids[1]).IsAvailable) 'Unsafe media path accepted'
  }
  [IO.File]::WriteAllText($path,$original.Replace('codex-dynamic-skin-wallpaper/1','unknown/1'))
  Assert (-not (Get-DynamicWallpaperItem $root $ids[1]).IsAvailable) 'Unknown schema accepted'
  $writer=${function:Write-DreamSkinUtf8FileAtomically}
  try{
    function Write-DreamSkinUtf8FileAtomically {param($Path,$Content);throw 'simulated metadata write failure'}
    Reject {Rename-DynamicWallpaper $root $ids[0] 'new name'}
  }finally{Set-Item Function:Write-DreamSkinUtf8FileAtomically $writer}
  Assert ((Get-DynamicWallpaperItem $root $ids[0]).Name -eq $renamed.Name) 'Failed rename lost previous metadata'
  $outside=Join-Path $root 'wallpaper-library-sibling'
  [IO.Directory]::CreateDirectory($outside)|Out-Null
  [IO.File]::WriteAllText((Join-Path $outside 'keep.txt'),'untouched')
  $junction=Join-Path $root 'wallpaper-library/items/55555555555555555555555555555555'
  New-Item -ItemType Junction -Path $junction -Value $outside|Out-Null
  try{
    $unsafe=@(Get-DynamicWallpaperItems $root|Where-Object Id -eq '55555555555555555555555555555555')
    Assert ($unsafe.Count -eq 1 -and -not $unsafe[0].IsAvailable) 'Library followed an external junction'
    Reject {Rename-DynamicWallpaper $root '55555555555555555555555555555555' 'escape'}
    Assert ([IO.File]::ReadAllText((Join-Path $outside 'keep.txt')) -eq 'untouched') 'Sibling directory was modified'
    # The search for a known picture must not read through a link, nor an oversized record.
    $wanted='ab'*32;$record='{"sha256":"'+$wanted+'"}'
    $huge=Join-Path $root "wallpaper-library/items/$('6'*32)";$linked=Join-Path $root "wallpaper-library/items/$('7'*32)"
    foreach($folder in $huge,$linked){[IO.Directory]::CreateDirectory($folder)|Out-Null}
    [IO.File]::WriteAllText((Join-Path $outside 'item.json'),$record)
    [IO.File]::WriteAllText((Join-Path $huge 'item.json'),$record.PadRight(1MB+1))
    try{New-Item -ItemType SymbolicLink -Path (Join-Path $linked 'item.json') -Value (Join-Path $outside 'item.json')|Out-Null}
    catch{'Not covered: a link to a single file needs administrator rights'}
    $reader=${function:Read-DynamicWallpaperItem};$script:followed=@()
    try{
      # An entry only gets here after its record was read and named the picture.
      function Read-DynamicWallpaperItem {param($Directory,$Id)$script:followed+=$Id;& $reader $Directory $Id}
      Assert (-not (Find-DynamicWallpaperByHash $root Image $wanted) -and -not $script:followed.Count) "The search read a link or an oversized record: $($script:followed)"
      Assert ((Find-DynamicWallpaperByHash $root Image $old.Sha256).Id -eq $ids[0]) 'The search missed a known picture'
    }finally{Set-Item Function:Read-DynamicWallpaperItem $reader;Remove-Item -LiteralPath $linked -Recurse -Force}
    # The list has the same limit. Otherwise a picture would count as usable here and as unknown when it is imported again.
    $copy=Join-Path $root "wallpaper-library/items/$($ids[0])"
    foreach($file in [IO.Directory]::GetFiles($copy)){[IO.File]::Copy($file,(Join-Path $huge ([IO.Path]::GetFileName($file))),$true)}
    $record=[IO.File]::ReadAllText((Join-Path $huge 'item.json')).Replace($ids[0],'6'*32)
    foreach($size in 1MB,(1MB+1)){
      [IO.File]::WriteAllText((Join-Path $huge 'item.json'),$record+' '*($size-[Text.Encoding]::UTF8.GetByteCount($record)))
      $listed=@(Get-DynamicWallpaperItems $root|Where-Object Id -eq ('6'*32))
      Assert ($listed.Count -eq 1 -and $listed[0].IsAvailable -eq ($size -eq 1MB)) "Wrong state for a record of $size bytes: $($listed[0].Error)"
      Assert ([IO.FileInfo]::new((Join-Path $huge 'item.json')).Length -eq $size -and [IO.Directory]::GetFiles($huge).Count -eq [IO.Directory]::GetFiles($copy).Count) 'Listing changed an unusable wallpaper'
    }
    Remove-Item -LiteralPath $huge -Recurse -Force
  }finally{[IO.Directory]::Delete($junction)}
  # Working folders of imports that were cut short go after a day. Nothing else does.
  $staging=(Get-DynamicWallpaperPaths $root).Staging;$past=[datetime]::UtcNow.AddDays(-2)
  function Add-Working([string]$Name,[string[]]$Files='wallpaper.mp4',[switch]$FreshFolder,[switch]$FreshFile,[switch]$Nested){
    $directory=Join-Path $staging $Name
    [IO.Directory]::CreateDirectory($directory)|Out-Null
    foreach($file in $Files|ForEach-Object {Join-Path $directory $_}){
      [IO.File]::WriteAllText($file,'copy')
      if(-not $FreshFile){[IO.File]::SetCreationTimeUtc($file,$past);[IO.File]::SetLastWriteTimeUtc($file,$past)}
    }
    if($Nested){[IO.Directory]::CreateDirectory((Join-Path $directory 'more'))|Out-Null}
    if(-not $FreshFolder){[IO.Directory]::SetCreationTimeUtc($directory,$past);[IO.Directory]::SetLastWriteTimeUtc($directory,$past)}
  }
  # Every name that a local import, a cloud download and the packaged defaults can leave there.
  . (Join-Path $PSScriptRoot '../scripts/manager/studio-controls.ps1')
  $entry='thumbnail.png','item.json',('.item.json.4321.'+'9'*32+'.tmp')
  $copies=@('Image','Video'|ForEach-Object {Get-DynamicImportExtensions $_}|Where-Object {$_ -ne '.jfif'}|ForEach-Object {'source'+$_})
  Add-Working ('a'*32) ($copies+'converted.png'+'background.mp4'+'wallpaper.jpeg'+$entry)
  Add-Working ('cloud-'+'b'*32) (,'wallpaper.webp'+$entry)
  Add-Working ('default-'+'c'*32) (,'wallpaper.mp4'+$entry)
  Add-Working ('d'*32) -FreshFolder
  Add-Working ('e'*32) -FreshFile
  Add-Working ('f'*32) -Nested
  Add-Working 'notes'
  # A single file with another name means that somebody else uses the folder.
  Add-Working ('0'*32) 'wallpaper.mp4','notes.md'
  Add-Working ('1'*32) 'wallpaper.mp4','source.txt'
  Add-Working ('cloud-'+'2'*32) 'wallpaper.mp4','source.mp4'
  Add-Working ('default-'+'3'*32) 'wallpaper.mp4','wallpaper.png'
  Remove-DynamicUnfinishedImports $root
  $kept=('d'*32),('e'*32),('f'*32),'notes',('0'*32),('1'*32),('cloud-'+'2'*32),('default-'+'3'*32)
  $left=@([IO.DirectoryInfo]::new($staging).GetDirectories().Name)
  Assert (-not (Compare-Object $kept $left)) "Unexpected working folders: $left"
  foreach($name in $left){Assert ([IO.File]::ReadAllText((Join-Path $staging "$name/wallpaper.mp4")) -eq 'copy') 'A working folder in use was emptied'}
  Assert (@(Get-DynamicWallpaperItems $root).Count -eq 4) 'Cleaning up touched the library'
  'PASS: persistent metadata, corruption isolation, Chinese rename, path and name validation, safe duplicate search, unfinished imports'
} finally { if(Test-Path -LiteralPath $root){ Remove-Item -LiteralPath $root -Recurse -Force } }
