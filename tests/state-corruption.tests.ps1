$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
. (Join-Path $PSScriptRoot '../engine/scripts/multi-instance.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ('corrupt-state-'+[guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($root)
$state=Join-Path $root 'state.json'
$status=Join-Path $root 'multi-instance-status.json'
try{
  Write-DreamSkinRecoveryIntent $root @{port=9345;browserId='intent';injectorPid=123}
  foreach($file in $state,$status){
    foreach($content in '{"port":93','[]','null','123','',$(if($file -eq $state){'{"port":12}'}else{'{"Workers":"bad"}'})){
      [IO.File]::WriteAllText($file,$content)
      $stream=[IO.File]::Open($file,'Open','ReadWrite','None')
      $threw=$false
      try{
        if($file -eq $state){$null=Read-DreamSkinState $file}else{Remove-DreamSkinOrphanWatchers $root}
      }catch{$threw=$true}finally{$stream.Dispose()}
      if(!$threw -or !(Test-Path -LiteralPath $file)){throw 'Transient read fault treated as corruption'}
      $archives=@(Get-ChildItem -LiteralPath $root -Filter '*.corrupt-*.json').Count
      foreach($attempt in 1,2){
        if($file -eq $state){
          if($null -ne (Read-DreamSkinState $file)){throw 'Bad state accepted'}
        }else{Remove-DreamSkinOrphanWatchers $root -TargetPort 9345 -TargetBrowserId 'fixture'}
      }
      if((Test-Path -LiteralPath $file) -or @(Get-ChildItem -LiteralPath $root -Filter '*.corrupt-*.json').Count -ne ($archives+1)){throw 'Archive lost or duplicated'}
      if((Read-DreamSkinRecoveryIntent $root).browserId -cne 'intent'){throw 'Recovery intent lost'}
    }
  }
  foreach($bad in @('{}','{"unknown":123}','{"injectorStartedAt":"not a timestamp","port":9345}','{"videoPid":"bad"}',('{' + (' ' * 1MB) + '}'))){
    [IO.File]::WriteAllText($state,$bad)
    if((Read-DreamSkinState $state) -or (Test-Path -LiteralPath $state)){throw ('Invalid state retained for '+$bad.Substring(0,[Math]::Min(100,$bad.Length)))}
  }
  Write-DreamSkinState $status @{Workers=@(@{Port=9345;Id=987;StartedAt='invalid';BrowserId='fixture'})}
  if((Read-DreamSkinStateDocument $status -InstanceStatus) -or (Test-Path -LiteralPath $status)){throw 'Invalid worker timestamp retained'}
  $stamp=[datetime]::UtcNow.ToString('o')
  Write-DreamSkinState $status @{Workers=@(@{Port=9345;Id=987;StartedAt=$stamp;BrowserId='fixture'})}
  if(!(Read-DreamSkinStateDocument $status -InstanceStatus)){throw 'Valid worker timestamp rejected'}
  Write-DreamSkinState $state @{port=9345;browserId='valid'}
  if((Read-DreamSkinState $state).browserId -ne 'valid'){throw 'Valid state lost'}
  'PASS truncated state/status, invalid schema, locked files, retry and durable recovery intent'
}finally{
  Remove-Item -LiteralPath $root -Recurse -Force
}
