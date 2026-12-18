$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/skin-manager.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ('connection-icon-'+[guid]::NewGuid().ToString('N'))
$window=New-DynamicSkinManagerWindow -StateRoot $root
try{
  $controls=$window.Resources['ManagerControls']
  $script:SkinManager=@{Controls=$controls;Window=$window;Connection=@{Available=$true;Executable=(Join-Path $root 'app/Codex.exe');Connected=$true;Version='test'}}
  $image=$controls.CodexIcon
  $image.Source=$null
  $controls.CodexIconFallback.Visibility='Visible'
  Update-DynamicManagerConnectionBadge
  if($image.Source -or $controls.CodexIconFallback.Visibility -ne 'Visible' -or $controls.ConnectionLabel.Text -ne '连接成功'){throw 'Missing local art broke the status badge'}
  $resource=Join-Path $root 'app/resources'
  $null=[IO.Directory]::CreateDirectory($resource)
  $icon=Join-Path $resource 'chatgpt-app-light.ico'
  [IO.File]::WriteAllText($icon,'bad icon')
  Update-DynamicManagerConnectionBadge
  if($image.Source -or $controls.CodexIconFallback.Visibility -ne 'Visible'){throw 'Damaged icon hid the fallback'}
  Copy-Item -LiteralPath (Join-Path $repo 'appearance/skin-manager.ico') -Destination $icon -Force
  Update-DynamicManagerConnectionBadge
  $bitmap=$image.Source
  if(!$bitmap -or !$bitmap.IsFrozen -or $controls.CodexIconFallback.Visibility -ne 'Collapsed'){throw 'Detected icon was not loaded'}
  if($image.Width -ne 54 -or $image.Height -ne 54 -or $controls.ConnectionBadgeText.Text -ne [string][char]0x2713){throw 'Connection layout changed'}
  [IO.File]::Delete($icon)
  Update-DynamicManagerConnectionBadge
  if(![object]::ReferenceEquals($bitmap,$image.Source)){throw 'Repeated check reloaded the icon'}
  'PASS local connection icon missing, damaged, recovered, badge, dimensions and released handle'
}finally{
  $window.Close()
  if([IO.Path]::GetFullPath($root).StartsWith([IO.Path]::GetTempPath(),[StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $root)){
    Remove-Item -LiteralPath $root -Recurse -Force
  }
}
