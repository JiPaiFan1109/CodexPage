param([switch]$MeasureOnly,[string]$MediaScriptPath)
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
if(-not $MediaScriptPath){$MediaScriptPath=Join-Path $repo 'scripts/media.ps1'}
. $MediaScriptPath;Initialize-DynamicMedia $repo
# Use the real transaction/filesystem with a fixture-specific lock, never the live engine.
$script:auditMutexName='Local\CodexPage.RollbackTest.'+[guid]::NewGuid().ToString('N')
function Enter-DreamSkinOperationLock {param($TimeoutMilliseconds);if($script:lockBusy){$script:lockWait=$TimeoutMilliseconds;throw (New-DreamSkinStartException -Category 'operation-busy' -Message 'Another Codex Dream Skin operation did not finish.')};$mutex=[Threading.Mutex]::new($false,$script:auditMutexName);[void]$mutex.WaitOne();return $mutex}
function Exit-DreamSkinOperationLock {param($Mutex);$Mutex.ReleaseMutex();$Mutex.Dispose()}
function Assert($ok,$message){if(-not $ok){throw $message}}
$root=Join-Path ([IO.Path]::GetTempPath()) ('rollback-cleanup-'+[guid]::NewGuid().ToString('N'))
try{
  [void][IO.Directory]::CreateDirectory($root)
  # The image is valid, with a deterministic 1 MiB payload to measure retained bytes.
  Add-Type -AssemblyName System.Drawing
  $image=Join-Path $root 'source.png';$bitmap=[Drawing.Bitmap]::new(16,16)
  try{$bitmap.Save($image,[Drawing.Imaging.ImageFormat]::Png)}finally{$bitmap.Dispose()}
  $stream=[IO.File]::OpenWrite($image);try{$stream.SetLength(1MB)}finally{$stream.Dispose()}
  $prepared=[pscustomobject]@{Kind='Image';Path=$image;Preview=$image;Size=(Get-Item $image).Length;Sha256=(Get-FileHash $image).Hash.ToLowerInvariant()}
  $state=Join-Path $root 'state'
  $watch=[Diagnostics.Stopwatch]::StartNew()
  for($i=0;$i -lt 10;$i++){Invoke-DynamicBackgroundTransaction $prepared $state {}}
  $watch.Stop()
  $backups=@(Get-ChildItem -LiteralPath $state -Directory -Filter 'media-rollback-*')
  $bytes=0L;foreach($backup in $backups){foreach($file in Get-ChildItem -LiteralPath $backup.FullName -File -Recurse){$bytes+=$file.Length}}
  [pscustomobject]@{Switches=10;SourceBytes=$prepared.Size;BackupCount=$backups.Count;RetainedBackupBytes=$bytes;ElapsedMs=$watch.ElapsedMilliseconds}|ConvertTo-Json -Compress
  if($MeasureOnly){return}
  Assert ($backups.Count -eq 0) 'Successful switches leak rollback snapshots'
  $old=[IO.File]::ReadAllText((Join-Path $state 'active-theme/theme.json'))
  $script:attempts=0
  try{Invoke-DynamicBackgroundTransaction $prepared $state {$script:attempts++;throw 'fixture apply failure'};throw 'Expected failure'}catch{Assert ($_.Exception.Message -match 'fixture apply failure') 'Unexpected failure'}
  Assert ($script:attempts -eq 2) 'Failure must attempt restoration'
  # Codex did not close although the user agreed, or Windows does not let anybody else open it.
  # Applying the old one would ask for the same restart again.
  foreach($reason in 'fixture: codex-close-failed','fixture: cdp-direct-access-denied'){
    $script:attempts=0;$failure=$null
    try{Invoke-DynamicBackgroundTransaction $prepared $state {$script:attempts++;throw $reason}}catch{$failure=$_}
    Assert ($script:attempts -eq 1 -and $failure.Exception.Message -eq $reason) "Asked for a restart $($script:attempts) times: $failure"
  }
  Assert (([IO.File]::ReadAllText((Join-Path $state 'active-theme/theme.json'))) -eq $old) 'Failure lost previous configuration'
  $failedBackups=@(Get-ChildItem -LiteralPath $state -Directory -Filter 'media-rollback-*')
  Assert ($failedBackups.Count -eq 0) 'A failed apply whose previous background was restored must not leave a duplicate snapshot'
  # A snapshot left by an apply whose restoration itself failed stays as evidence.
  $older=Join-Path $state ('media-rollback-'+[guid]::NewGuid().ToString('N'));[void][IO.Directory]::CreateDirectory($older)
  Invoke-DynamicBackgroundTransaction $prepared $state {}
  Assert ((Get-ChildItem -LiteralPath $state -Directory -Filter 'media-rollback-*').Count -eq 1) 'Success must not remove older recovery evidence'
  # A cleanup error must not turn a successful apply into a second apply/rollback.
  $cleanup=${function:Remove-DreamSkinManagedDirectoryVerified}
  try{
    function Remove-DreamSkinManagedDirectoryVerified {param($Path,$Root);throw 'fixture cleanup locked'}
    $script:attempts=0
    Invoke-DynamicBackgroundTransaction $prepared $state {$script:attempts++}
    Assert ($script:attempts -eq 1) 'Cleanup failure must not reapply or roll back'
  }finally{Set-Item Function:Remove-DreamSkinManagedDirectoryVerified $cleanup}
  # Another start can hold the lock for longer than anybody wants to wait. The first error
  # and the only copy of the previous wallpaper must survive that.
  . (Join-Path $repo 'scripts/user-messages.ps1')
  $known=@(Get-ChildItem -LiteralPath $state -Directory -Filter 'media-rollback-*'|ForEach-Object FullName)
  foreach($reason in [Exception]::new('fixture apply failure'),[OperationCanceledException]::new('fixture cancelled')){
    [IO.File]::WriteAllText((Join-Path $state 'active-theme/marker.txt'),'previous')
    $script:attempts=0;$failure=$null
    try{Invoke-DynamicBackgroundTransaction $prepared $state {$script:attempts++;$script:lockBusy=$true;throw $reason}}catch{$failure=$_}finally{$script:lockBusy=$false}
    $shown=Get-DynamicUserFailure $failure Apply
    Assert ($script:attempts -eq 1 -and $script:lockWait -ge 60000 -and $script:lockWait -le 120000) 'The previous wallpaper needs one bounded wait for the lock'
    Assert ($failure.Exception.Message -match $reason.Message -and $shown.Code -eq 'B08' -and !$shown.Cancelled) "The reason was lost: $($shown.Code) $($failure.Exception.Message)"
    $kept=@(Get-ChildItem -LiteralPath $state -Directory -Filter 'media-rollback-*'|Where-Object FullName -notin $known)
    Assert ($kept.Count -eq 1 -and [IO.File]::Exists((Join-Path $kept[0].FullName 'active-theme/marker.txt'))) 'The only copy of the previous wallpaper was lost'
    $known+=$kept[0].FullName
  }
  'PASS successful and restored backup cleanup, older evidence preservation and nonfatal cleanup failure'
}finally{
  if([IO.Path]::GetFullPath($root).StartsWith([IO.Path]::GetFullPath([IO.Path]::GetTempPath()),[StringComparison]::OrdinalIgnoreCase)){
    Remove-Item -LiteralPath $root -Recurse -Force
  }
}
