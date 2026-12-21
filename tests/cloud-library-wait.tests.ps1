$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia $repo
. (Join-Path $repo 'scripts/wallpaper-library.ps1')
. (Join-Path $repo 'scripts/cloud-catalog.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ('cloud-lock-'+[guid]::NewGuid().ToString('N'))
$null=[IO.Directory]::CreateDirectory($root)
try{
  $thumb=Join-Path $repo 'engine/assets/demo-background.png'
  $sha=Get-DynamicFileSha256 $thumb
  $entry=@{Name='fixture';Kind='Image';Extension='png';Size=(Get-Item $thumb).Length;Sha256=$sha;ThumbnailPath=$thumb;ThumbnailSha256=$sha}
  $paths=Get-DynamicCloudPaths $root
  $download=Join-Path $paths.Downloads ($sha+'.png')
  [IO.File]::WriteAllText((Join-Path $root 'cloud-service.override.json'),'{"baseUrl":"http://127.0.0.1:10999"}')
  $body={
    param($repo,$root,$entry,$stage,$cancel)
    $ErrorActionPreference='Stop'
    $script:DynamicCloudCancellation=$cancel
    . (Join-Path $repo 'scripts/media.ps1');Initialize-DynamicMedia $repo
    . (Join-Path $repo 'scripts/wallpaper-library.ps1')
    . (Join-Path $repo 'scripts/cloud-catalog.ps1')
    function Get-DynamicCloudEntries {return $entry}
    function Invoke-DynamicCloudRequest {throw 'Unexpected network access'}
    Save-DynamicCloudWallpaper $root $repo $entry.Id {
      param($m)
      if($m -like '@cloud-progress:*:99'){$stage.Ready.Set()}
      if($m -like '@cloud-progress:*:100'){$stage.Completed++}
    }
  }
  foreach($case in 'wait','cancel'){
    $entry.Id=[guid]::NewGuid().ToString('N')
    [IO.File]::Copy($thumb,$download,$true)
    $stage=[hashtable]::Synchronized(@{Ready=[Threading.ManualResetEventSlim]::new($false);Completed=0})
    $cancel=[hashtable]::Synchronized(@{Cancel=$false})
    $worker=[PowerShell]::Create()
    try{
      $null=$worker.AddScript($body.ToString()).AddArgument($repo).AddArgument($root).AddArgument($entry).AddArgument($stage).AddArgument($cancel)
      $script:pending=$null
      Invoke-DynamicWallpaperLock $root {
        $script:pending=$worker.BeginInvoke()
        if(!$stage.Ready.Wait(60000)){throw "Transfer never reached verification: $($worker.Streams.Error)"}
        if($case -eq 'wait'){
          if($script:pending.AsyncWaitHandle.WaitOne(12500)){
            $null=$worker.EndInvoke($script:pending)
            throw 'Library lock was bypassed'
          }
        }else{
          $cancel.Cancel=$true
          if(!$script:pending.AsyncWaitHandle.WaitOne(2500)){throw 'Library lock wait cannot be cancelled'}
        }
        if($stage.Completed -or (Test-Path (Join-Path $root ('wallpaper-library/items/'+$entry.Id)))){throw 'Published before lock acquisition'}
      }
      if(!$script:pending.AsyncWaitHandle.WaitOne(30000)){throw 'Did not resume after application released the library'}
      if($case -eq 'wait'){
        $null=$worker.EndInvoke($script:pending)
        $item=Get-DynamicWallpaperItem $root $entry.Id
        if($stage.Completed -ne 1 -or !$item.IsAvailable -or (Get-DynamicFileSha256 $item.MediaPath) -cne $sha){throw 'Verified download was not installed exactly once'}
      }else{
        try{$null=$worker.EndInvoke($script:pending);throw 'Cancelled lock wait succeeded'}catch{
          if($_.Exception.GetBaseException() -isnot [OperationCanceledException]){throw}
        }
        if(!(Test-Path $download)){throw 'Cancelled request lost verified cache'}
      }
    }finally{$worker.Dispose();$stage.Ready.Dispose()}
  }
  'PASS verified cloud item waits beyond 10s, imports once after unlock and cancels without losing the download'
}finally{
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'cloud-lock-'),[StringComparison]::OrdinalIgnoreCase)){
    Remove-Item -LiteralPath $root -Recurse -Force
  }
}
