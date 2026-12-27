# A single projection of the media library and the MineCodex work store.
# Prefix work IDs so a work and a wallpaper with the same 128-bit ID stay distinct.
function ConvertTo-DynamicWorkItems {
  param($Rows,[string]$StateRoot,[string]$InstallRoot)
  foreach($row in $Rows){
    if($row.Id -cnotmatch '\A[a-f0-9]{32}\z'){continue}
    $file=Join-Path $StateRoot ('minecodex/works/'+$row.Id)
    $info=[IO.FileInfo]::new($file+'.json')
    $when=if($info.Exists){$info.LastWriteTimeUtc}elseif($row.createdAt){[DateTimeOffset]::FromUnixTimeMilliseconds([long]$row.createdAt).UtcDateTime}else{[datetime]::MinValue}
    $name=if($row.Name){[string]$row.Name}elseif($row.Error -eq 'io-failed'){'作品暂时无法读取'}else{'无法打开的作品'}
    $picture=$file+'.png'
    if($row.PresetKey -cmatch '\A(?:gallery-)?[a-z]{3,15}\z' -and ($row.Remote -or ![IO.File]::Exists($picture))){
      $illustration=Join-Path $InstallRoot ('engine/minecodex/previews/'+$row.PresetKey+'.png')
      $picture=if([IO.File]::Exists($illustration)){$illustration}else{[IO.Path]::ChangeExtension($illustration,'jpg')}
    }
    $bytes=[long]$row.Bytes
    if(!$row.Remote -and $info.Exists){$bytes+=$info.Length}
    [pscustomobject]@{
      Id='work:'+$row.Id; Work=$row; Name=$name; Kind='Theme'; PresetKey=$row.PresetKey
      IsAvailable=(!$row.Error -and !$row.Remote); IsCloud=[bool]$row.Remote; Error=$row.Error
      ThumbnailPath=$picture; MediaPath=$null; Size=$bytes; ImportedAtUtc=$when
    }
  }
}

function Read-DynamicStudioFavorites {
  param([string]$StateRoot)
  $file=Join-Path $StateRoot 'manager-favorites.json'
  $entries=@{}
  if([IO.File]::Exists($file)){
    if(Test-Path function:Assert-DreamSkinNoReparseComponents){Assert-DreamSkinNoReparseComponents -Path $file}
    if([IO.FileInfo]::new($file).Length -gt 1MB){throw '收藏文件过大，已保留原文件。'}
    $data=[IO.File]::ReadAllText($file)|ConvertFrom-Json -ErrorAction Stop
    if($data.schema -ne 1 -or $data.ids -isnot [array]){throw '暂时无法读取收藏，已保留原文件。'}
    foreach($id in $data.ids){
      if($id -isnot [string] -or $id -cnotmatch '\A(?:work:)?[0-9a-f]{32}\z'){throw '收藏记录不完整，已保留原文件。'}
      $entries[$id]=$true
    }
  }
  return $entries
}

function Set-DynamicStudioFavorite {
  param([string]$StateRoot,[string]$Id,[bool]$Present)
  if($Id -cnotmatch '\A(?:work:)?[0-9a-f]{32}\z'){throw '无法识别收藏的项目。'}
  $entries=Read-DynamicStudioFavorites $StateRoot
  if($Present){$entries[$Id]=$true}else{$entries.Remove($Id)}
  if($entries.Count -gt 16000){throw '收藏数量已达上限。'}
  $file=Join-Path $StateRoot 'manager-favorites.json'
  . (Join-Path $PSScriptRoot '../../engine/scripts/config-utf8.ps1')
  if(Test-Path function:Assert-DreamSkinNoReparseComponents){Assert-DreamSkinNoReparseComponents -Path $file}
  Write-DreamSkinUtf8FileAtomically -Path $file -Content (@{schema=1;ids=@($entries.Keys|Sort-Object)}|ConvertTo-Json -Compress)
  return $entries
}

function Switch-DynamicStudioFavorite {
  $ui=$script:SkinManager
  if(!(Test-DynamicManagerBrowsable) -or !$ui.Selected){return}
  $id=$ui.Selected.Id
  $add=!$ui.Favorites.ContainsKey($id)
  try{
    $ui.Favorites=Set-DynamicStudioFavorite $ui.StateRoot $id $add
    Update-DynamicManagerList $id
  }catch{Show-DynamicManagerToast '收藏未保存，请检查文件夹的读写权限后重试。' Error}
}

