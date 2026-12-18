$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/media.ps1')
Initialize-DynamicMedia $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1')
. (Join-Path $repo 'scripts/skin-manager.ps1')
function Assert-StudioData($Value,$Message){if(!$Value){throw $Message}}
$root=Join-Path ([IO.Path]::GetTempPath()) ('studio-data-'+[guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($root)
try{
  $a='a'*32;$b='b'*32;$c='c'*32
  $media=[pscustomobject]@{Id=$a;Name='同名 *[1]';Kind='Video';Size=100;IsAvailable=$true;Sources=@('WallpaperEngine')}
  $rows=@(
    [pscustomobject]@{Id=$a;Name='同名 *[1]';PresetKey='term';Bytes=200;Remote=$true},
    [pscustomobject]@{Id=$b;Name='个人作品';Bytes=800;CreatedAt=123456},
    [pscustomobject]@{Id=$c;Name='离线副本';PresetKey='bit';Bytes=600;CreatedAt=654321}
  )
  $model=@{Section='Themes';Source='Mine';Filter='All';Items=@($media);WorkItems=@(ConvertTo-DynamicWorkItems $rows $root $repo);Favorites=@{};Search='';Sort='Default'}
  $pool=@(Get-DynamicStudioItems $model)
  Assert-StudioData ($pool.Count -eq 3 -and $pool[0].Id -eq $a -and $pool[1].Id -eq ('work:'+$a)) 'Identical names or IDs collided, or a legacy item was hidden'
  $model.Search='*[1]'
  Assert-StudioData (@(Get-DynamicStudioItems $model).Count -eq 2) 'Search interpreted wildcard text'
  $model.Search='';$model.Filter='Theme';$model.Sort='Size'
  $view=@(Get-DynamicStudioItems $model)
  Assert-StudioData ($view.Count -eq 2 -and $view[0].Work.Id -eq $c) 'Theme filter or numeric size order'
  $model.Filter='All';$model.Source='Downloaded'
  Assert-StudioData (@(Get-DynamicStudioItems $model).Count -eq 2 -and $model.DownloadedCount -eq 2) 'Remote item in offline list'
  $model.Favorites=Set-DynamicStudioFavorite $root ('work:'+$a) $true
  $model.Favorites=Read-DynamicStudioFavorites $root
  $model.Source='Favorite'
  $favorites=@(Get-DynamicStudioItems $model)
  Assert-StudioData ($favorites.Count -eq 1 -and $favorites[0].Kind -eq 'Theme') 'Favorite not retained by stable work id'
  $rows[0].Remote=$false;$rows[0].Name='重新命名'
  $model.WorkItems=@(ConvertTo-DynamicWorkItems $rows $root $repo)
  $model.Section='Creations'
  $favorites=@(Get-DynamicStudioItems $model)
  Assert-StudioData ($favorites.Count -eq 1 -and $favorites[0].Name -eq '重新命名') 'Download or rename lost favorite'
  $null=Set-DynamicStudioFavorite $root ('work:'+$a) $false
  Assert-StudioData ((Read-DynamicStudioFavorites $root).Count -eq 0) 'Last favorite cannot be removed'
  $path=Join-Path $root 'manager-favorites.json'
  [IO.File]::WriteAllText($path,'{broken')
  $failed=$false
  try{$null=Set-DynamicStudioFavorite $root $b $true}catch{$failed=$true}
  Assert-StudioData ($failed -and [IO.File]::ReadAllText($path) -ceq '{broken') 'Damaged favorite file overwritten'
  $null=[IO.Directory]::CreateDirectory((Join-Path $root 'minecodex/works'))
  [IO.File]::WriteAllText((Join-Path $root "minecodex/works/$b.json"),'{}')
  Set-MineCodexActiveWork $root $a
  $failed=$false
  try{Invoke-DynamicWorkActivation $root $b {throw 'simulated failure'}}catch{$failed=$true}
  Assert-StudioData ($failed -and (Get-MineCodexActiveWorkId $root) -eq $a) 'Activation failed without rollback'
  Invoke-DynamicWorkActivation $root $b {}
  Assert-StudioData ((Get-MineCodexActiveWorkId $root) -eq $b) 'Work did not become active'
  $failed=$false
  try{Invoke-DynamicSelectionChange $root '' {return $false}}catch [OperationCanceledException]{$failed=$true}
  Assert-StudioData ($failed -and (Get-MineCodexActiveWorkId $root) -eq $b) 'Declining media discarded active work'
  try{Invoke-DynamicSelectionChange $root '' {Set-MineCodexActiveWork $root $c;throw 'newer owner'}}catch{}
  Assert-StudioData ((Get-MineCodexActiveWorkId $root) -eq $c) 'Rollback overwrote a newer owner'
  Invoke-DynamicSelectionChange $root '' {}
  Assert-StudioData (!(Get-MineCodexActiveWorkId $root)) 'Applying an image left work covering it'
  'PASS: studio projection, literal search, durable favorites, legacy assets and activation rollback'
}finally{
  if([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($root)) -eq [IO.Path]::GetTempPath().TrimEnd('\')){
    Remove-Item -LiteralPath $root -Recurse -Force
  }
}
