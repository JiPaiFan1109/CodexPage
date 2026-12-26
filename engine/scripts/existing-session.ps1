# Discover only ports advertised by verified Codex executables, never scan arbitrary ports.
function Wait-DreamSkinExistingEndpoint {
  param([object]$Codex,[object[]]$Processes,[int]$PreferredPort,[switch]$RequirePreferred,
    [int]$WaitMilliseconds=4000)
  $deadline=[datetime]::UtcNow.AddMilliseconds($WaitMilliseconds)
  do {
    $endpoint=Get-DreamSkinExistingEndpoint -Codex $Codex -Processes $Processes -PreferredPort $PreferredPort -RequirePreferred:$RequirePreferred
    if($null -ne $endpoint){return $endpoint}
    $advertised=@($Processes | Where-Object {
      (Test-DreamSkinPathEqual $_.ExecutablePath $Codex.Executable) -and
      $_.CommandLine -match '--remote-debugging-port(?:=|\s+)\d+'
    })
    # The list is a snapshot. Nobody has to wait for a window that was closed again.
    if($WaitMilliseconds -gt 4000 -and $advertised.Count -and
       -not @($advertised | Where-Object { Get-Process -Id ([int]$_.ProcessId) -ErrorAction SilentlyContinue }).Count){return $null}
    if(-not $advertised.Count -or [datetime]::UtcNow -ge $deadline){return $null}
    Start-Sleep -Milliseconds 200
  } while($true)
}

# Codex answered a moment ago. A busy computer can miss one question, so ask again while its port is still taken.
# WaitMilliseconds: no further question after that. The last one can take three seconds more.
function Wait-DreamSkinKnownEndpoint {
  param([int]$Port,[object]$Codex,[int]$WaitMilliseconds,[string]$BrowserId)
  $deadline=[datetime]::UtcNow.AddMilliseconds($WaitMilliseconds)
  while($true){
    $identity=Get-DreamSkinVerifiedCdpIdentity -Port $Port -Codex $Codex
    # What was decided so far was about the one before.
    if($null -ne $identity -and $BrowserId -and $identity.BrowserId -cne $BrowserId){
      throw (New-DreamSkinStartException -Category 'cdp-endpoint-unavailable' -Message 'Codex 刚刚重新打开过，已保留窗口；请重试。')
    }
    if($null -ne $identity -or [datetime]::UtcNow -ge $deadline -or (Test-DreamSkinPortAvailable -Port $Port)){return $identity}
    Start-Sleep -Milliseconds 200
  }
}

function Get-DreamSkinExistingEndpoint {
  param([object]$Codex,[object[]]$Processes,[int]$PreferredPort,[switch]$RequirePreferred)
  $candidates=@()
  foreach($process in @(Get-DreamSkinCodexMainProcesses -Processes $Processes)){
    if(-not(Test-DreamSkinPathEqual $process.ExecutablePath $Codex.Executable)){continue}
    $match=[regex]::Match([string]$process.CommandLine,'(?:^|\s)"?--remote-debugging-port(?:=|\s+)([0-9]{4,5})"?(?=\s|$)')
    if(-not $match.Success){continue}
    $candidatePort=[int]$match.Groups[1].Value
    if($candidatePort -lt 1024 -or $candidatePort -gt 65535){continue}
    if(@($candidates|Where-Object Port -eq $candidatePort).Count){continue}
    $identity=Get-DreamSkinVerifiedCdpIdentity -Port $candidatePort -Codex $Codex
    if($null -ne $identity){$candidates += [pscustomobject]@{Port=$candidatePort;Identity=$identity;ProcessId=$process.ProcessId}}
  }
  $preferred=@($candidates|Where-Object Port -eq $PreferredPort)
  if($preferred.Count -eq 1){return $preferred[0]}
  if($RequirePreferred){return $null}
  if($candidates.Count -eq 1){return $candidates[0]}
  if($candidates.Count -gt 1){throw '发现多个独立的 Codex 壁纸连接，无法确定目标；已保留所有窗口，请明确选择连接端口。'}
  return $null
}
