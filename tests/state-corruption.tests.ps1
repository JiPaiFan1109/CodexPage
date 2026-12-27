$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
. (Join-Path $PSScriptRoot '../engine/scripts/multi-instance.ps1')
$root=Join-Path ([IO.Path]::GetTempPath()) ('corrupt-state-'+[guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($root)
$state=Join-Path $root 'state.json'
$status=Join-Path $root 'multi-instance-status.json'
try{
  $intent=Join-Path $root 'recovery-intent.json'
  foreach($file in $state,$intent){
    foreach($damaged in '{"broken"','{"port":9345,"browserId":true}','{"port":9345,"browserId":false}','{"port":9345,"browserId":42}','{"port":9345,"browserId":["fixture"]}','{"port":[9345],"browserId":"fixture"}'){
      [IO.File]::WriteAllText($file,$damaged)
      $failed=$false
      try{
        if($file -eq $state){$null=Read-DreamSkinState -Path $file -ReadOnly}
        else{$null=Read-DreamSkinRecoveryIntent -StateRoot $root -ReadOnly}
      }catch{$failed=$true}
      if(!$failed -or [IO.File]::ReadAllText($file) -cne $damaged -or [IO.Directory]::GetFiles($root).Count -ne 1){throw 'Read-only inspection accepted or changed a damaged session or intent'}
      [IO.File]::Delete($file)
    }
  }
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
  # Antivirus, backup and sync programs open the file for a moment. The new state has to
  # arrive afterwards, and a file that stays busy keeps its old content.
  $reader=[PowerShell]::Create();$opened=[Threading.ManualResetEventSlim]::new($false)
  try{
    $null=$reader.AddScript('param($Path,$Opened) $file=[IO.File]::Open($Path,"Open","Read","Read");try{$Opened.Set();[Threading.Thread]::Sleep(250)}finally{$file.Dispose()}').AddArgument($state).AddArgument($opened)
    $running=$reader.BeginInvoke()
    if(!$opened.Wait(5000)){throw 'The reader did not start'}
    Write-DreamSkinState $state @{port=9345;browserId='after-reader'}
    $null=$reader.EndInvoke($running)
  }finally{$reader.Dispose();$opened.Dispose()}
  if((Read-DreamSkinState $state).browserId -ne 'after-reader'){throw 'State lost behind a short reader'}
  $before=[IO.File]::ReadAllText($state);$failure=$null
  $held=[IO.File]::Open($state,'Open','Read','Read')
  $clock=[Diagnostics.Stopwatch]::StartNew()
  try{Write-DreamSkinState $state @{port=9345;browserId='never'}}catch{$failure=$_.Exception.GetBaseException()}finally{$held.Dispose()}
  if($failure -isnot [IO.IOException] -or $clock.ElapsedMilliseconds -gt 4000){throw 'A busy file must still be reported, and soon'}
  if([IO.File]::ReadAllText($state) -cne $before -or @(Get-ChildItem -LiteralPath $root -Force -Filter '.state.json.*').Count){throw 'A failed write changed the state or left files behind'}
  'PASS truncated state/status, invalid schema, locked files, retry and durable recovery intent'
}finally{
  Remove-Item -LiteralPath $root -Recurse -Force
}