function Get-DynamicStudioItems {
  param($Model)
  if($Model.Section -eq 'Creations'){
    $pool=@($Model.WorkItems | Where-Object {$_ -and !$_.IsCloud} | Sort-Object ImportedAtUtc -Descending)
  }else{
    $media=@(Get-DynamicGalleryItems $Model.Items $Model.CloudEntries)
    $themes=@($Model.WorkItems|Where-Object {$_.PresetKey})
    $pool=@($media|Where-Object {!$_.IsCloud})+$themes+@($media|Where-Object {$_.IsCloud})
  }
  $Model.FavoriteCount=0
  $Model.DownloadedCount=0
  $query=([string]$Model.Search).Trim()
  $visible=@(foreach($item in $pool){
    if(!$item){continue}
    $starred=$Model.Favorites.ContainsKey($item.Id)
    if($starred){$Model.FavoriteCount++}
    if($item.IsAvailable){$Model.DownloadedCount++}
    if($Model.Source -eq 'Favorite' -and !$starred){continue}
    if($Model.Source -eq 'Downloaded' -and !$item.IsAvailable){continue}
    if($Model.Filter -ne 'All' -and $item.Kind -ne $Model.Filter){continue}
    if($query -and ([string]$item.Name).IndexOf($query,[StringComparison]::OrdinalIgnoreCase) -lt 0){continue}
    $item
  })
  switch($Model.Sort){
    'Name' {$visible|Sort-Object Name,Id}
    'Size' {$visible|Sort-Object Size -Descending}
    'Recent' {$visible|Sort-Object ImportedAtUtc -Descending}
    default {$visible}
  }
}

function Format-DynamicEditTime {
  param([datetime]$Utc)
  if($Utc -eq [datetime]::MinValue){return '已保存到本机'}
  $at=$Utc.ToLocalTime()
  $now=Get-Date
  $minutes=[Math]::Floor(($now-$at).TotalMinutes)
  if($minutes -ge 0 -and $minutes -lt 1){return '刚刚编辑'}
  if($minutes -ge 1 -and $minutes -lt 60){return ('编辑于 '+$minutes+' 分钟前')}
  if($now.Date -eq $at.Date){return ('编辑于 今天 '+$at.ToString('HH:mm'))}
  if($now.Date.AddDays(-1) -eq $at.Date){return ('编辑于 昨天 '+$at.ToString('HH:mm'))}
  if($now.Year -eq $at.Year){return ('编辑于 '+$at.ToString('M 月 d 日'))}
  return ('编辑于 '+$at.ToString('yyyy.M.d'))
}

function Get-DynamicCurrentStudioId {
  param($Model)
  if($Model.Status.Paused){return}
  if($Model.ActiveWork){return 'work:'+$Model.ActiveWork}
  return $Model.Status.CurrentId
}

function Set-DynamicStudioChoice {
  param($Button,[bool]$Active,[string]$Background='StudioSoft',[string]$Foreground='StudioActive')
  if(!$Button){return}
  if($Active){
    if($Background){$Button.SetResourceReference([Windows.Controls.Control]::BackgroundProperty,$Background)}
    $Button.SetResourceReference([Windows.Controls.Control]::ForegroundProperty,$Foreground)
  }else{
    $Button.Background=[Windows.Media.Brushes]::Transparent
    $Button.SetResourceReference([Windows.Controls.Control]::ForegroundProperty,'StudioMuted')
  }
}

