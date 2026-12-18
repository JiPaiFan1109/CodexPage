$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. "$repo/scripts/media.ps1";Initialize-DynamicMedia $repo
. "$repo/scripts/wallpaper-library.ps1"
. (Join-Path $PSScriptRoot 'support/legacy-media-fixture.ps1')
. "$repo/scripts/skin-manager.ps1"
function Assert($c,$m){if(-not $c){throw $m}}
$root=Join-Path ([IO.Path]::GetTempPath()) ('source-tabs-'+[guid]::NewGuid().ToString('N'))
try{
 $project=Join-Path $root 'renamed collection/nested project';[IO.Directory]::CreateDirectory($project)|Out-Null
 Copy-Item "$repo/docs/images/earth-preview.png" "$project/art.png"
 [IO.File]::WriteAllText("$project/project.json",'{"type":"image","file":"art.png","title":"Engine art"}')
 $state=Join-Path $root 'state'
 $batch=New-LegacyMediaFixture -Roots @((Split-Path $project)) -StateRoot $state
 $items=@(Get-DynamicWallpaperItems $state)
 Assert ($items[0].Sources -contains 'WallpaperEngine') 'Engine origin was not persisted'
 $model=@{Section='Themes';Items=$items;Favorites=@{};Filter='Image';Source='All'}
 Assert (@(Get-DynamicStudioItems $model).Count -eq 1) 'Legacy media hidden by the unified browser'
 $manual=Import-DynamicWallpaper "$project/art.png" Image $state
 Assert (-not $manual.AlreadyExists -and -not $manual.Item.External -and $manual.Item.MediaPath -ne $items[0].MediaPath) 'Local import must own a separate copy from the Steam reference'
 $items=@(Get-DynamicWallpaperItems $state)
 $model.Items=$items
 Assert (@(Get-DynamicStudioItems $model).Count -eq 2) 'Unified browser discarded an independent copy'
 $model.Filter='Video'
 Assert (@(Get-DynamicStudioItems $model).Count -eq 0) 'Filter mismatch'
 $external=$items|Where-Object External
 Remove-DynamicWallpaper $state $external.Id
 Assert ((Test-Path -LiteralPath "$project/art.png") -and (Test-Path -LiteralPath $manual.Item.MediaPath)) 'Removing a legacy reference removed an owned file'
 'PASS unified navigation and legacy source ownership'
}finally{if(Test-Path $root){Remove-Item -LiteralPath $root -Recurse -Force}}
