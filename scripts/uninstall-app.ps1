[CmdletBinding()]
param([switch]$Silent)
$ErrorActionPreference='Stop'

function Invoke-DynamicUninstallRestore {
  param([string]$InstallRoot,[switch]$Silent)
  # A restored manager retains theme files, but marks the appearance inactive.
  $hasTheme=(Test-Path -LiteralPath (Join-Path $InstallRoot 'video-theme.json')) -or (Test-Path -LiteralPath (Join-Path $InstallRoot 'active-theme'))
  $hasSkin=(Test-Path -LiteralPath (Join-Path $InstallRoot 'state.json')) -or (Test-Path -LiteralPath (Join-Path $InstallRoot 'recovery-intent.json')) -or
    ($hasTheme -and -not (Test-Path -LiteralPath (Join-Path $InstallRoot 'paused')))
  if(-not $hasSkin){return $true}
  if($Silent){throw '请先在 CodexPage 恢复原始外观，再执行静默卸载。'}
  Initialize-DynamicMedia -InstallRoot $InstallRoot
  if((Invoke-DynamicEngine -StateRoot $InstallRoot -Restore) -ne $true){throw [OperationCanceledException]::new('已取消恢复，卸载已停止。')}
  # Older engines leave the pause marker to the manager.
  if(-not (Test-DreamSkinPaused -StateRoot $InstallRoot)){Set-DreamSkinPaused -Paused $true -StateRoot $InstallRoot|Out-Null}
  return $true
}

function Remove-DynamicUninstallUpdateCache {
  param([Parameter(Mandatory)][string]$InstallRoot)
  $dir=Join-Path $InstallRoot 'update-cache'
  $lease=Join-Path $dir '.lease'
  if(-not [IO.Directory]::Exists($dir)){return}
  try{
    Assert-DreamSkinNoReparseComponents -Path $lease
    $handle=[IO.File]::Open($lease,'OpenOrCreate','ReadWrite','None')
    try{
      foreach($item in Get-ChildItem -LiteralPath $dir -File -Force -ErrorAction Stop){
        if($item.Name -cnotmatch '\A[a-f0-9]{64}\.exe\z' -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){continue}
        if((Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash -ieq $item.BaseName){
          Remove-Item -LiteralPath $item.FullName -ErrorAction Stop
        }
      }
    }finally{$handle.Dispose()}
    if([IO.FileInfo]::new($lease).Length -eq 0){[IO.File]::Delete($lease)}
    # Never recursively delete an update directory containing unknown files.
    if(-not (Get-ChildItem -LiteralPath $dir -Force)){[IO.Directory]::Delete($dir)}
  }catch{
    # A live download, an unexpected link or an unreadable cache must not
    # turn a successful restore into a failed uninstall.
    Write-Warning '更新缓存仍在使用或无法安全清理，已保留。'
  }
}

if($MyInvocation.InvocationName -ne '.'){
  try {
    . (Join-Path $PSScriptRoot 'media.ps1')
    $null=Invoke-DynamicUninstallRestore -InstallRoot (Split-Path $PSScriptRoot -Parent) -Silent:$Silent
    $taskModule=Join-Path (Split-Path $PSScriptRoot -Parent) 'engine/scripts/background-task.ps1'
    if(Test-Path -LiteralPath $taskModule){. $taskModule;Disable-DreamSkinBackgroundTask (Split-Path $PSScriptRoot -Parent)}
    $entriesModule=Join-Path (Split-Path $PSScriptRoot -Parent) 'engine/scripts/launch-entries.ps1'
    if(Test-Path -LiteralPath $entriesModule){
      . (Join-Path (Split-Path $PSScriptRoot -Parent) 'engine/scripts/common-windows.ps1')
      . $entriesModule;Restore-DreamSkinLaunchEntries (Split-Path $PSScriptRoot -Parent)
    }
    . (Join-Path (Split-Path $PSScriptRoot -Parent) 'engine/scripts/theme-windows.ps1')
    Remove-DynamicUninstallUpdateCache -InstallRoot (Split-Path $PSScriptRoot -Parent)
    exit 0
  }catch{
    $cause=$_.Exception
    while($cause){if($cause -is [OperationCanceledException]){exit 2};$cause=$cause.InnerException}
    # The installer presents a single error; user cancellation stays silent.
    Write-Output $_.Exception.Message
    exit 1
  }
}
