# Only change the child process environment. Local editor and gallery fixtures bypass the proxy.
function Get-MineCodexSystemProxy {
  param([Uri]$Target)
  return [Net.WebRequest]::GetSystemWebProxy().GetProxy($Target)
}

function Set-MineCodexWorkerProxy {
  param([Diagnostics.ProcessStartInfo]$StartInfo,[string]$WorkerFile,[string]$StateRoot)
  $variables=$StartInfo.EnvironmentVariables
  $variables['NODE_USE_ENV_PROXY']='1'
  if(!$variables['HTTPS_PROXY']){
    # Resolve PAC for the actual service. Respect the worker's state override first.
    $target=$null
    foreach($file in @((Join-Path $StateRoot 'minecodex/cloud.json'),(Join-Path (Split-Path $WorkerFile -Parent) 'cloud.json'))){
      try{
        $config=[IO.FileInfo]::new($file)
        if(!$config.Exists -or $config.Length -gt 16KB -or ($config.Attributes -band [IO.FileAttributes]::ReparsePoint)){continue}
        $urls=([IO.File]::ReadAllText($file)|ConvertFrom-Json -ErrorAction Stop).urls
        foreach($url in @($urls|Select-Object -First 4)){
          $uri=$null
          if(![Uri]::TryCreate($url,[UriKind]::Absolute,[ref]$uri) -or $uri.UserInfo -or $uri.Query -or $uri.Fragment){continue}
          if($uri.Scheme -eq 'https' -or ($uri.IsLoopback -and $uri.Scheme -eq 'http')){$target=$uri;break}
        }
      }catch{}
      if($target){break}
    }
    if($target -and !$target.IsLoopback){
      try{
        $proxy=Get-MineCodexSystemProxy $target
        if($proxy -and $proxy -ne $target -and $proxy.Scheme -in 'http','https'){
          $variables['HTTPS_PROXY']=$proxy.Scheme+'://'+$proxy.Authority
        }
      }catch{}
    }
  }
  $exclude=@(([string]$variables['NO_PROXY']) -split ','|Where-Object {$_})
  $variables['NO_PROXY']=($exclude+@('127.0.0.1','localhost','::1','[::1]')|Select-Object -Unique) -join ','
}
