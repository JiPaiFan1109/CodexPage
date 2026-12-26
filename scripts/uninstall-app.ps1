[CmdletBinding()]
param([switch]$Silent,[ValidateSet('None','Account','Isolated')][string]$MediaCache='None')
$ErrorActionPreference='Stop'

function Invoke-DynamicUninstallRestore {
  param([string]$InstallRoot,[switch]$Silent)
  # A restored manager retains theme files, but marks the appearance inactive.
  $hasTheme=(Test-Path -LiteralPath (Join-Path $InstallRoot 'video-theme.json')) -or (Test-Path -LiteralPath (Join-Path $InstallRoot 'active-theme'))
  $hasSkin=(Test-Path -LiteralPath (Join-Path $InstallRoot 'state.json')) -or (Test-Path -LiteralPath (Join-Path $InstallRoot 'recovery-intent.json')) -or
    ($hasTheme -and -not (Test-Path -LiteralPath (Join-Path $InstallRoot 'paused')))
  # A failed start can leave a profile open without a record. Silent uninstall skips the engine's check.
  if(-not $hasSkin -or $Silent){
    $ready=$false
    try{
      Initialize-DynamicMedia -InstallRoot $InstallRoot
      $ready=$true
      $open=Test-DreamSkinWallpaperCodexOpen -StateRoot $InstallRoot
    }catch{
      # A confirmed owner in another login always wins. Keep the old rules for an inconclusive check.
      if($_.Exception.Data['DreamSkinStartCategory'] -eq 'restore-inspection-failed'){throw}
      if($ready -and -not $hasSkin -and (Test-Path -LiteralPath (Join-Path $InstallRoot 'cdp-profile'))){throw}
      $open=$false
    }
    if(-not $hasSkin -and -not $open){return $true}
  }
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

function Remove-DynamicVerifiedConverter {
  param([Parameter(Mandatory)][string]$Directory)
  $receipt=Join-Path $Directory 'codexpage-source.json'
  Assert-DreamSkinNoReparseComponents -Path $receipt
  if(![IO.File]::Exists($receipt) -or [IO.FileInfo]::new($receipt).Length -gt 1MB){return}
  $pin=[IO.File]::ReadAllText((Join-Path $PSScriptRoot 'ffmpeg-runtime.json'))|ConvertFrom-Json
  $source=[IO.File]::ReadAllText($receipt)|ConvertFrom-Json
  if($source.sha256 -ine $pin.sha256 -or $pin.payloadSha256 -cnotmatch '^[a-f0-9]{64}$'){return}

  # The trusted pin describes the extracted ZIP, excluding the locally written
  # receipt. Hash the ordinally sorted UTF-8 "relative/path<TAB>sha256" lines
  # joined with LF. Retain an incomplete, edited or extended installation.
  $tree=@(Get-DynamicMediaCacheItems $Directory)
  $files=@($tree|Where-Object {$_ -is [IO.FileInfo] -and $_.FullName -ine $receipt})
  $lines=[Collections.Generic.List[string]]::new()
  $parents=[Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
  $sha=[Security.Cryptography.SHA256]::Create()
  $handles=[Collections.Generic.List[IO.FileStream]]::new()
  try{
    foreach($file in $files){
      $stream=[IO.File]::Open($file.FullName,'Open','Read','Delete')
      $handles.Add($stream)
      $hash=[BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-','').ToLowerInvariant()
      $relative=$file.FullName.Substring($Directory.Length+1).Replace('\','/')
      $lines.Add($relative+[char]9+$hash)
      $dir=$file.DirectoryName
      while($dir -and $dir.Length -gt $Directory.Length){
        $null=$parents.Add($dir)
        $dir=[IO.Path]::GetDirectoryName($dir)
      }
    }
    $lines.Sort([StringComparer]::Ordinal)
    $data=[Text.Encoding]::UTF8.GetBytes(($lines -join [char]10))
    if([BitConverter]::ToString($sha.ComputeHash($data)).Replace('-','') -ine $pin.payloadSha256){return}
    if(@($tree|Where-Object {$_ -is [IO.DirectoryInfo] -and !$parents.Contains($_.FullName)}).Count){return}
    foreach($file in $files){[IO.File]::Delete($file.FullName)}
  }finally{
    foreach($handle in $handles){$handle.Dispose()}
    $sha.Dispose()
  }
  foreach($dir in $parents|Sort-Object Length -Descending){[IO.Directory]::Delete($dir,$false)}
  [IO.File]::Delete($receipt)
  [IO.Directory]::Delete($Directory,$false)
}

function Remove-DynamicUninstallMediaCache {
  [CmdletBinding()]
  param([Parameter(Mandatory)][string]$ProfileRoot)
  $mutex=$null;$held=$false
  try{
    $root=Join-Path $ProfileRoot 'MediaTools'
    if(![IO.Directory]::Exists($root)){return}
    Assert-DreamSkinNoReparseComponents -Path $root
    $mutex=[Threading.Mutex]::new($false,'Local\CodexPage-MediaTools-Download')
    try{$held=$mutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$held=$true}
    if(!$held){return}
    foreach($dir in Get-ChildItem -LiteralPath $root -Directory -Force -ErrorAction Stop){
      if($dir.Attributes -band [IO.FileAttributes]::ReparsePoint){continue}
      if($dir.Name -cmatch '\Adownload-[a-f0-9]{32}\z'){
        # A repair backup, partial extraction or unknown file may need recovery.
        $items=@($dir.GetFileSystemInfos())
        if($items.Count){
          if($items.Count -ne 1 -or $items[0].Name -cne 'runtime.zip' -or
             $items[0] -isnot [IO.FileInfo] -or ($items[0].Attributes -band [IO.FileAttributes]::ReparsePoint)){continue}
          [IO.File]::Delete($items[0].FullName)
        }
        [IO.Directory]::Delete($dir.FullName,$false)
      }
    }
    $converter=Join-Path $root 'ffmpeg-8.1'
    if([IO.Directory]::Exists($converter)){Remove-DynamicVerifiedConverter $converter}
    if(!(Get-ChildItem -LiteralPath $root -Force -ErrorAction Stop)){[IO.Directory]::Delete($root,$false)}
  }catch{
    Write-Warning '转换工具缓存仍在使用或无法安全清理，已保留未清理的文件。'
  }finally{
    if($held){$mutex.ReleaseMutex()}
    if($mutex){$mutex.Dispose()}
  }
}

function Remove-DynamicStartupProfile {
  # Written by the runtime for manage-background.ps1. Losing it only costs time.
  param([string]$LocalData)
  try{[IO.File]::Delete((Join-Path $LocalData 'Microsoft/Windows/PowerShell/CodexPage-Manager'))}catch{}
}

if($MyInvocation.InvocationName -ne '.'){
  try {
    . (Join-Path $PSScriptRoot 'media.ps1')
    $null=Invoke-DynamicUninstallRestore -InstallRoot (Split-Path $PSScriptRoot -Parent) -Silent:$Silent
    # Codex has its original appearance now. A task or shortcut that cannot be put
    # back is no reason to refuse the uninstall: trying again would fail the same way.
    $taskModule=Join-Path (Split-Path $PSScriptRoot -Parent) 'engine/scripts/background-task.ps1'
    try{if(Test-Path -LiteralPath $taskModule){. $taskModule;Disable-DreamSkinBackgroundTask (Split-Path $PSScriptRoot -Parent)}}
    catch{Write-Warning '后台任务未能移除，卸载会继续。'}
    $entriesModule=Join-Path (Split-Path $PSScriptRoot -Parent) 'engine/scripts/launch-entries.ps1'
    $linksLeft=0
    if(Test-Path -LiteralPath $entriesModule){
      . (Join-Path (Split-Path $PSScriptRoot -Parent) 'engine/scripts/common-windows.ps1')
      try{. $entriesModule;$linksLeft=[int](Restore-DreamSkinLaunchEntries (Split-Path $PSScriptRoot -Parent))}
      catch{$linksLeft=1}
    }
    . (Join-Path (Split-Path $PSScriptRoot -Parent) 'engine/scripts/theme-windows.ps1')
    $install=Split-Path $PSScriptRoot -Parent
    Remove-DynamicUninstallUpdateCache -InstallRoot $install
    if($MediaCache -eq 'Account' -and $env:LOCALAPPDATA){
      Remove-DynamicUninstallMediaCache -ProfileRoot (Join-Path $env:LOCALAPPDATA 'CodexPage')
      Remove-DynamicStartupProfile $env:LOCALAPPDATA
    }elseif($MediaCache -eq 'Isolated'){
      Remove-DynamicUninstallMediaCache -ProfileRoot (Join-Path $install 'test-profile')
    }
    # The installer continues and tells which shortcuts may need attention.
    if($linksLeft){exit 3}
    exit 0
  }catch{
    $cause=$_.Exception
    while($cause){if($cause -is [OperationCanceledException]){exit 2};$cause=$cause.InnerException}
    # The installer presents a single error; user cancellation stays silent.
    Write-Output $_.Exception.Message
    exit 1
  }
}
