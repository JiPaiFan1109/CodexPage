$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/skin-manager.ps1')
Add-Type -AssemblyName WindowsBase
$root=Join-Path ([IO.Path]::GetTempPath()) ('cloud-close-'+[guid]::NewGuid().ToString('N'))
$failures=@()
try{
  foreach($kind in 'Refresh','Download'){
    $state=Join-Path $root $kind
    $null=[IO.Directory]::CreateDirectory($state)
    $listener=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0)
    $listener.Start()
    $url='http://127.0.0.1:'+$listener.LocalEndpoint.Port
    [IO.File]::WriteAllText((Join-Path $state 'cloud-service.override.json'),(@{baseUrl=$url}|ConvertTo-Json))
    $script:SkinManager=@{ModuleRoot=(Join-Path $repo 'scripts');StateRoot=$state;InstallRoot=$repo;Controls=@{WallpaperList=@{}}
      CloudQueue=[Collections.Generic.List[string]]::new();CloudProgress=@{};CloudTimer=[Windows.Threading.DispatcherTimer]::new()}
    $id=([IO.File]::ReadAllText((Join-Path $repo 'engine/assets/default-wallpapers/manifest.json'))|ConvertFrom-Json).items[0].id
    if($kind -eq 'Download'){$script:SkinManager.CloudQueue.Add($id)}
    $client=$job=$null
    try{
      Start-DynamicCloudJob $kind
      $job=$script:SkinManager.CloudJob
      if(!$job){throw 'Cloud worker did not start'}
      $watch=[Diagnostics.Stopwatch]::StartNew()
      while(!$listener.Pending() -and $watch.Elapsed.TotalSeconds -lt 45 -and !$job.Async.IsCompleted){Start-Sleep -Milliseconds 25}
      if(!$listener.Pending()){throw "No loopback request from $kind ($($job.Worker.Streams.Error))"}
      $client=$listener.AcceptTcpClient()
      if($kind -eq 'Download'){
        $headers=[Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Length: 4096`r`n`r`nx")
        $client.GetStream().Write($headers,0,$headers.Length)
        $watch.Restart()
        while(!(Get-ChildItem $state -File -Recurse -Filter '*.part') -and $watch.Elapsed.TotalSeconds -lt 10){Start-Sleep -Milliseconds 30}
        if(!(Get-ChildItem $state -File -Recurse -Filter '*.part')){throw 'The stalled read did not reach the part file'}
      }
      $watch.Restart()
      Stop-DynamicManagerWorkers
      if($watch.Elapsed.TotalSeconds -ge 2 -or !$job.Async.AsyncWaitHandle.WaitOne(4000)){$failures+=$kind}
      if($script:SkinManager.CloudJob -or $script:SkinManager.CloudTimer.IsEnabled){throw 'Cloud UI still running'}
    }finally{
      if($client){$client.Dispose()};$listener.Stop()
      if($job){$job.Worker.Dispose();$job.Runspace.Dispose()}
    }
  }
  if($failures.Count){throw ('Closing left a live cloud request in '+($failures -join ', '))}
  # An exception containing Chinese text may still expose system diagnostics or a private URL.
  function Show-DynamicManagerToast {param($Message,$Kind);$script:shown=$Message}
  foreach($failureKind in 'private','outage'){
    $worker=[PowerShell]::Create()
    $space=[RunspaceFactory]::CreateRunspace();$space.Open();$worker.Runspace=$space
    $script:shown=$null
    if($failureKind -eq 'private'){
      $null=$worker.AddScript("throw '暂时无法连接云端，系统错误 https://private.invalid/?password=123'")
    }else{
      $null=$worker.AddScript({
        $error503=[InvalidOperationException]::new('Diagnostic details only')
        $error503.Data['UpdateHttpStatus']=503
        throw $error503
      }.ToString())
    }
    $script:SkinManager.CloudJob=@{Kind='Download';Id=$id;Worker=$worker;Runspace=$space;Async=$worker.BeginInvoke();Queue=[Collections.Concurrent.ConcurrentQueue[string]]::new()}
    if(!$script:SkinManager.CloudJob.Async.AsyncWaitHandle.WaitOne(15000)){throw 'Error fixture timed out'}
    Complete-DynamicCloudWork
    if($script:shown -match 'private|password|系统错误|Diagnostic' -or $script:shown -notmatch '重试'){throw 'Raw cloud error escaped into the toast'}
    if($failureKind -eq 'outage' -and ($script:shown -match '更新' -or $script:shown -notmatch '云端|壁纸')){throw "Wallpaper failure misidentified: $script:shown"}
  }
  'PASS manager close aborts both a stalled cloud catalog response and a blocked download stream'
}finally{
  if([IO.Path]::GetFullPath($root).StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'cloud-close-'),[StringComparison]::OrdinalIgnoreCase)){
    Remove-Item -LiteralPath $root -Recurse -Force
  }
}
