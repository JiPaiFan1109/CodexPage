[CmdletBinding(DefaultParameterSetName='Gui')]
param(
  [string]$InstallRoot = $(if($PSScriptRoot){Split-Path $PSScriptRoot -Parent}),
  [string]$StateRoot,
  [Parameter(ParameterSetName='Image', Mandatory)][string]$ImagePath,
  [Parameter(ParameterSetName='Video', Mandatory)][string]$VideoPath,
  [switch]$PrepareOnly,
  [string]$MineCodexSdkPackage,
  [string]$MineCodexNodeRuntime,
  [switch]$MineCodexSmoke,
  [switch]$ManagerLaunch,
  [string]$UpdateReadyToken
)
$ErrorActionPreference = 'Stop'
# Windows records which methods opening the window needs and prepares them on another core next
# time. PowerShell already chose the folder. uninstall-app.ps1 removes the file.
if($PSCmdlet.ParameterSetName -eq 'Gui'){try{[Runtime.ProfileOptimization]::StartProfile('CodexPage-Manager')}catch{}}
if (-not $InstallRoot) { $InstallRoot = Split-Path $PSScriptRoot -Parent }
# Use the same workspace as the release, but keep test downloads and the
# active-work pointer separate when the packaged EXE runs --prepare-only.
if (-not $StateRoot) {
  $StateRoot = $InstallRoot
  if ($PrepareOnly -and $PSCmdlet.ParameterSetName -eq 'Gui' -and
      (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'minecodex/workspace-view.ps1') -PathType Leaf)) {
    $StateRoot = Join-Path $InstallRoot 'preview'
  }
}
$InstallRoot = [IO.Path]::GetFullPath($InstallRoot).TrimEnd('\')
$StateRoot = [IO.Path]::GetFullPath($StateRoot).TrimEnd('\')
$mineCodexMutex=$null
$managerGateBusy=$false
try{
# Both initializers run while this script is active. Keep their script scope so
# the dot-sourced workspace functions also resolve when the entry point is invoked with &.
$mineCodexInitializer=$null
if($MineCodexSdkPackage -or $MineCodexNodeRuntime -or $MineCodexSmoke){
  if(!$PrepareOnly -or !$MineCodexSdkPackage -or !$MineCodexNodeRuntime -or $StateRoot -ieq $InstallRoot -or $ImagePath -or $VideoPath){
    throw 'MineCodex development requires PrepareOnly, both dependencies and a separate state directory.'
  }
  $sdk=(Resolve-Path -LiteralPath $MineCodexSdkPackage).Path
  $node=(Resolve-Path -LiteralPath $MineCodexNodeRuntime).Path
  $protected=@($InstallRoot,(Join-Path $env:LOCALAPPDATA 'CodexDynamicSkin'))
  foreach($path in $protected){
    if($StateRoot -ieq $path -or $StateRoot.StartsWith($path+'\',[StringComparison]::OrdinalIgnoreCase)){
      throw 'MineCodex development requires a state directory outside the installed application.'
    }
  }
  . (Join-Path $PSScriptRoot '../engine/scripts/theme-windows.ps1')
  Assert-DreamSkinNoReparseComponents -Path $StateRoot
  $marker=Join-Path $StateRoot '.minecodex-development'
  $markerValue='codexpage-minecodex-development/1'
  if(Test-Path -LiteralPath $StateRoot){
    Assert-DreamSkinNoReparseComponents -Path $marker
    if(!(Test-Path -LiteralPath $marker -PathType Leaf) -or
      (Get-Item -LiteralPath $marker).Length -ne $markerValue.Length -or
      [IO.File]::ReadAllText($marker) -cne $markerValue){
      throw 'MineCodex development requires a fresh state directory or its own existing workspace.'
    }
  }else{
    $null=[IO.Directory]::CreateDirectory($StateRoot)
    [IO.File]::WriteAllText($marker,$markerValue,[Text.UTF8Encoding]::new($false))
  }
  . (Join-Path $PSScriptRoot '../prototypes/minecodex-host/workspace-view.ps1')
  $smokeState=@{}
  $mineCodexInitializer={
    param($window)
    $workspace=Initialize-MineCodexWorkspace -Window $window -StateRoot $StateRoot -SdkPackage $sdk -NodeRuntime $node -Smoke:$MineCodexSmoke
    if($MineCodexSmoke){
      $window.ShowActivated=$false
      $window.ShowInTaskbar=$false
      $window.WindowStartupLocation='Manual'
      $window.Left=-10000
      $window.Top=-10000
      $manager=$script:SkinManager
      $deadline=[DateTime]::UtcNow.AddMinutes(2)
      $ready=[Windows.Threading.DispatcherTimer]::new()
      $ready.Interval=[timespan]::FromMilliseconds(100)
      $ready.Add_Tick({
        if((!$manager.StartupStarted -or $manager.Busy) -and [DateTime]::UtcNow -lt $deadline){return}
        # Stop before dispatching. Closing the editor can raise ContentRendered again.
        $ready.Stop()
        try{
          if(!$manager.StartupStarted -or $manager.Busy -or $manager.WorkError){throw 'Works did not load.'}
          $click=[Windows.Controls.Button]::ClickEvent
          $workspace.Entry.RaiseEvent([Windows.RoutedEventArgs]::new($click))
          if($workspace.Panel.Visibility -ne 'Visible'){throw 'Works did not open.'}
          $workspace.Create.RaiseEvent([Windows.RoutedEventArgs]::new($click))
          if($workspace.Editor.count -ne 1 -or !$workspace.List.SelectedItem -or !$workspace.List.SelectedItem.ThumbnailImage){
            throw ('Works did not restore the edited selection: '+$workspace.State.lastError)
          }
          $workspace.State.smokePassed=$true
        }catch{$workspace.State.smokeError=$_.Exception.Message}
        finally{$window.Close()}
      }.GetNewClosure())
      $ready.Start()
      $smokeState.state=$workspace.State
    }
  }
}
# Installed packages that carry the MineCodex editor mount the Works view (TASK-113).
if(-not $mineCodexInitializer -and (-not $PrepareOnly -or $StateRoot -ine $InstallRoot) -and -not $ImagePath -and -not $VideoPath){
  $mineCodexView=Join-Path $PSScriptRoot 'minecodex/workspace-view.ps1'
  $mineCodexSdk=Join-Path $InstallRoot 'engine/runtime/webview2'
  $mineCodexNode=Join-Path $InstallRoot 'engine/runtime/node/node.exe'
  if((Test-Path -LiteralPath $mineCodexView -PathType Leaf) -and (Test-Path -LiteralPath $mineCodexNode -PathType Leaf) -and
    (Test-Path -LiteralPath (Join-Path $mineCodexSdk 'Microsoft.Web.WebView2.Wpf.dll') -PathType Leaf)){
    . $mineCodexView
    $mineCodexInitializer={
      param($window)
      try{$null=Initialize-MineCodexWorkspace -Window $window -StateRoot $StateRoot -SdkDirectory $mineCodexSdk -NodeRuntime $mineCodexNode}
      catch{Write-Warning ('MineCodex works unavailable: '+$_.Exception.Message)}
    }
  }
}
if (-not $PrepareOnly -and ($InstallRoot -ine [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent)).TrimEnd('\') -or $StateRoot -ine $InstallRoot)) { throw '真实操作必须使用当前安装目录及其状态目录。' }
$updateGate=$null
try{
  if(-not $PrepareOnly){$updateGate=[IO.File]::Open((Join-Path $InstallRoot '.update-gate'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::ReadWrite)}
}catch{
  $managerGateBusy=($_.Exception.GetBaseException().HResult -band 65535) -in @(32,33)
  if($managerGateBusy){throw 'CodexPage 正在更新，请等待安装完成后重新打开。'}
  throw
}
try{
. (Join-Path $PSScriptRoot 'media.ps1')
Initialize-DynamicMedia -InstallRoot $InstallRoot

function Invoke-SelectedMedia {
  param([string]$Path, [string]$Kind, [scriptblock]$Report)
  $prepared = New-DynamicPreparedMedia -SourcePath $Path -Kind $Kind -StateRoot $StateRoot -Report $Report
  if ($PrepareOnly) { return $prepared }
  Set-DynamicBackground -Prepared $prepared -StateRoot $StateRoot -Apply { Invoke-DynamicEngine -StateRoot $StateRoot }
}
if ($ImagePath -or $VideoPath) {
  if ($ImagePath) { Invoke-SelectedMedia $ImagePath Image } else { Invoke-SelectedMedia $VideoPath Video }
  return
}

. (Join-Path $PSScriptRoot 'skin-manager.ps1')
$script:DynamicUpdateReadyToken=$UpdateReadyToken
$managerArgs=@{InstallRoot=$InstallRoot;StateRoot=$StateRoot;PrepareOnly=$PrepareOnly;OwnProcess=$true}
if($mineCodexInitializer){$managerArgs.WindowInitializer=$mineCodexInitializer}
try{
  if($mineCodexInitializer){
    $sha=[Security.Cryptography.SHA256]::Create()
    try{$key=[BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($StateRoot.ToUpperInvariant()))).Replace('-','')}
    finally{$sha.Dispose()}
    $mineCodexMutex=[Threading.Mutex]::new($false,('Local\CodexPage.MineCodex.'+$key))
    try{$mineCodexHasLock=$mineCodexMutex.WaitOne(0)}
    catch [Threading.AbandonedMutexException]{$mineCodexHasLock=$true}
    if(!$mineCodexHasLock){throw 'The MineCodex workspace is already open.'}
  }
  Show-DynamicSkinManager @managerArgs
}finally{
  if($mineCodexMutex){
    if($mineCodexHasLock){$mineCodexMutex.ReleaseMutex()}
    $mineCodexMutex.Dispose()
  }
}
if($MineCodexSmoke){
  if(!$smokeState.state.smokePassed){throw ('MineCodex smoke failed: '+$smokeState.state.smokeError)}
  'PASS manager entry, Works, save, thumbnail and selected work restoration'
}
}finally{if($updateGate){$updateGate.Dispose()}}
}catch{
  if(!$ManagerLaunch){throw}
  $failure=$_
  try{
    . (Join-Path $PSScriptRoot 'user-messages.ps1')
    $stage=if($managerGateBusy){'update-gate'}else{'startup'}
    Write-DynamicManagerFault $StateRoot $stage $failure
  }catch{}
  if($managerGateBusy){exit 23}
  exit 24
}