function Update-DynamicStudioNavigation {
  $ui=$script:SkinManager
  $c=$ui.Controls
  if(!$c.StudioNavigation){return}
  $works=$ui.Section -eq 'Creations'
  foreach($section in 'Themes','Creations'){
    $active=$ui.Section -eq $section
    Set-DynamicStudioChoice $c[($section+'Tab')] $active '' 'StudioDeep'
    $c[($section+'Line')].Visibility=if($active){'Visible'}else{'Collapsed'}
  }
  foreach($source in 'Mine','Favorite','Downloaded'){
    $active=$ui.Source -eq $source
    Set-DynamicStudioChoice $c[($source+'NavButton')] $active 'StudioCurrent' 'StudioDeep'
    $c[($source+'RailMark')].Visibility=if($active){'Visible'}else{'Collapsed'}
  }
  $c.DownloadedNavButton.Visibility=if($works){'Collapsed'}else{'Visible'}
  $c.FavoriteCount.Text=[string]$ui.FavoriteCount
  $c.DownloadedCount.Text=[string]$ui.DownloadedCount
  $c.GalleryFilterPanel.Visibility=if($works){'Collapsed'}else{'Visible'}
  $c.GalleryHeading.Visibility=if($works){'Visible'}else{'Collapsed'}
  $c.GalleryTitle.Text=if($ui.Source -eq 'Favorite'){'收藏的作品'}else{'全部作品'}
  $c.GalleryCount.Text=[string]$ui.VisibleItems.Count
  foreach($name in 'All','Theme','Video','Image'){Set-DynamicStudioChoice $c[($name+'Filter')] ($name -eq $ui.Filter) 'StudioFace' 'StudioMark'}
  foreach($name in 'Default','Name','Size','Recent'){Set-DynamicStudioChoice $c[('Sort'+$name+'Button')] ($name -eq $ui.Sort)}
  $c.SearchHint.Text=if($works){'搜索作品'}else{'搜索主题'}
  [Windows.Automation.AutomationProperties]::SetName($c.GallerySearch,$c.SearchHint.Text)
  $c.SearchHint.Visibility=if($c.GallerySearch.Text){'Collapsed'}else{'Visible'}
  $c.ClearSearchButton.Visibility=if($c.GallerySearch.Text){'Visible'}else{'Collapsed'}
  $c.DensityButton.ToolTip=if($ui.Dense){'切换到舒展布局'}else{'切换到紧凑布局'}
  $c.GalleryPager.Visibility=if($ui.PageCount -gt 1){'Visible'}else{'Collapsed'}
  $c.PageLabel.Text=('{0} / {1}' -f ($ui.PageIndex+1),$ui.PageCount)
}

function Reset-DynamicStudioLocation {
  param([string]$Section='Themes',[string]$Source='Mine')
  $ui=$script:SkinManager
  $ui.Section=$Section
  $ui.Source=$Source
  $ui.Filter='All'
  $ui.Search=''
  $ui.PageIndex=0
  if($ui.Controls.GallerySearch){$ui.Controls.GallerySearch.Text=''}
}

function Set-DynamicStudioLocation {
  param([string]$Section,[string]$Source='Mine',[string]$Id)
  $ui=$script:SkinManager
  if(!(Test-DynamicManagerBrowsable) -or !(Test-DynamicManagerDraftSaved)){return}
  Close-DynamicStudioMenus
  if($ui.Controls.PreviewOverlay.Visibility -eq 'Visible'){Close-DynamicCodexPreview}
  Reset-DynamicStudioLocation $Section $Source
  Update-DynamicManagerList $Id
  Show-DynamicFocusTransition $ui.Controls.GalleryViewport
}

function Switch-DynamicManagerFilter {
  param([ValidateSet('All','Theme','Image','Video')][string]$Filter)
  $ui=$script:SkinManager
  if(!(Test-DynamicManagerBrowsable) -or !(Test-DynamicManagerDraftSaved)){return}
  $ui.Filter=if($ui.Filter -eq $Filter){'All'}else{$Filter}
  $ui.PageIndex=0
  Update-DynamicManagerList
}

function Move-DynamicStudioSelection {
  param([int]$Delta,[switch]$Page)
  $ui=$script:SkinManager
  if(!(Test-DynamicManagerBrowsable) -or !$ui.VisibleItems.Count -or !(Test-DynamicManagerDraftSaved)){return}
  if($Page){
    $index=$ui.PageIndex+$Delta
    if($index -lt 0 -or $index -ge $ui.PageCount){return}
    $position=$index*$ui.PageSize
  }else{
    $count=$ui.VisibleItems.Count
    $position=($ui.PageIndex*$ui.PageSize+[Math]::Max(0,$ui.Controls.WallpaperList.SelectedIndex)+$Delta+$count)%$count
  }
  $index=[Math]::Floor($position/$ui.PageSize)
  if($index -eq $ui.PageIndex){
    $ui.Controls.WallpaperList.SelectedIndex=$position%$ui.PageSize
    if($ui.Controls.WallpaperList.IsKeyboardFocusWithin){Set-DynamicListFocus}
  }
  else{Update-DynamicManagerList $ui.VisibleItems[$position].Id}
}
