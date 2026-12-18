# Local development files may carry private fields. Construct a new document,
# accepting a client credential solely from the explicit build input.
function Write-DynamicReleaseClientConfig {
  param([string]$Source,[string]$Destination,[string]$ClientKey)
  try{
    $config=[IO.File]::ReadAllText($Source)|ConvertFrom-Json -ErrorAction Stop
    if($config.v -ne 1 -or $config.urls -isnot [array] -or !$config.urls.Count){throw 'format'}
    foreach($item in $config.urls){
      if($item -isnot [string]){throw 'url'}
      $url=[uri]$item
      if(!$url.IsAbsoluteUri -or $url.Scheme -ne 'https' -or $url.UserInfo -or $url.Query -or $url.Fragment -or $url.AbsolutePath -cne '/'){throw 'url'}
    }
    $safe=[ordered]@{v=1;urls=@($config.urls)}
    if($ClientKey){
      if($ClientKey -cnotmatch '\A[A-Za-z0-9_-]{20,128}\z'){throw 'format'}
      $safe.key=$ClientKey
    }
  }catch{
    # Never include a parse error with raw input in build logs.
    throw 'Invalid MineCodex service configuration.'
  }
  [IO.File]::WriteAllText($Destination,($safe|ConvertTo-Json -Depth 4),[Text.UTF8Encoding]::new($false))
}
