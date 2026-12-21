param([string]$ArchivePath)
if(-not $ArchivePath){Write-Output 'SKIP media acquisition integration: pass -ArchivePath with pinned upstream ZIP';exit 0}
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'support/media-runtime-cleanup.ps1')
$repo=Split-Path $PSScriptRoot -Parent
$prepare=Join-Path $repo 'scripts/prepare-media-tools.ps1'
$root=Join-Path ([IO.Path]::GetTempPath()) ('media-download-test-'+[guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($root)
function Assert($ok,$message){if(-not $ok){throw $message}}
try{
  $bad=Join-Path $root 'bad.zip';[IO.File]::WriteAllText($bad,'corrupted')
  $target=Join-Path $root 'MediaTools/ffmpeg-8.1'
  $unrelated=Join-Path $root 'unrelated';[void][IO.Directory]::CreateDirectory($unrelated)
  $keep=Join-Path $unrelated 'keep.txt';[IO.File]::WriteAllText($keep,'user data')
  $protected=$false;try{$null=& $prepare -Destination $unrelated -ArchivePath $ArchivePath}catch{$protected=$true}
  Assert ($protected -and [IO.File]::ReadAllText($keep) -eq 'user data') 'Repair replaced an unrelated directory'
  $rejected=$false
  try{& $prepare -Destination $target -ArchivePath $bad}catch{$rejected=$_.Exception.Message -like '*SHA256 mismatch*'}
  Assert $rejected 'Corrupt archive was not rejected'
  Assert (-not (Test-Path $target)) 'Failure published a partial runtime'
  Assert (@(Get-ChildItem $root -Directory -Recurse -Filter 'download-*').Count -eq 0) 'Failed download staging leaked'
  $null=& $prepare -Destination $target -ArchivePath $ArchivePath
  Assert (Test-Path (Join-Path $target 'bin/ffprobe.exe')) 'Verified runtime missing'
  $before=(Get-Item (Join-Path $target 'bin/ffmpeg.exe')).LastWriteTimeUtc
  $null=& $prepare -Destination $target -ArchivePath $bad
  Assert ((Get-Item (Join-Path $target 'bin/ffmpeg.exe')).LastWriteTimeUtc -eq $before) 'Cache was not reused'
  $versionOutput=& (Join-Path $target 'bin/ffmpeg.exe') -version
  $versionOutput|Select-Object -First 1
  Assert ($LASTEXITCODE -eq 0) 'Downloaded runtime cannot execute'
  $probePath=Join-Path $target 'bin/ffprobe.exe'
  $probeSize=(Get-Item $probePath).Length
  [IO.File]::WriteAllBytes($probePath,[byte[]]@(1,2,3))
  $rejected=$false
  try{$null=& $prepare -Destination $target -ArchivePath $bad}catch{$rejected=$true}
  Assert ($rejected -and (Test-Path $probePath)) 'Failed repair destroyed old cache'
  # Simulate a damaged cache with an unrelated file. The old directory must stay intact.
  $extra=Join-Path $target 'keep[1].txt'
  [IO.File]::WriteAllText($extra,'keep my file')
  . (Join-Path $repo 'scripts/user-messages.ps1')
  $refused=$false
  try{$null=& $prepare -Destination $target -ArchivePath $ArchivePath}catch{
    $refused=$_.Exception.Message -like '*转换工具目录中含其他文件*' -and (Get-DynamicUserFailure $_.Exception Import).Code -eq 'D12-cache'
  }
  Assert ($refused -and [IO.File]::ReadAllText($extra) -ceq 'keep my file' -and (Get-Item $probePath).Length -eq 3) 'Repair lost an unrelated file'
  [IO.File]::Delete($extra)
  'PASS repair refuses a damaged cache with unrelated files'
  # Real-time scanners keep a program open after its first run. Hold one old file
  # well past the unpacking, so replacing the cache has to wait for it.
  $scanned=[IO.File]::Open((Join-Path $target 'LICENSE.txt'),'Open','Read','ReadWrite')
  $scanner=[PowerShell]::Create();$null=$scanner.AddScript('param($handle) Start-Sleep -Seconds 15;$handle.Dispose()').AddArgument($scanned)
  $scanning=$scanner.BeginInvoke()
  try{$null=& $prepare -Destination $target -ArchivePath $ArchivePath}
  finally{$null=$scanner.EndInvoke($scanning);$scanner.Dispose();$scanned.Dispose()}
  Assert ((Get-Item $probePath).Length -eq $probeSize) 'Truncated executable was not repaired'
  $global:MediaDownloadPin=Get-Content (Join-Path $repo 'scripts/ffmpeg-runtime.json') -Raw|ConvertFrom-Json
  $global:downloadRequests=@()
  function Invoke-WebRequest {param($Uri,$OutFile,[switch]$UseBasicParsing,$TimeoutSec)
    $global:downloadRequests+=$Uri
    throw 'expired pin'
  }
  function Invoke-RestMethod {param($Uri,$TimeoutSec)
    $global:downloadRequests+=$Uri
    throw 'Unexpected alternative download'
  }
  $expired=Join-Path $root 'expired'
  $failed=$false;try{$null=& $prepare -Destination $expired}catch{$failed=$true}
  Assert ($failed -and !(Test-Path -LiteralPath $expired) -and $global:downloadRequests.Count -eq 1 -and $global:downloadRequests[0] -ceq $global:MediaDownloadPin.url) 'Expired pin must fail closed without discovery or fallback'
  function Invoke-WebRequest {param($Uri,$OutFile,[switch]$UseBasicParsing,$TimeoutSec);[IO.File]::WriteAllText($OutFile,'partial');throw 'network lost'}
  function Invoke-RestMethod {param($Uri,$TimeoutSec);throw 'offline'}
  $offline=Join-Path $root 'offline'
  $failed=$false;try{$null=& $prepare -Destination $offline}catch{$failed=$true}
  Assert ($failed -and -not (Test-Path $offline) -and @(Get-ChildItem $root -Directory -Filter 'download-*').Count -eq 0) 'Network failure leaked partial runtime'
  # Prove that the real, byte-verified distribution can still be reclaimed.
  . (Join-Path $repo 'engine/scripts/theme-windows.ps1')
  . (Join-Path $repo 'scripts/media-tools.ps1')
  . (Join-Path $repo 'scripts/uninstall-app.ps1')
  $cache=$target
  $extra=Join-Path $cache 'keep.txt'
  [IO.File]::WriteAllText($extra,'keep')
  Remove-DynamicUninstallMediaCache -ProfileRoot $root
  Assert ([IO.File]::ReadAllText($extra) -ceq 'keep' -and [IO.File]::Exists("$cache\bin\ffmpeg.exe")) 'Extended distribution removed'
  [IO.File]::Delete($extra)
  $license=Join-Path $cache 'LICENSE.txt'
  $original=[IO.File]::ReadAllBytes($license)
  [IO.File]::AppendAllText($license,'edited fixture')
  Remove-DynamicUninstallMediaCache -ProfileRoot $root
  Assert ([IO.File]::Exists($license) -and [IO.File]::Exists("$cache\bin\ffmpeg.exe")) 'Edited distribution removed'
  [IO.File]::WriteAllBytes($license,$original)
  Remove-DynamicUninstallMediaCache -ProfileRoot $root
  Assert (![IO.Directory]::Exists((Split-Path $cache -Parent))) 'Verified converter was not reclaimed'
  'PASS modified files are preserved and the exact pinned converter is removed'
  'PASS verified acquisition, corrupt archive rejection, cache repair while a file is scanned, failed repair preservation, interrupted network cleanup, cache reuse and fail-closed expired pin'
}finally{
  Remove-MediaRuntimeFixture -Root $root
}
