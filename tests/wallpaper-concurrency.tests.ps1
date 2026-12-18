$ErrorActionPreference='Stop'
$repo=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia -InstallRoot $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ('wallpaper-concurrency-'+[guid]::NewGuid().ToString('N'))
$processes=@()
try{
  [IO.Directory]::CreateDirectory($root)|Out-Null
  Add-Type -AssemblyName System.Drawing
  $source=Join-Path $root 'source.png';$bitmap=New-Object Drawing.Bitmap 8,8
  try{$bitmap.Save($source,[Drawing.Imaging.ImageFormat]::Png)}finally{$bitmap.Dispose()}
  $item=(Import-DynamicWallpaper $source Image $root).Item
  $child=Join-Path $root 'worker.ps1'
  [IO.File]::WriteAllText($child,@'
param($Repo,$Root,$Id,$Mode,$Source)
$ErrorActionPreference='Stop'
try{
. (Join-Path $Repo 'scripts/media.ps1');Initialize-DynamicMedia -InstallRoot $Repo
. (Join-Path $Repo 'scripts/wallpaper-library.ps1')
if($Mode -eq 'Import'){
  Import-DynamicWallpaper $Source Image $Root|Out-Null
}elseif($Mode -eq 'Apply'){
  Use-DynamicWallpaper $Root $Id {
    [IO.File]::WriteAllText((Join-Path $Root 'locked'),'yes')
    $deadline=[datetime]::UtcNow.AddSeconds(50)
    while(![IO.File]::Exists((Join-Path $Root 'contended'))){
      if([datetime]::UtcNow -gt $deadline){throw 'Delete did not encounter the held lock'}
      Start-Sleep -Milliseconds 50
    }
  }|Out-Null
}else{
  # Prove contention before allowing Apply to finish. Process startup time can
  # otherwise exceed the old two-second sleep and accidentally test serial use.
  try{Invoke-DynamicWallpaperLock $Root -TimeoutMilliseconds 0 -Action {throw 'Apply did not hold the library lock'}}
  catch [TimeoutException]{[IO.File]::WriteAllText((Join-Path $Root 'contended'),'yes')}
  try{Remove-DynamicWallpaper $Root $Id;[IO.File]::WriteAllText((Join-Path $Root 'result'),'deleted')}
  catch{
    if($_.Exception.Message -notlike '*当前壁纸*'){throw}
    [IO.File]::WriteAllText((Join-Path $Root 'result'),'blocked')
  }
}
}catch{
  [IO.File]::WriteAllText((Join-Path $Root ($Mode+'.err')),($_.Exception.Message+' '+$_.ScriptStackTrace))
  throw
}
'@,(New-Object Text.UTF8Encoding($true)))
  foreach($mode in @('Apply','Delete')){
    if($mode -eq 'Delete'){
      $deadline=[datetime]::UtcNow.AddSeconds(60)
      while(-not (Test-Path -LiteralPath (Join-Path $root 'locked'))){
        if($processes[0].HasExited){
          $detail=Get-Content -LiteralPath (Join-Path $root 'Apply.err') -First 2 -Encoding UTF8 -ErrorAction SilentlyContinue
          throw ('Apply exited before acquiring the lock: '+($detail -join ' '))
        }
        if([datetime]::UtcNow -gt $deadline){throw 'Apply never acquired lock'}
        Start-Sleep -Milliseconds 100
      }
    }
    $arguments=@('-NoProfile','-ExecutionPolicy','RemoteSigned','-File',(ConvertTo-DreamSkinProcessArgument $child),'-Repo',(ConvertTo-DreamSkinProcessArgument $repo),'-Root',(ConvertTo-DreamSkinProcessArgument $root),'-Id',$item.Id,'-Mode',$mode)
    $processes+=Start-Process powershell.exe -ArgumentList $arguments -WindowStyle Hidden -PassThru
  }
  foreach($process in $processes){
    if(-not $process.WaitForExit(65000)){throw 'Concurrent operation timed out'}
    if($process.ExitCode -ne 0){
      $errors=Get-ChildItem -LiteralPath $root -Filter '*.err' | ForEach-Object {[IO.File]::ReadAllText($_.FullName)}
      throw ('Concurrent worker failed: '+($errors -join ' '))
    }
  }
  if([IO.File]::ReadAllText((Join-Path $root 'result')) -ne 'blocked' -or -not(Test-Path -LiteralPath $item.MediaPath)){throw 'Concurrent deletion removed applying wallpaper'}
  $dedup=Join-Path $root 'concurrent-imports'
  for($attempt=0;$attempt -lt 2;$attempt++){
    $arguments=@('-NoProfile','-ExecutionPolicy','RemoteSigned','-File',(ConvertTo-DreamSkinProcessArgument $child),'-Repo',(ConvertTo-DreamSkinProcessArgument $repo),'-Root',(ConvertTo-DreamSkinProcessArgument $dedup),'-Mode','Import','-Source',(ConvertTo-DreamSkinProcessArgument $source))
    $processes+=Start-Process powershell.exe -ArgumentList $arguments -WindowStyle Hidden -PassThru
  }
  foreach($process in $processes){if(-not $process.WaitForExit(30000)){throw 'Concurrent import timed out'};if($process.ExitCode -ne 0){throw 'Concurrent import worker failed'}}
  if(@(Get-DynamicWallpaperItems $dedup).Count -ne 1){throw 'Concurrent imports saved duplicate content'}
  'PASS: two processes serialize apply/delete and recheck current selection after lock acquisition'
}finally{
  foreach($process in $processes){if(-not $process.HasExited){$process.Kill();$process.WaitForExit()};$process.Dispose()}
  if(Test-Path $root){Remove-Item -LiteralPath $root -Recurse -Force}
}
