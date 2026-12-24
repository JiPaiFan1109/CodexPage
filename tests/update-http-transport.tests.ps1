$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
. (Join-Path $repo 'scripts/app-update.ps1')
. (Join-Path $repo 'scripts/update-ui.ps1')
$listener=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0)
$listener.Start();$port=$listener.LocalEndpoint.Port
$server=[PowerShell]::Create();$serverRunspace=[RunspaceFactory]::CreateRunspace();$serverRunspace.Open();$server.Runspace=$serverRunspace
$serverBody={param($Listener)
  $client=$Listener.AcceptTcpClient()
  try{
    $stream=$client.GetStream();$reader=[IO.StreamReader]::new($stream)
    while($null -ne ($line=$reader.ReadLine())){if($line.Length -eq 0){break}}
    $reply=[Text.Encoding]::ASCII.GetBytes("HTTP/1.1 403 Forbidden`r`nContent-Length: 0`r`nConnection: close`r`n`r`n")
    $stream.Write($reply,0,$reply.Length);$stream.Flush()
  }finally{$client.Dispose()}
}
$null=$server.AddScript($serverBody.ToString()).AddArgument($listener);$serverAsync=$server.BeginInvoke()
$target=Join-Path ([IO.Path]::GetTempPath()) ('update-forbidden-'+[guid]::NewGuid().ToString('N'))
try{
  $caught=$null
  try{Receive-DynamicUpdateFile ('http://127.0.0.1:'+$port+'/denied') $target 1024}catch{$caught=$_.Exception}
  if(-not $caught -or (Get-DynamicUpdateHttpStatus $caught) -ne 403){throw 'Real HTTP 403 was not preserved through GetResponse wrappers'}
  if((Get-DynamicUpdateFailureMessage $caught) -notmatch '请稍后重试'){throw 'Transport message lost the useful error'}
  if(Test-Path $target){throw 'Failed download left a payload'}
  $null=$server.EndInvoke($serverAsync)
}finally{
  $listener.Stop();$server.Dispose();$serverRunspace.Dispose()
  Remove-Item -LiteralPath $target -Force -ErrorAction SilentlyContinue
}
# Interrupted transfers. The only change to the real function: accept this loopback address.
$definition=(Get-Command Receive-DynamicUpdateFile).Definition
$patched=$definition.Replace("`$response.ResponseUri.Scheme -ne 'https' -or ",'')
if($patched -ceq $definition){throw 'The https condition of the download was not found'}
Set-Item function:Receive-DynamicLoopbackFile ([scriptblock]::Create($patched))
$payload=[byte[]]::new(1200000);[Random]::new(7).NextBytes($payload)
$cut=700000
$interruptedServer={param($Listener,$Payload,$Cut,$Plan,$Requests)
  foreach($step in $Plan){
    $client=$Listener.AcceptTcpClient()
    try{
      $stream=$client.GetStream();$reader=[IO.StreamReader]::new($stream);$from=0
      while($null -ne ($line=$reader.ReadLine())){
        if($line.Length -eq 0){break}
        if($line -match '^Range: bytes=(\d+)-$'){$from=[int]$Matches[1]}
      }
      $Requests.Enqueue($from)
      $end=$Payload.Length
      $head=switch($step){
        'cut' {$from=0;$end=$Cut;"200 OK`r`nContent-Length: $($Payload.Length)"}
        'range' {"206 Partial Content`r`nContent-Range: bytes $from-$($end-1)/$end`r`nContent-Length: $($end-$from)"}
        'whole' {$from=0;"200 OK`r`nContent-Length: $end"}
        'elsewhere' {"206 Partial Content`r`nContent-Range: bytes 0-$($end-1)/$end`r`nContent-Length: $($end-$from)"}
        'missing' {$from=$end;"404 Not Found`r`nContent-Length: 0"}
        'fault' {$from=$end;"503 Service Unavailable`r`nContent-Length: 0"}
      }
      $bytes=[Text.Encoding]::ASCII.GetBytes("HTTP/1.1 $head`r`nConnection: close`r`n`r`n")
      $stream.Write($bytes,0,$bytes.Length);$stream.Write($Payload,$from,$end-$from);$stream.Flush()
    }catch [IO.IOException]{}finally{$client.Dispose()}
  }
}
function Invoke-InterruptedDownload {
  param([string[]]$Plan,[switch]$Once,[switch]$CancelWhileWaiting)
  $listener=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,0);$listener.Start()
  $requests=[Collections.Concurrent.ConcurrentQueue[int]]::new()
  $space=[RunspaceFactory]::CreateRunspace();$space.Open();$worker=[PowerShell]::Create();$worker.Runspace=$space
  $null=$worker.AddScript($interruptedServer.ToString()).AddArgument($listener).AddArgument($payload).AddArgument($cut).AddArgument($Plan).AddArgument($requests)
  $file=Join-Path ([IO.Path]::GetTempPath()) ('update-interrupted-'+[guid]::NewGuid().ToString('N'))
  $script:pauses=0;$script:reports=[Collections.Generic.List[string]]::new();$failure=$null;$same=$false
  $script:DynamicUpdateCancellation=@{Cancel=$false;Request=$null}
  function Start-Sleep {param($Milliseconds) $script:pauses++;if($CancelWhileWaiting){$script:DynamicUpdateCancellation.Cancel=$true}}
  try{
    $null=$worker.BeginInvoke()
    try{Receive-DynamicLoopbackFile ('http://127.0.0.1:'+$listener.LocalEndpoint.Port+'/setup.exe') $file $payload.Length {param($Text)$script:reports.Add($Text)} -Resume:(!$Once)}
    catch{$failure=$_.Exception}
    $left=Test-Path -LiteralPath $file
    if($left){$same=[Linq.Enumerable]::SequenceEqual([IO.File]::ReadAllBytes($file),$payload)}
    return [pscustomobject]@{Failure=$failure;Left=$left;Same=$same;Requests=@($requests.ToArray());Pauses=$script:pauses;Reports=$script:reports.ToArray()}
  }finally{
    $script:DynamicUpdateCancellation=$null
    $listener.Stop();$worker.Dispose();$space.Dispose()
    Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue
  }
}
$run=Invoke-InterruptedDownload @('cut','range')
if($run.Failure -or -not $run.Same){throw ('A dropped download was not completed: '+$run.Failure)}
if($run.Requests.Count -ne 2 -or $run.Requests[1] -le 0 -or $run.Requests[1] -gt $cut){throw 'The second request did not ask for the missing part'}
if(-not ($run.Reports -match '^连接中断，正在继续下载… \d+%$')){throw 'The interruption was not shown'}
$run=Invoke-InterruptedDownload @('cut','whole')
if($run.Failure -or -not $run.Same){throw 'A server without range support must be able to start over'}
$run=Invoke-InterruptedDownload @('fault','range')
if($run.Requests.Count -ne 2){throw 'A temporary server fault was not retried'}
$run=Invoke-InterruptedDownload @('cut','fault','range')
$said=@($run.Reports -match '^连接中断')
if($said.Count -ne 2 -or $said[0] -match ' 0%$' -or $said[1] -cne $said[0]){throw ('A second interruption must not say that everything starts again: '+($said -join ' / '))}
$run=Invoke-InterruptedDownload @('cut','elsewhere')
if(-not $run.Failure -or $run.Left){throw 'Bytes from another position were accepted'}
$run=Invoke-InterruptedDownload @('cut','missing','range')
if((Get-DynamicUpdateHttpStatus $run.Failure) -ne 404 -or $run.Requests.Count -ne 2 -or $run.Left){throw 'A definite refusal was retried or left a payload'}
$run=Invoke-InterruptedDownload (@('cut')*9)
if(-not $run.Failure -or $run.Left -or $run.Requests.Count -ne 5){throw ('Endless interruptions must end after five requests: '+$run.Requests.Count)}
if($run.Failure.Message -notmatch '检查网络'){throw ('The final failure lost its advice: '+$run.Failure.Message)}
$run=Invoke-InterruptedDownload @('cut','range') -CancelWhileWaiting
if($run.Failure -isnot [OperationCanceledException] -and $run.Failure.GetBaseException() -isnot [OperationCanceledException]){throw 'Cancelling while waiting was ignored'}
if($run.Pauses -ne 1 -or $run.Requests.Count -ne 1 -or $run.Left){throw 'Cancelling while waiting was delayed or left a payload'}
$run=Invoke-InterruptedDownload @('cut','range') -Once
if($run.Requests.Count -ne 1){throw 'Small files without an exact size must not be retried'}
function Update-DynamicManagerButtons {}
. (Join-Path $repo 'scripts/skin-manager.ps1')
$window=New-DynamicSkinManagerWindow
$controls=@{}
foreach($match in [regex]::Matches([IO.File]::ReadAllText((Join-Path $repo 'scripts/skin-manager.xaml')),'x:Name="([^"]+)"')){$name=$match.Groups[1].Value;$controls[$name]=$window.FindName($name)}
function Update-DynamicManagerButtons {}
$worker=[PowerShell]::Create();$runspace=[RunspaceFactory]::CreateRunspace();$runspace.Open();$worker.Runspace=$runspace
$null=$worker.AddScript('$e=[Net.WebException]::new("Forbidden");$e.Data["UpdateHttpStatus"]=403;throw $e')
$async=$worker.BeginInvoke()
while(-not $async.IsCompleted){Start-Sleep -Milliseconds 10}
$timer=[pscustomobject]@{};$timer|Add-Member ScriptMethod Stop {}
$script:SkinManager=@{Window=$window;UpdateQueue=[Collections.Concurrent.ConcurrentQueue[string]]::new();UpdateAsync=$async;UpdateWorker=$worker;UpdateRunspace=$runspace;UpdateTimer=$timer;UpdateOperation='Check';UpdateManual=$true;Controls=$controls}
Complete-DynamicUpdateWork
if($controls.ConfirmationMessage.Text -notmatch '请稍后重试' -or $controls.ConfirmationMessage.Text -match 'GetResponse|EndInvoke|403'){throw 'UI exposed the technical exception instead of useful guidance'}
if($controls.ConfirmationOverlay.Visibility -ne 'Visible' -or $controls.ConfirmAcceptButton.Content -ne '重新检查'){throw 'Failed update check needs a persistent retry action'}
$window.Close()
'PASS real HTTP 403 transport, interrupted downloads, cleanup and actual worker-to-UI readable error propagation'
