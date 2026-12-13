$ErrorActionPreference='Stop'
# Run the actual manager entry script with isolated, non-graphical substitutes.
# Only the files in this new temporary directory are used or removed.
$base=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
$root=Join-Path $base ('codexpage-entry-'+[guid]::NewGuid().ToString('N'))
$scripts=Join-Path $root 'scripts'
$launcher=Join-Path $scripts 'manage-background.ps1'
$sdk=Join-Path $root 'engine/runtime/webview2'
$node=Join-Path $root 'engine/runtime/node'
function Assert-Entry($Result,[bool]$Preview,[bool]$Mounted,[string]$ExpectedRoot){
  if($Result.Preview -ne $Preview -or $Result.Mounted -ne $Mounted -or $Result.State -ine $ExpectedRoot){
    throw ('Unexpected manager entry: '+($Result|ConvertTo-Json -Compress))
  }
  if($Mounted -and ($Result.Sdk -ine $sdk -or $Result.Node -ine (Join-Path $node 'node.exe'))){throw 'Unexpected editor runtime'}
}
if(Test-Path -LiteralPath $root){throw 'Isolated manager path must be new'}
try{
  foreach($dir in (Join-Path $scripts 'minecodex'),$sdk,$node){$null=[IO.Directory]::CreateDirectory($dir)}
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot '../scripts/manage-background.ps1') -Destination $launcher
  [IO.File]::WriteAllText((Join-Path $scripts 'media.ps1'),'function Initialize-DynamicMedia {param($InstallRoot)}')
  [IO.File]::WriteAllText((Join-Path $scripts 'skin-manager.ps1'),@'
function Show-DynamicSkinManager {
  param($InstallRoot,$StateRoot,[switch]$PrepareOnly,[switch]$OwnProcess,[scriptblock]$WindowInitializer)
  $w=@{State=$StateRoot;Preview=[bool]$PrepareOnly;Mounted=$false}
  if($WindowInitializer){& $WindowInitializer $w}
  return $w
}
'@)
  [IO.File]::WriteAllText((Join-Path $scripts 'minecodex/workspace-view.ps1'),@'
function Initialize-MineCodexWorkspace {
  param($Window,$StateRoot,$SdkDirectory,$NodeRuntime)
  $Window.Mounted=$Window.State -ieq $StateRoot
  $Window.Sdk=$SdkDirectory
  $Window.Node=$NodeRuntime
}
'@)
  [IO.File]::WriteAllText((Join-Path $node 'node.exe'),'')
  $isolated=Join-Path $root 'preview'
  Assert-Entry (& $launcher -InstallRoot $root -PrepareOnly) $true $false $isolated
  [IO.File]::WriteAllText((Join-Path $sdk 'Microsoft.Web.WebView2.Wpf.dll'),'')
  Assert-Entry (& $launcher -InstallRoot $root -PrepareOnly) $true $true $isolated
  Assert-Entry (& $launcher -InstallRoot $root -PrepareOnly -StateRoot $root) $true $false $root
  Assert-Entry (& $launcher -InstallRoot $root) $false $true $root
  $other=Join-Path $root 'explicit'
  Assert-Entry (& $launcher -InstallRoot $root -PrepareOnly -StateRoot $other) $true $true $other
  'PASS packaged MineCodex entry, isolated preview, preserved explicit state and missing runtime'
}finally{
  if([IO.Path]::GetDirectoryName([IO.Path]::GetFullPath($root)) -ieq $base -and
     [IO.Path]::GetFileName($root) -cmatch '^codexpage-entry-[a-f0-9]{32}$' -and (Test-Path -LiteralPath $root)){
    Remove-Item -LiteralPath $root -Recurse -Force
  }
}
