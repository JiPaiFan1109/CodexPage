. (Join-Path $PSScriptRoot 'loopback-http.ps1')
. (Join-Path $PSScriptRoot 'config-utf8.ps1')

# A native launcher can pass PowerShell 7's PSModulePath to Windows PowerShell.
# Pin the host's built-in Utility module: 5.1 implements Get-FileHash as a function.
# Global scope keeps its exported functions alive after media initialization returns.
Import-Module (Join-Path $PSHOME 'Modules/Microsoft.PowerShell.Utility/Microsoft.PowerShell.Utility.psd1') -Global -ErrorAction Stop

$script:DreamSkinStartResultCategories = @(
  'none',
  'cdp-launch-failed',
  'cdp-direct-access-denied',
  'cdp-endpoint-unavailable',
  'port-unavailable',
  'state-reconciliation-failed',
  'injector-start-failed',
  'renderer-verification-failed',
  'sign-in-required',
  'superseded',
  'restart-required',
  'cancelled',
  'operation-busy',
  'update-busy',
  'codex-close-failed',
  'restore-busy',
  'restore-inspection-failed',
  'restore-close-failed',
  'restore-cleanup-failed',
  'restore-session-uncertain',
  'restore-relaunch-failed',
  'internal-start-failure'
)
$script:DreamSkinStartAppearanceRecoveryStates = @(
  'not-needed',
  'retained',
  'restored',
  'conflict-preserved',
  'blocked',
  'preserved-rendered'
)

function New-DreamSkinStartException {
  param(
    [Parameter(Mandatory = $true)][string]$Category,
    [Parameter(Mandatory = $true)][string]$Message,
    [AllowNull()][System.Exception]$InnerException
  )
  if ($script:DreamSkinStartResultCategories -cnotcontains $Category -or $Category -ceq 'none') {
    throw 'Invalid Dream Skin start failure category.'
  }
  $exception = if ($null -ne $InnerException) {
    [System.InvalidOperationException]::new($Message, $InnerException)
  } else {
    [System.InvalidOperationException]::new($Message)
  }
  $exception.Data['DreamSkinStartCategory'] = $Category
  return $exception
}

function Get-DreamSkinStartFailureCategory {
  param(
    [Parameter(Mandatory = $true)][System.Exception]$Exception,
    [ValidateSet(
      'cdp-launch-failed', 'cdp-direct-access-denied', 'cdp-endpoint-unavailable',
      'port-unavailable', 'state-reconciliation-failed', 'injector-start-failed',
      'renderer-verification-failed', 'superseded', 'internal-start-failure'
    )]
    [string]$FallbackCategory = 'internal-start-failure'
  )
  $current = $Exception
  while ($null -ne $current) {
    $category = "$($current.Data['DreamSkinStartCategory'])"
    if ($script:DreamSkinStartResultCategories -ccontains $category -and $category -cne 'none') {
      return $category
    }
    $current = $current.InnerException
  }
  return $FallbackCategory
}

function Get-DreamSkinStartResultPath {
  param(
    [Parameter(Mandatory = $true)][string]$StateRoot,
    [Parameter(Mandatory = $true)][string]$Token
  )
  if ($Token -cnotmatch '\A[a-f0-9]{32}\z') {
    throw 'Dream Skin start result token is invalid.'
  }
  $root = [System.IO.Path]::GetFullPath($StateRoot)
  return Join-Path $root ('.start-result-' + $Token + '.json')
}

# A failure has a reason, a success has none. A wallpaper that is still to come waits for its window, or for
# somebody to sign in.
function Test-DreamSkinStartResultPair {
  param([string]$Outcome, [string]$Category)
  if ($Category -ceq 'sign-in-required') { return $Outcome -ceq 'pending' }
  return ($Outcome -ceq 'failure') -eq ($Category -cne 'none')
}

function Write-DreamSkinStartResult {
  param(
    [Parameter(Mandatory = $true)][string]$StateRoot,
    [Parameter(Mandatory = $true)][string]$Token,
    [Parameter(Mandatory = $true)][ValidateSet('success', 'failure', 'pending')][string]$Outcome,
    [Parameter(Mandatory = $true)][string]$Category,
    [Parameter(Mandatory = $true)][string]$AppearanceRecovery
  )
  if ($script:DreamSkinStartResultCategories -cnotcontains $Category -or
    $script:DreamSkinStartAppearanceRecoveryStates -cnotcontains $AppearanceRecovery -or
    -not (Test-DreamSkinStartResultPair $Outcome $Category)) {
    throw 'Dream Skin start result fields are invalid.'
  }
  $path = Get-DreamSkinStartResultPath -StateRoot $StateRoot -Token $Token
  [System.IO.Directory]::CreateDirectory([System.IO.Path]::GetFullPath($StateRoot)) | Out-Null
  if (Get-Command Assert-DreamSkinNoReparseComponents -ErrorAction SilentlyContinue) {
    Assert-DreamSkinNoReparseComponents -Path $path
  }
  $result = [ordered]@{
    schemaVersion = 1
    token = $Token
    outcome = $Outcome
    category = $Category
    appearanceRecovery = $AppearanceRecovery
  }
  $content = (($result | ConvertTo-Json -Compress) + "`r`n")
  if ($script:DreamSkinUtf8NoBom.GetByteCount($content) -gt 4096) {
    throw 'Dream Skin start result exceeded its fixed size limit.'
  }
  Write-DreamSkinUtf8FileAtomically -Path $path -Content $content -ExpectedBytes $null
}

function Read-DreamSkinStartResult {
  param(
    [Parameter(Mandatory = $true)][string]$StateRoot,
    [Parameter(Mandatory = $true)][string]$Token
  )
  $path = Get-DreamSkinStartResultPath -StateRoot $StateRoot -Token $Token
  if (Get-Command Assert-DreamSkinNoReparseComponents -ErrorAction SilentlyContinue) {
    Assert-DreamSkinNoReparseComponents -Path $path
  }
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
    throw 'Dream Skin start did not return a structured result.'
  }
  $stream = $null
  try {
    # Hold one non-writable, non-deletable handle from the size check through
    # the read. This prevents a path swap or growth between two file opens.
    $stream = [System.IO.FileStream]::new(
      $path,
      [System.IO.FileMode]::Open,
      [System.IO.FileAccess]::Read,
      [System.IO.FileShare]::Read
    )
    if ($stream.Length -le 0 -or $stream.Length -gt 4096) {
      throw 'Dream Skin start returned an invalid structured result size.'
    }
    $bytes = [byte[]]::new([int]$stream.Length)
    $offset = 0
    while ($offset -lt $bytes.Length) {
      $read = $stream.Read($bytes, $offset, $bytes.Length - $offset)
      if ($read -le 0) {
        throw 'Dream Skin start returned a truncated structured result.'
      }
      $offset += $read
    }
  } finally {
    if ($null -ne $stream) { $stream.Dispose() }
  }
  $json = ConvertFrom-DreamSkinUtf8Bytes -Bytes $bytes -Path $path
  try { $result = $json | ConvertFrom-Json -ErrorAction Stop } catch {
    throw 'Dream Skin start returned invalid structured result JSON.'
  }
  if ($null -eq $result -or $result -is [string] -or $result -is [array]) {
    throw 'Dream Skin start returned an invalid structured result object.'
  }
  $allowed = @('schemaVersion', 'token', 'outcome', 'category', 'appearanceRecovery')
  $properties = @($result.PSObject.Properties)
  if ($properties.Count -ne $allowed.Count) {
    throw 'Dream Skin start returned an unexpected structured result shape.'
  }
  foreach ($property in $properties) {
    if ($allowed -cnotcontains $property.Name) {
      throw 'Dream Skin start returned an unexpected structured result field.'
    }
  }
  if (($result.schemaVersion -isnot [int] -and $result.schemaVersion -isnot [long]) -or
    [int64]$result.schemaVersion -ne 1 -or
    $result.token -isnot [string] -or "$($result.token)" -cne $Token -or
    $result.outcome -isnot [string] -or
    @('success', 'failure', 'pending') -cnotcontains "$($result.outcome)" -or
    $result.category -isnot [string] -or
    $script:DreamSkinStartResultCategories -cnotcontains "$($result.category)" -or
    $result.appearanceRecovery -isnot [string] -or
    $script:DreamSkinStartAppearanceRecoveryStates -cnotcontains "$($result.appearanceRecovery)" -or
    -not (Test-DreamSkinStartResultPair $result.outcome $result.category)) {
    throw 'Dream Skin start returned invalid structured result values.'
  }
  return $result
}

# The log only helps to find faults. A start must not fail because it is busy.
function Write-DreamSkinVerifyLog {
  param([string]$Path, [AllowEmptyCollection()][object[]]$Output)
  try { Write-DreamSkinUtf8FileAtomically -Path $Path -Content (($Output -join "`r`n") + "`r`n") }
  catch { Write-Warning "Could not write the verification log: $($_.Exception.Message)" }
}

function Test-DreamSkinPendingVerificationOutput {
  param([AllowEmptyCollection()][object[]]$Output)
  try {
    $payload = ($Output -join "`n") | ConvertFrom-Json -ErrorAction Stop
    $targets = @($payload.targets)
    if ($targets.Count -eq 0) { return $false }
    foreach ($target in $targets) {
      $r = $target.result
      # A hidden, matching payload is prepared, not proof of visible playback.
      if ($r.installed -ne $true -or $r.stylePresent -ne $true -or
          $r.documentHidden -ne $true -or $r.documentVisibility -cne 'hidden' -or
          -not $r.expectedVersion -or $r.version -cne $r.expectedVersion -or
          -not $r.expectedRevision -or $r.revision -cne $r.expectedRevision -or
          -not $r.expectedThemeId -or $r.themeId -cne $r.expectedThemeId -or
          $r.businessClassPollution -ne 0 -or
          $r.readiness.structurePass -ne $true -or $r.readiness.viewportPass -ne $true) { return $false }
    }
    return $true
  } catch { return $false }
}

# Whether Codex shows the page on which somebody has to sign in. The wallpaper belongs to the main window, which
# comes after that.
function Test-DreamSkinSignInVerificationOutput {
  param([AllowEmptyCollection()][object[]]$Output)
  try { return (($Output -join "`n") | ConvertFrom-Json -ErrorAction Stop).signIn -eq $true } catch { return $false }
}

# Whether every window that was checked is out of sight, however far the wallpaper has got in there.
function Test-DreamSkinHiddenVerificationOutput {
  param([AllowEmptyCollection()][object[]]$Output)
  try {
    $targets = @((($Output -join "`n") | ConvertFrom-Json -ErrorAction Stop).targets)
    foreach ($target in $targets) {
      if ($target.result.documentHidden -ne $true -and $target.result.nativeWindow.state -cne 'minimized') { return $false }
    }
    return $targets.Count -gt 0
  } catch { return $false }
}

function Read-DreamSkinProgressMarker {
  param([string]$Path, [string]$Pattern)
  # Redirected output is open for writing. Only inspect complete ASCII records
  # from the last 4 KiB. A missing, rotating or locked log is not an apply error.
  try {
    if (![IO.File]::Exists($Path) -or ([IO.File]::GetAttributes($Path) -band [IO.FileAttributes]::ReparsePoint)) { return }
    $stream = [IO.File]::Open($Path, 'Open', 'Read', [IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete)
    try {
      $stream.Position = [Math]::Max([long]0, $stream.Length - 4096)
      $buffer = [byte[]]::new(4096)
      $count = $stream.Read($buffer, 0, $buffer.Length)
      $records = [regex]::Matches([Text.Encoding]::ASCII.GetString($buffer, 0, $count), "(?m)^$Pattern\r?\n")
      if ($records.Count) { return $records[$records.Count - 1] }
    } finally { $stream.Dispose() }
  } catch { }
}

function Read-DreamSkinVideoProgress {
  param([string]$Path, [string]$WatcherId)
  if ($WatcherId -cnotmatch '\A[0-9]{1,10}\z') { return }
  $record = Read-DreamSkinProgressMarker $Path "@video:${WatcherId}:(read|upload|attached):([0-9]{1,2}|100)"
  if ($record) {
    return [pscustomobject]@{ Phase=$record.Groups[1].Value; Percent=[int]$record.Groups[2].Value }
  }
}

function Get-DreamSkinMediaManagerMutexName {
  $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  return "Local\CodexDynamicSkin.$sid.MediaManager"
}

function Enter-DreamSkinOperationLock {
  param(
    [ValidateRange(0, 300000)]
    [int]$TimeoutMilliseconds = 20000
  )
  $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $mutex = [System.Threading.Mutex]::new($false, "Local\CodexDynamicSkin.$sid.Operation")
  $acquired = $false
  try {
    $acquired = $mutex.WaitOne(0)
    if (-not $acquired -and $TimeoutMilliseconds -gt 0) {
      Write-Host '正在等后台操作完成…'
      $acquired = $mutex.WaitOne($TimeoutMilliseconds)
    }
  } catch [System.Threading.AbandonedMutexException] {
    $acquired = $true
  }
  if (-not $acquired) {
    $mutex.Dispose()
    if ($TimeoutMilliseconds -eq 0) {
      throw (New-DreamSkinStartException -Category 'operation-busy' -Message 'Another Codex Dream Skin install, start, restore, or verify operation is already running.')
    }
    throw (New-DreamSkinStartException -Category 'operation-busy' -Message "Another Codex Dream Skin operation did not finish within $TimeoutMilliseconds ms.")
  }
  try{
    $root=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
    $gate=[IO.File]::Open((Join-Path $root '.update-gate'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::ReadWrite)
    $mutex|Add-Member -NotePropertyName UpdateGate -NotePropertyValue $gate -Force
  }catch{$mutex.ReleaseMutex();$mutex.Dispose();throw (New-DreamSkinStartException -Category 'update-busy' -Message 'CodexPage 正在更新，请等待安装完成后重试。')}
  return $mutex
}

function Exit-DreamSkinOperationLock {
  param([Parameter(Mandatory = $true)][System.Threading.Mutex]$Mutex)
  try { $Mutex.ReleaseMutex() } finally { if($Mutex.UpdateGate){$Mutex.UpdateGate.Dispose()};$Mutex.Dispose() }
}

function Assert-DreamSkinPort {
  param([Parameter(Mandatory = $true)][int]$Port)
  if ($Port -lt 1024 -or $Port -gt 65535) { throw "Port must be between 1024 and 65535: $Port" }
}

function Test-DreamSkinPathEqual {
  param([string]$Left, [string]$Right)
  if (-not $Left -or -not $Right) { return $false }
  try {
    # As Windows compares names of files. -ieq follows the rules of languages, where ss and the German sharp s are one.
    return [string]::Equals([System.IO.Path]::GetFullPath($Left).TrimEnd('\'), [System.IO.Path]::GetFullPath($Right).TrimEnd('\'), [StringComparison]::OrdinalIgnoreCase)
  } catch {
    return $false
  }
}

function Test-DreamSkinCommandLineToken {
  param([string]$CommandLine, [string]$Token)
  if (-not $CommandLine -or -not $Token) { return $false }
  if ($Token.StartsWith('--user-data-dir=')) { return Test-DreamSkinCodexSwitch $CommandLine $Token }
  $pattern = '(?i)(?:^|[\s"])' + [regex]::Escape($Token) + '(?=$|[\s"])'
  return [regex]::IsMatch($CommandLine, $pattern)
}

function Get-DreamSkinCodexMainProcesses {
  param([AllowEmptyCollection()][object[]]$Processes = @())
  $since = @{}
  foreach ($process in $Processes) {
    $processId = [int]$process.ProcessId
    if ($processId -gt 0) { $since[$processId] = $process.CreationDate }
  }
  return @($Processes | Where-Object {
    $parent = $since[[int]$_.ParentProcessId]
    # Older than its parent: that was another process with the same number. A helper also looks
    # older when the clock was set back after its Codex had started.
    -not $since.ContainsKey([int]$_.ParentProcessId) -or
      ($parent -is [datetime] -and $_.CreationDate -is [datetime] -and $_.CreationDate -lt $parent -and
        !(Test-DreamSkinHelperCommandLine $_.CommandLine))
  })
}

# Codex starts its helpers from its own program and tells each of them its type. Text within
# quotes, such as the name of a folder, does not count.
# Known: only the types that end together with their Codex. One that restarts it is none of them.
function Test-DreamSkinHelperCommandLine {
  param([string]$CommandLine, [switch]$Known)
  $type = if ($Known) { '(?:renderer|gpu-process|utility|crashpad-handler)(?=[\s"]|$)' }
  return $CommandLine -cmatch ('^(?:(?:[^"]*"[^"]*")*[^"]*\s)?"?--type=' + $type)
}

function Get-DreamSkinCodexInstanceStatus {
  param(
    [AllowEmptyCollection()][object[]]$Processes = @(),
    [Parameter(Mandatory = $true)][int]$Port,
    [Parameter(Mandatory = $true)][string]$ProfilePath
  )
  Assert-DreamSkinPort -Port $Port
  $profile = [System.IO.Path]::GetFullPath($ProfilePath)
  $managed = @()
  $foreign = @()
  foreach ($process in @(Get-DreamSkinCodexMainProcesses -Processes $Processes)) {
    $commandLine = "$($process.CommandLine)"
    $isManaged =
      (Test-DreamSkinCommandLineToken -CommandLine $commandLine -Token '--remote-debugging-address=127.0.0.1') -and
      (Test-DreamSkinCommandLineToken -CommandLine $commandLine -Token "--remote-debugging-port=$Port") -and
      (Test-DreamSkinCommandLineToken -CommandLine $commandLine -Token "--user-data-dir=$profile")
    if ($isManaged) { $managed += $process } else { $foreign += $process }
  }
  return [pscustomobject]@{
    Managed = @($managed)
    Foreign = @($foreign)
    IsExclusive = ($managed.Count -eq 1 -and $foreign.Count -eq 0)
  }
}

# The main process of the Codex that belongs to this installation, by its
# command line: loopback address, a port and the wallpaper profile.
function Get-DreamSkinManagedMain {
  param([string]$StateRoot, [AllowEmptyCollection()][object[]]$Processes)
  $profile = [IO.Path]::GetFullPath((Join-Path $StateRoot 'cdp-profile'))
  foreach ($process in @(Get-DreamSkinCodexMainProcesses $Processes)) {
    $line = "$($process.CommandLine)"
    if (Test-DreamSkinHelperCommandLine $line) { continue }
    $match = [regex]::Match($line, '(?:^|[\s"])--remote-debugging-port=(\d{4,5})(?=$|[\s"])')
    if (!$match.Success -or !(Test-DreamSkinCommandLineToken $line '--remote-debugging-address=127.0.0.1') -or
        !(Test-DreamSkinCommandLineToken $line "--user-data-dir=$profile")) { continue }
    $port = [int]$match.Groups[1].Value
    if ($port -ge 1024 -and $port -le 65535) { [pscustomobject]@{ Process = $process; Port = $port } }
  }
}

function Resolve-DreamSkinCodexCoexistenceAction {
  param(
    [Parameter(Mandatory = $true)][object]$Status,
    [switch]$RestartExisting,
    [switch]$PromptRestart,
    [Parameter(Mandatory = $true)][string]$Message
  )
  if (@($Status.Managed).Count -eq 0 -or [bool]$Status.IsExclusive) { return 'continue' }
  if ($RestartExisting) { return 'restart' }
  if ($PromptRestart) {
    if (Confirm-DreamSkinRestart -Message $Message) { return 'restart' }
    return 'cancel'
  }
  throw 'Dream Skin and another Codex profile are active. Close the other Codex window before continuing.'
}

function Get-DreamSkinCodexDebugArgumentStatus {
  param(
    [Parameter(Mandatory = $true)][AllowEmptyCollection()][object[]]$Processes,
    [Parameter(Mandatory = $true)][int]$Port
  )
  Assert-DreamSkinPort -Port $Port
  $flag = "--remote-debugging-port=$Port"
  $encodedFlag = [Uri]::EscapeDataString($flag)
  $sawReadableCommandLine = $false
  $sawProtocolRedirect = $false
  foreach ($process in $Processes) {
    $commandLine = "$($process.CommandLine)"
    if (-not $commandLine) { continue }
    $sawReadableCommandLine = $true
    $protocolPattern = '(?i)(?<!\S)"?(?<url>codex://[^\s"]*)"?'
    $protocolMatches = [regex]::Matches($commandLine, $protocolPattern)
    foreach ($protocolMatch in $protocolMatches) {
      $protocolArgument = $protocolMatch.Groups['url'].Value
      if ($protocolArgument.IndexOf($encodedFlag, [System.StringComparison]::OrdinalIgnoreCase) -ge 0 -or
        $protocolArgument.IndexOf($flag, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
        $sawProtocolRedirect = $true
      }
    }
    $rawArguments = [regex]::Replace($commandLine, $protocolPattern, ' ')
    if (Test-DreamSkinCommandLineToken -CommandLine $rawArguments -Token $flag) {
      return 'forwarded'
    }
  }
  if ($sawProtocolRedirect) { return 'protocol-redirected' }
  if ($sawReadableCommandLine) { return 'not-forwarded' }
  return 'uninspectable'
}

function ConvertTo-DreamSkinProcessArgument {
  param([Parameter(Mandatory = $true)][AllowEmptyString()][string]$Value)
  if ($Value.Contains('"')) { throw 'Process arguments containing a double quote are not supported.' }
  if ($Value.Length -eq 0) { return '""' }
  if ($Value -notmatch '\s') { return $Value }
  $escaped = [regex]::Replace($Value, '(\\+)$', '$1$1')
  return '"' + $escaped + '"'
}

function ConvertTo-DreamSkinArgumentLine {
  param([AllowEmptyCollection()][string[]]$Arguments = @())
  return (($Arguments | ForEach-Object { ConvertTo-DreamSkinProcessArgument -Value $_ }) -join ' ')
}

function Get-DreamSkinProcessExecutablePath {
  param([Parameter(Mandatory = $true)][object]$ProcessInfo)
  if ($ProcessInfo.ExecutablePath) { return "$($ProcessInfo.ExecutablePath)" }
  try {
    $process = Get-Process -Id ([int]$ProcessInfo.ProcessId) -ErrorAction Stop
    if ($process.Path) { return "$($process.Path)" }
    return "$($process.MainModule.FileName)"
  } catch {
    return $null
  }
}

# Windows PowerShell 5.1 promotes redirected native-command stderr lines to
# ErrorRecords; while $ErrorActionPreference is 'Stop' the first stderr line
# becomes a terminating NativeCommandError before the exit code can be read.
# Run the command with the preference relaxed and report output + exit code.
function Invoke-DreamSkinNative {
  param(
    [Parameter(Mandatory = $true)][string]$FilePath,
    [string[]]$ArgumentList = @(),
    [switch]$DiscardStderr
  )
  $previousPreference = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    if ($DiscardStderr) {
      $nativeOutput = @(& $FilePath @ArgumentList 2>$null)
    } else {
      $nativeOutput = @(& $FilePath @ArgumentList 2>&1)
    }
    $exitCode = $LASTEXITCODE
    $output = @($nativeOutput | ForEach-Object { "$_" })
    return [pscustomobject]@{ Output = $output; ExitCode = $exitCode }
  } finally {
    $ErrorActionPreference = $previousPreference
  }
}

function ConvertFrom-DreamSkinUtf8Base64 {
  param(
    [Parameter(Mandatory = $true)][AllowEmptyString()][string]$Value
  )
  try {
    $bytes = [Convert]::FromBase64String($Value.Trim())
    return ([System.Text.UTF8Encoding]::new($false, $true)).GetString($bytes)
  } catch {
    throw 'The native UTF-8 probe returned invalid data.'
  }
}

function Import-DreamSkinPowerShellSecurityModule {
  $command = Get-Command Get-AuthenticodeSignature -CommandType Cmdlet -ErrorAction SilentlyContinue
  if ($command) { return }
  try {
    Import-Module Microsoft.PowerShell.Security -ErrorAction Stop
  } catch {
    $modulePath = Join-Path $PSHOME 'Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1'
    if (-not (Test-Path -LiteralPath $modulePath -PathType Leaf)) {
      throw "PowerShell security module is unavailable: $($_.Exception.Message)"
    }
    Import-Module $modulePath -ErrorAction Stop
  }
  $command = Get-Command Get-AuthenticodeSignature -CommandType Cmdlet -ErrorAction SilentlyContinue
  if (-not $command) {
    throw 'PowerShell security module loaded, but Get-AuthenticodeSignature is unavailable.'
  }
}

function Assert-DreamSkinTrustedNodeImage {
  param([Parameter(Mandatory = $true)][string]$Path)

  # Runs BEFORE the binary is ever executed. Get-DreamSkinValidatedNodeRuntime
  # learns the runtime identity by executing Node, so any authenticity check placed
  # after that point would already have executed attacker-controlled code.
  Import-DreamSkinPowerShellSecurityModule
  $signature = Get-AuthenticodeSignature -LiteralPath $Path -ErrorAction Stop
  if ("$($signature.Status)" -ine 'Valid') {
    throw "The Node.js runtime is not validly signed: $Path ($($signature.Status))."
  }
  $subject = "$($signature.SignerCertificate.Subject)"
  # Publisher names observed on official Node.js builds. The subject is echoed
  # in the failure so an unexpected-but-legitimate publisher can be identified
  # and added deliberately, rather than the check being loosened blindly.
  if ($subject -notmatch '(?i)O=("?)(OpenJS Foundation|Node\.js Foundation|Microsoft Corporation|GitHub, Inc\.)') {
    throw "The Node.js runtime is signed by an unexpected publisher: $subject"
  }
}

function Get-DreamSkinValidatedNodeRuntime {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [int]$MinimumMajor = 22
  )
  $candidate = [System.IO.Path]::GetFullPath($Path)
  if (-not (Test-Path -LiteralPath $candidate -PathType Leaf)) {
    throw "Node.js runtime does not exist: $candidate"
  }
  Assert-DreamSkinTrustedNodeImage -Path $candidate
  # Get both fields from one signed process instead of starting Node twice.
  # The separator cannot occur in either a Node version or a Base64 path.
  $runtimeProbe = Invoke-DreamSkinNative -FilePath $candidate -ArgumentList @(
    '-e', "process.stdout.write(process.versions.node + '|' + Buffer.from(process.execPath, 'utf8').toString('base64'))"
  ) -DiscardStderr
  $fields = @(($runtimeProbe.Output -join '').Trim() -split '\|')
  if ($runtimeProbe.ExitCode -ne 0 -or $fields.Count -ne 2 -or -not $fields[0]) { throw 'The Node.js runtime could not be validated.' }
  $version = $fields[0]
  # Windows PowerShell 5.1 decodes redirected native stdout through the active
  # console code page. Node writes UTF-8, so a non-ASCII temporary path can be
  # corrupted before Test-Path sees it. Keep the transport ASCII-only and
  # decode the original UTF-8 bytes explicitly; never fall back to the
  # candidate when the identity probe is invalid.
  $encodedRuntimePath = $fields[1]
  $runtimePath = ''
  if ($encodedRuntimePath) {
    try {
      $runtimePath = ConvertFrom-DreamSkinUtf8Base64 -Value $encodedRuntimePath
    } catch {
      $runtimePath = ''
    }
  }
  $runtimePathExists = $false
  if ($runtimePath) {
    try { $runtimePathExists = Test-Path -LiteralPath $runtimePath -PathType Leaf } catch {}
  }
  if (-not $runtimePath -or -not $runtimePathExists) {
    $reason = 'path-not-found'
    if (-not $encodedRuntimePath) { $reason = 'empty-output' }
    elseif (-not $runtimePath) { $reason = 'invalid-output' }
    throw "The Node.js executable path could not be validated ($reason)."
  }
  $major = 0
  if (-not [int]::TryParse(($version -split '\.')[0], [ref]$major) -or $major -lt $MinimumMajor) {
    throw "Node.js $MinimumMajor or newer is required; found $version at $runtimePath."
  }
  return [pscustomobject]@{ Path = $runtimePath; Version = $version; Major = $major }
}

function Get-DreamSkinNodeRuntime {
  param([int]$MinimumMajor = 22)

  # The runtime that runs Safe CSS validation, theme-package validation, image
  # metadata limits and the injector must not be redirectable: anyone able to
  # write HKCU\Environment (no admin needed) could otherwise point every
  # validator at their own node.exe and bypass all of them at once. So there is
  # no environment-variable override -- macOS pins the same way, see
  # require_signed_node_runtime in macos/scripts/common-macos.sh.
  #
  # An installed engine always ships runtime\node\node.exe and must use it. The
  # repository source tree has no bundled copy (the installer downloads it), so
  # running the suite from source falls back to PATH -- but that candidate goes
  # through the exact same Authenticode gate, so a hostile node.exe on PATH is
  # rejected before it is ever executed.
  $runtimeRoot = Split-Path -Parent $PSScriptRoot
  $bundledNode = Join-Path $runtimeRoot 'runtime\node\node.exe'
  if (Test-Path -LiteralPath $bundledNode -PathType Leaf) {
    # One start asks three times and applying a wallpaper more often. Each answer
    # hashes 90 MB and runs Node, 2 to 3 s. Reuse it within this process while the
    # file is still the one that was checked. Nothing is remembered on disk.
    # The manager runs every operation in a new runspace, which shares only .NET data.
    $file = [IO.FileInfo]::new($bundledNode)
    $stamp = "$($file.FullName)|$($file.Length)|$($file.CreationTimeUtc.Ticks)|$($file.LastWriteTimeUtc.Ticks)|$MinimumMajor"
    $checked = [AppDomain]::CurrentDomain.GetData('CodexPage.CheckedNode') -as [string[]]
    if ($checked -and $checked.Count -eq 4 -and $checked[0] -ceq $stamp) {
      return [pscustomobject]@{ Path = $checked[1]; Version = $checked[2]; Major = [int]$checked[3] }
    }
    $runtime = Get-DreamSkinValidatedNodeRuntime -Path $bundledNode -MinimumMajor $MinimumMajor
    [AppDomain]::CurrentDomain.SetData('CodexPage.CheckedNode', [string[]]@($stamp, $runtime.Path, $runtime.Version, $runtime.Major))
    return $runtime
  }

  $command = Get-Command node.exe -ErrorAction SilentlyContinue
  if (-not $command) { $command = Get-Command node -ErrorAction SilentlyContinue }
  if (-not $command) {
    throw "The bundled Node.js runtime is missing ($bundledNode) and Node.js $MinimumMajor or newer was not found in PATH."
  }
  return Get-DreamSkinValidatedNodeRuntime -Path $command.Source -MinimumMajor $MinimumMajor
}

function ConvertTo-DreamSkinCodexInstall {
  param(
    [Parameter(Mandatory = $true)][object]$Package,
    [AllowNull()][object]$Manifest
  )
  if ("$($Package.Name)" -ine 'OpenAI.Codex' -or -not $Package.InstallLocation -or
    -not $Package.PackageFullName -or -not $Package.PackageFamilyName -or
    "$($Package.SignatureKind)" -ine 'Store' -or [bool]$Package.IsDevelopmentMode) {
    return $null
  }
  $packageRoot = "$($Package.InstallLocation)"
  $executable = Join-Path $packageRoot 'app\ChatGPT.exe'
  if (-not (Test-Path -LiteralPath $executable)) { return $null }
  try {
    if (-not $PSBoundParameters.ContainsKey('Manifest')) {
      $Manifest = Get-AppxPackageManifest -Package $Package -ErrorAction Stop
    }
    $applications = @($Manifest.Package.Applications.Application | Where-Object {
      "$($_.Executable)".Replace('/', '\') -ieq 'app\ChatGPT.exe'
    })
    # Codex 26.1215.5372 registers a second entry point (Skydive) on the same
    # executable, distinguished only by a fixed startup argument. Codex itself is
    # the entry without one. Never guess when that does not single out one entry.
    $applications = @($applications | Where-Object { [string]::IsNullOrWhiteSpace("$($_.Parameters)") })
    if ($applications.Count -gt 1) { $applications = @($applications | Where-Object { "$($_.Id)" -ceq 'App' }) }
    if ($applications.Count -ne 1) { return $null }
    $applicationId = "$($applications[0].Id)"
  } catch {
    return $null
  }
  $packageFamilyName = "$($Package.PackageFamilyName)"
  if ($packageFamilyName -cnotmatch '^[A-Za-z0-9._-]{1,128}$' -or
    $applicationId -cnotmatch '^[A-Za-z0-9._-]{1,64}$') {
    return $null
  }
  return [pscustomobject]@{
    PackageRoot = $packageRoot
    Executable = $executable
    Version = "$($Package.Version)"
    PackageFullName = "$($Package.PackageFullName)"
    PackageFamilyName = $packageFamilyName
    ApplicationId = $applicationId
    AppUserModelId = "$packageFamilyName!$applicationId"
    SignatureKind = "$($Package.SignatureKind)"
  }
}

function Get-DreamSkinRegisteredCodexInstalls {
  $packages = @()
  try { $packages = @(Get-AppxPackage -Name 'OpenAI.Codex' -ErrorAction Stop) } catch { }
  if($packages.Count -eq 0){
    # Use the same discovery for launch, restore and endpoint ownership checks.
    # Enumerating the current user's registrations also handles a failed name query.
    $packages = @(Get-AppxPackage -ErrorAction Stop | Where-Object Name -eq 'OpenAI.Codex')
  }
  $packages = @($packages | Sort-Object Version -Descending)
  $installs = @()
  foreach ($package in $packages) {
    $install = ConvertTo-DreamSkinCodexInstall -Package $package
    if ($null -ne $install) { $installs += $install }
  }
  return $installs
}

function Get-DreamSkinCodexInstall {
  $installs = @()
  $discoveryError=$null
  try { $installs = @(Get-DreamSkinRegisteredCodexInstalls) } catch { $discoveryError=$_.Exception.Message }
  if ($installs.Count -eq 0) {
    $manualPath = Join-Path (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) 'codex-manual.json'
    if (Test-Path -LiteralPath $manualPath -PathType Leaf) {
      try {
        $manual = Read-DreamSkinUtf8File -Path $manualPath | ConvertFrom-Json -ErrorAction Stop
        $candidate = "$($manual.Executable)"
        if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf)) {
          $packageFullName = "$($manual.PackageFullName)"
          $package = @(Get-AppxPackage -ErrorAction Stop | Where-Object PackageFullName -eq $packageFullName)
          foreach ($item in $package) {
            $install = ConvertTo-DreamSkinCodexInstall -Package $item
            if ($install -and (Test-DreamSkinPathEqual -Left $install.Executable -Right $candidate)) { return $install }
          }
        }
      } catch { }
    }
    if($discoveryError){throw ('无法读取当前 Windows 用户的 Codex 商店注册信息：'+$discoveryError)}
    throw '未找到当前 Windows 用户可用的官方 Codex 商店安装。请确认 Codex 已安装完成，并使用安装 Codex 的同一 Windows 账户运行。'
  }
  return $installs[0]
}

function Resolve-DreamSkinCodexManualSelection {
  param([Parameter(Mandatory = $true)][string]$Path)
  $selected = [IO.Path]::GetFullPath($Path)
  if (-not (Test-Path -LiteralPath $selected -PathType Leaf)) { throw '所选文件不存在，请重新选择 Codex 快捷方式或 ChatGPT.exe。' }
  $extension = [IO.Path]::GetExtension($selected).ToLowerInvariant()
  if ($extension -notin @('.lnk', '.exe')) { throw '请选择 Codex 快捷方式或 Codex 安装目录中的 ChatGPT.exe。' }
  $target = $selected
  $aumid = $null
  if ($extension -eq '.lnk') {
    # Store shortcuts often use a shell ID list rather than an EXE target.
    $appShell=$null;$folder=$null;$item=$null
    try {
      $appShell=New-Object -ComObject Shell.Application
      $folder=$appShell.Namespace((Split-Path $selected -Parent))
      $item=$folder.ParseName((Split-Path $selected -Leaf))
      $aumid=[string]$item.ExtendedProperty('System.AppUserModel.ID')
    } catch { } finally {
      foreach($com in @($item,$folder,$appShell)){if($null -ne $com -and [Runtime.InteropServices.Marshal]::IsComObject($com)){[void][Runtime.InteropServices.Marshal]::ReleaseComObject($com)}}
    }
    $shell = New-Object -ComObject WScript.Shell
    try {
      $shortcut = $shell.CreateShortcut($selected)
      $target = "$($shortcut.TargetPath)"
      $arguments = "$($shortcut.Arguments)"
      $aumidMatch = [regex]::Match($arguments, '(?i)(?:shell:AppsFolder\\)?(?<id>OpenAI\.Codex_[A-Za-z0-9]+!\w+)')
      if ($aumidMatch.Success) { $aumid = $aumidMatch.Groups['id'].Value }
    } finally {
      if($shortcut){[void][Runtime.InteropServices.Marshal]::ReleaseComObject($shortcut)}
      [Runtime.InteropServices.Marshal]::ReleaseComObject($shell) | Out-Null
    }
  }
  $installs = @(Get-DreamSkinRegisteredCodexInstalls)
  if ($aumid) {
    $match = @($installs | Where-Object AppUserModelId -ceq $aumid)
    if ($match.Count -eq 1) { return $match[0] }
  }
  if ($target) {
    $match = @($installs | Where-Object { Test-DreamSkinPathEqual -Left $_.Executable -Right $target })
    if ($match.Count -eq 1) { return $match[0] }
  }
  throw '无法验证所选文件属于官方 OpenAI Codex 商店包。请重新选择 Codex 快捷方式或其 ChatGPT.exe。'
}

function Write-DreamSkinManualCodexSelection {
  param([Parameter(Mandatory = $true)][string]$StateRoot,[Parameter(Mandatory = $true)][object]$Install)
  if (-not $Install.Executable -or -not $Install.PackageFullName -or -not $Install.AppUserModelId) { throw '所选 Codex 身份不完整。' }
  $root = [IO.Path]::GetFullPath($StateRoot)
  Ensure-DreamSkinManagedDirectory -Path $root -Root $root
  $path = Join-Path $root 'codex-manual.json'
  $payload = [pscustomobject]@{Executable="$($Install.Executable)";PackageFullName="$($Install.PackageFullName)";AppUserModelId="$($Install.AppUserModelId)";SavedAtUtc=[datetime]::UtcNow.ToString('o')}
  Write-DreamSkinUtf8FileAtomically -Path $path -Content (($payload | ConvertTo-Json -Compress) + "`r`n")
  return $Install
}

function Initialize-DreamSkinPackageLauncher {
  if ('CodexDynamicSkin.PackageLauncher' -as [type]) { return }
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

namespace CodexDynamicSkin {
  [Flags]
  internal enum ActivateOptions : uint {
    None = 0
  }

  [ComImport]
  [Guid("2e941141-7f97-4756-ba1d-9decde894a3d")]
  [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  internal interface IApplicationActivationManager {
    [PreserveSig]
    int ActivateApplication(
      [MarshalAs(UnmanagedType.LPWStr)] string appUserModelId,
      [MarshalAs(UnmanagedType.LPWStr)] string arguments,
      ActivateOptions options,
      out uint processId);
  }

  [ComImport]
  [Guid("45ba127d-10a8-46ea-8ab7-56ea9078943c")]
  internal class ApplicationActivationManager {}

  public static class PackageLauncher {
    public static uint Launch(string appUserModelId, string arguments) {
      var manager = (IApplicationActivationManager)new ApplicationActivationManager();
      try {
        uint processId;
        int result = manager.ActivateApplication(
          appUserModelId,
          arguments ?? string.Empty,
          ActivateOptions.None,
          out processId);
        Marshal.ThrowExceptionForHR(result);
        return processId;
      } finally {
        if (Marshal.IsComObject(manager)) Marshal.FinalReleaseComObject(manager);
      }
    }
  }
}
'@
}

# Records that CodexPage itself opened Codex without the wallpaper connection
# (restore, a failed start, an unavailable Steam source). The launch guard
# leaves such a launch alone instead of replacing it again.
function Write-DreamSkinNativeLaunchMarker {
  try {
    $stateRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
    if (-not (Test-Path -LiteralPath (Join-Path $stateRoot 'installed-files.json') -PathType Leaf)) { return }
    $content = @{ At = [datetime]::UtcNow.ToString('o'); ProcessId = $PID } | ConvertTo-Json -Compress
    Write-DreamSkinUtf8FileAtomically -Path (Join-Path $stateRoot 'native-launch.json') -Content $content
  } catch { }
}

function Start-DreamSkinCodex {
  param(
    [Parameter(Mandatory = $true)][object]$Codex,
    [AllowEmptyCollection()][string[]]$Arguments = @()
  )
  $appUserModelId = "$($Codex.AppUserModelId)"
  if ($appUserModelId -cnotmatch '^[A-Za-z0-9._-]{1,128}![A-Za-z0-9._-]{1,64}$') {
    throw 'The registered Codex AppUserModelId is unavailable or invalid.'
  }
  Initialize-DreamSkinPackageLauncher
  $argumentLine = ConvertTo-DreamSkinArgumentLine -Arguments $Arguments
  if (-not @($Arguments | Where-Object { "$_" -like '--remote-debugging-port=*' }).Count) { Write-DreamSkinNativeLaunchMarker }
  $processId = [CodexDynamicSkin.PackageLauncher]::Launch($appUserModelId, $argumentLine)
  if ($processId -le 0) { throw 'Windows did not return a Codex process ID after package activation.' }
  return $processId
}

function Test-DreamSkinOrdinarySession {
  param([AllowEmptyCollection()][object[]]$Processes)
  $main = @(Get-DreamSkinCodexMainProcesses -Processes $Processes)
  # A foreign profile or an ambiguous process tree is not safe to reactivate.
  return ($main.Count -eq 1 -and ![string]::IsNullOrWhiteSpace($main[0].CommandLine) -and
    $main[0].CommandLine -notmatch '(?i)--(?:remote-debugging|user-data-dir|profile-directory|type[= ])')
}

# Preserve a deliberate pause and an existing ordinary instance on simple opens.
function Open-DreamSkinNativeShortcut {
  param(
    [Parameter(Mandatory)][object]$Codex,
    [Parameter(Mandatory)][AllowEmptyCollection()][object[]]$Processes,
    [bool]$Paused
  )
  if (!$Processes.Count) {
    if (!$Paused) { return $false }
  } elseif (!(Test-DreamSkinOrdinarySession -Processes $Processes)) { return $false }
  $null = Start-DreamSkinCodex -Codex $Codex
  return $true
}

function Assert-DreamSkinCodexDirectLaunchTarget {
  param([Parameter(Mandatory = $true)][object]$Codex)
  $expectedExecutable = if ($Codex.PackageRoot) {
    Join-Path "$($Codex.PackageRoot)" 'app\ChatGPT.exe'
  } else {
    $null
  }
  $expectedAppUserModelId = if ($Codex.PackageFamilyName -and $Codex.ApplicationId) {
    "$($Codex.PackageFamilyName)!$($Codex.ApplicationId)"
  } else {
    $null
  }
  if ("$($Codex.SignatureKind)" -ine 'Store' -or -not $Codex.PackageFullName -or
    -not $expectedExecutable -or -not $expectedAppUserModelId -or
    "$($Codex.AppUserModelId)" -cne $expectedAppUserModelId -or
    -not (Test-DreamSkinPathEqual -Left "$($Codex.Executable)" -Right $expectedExecutable) -or
    -not (Test-Path -LiteralPath $expectedExecutable -PathType Leaf)) {
    throw 'Direct launch requires the exact executable from the validated OpenAI.Codex Store package.'
  }
}

function Start-DreamSkinCodexDirect {
  param(
    [Parameter(Mandatory = $true)][object]$Codex,
    [Parameter(Mandatory = $true)][AllowEmptyCollection()][string[]]$Arguments
  )
  Assert-DreamSkinCodexDirectLaunchTarget -Codex $Codex
  $argumentLine = ConvertTo-DreamSkinArgumentLine -Arguments $Arguments
  # Start-Process would not tell that Windows refused it, as Windows 10 does with a program of the Store.
  $process = [Diagnostics.Process]::Start([Diagnostics.ProcessStartInfo]::new("$($Codex.Executable)", $argumentLine))
  try {
    if ($process.Id -le 0) { throw 'Windows did not return a Codex process ID after direct launch.' }
    return $process.Id
  } finally {
    $process.Dispose()
  }
}

function Get-DreamSkinDirectLaunchFailureKind {
  param([Parameter(Mandatory = $true)][System.Exception]$Exception)
  $current = $Exception
  while ($null -ne $current) {
    if ($current -is [System.UnauthorizedAccessException] -or
      ($current -is [System.ComponentModel.Win32Exception] -and $current.NativeErrorCode -eq 5) -or
      $current.HResult -eq -2147024891) {
      return 'access-denied'
    }
    $current = $current.InnerException
  }
  return 'start-failed'
}

function Wait-DreamSkinCodexDebugArgumentStatus {
  param(
    [Parameter(Mandatory = $true)][object]$Codex,
    [Parameter(Mandatory = $true)][int]$Port,
    [int]$TimeoutSeconds = 5
  )
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  $lastStatus = 'uninspectable'
  do {
    $processes = @(Get-DreamSkinCodexProcesses -Codex $Codex)
    $lastStatus = Get-DreamSkinCodexDebugArgumentStatus -Processes $processes -Port $Port
    if ($lastStatus -in @('forwarded', 'protocol-redirected')) { return $lastStatus }
    if ((Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 200 }
  } while ((Get-Date) -lt $deadline)
  return $lastStatus
}

function Write-DreamSkinActivationNote {
  # The launcher opens Codex by activation. Where that loses the connection
  # arguments, it leaves the start to these scripts, until an update helps.
  param([Parameter(Mandatory = $true)][string]$StateRoot, $Launch, [string]$Executable)
  $note = Join-Path $StateRoot 'activation-arguments-dropped.txt'
  try {
    if ($Launch.Strategy -eq 'direct-store-executable') { [IO.File]::WriteAllText($note, $Executable) }
    elseif ($Launch.ArgumentStatus -eq 'forwarded') { [IO.File]::Delete($note) }
  } catch { }
}

function Start-DreamSkinCodexForDebugging {
  param(
    [Parameter(Mandatory = $true)][object]$Codex,
    [Parameter(Mandatory = $true)][AllowEmptyCollection()][string[]]$Arguments,
    [Parameter(Mandatory = $true)][int]$Port,
    [AllowEmptyCollection()][int[]]$PreserveProcessIds,
    [switch]$InteractiveRetry
  )
  $preservedProcessIds = if ($PSBoundParameters.ContainsKey('PreserveProcessIds')) {
    @($PreserveProcessIds)
  } else {
    @(Get-DreamSkinCodexProcesses -Codex $Codex | ForEach-Object { [int]$_.ProcessId })
  }
  $activationStarted = [datetime]::UtcNow
  $packageProcessId = Start-DreamSkinCodex -Codex $Codex -Arguments $Arguments
  $packageStatus = Wait-DreamSkinCodexDebugArgumentStatus -Codex $Codex -Port $Port
  if ($packageStatus -notin @('protocol-redirected','not-forwarded')) {
    return [pscustomobject]@{
      ProcessId = $packageProcessId
      Strategy = 'package-activation'
      ArgumentStatus = $packageStatus
      PackageArgumentStatus = $packageStatus
    }
  }

  try {
    # Store activation may have opened a usable native window. Never let a
    # failed argument probe close other instances or silently discard input.
    # One of them can be new: after a restart, Skydive opens an ordinary Codex as well.
    # Only the activated process and its helpers are looked at, everything else stays.
    $new = @(Get-DreamSkinCodexProcessesExcept -Codex $Codex -PreserveProcessIds $preservedProcessIds)
    $activated = @{}
    foreach ($item in $new) { if ([int]$item.ProcessId -eq $packageProcessId) { $activated[[int]$item.ProcessId] = $item.CreationDate } }
    $targets = @(Select-DreamSkinApprovedProcesses -Processes $new -Approved $activated)
    $preservedProcessIds = @($preservedProcessIds) + @($new | Where-Object { $targets -notcontains $_ } | ForEach-Object { [int]$_.ProcessId })
    if ($targets.Count) {
      $main = @(Get-DreamSkinCodexMainProcesses -Processes $targets)
      if ($main.Count -ne 1 -or [int]$main[0].ProcessId -ne $packageProcessId -or
          $main[0].CreationDate -isnot [datetime] -or
          $main[0].CreationDate.ToUniversalTime() -lt $activationStarted.AddMilliseconds(-1) -or
          !(Test-DreamSkinPathEqual $main[0].ExecutablePath $Codex.Executable)) {
        throw 'The activation process changed. Preserve all windows.'
      }
      $created = $main[0].CreationDate.ToUniversalTime()
      $visible = @($targets | Where-Object { Test-DreamSkinProcessHasVisibleWindow $_.ProcessId }).Count -gt 0
      $lastInput = Get-DreamSkinLastInputUtc
      # The launch guard rechecks handles, creation times, input and visibility
      # immediately before acting. An uncertain result never authorizes a retry.
      # It gets all of them: a child that is no helper keeps it from acting.
      $replaced = !$visible -and $lastInput -and $lastInput -lt $created -and
        (Stop-DreamSkinUnconnectedCodex -Process $main[0] -Processes $new)
      if (!$replaced) {
        if (!$InteractiveRetry) {
          throw (New-DreamSkinStartException -Category 'restart-required' -Message 'The existing window needs a manual restart.')
        }
        if (!(Confirm-DreamSkinRestart -Message 'Codex 启动时未能连接壁纸。请先保存工作并等待任务结束，确认后将重启 Codex 并重试。取消会保留当前窗口。')) {
          throw (New-DreamSkinStartException -Category 'cancelled' -Message 'The user kept the active window.')
        }
        Stop-DreamSkinCodex -Codex $Codex -PreserveProcessIds $preservedProcessIds -ExpectedProcesses $targets -AllowForceWhenHidden
      }
    }
  } catch {
    $category = Get-DreamSkinStartFailureCategory -Exception $_.Exception -FallbackCategory 'cdp-launch-failed'
    $failure = New-DreamSkinStartException -Category $category -Message 'Store activation did not forward the connection arguments. No further close will be attempted.' -InnerException $_.Exception
    $failure.Data['DreamSkinKeepWindow'] = $true
    throw $failure
  }

  try {
    $directProcessId = Start-DreamSkinCodexDirect -Codex $Codex -Arguments $Arguments
  } catch {
    $failureKind = Get-DreamSkinDirectLaunchFailureKind -Exception $_.Exception
    $category = if ($failureKind -ceq 'access-denied') {
      'cdp-direct-access-denied'
    } else {
      'cdp-launch-failed'
    }
    throw (New-DreamSkinStartException -Category $category `
      -Message "Codex $($Codex.Version) did not retain the CDP argument during package activation. Direct launch of the validated Store executable failed ($failureKind), so this Codex/Windows combination cannot expose the Dream Skin debugging endpoint without modifying the protected app package." `
      -InnerException $_.Exception)
  }

  $directStatus = Wait-DreamSkinCodexDebugArgumentStatus -Codex $Codex -Port $Port
  if ($directStatus -in @('protocol-redirected', 'not-forwarded')) {
    # There is no further strategy to try and no debugging flag to remove.
    # A native window may already be in use. Do not close and reopen it.
    $failure = New-DreamSkinStartException -Category 'cdp-endpoint-unavailable' -Message 'Codex did not retain the connection arguments. The native window has been preserved.'
    $failure.Data['DreamSkinKeepWindow'] = $true
    throw $failure
  }

  return [pscustomobject]@{
    ProcessId = $directProcessId
    Strategy = 'direct-store-executable'
    ArgumentStatus = $directStatus
    PackageArgumentStatus = $packageStatus
  }
}

function Get-DreamSkinCodexStatePathCandidate {
  param([AllowNull()][object]$State)
  if ($null -eq $State -or -not $State.codexExe -or -not $State.codexPackageRoot) { return $null }
  $executable = "$($State.codexExe)"
  $packageRoot = "$($State.codexPackageRoot)"
  $expectedExecutable = Join-Path $packageRoot 'app\ChatGPT.exe'
  if (-not (Test-DreamSkinPathEqual -Left $executable -Right $expectedExecutable)) { return $null }
  return [pscustomobject]@{
    PackageRoot = $packageRoot
    Executable = $executable
    Version = "$($State.codexVersion)"
    FromState = $true
    RegisteredPackageVerified = $false
  }
}

function Resolve-DreamSkinCodexInstallFromState {
  param(
    [AllowNull()][object]$State,
    [Parameter(Mandatory = $true)][AllowEmptyCollection()][object[]]$RegisteredInstalls
  )
  $candidate = Get-DreamSkinCodexStatePathCandidate -State $State
  if ($null -eq $candidate) { return $null }

  $hasFullName = [bool]$State.codexPackageFullName
  $hasFamilyName = [bool]$State.codexPackageFamilyName
  if ($hasFullName -xor $hasFamilyName) { return $null }
  foreach ($install in $RegisteredInstalls) {
    $pathMatches = (Test-DreamSkinPathEqual -Left $candidate.PackageRoot -Right $install.PackageRoot) -and
      (Test-DreamSkinPathEqual -Left $candidate.Executable -Right $install.Executable)
    if (-not $pathMatches) { continue }
    if ($hasFullName -and ("$($State.codexPackageFullName)" -ine $install.PackageFullName -or
      "$($State.codexPackageFamilyName)" -ine $install.PackageFamilyName)) {
      continue
    }
    return [pscustomobject]@{
      PackageRoot = $install.PackageRoot
      Executable = $install.Executable
      Version = $install.Version
      PackageFullName = $install.PackageFullName
      PackageFamilyName = $install.PackageFamilyName
      ApplicationId = $install.ApplicationId
      AppUserModelId = $install.AppUserModelId
      SignatureKind = $install.SignatureKind
      FromState = $true
      RegisteredPackageVerified = $true
    }
  }
  return $null
}

function Get-DreamSkinCodexInstallFromState {
  param([AllowNull()][object]$State,[object]$PreferredInstall)
  if ($null -eq (Get-DreamSkinCodexStatePathCandidate -State $State)) { return $null }
  # Reuse only a registration just validated by this operation, with full
  # path and package checks. Store upgrades still require fresh discovery.
  if ($null -ne $PreferredInstall) {
    $known = Resolve-DreamSkinCodexInstallFromState -State $State -RegisteredInstalls @($PreferredInstall)
    if ($null -ne $known) { return $known }
  }
  try { $installs = @(Get-DreamSkinRegisteredCodexInstalls) } catch { return $null }
  return Resolve-DreamSkinCodexInstallFromState -State $State -RegisteredInstalls $installs
}

function Test-DreamSkinWebSocketUrl {
  param([string]$Value, [int]$Port)
  try {
    $uri = [Uri]$Value
    $hostName = $uri.Host.ToLowerInvariant()
    return ($uri.IsAbsoluteUri -and $uri.Scheme -eq 'ws' -and $uri.Port -eq $Port -and
      $hostName -in @('127.0.0.1', 'localhost', '::1', '[::1]') -and -not $uri.UserInfo -and
      -not $uri.Query -and -not $uri.Fragment -and
      $uri.AbsolutePath -cmatch '^/devtools/(?:page|browser)/[A-Za-z0-9._-]{1,200}$')
  } catch {
    return $false
  }
}

function Test-DreamSkinCdpPageTarget {
  param([AllowNull()][object]$Target, [int]$Port)
  if ($null -eq $Target -or "$($Target.type)" -cne 'page' -or
    "$($Target.url)" -notlike 'app://*') {
    return $false
  }
  if ($Target.id -isnot [string]) { return $false }
  $targetId = "$($Target.id)"
  $webSocketUrl = "$($Target.webSocketDebuggerUrl)"
  if (-not (Test-DreamSkinBrowserId -Value $targetId) -or
    -not (Test-DreamSkinWebSocketUrl -Value $webSocketUrl -Port $Port)) {
    return $false
  }
  try {
    return ([Uri]$webSocketUrl).AbsolutePath -ceq "/devtools/page/$targetId"
  } catch {
    return $false
  }
}

function Get-DreamSkinCdpTargets {
  param([int]$Port)
  try {
    $targets = Invoke-DreamSkinLoopbackJson -Port $Port -Resource '/json/list'
    return @($targets | Where-Object { Test-DreamSkinCdpPageTarget -Target $_ -Port $Port })
  } catch {
    return @()
  }
}

function Test-DreamSkinBrowserId {
  param([string]$Value)
  return [bool]($Value -and $Value.Length -le 200 -and $Value -cmatch '^[A-Za-z0-9._-]+$')
}

function Get-DreamSkinCdpBrowserIdentity {
  param([int]$Port)
  try {
    $version = Invoke-DreamSkinLoopbackJson -Port $Port -Resource '/json/version'
    $webSocketUrl = "$($version.webSocketDebuggerUrl)"
    if (-not (Test-DreamSkinWebSocketUrl -Value $webSocketUrl -Port $Port)) { return $null }
    $uri = [Uri]$webSocketUrl
    $match = [regex]::Match($uri.AbsolutePath, '^/devtools/browser/(?<id>[A-Za-z0-9._-]{1,200})$')
    if (-not $match.Success -or $uri.Query -or $uri.Fragment) { return $null }
    $browserId = $match.Groups['id'].Value
    if (-not (Test-DreamSkinBrowserId -Value $browserId)) { return $null }
    return [pscustomobject]@{
      BrowserId = $browserId
      WebSocketDebuggerUrl = $webSocketUrl
      Browser = "$($version.Browser)"
    }
  } catch {
    return $null
  }
}

function Get-DreamSkinPortListeners {
  param([int]$Port)
  if (-not ('CodexDynamicSkin.TcpListeners' -as [type])) {
    # Query fresh IPv4 AND IPv6 owner tables without NetTCPIP/CIM startup cost.
    # No result cache: ownership is checked again after the CDP handshake.
    Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Net;
using System.Runtime.InteropServices;
namespace CodexDynamicSkin {
  public sealed class TcpListenerInfo {
    public string LocalAddress { get; set; }
    public int LocalPort { get; set; }
    public uint OwningProcess { get; set; }
  }
  public static class TcpListeners {
    [DllImport("iphlpapi.dll")]
    static extern uint GetExtendedTcpTable(IntPtr table, ref int size,
      [MarshalAs(UnmanagedType.Bool)] bool sort, uint family, int tableClass, uint reserved);
    [StructLayout(LayoutKind.Sequential)]
    struct Row4 {
      public uint State, LocalAddress, LocalPort, RemoteAddress, RemotePort, Pid;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct Row6 {
      [MarshalAs(UnmanagedType.ByValArray, SizeConst=16)] public byte[] LocalAddress;
      public uint LocalScope, LocalPort;
      [MarshalAs(UnmanagedType.ByValArray, SizeConst=16)] public byte[] RemoteAddress;
      public uint RemoteScope, RemotePort, State, Pid;
    }
    static int Port(uint raw) { return (int)(((raw & 255) << 8) | ((raw >> 8) & 255)); }
    static void Read(uint family, int port, List<TcpListenerInfo> result) {
      int size = 0;
      uint error = GetExtendedTcpTable(IntPtr.Zero, ref size, false, family, 3, 0);
      if (error != 0 && error != 122) throw new Win32Exception((int)error);
      for (int attempt = 0; attempt < 4; attempt++) {
        int capacity = Math.Max(size, 4);
        IntPtr buffer = Marshal.AllocHGlobal(capacity);
        try {
          error = GetExtendedTcpTable(buffer, ref size, false, family, 3, 0);
          if (error == 122) continue; // Table grew between size and data queries.
          if (error != 0) throw new Win32Exception((int)error);
          int count = Marshal.ReadInt32(buffer);
          int stride = Marshal.SizeOf(family == 2 ? typeof(Row4) : typeof(Row6));
          if (count < 0 || count > (capacity - 4) / stride) throw new InvalidOperationException("Invalid TCP owner table size");
          for (int i = 0; i < count; i++) {
            IntPtr row = IntPtr.Add(buffer, 4 + i * stride);
            if (family == 2) {
              Row4 value = (Row4)Marshal.PtrToStructure(row, typeof(Row4));
              if (Port(value.LocalPort) == port) result.Add(new TcpListenerInfo {
                LocalAddress = new IPAddress(BitConverter.GetBytes(value.LocalAddress)).ToString(),
                LocalPort = port, OwningProcess = value.Pid });
            } else {
              Row6 value = (Row6)Marshal.PtrToStructure(row, typeof(Row6));
              if (Port(value.LocalPort) == port) result.Add(new TcpListenerInfo {
                LocalAddress = new IPAddress(value.LocalAddress, value.LocalScope).ToString(),
                LocalPort = port, OwningProcess = value.Pid });
            }
          }
          return;
        } finally { Marshal.FreeHGlobal(buffer); }
      }
      throw new Win32Exception((int)error);
    }
    public static TcpListenerInfo[] Get(int port) {
      if (port < 1 || port > 65535) throw new ArgumentOutOfRangeException("port");
      var result = new List<TcpListenerInfo>();
      Read(2, port, result);
      Read(23, port, result);
      return result.ToArray();
    }
  }
}
'@
  }
  return @([CodexDynamicSkin.TcpListeners]::Get($Port))
}

function Test-DreamSkinPortAvailable {
  param([int]$Port)
  return (Get-DreamSkinPortListeners -Port $Port).Count -eq 0
}

function Test-DreamSkinCodexPortOwner {
  param([int]$Port, [Parameter(Mandatory = $true)][object]$Codex, [AllowEmptyCollection()][int[]]$PreserveProcessIds = @(),
    # The listeners that were read already, for a caller that goes on with exactly these.
    [AllowEmptyCollection()][object[]]$Listeners, $ExpectedProcess)
  if (-not $PSBoundParameters.ContainsKey('Listeners')) { $Listeners = @(Get-DreamSkinPortListeners -Port $Port) }
  if ($Listeners.Count -eq 0) { return $false }
  foreach ($listener in $Listeners) {
    if ($listener.LocalAddress -notin @('127.0.0.1', '::1') -or $PreserveProcessIds -contains [int]$listener.OwningProcess) { return $false }
    if ($ExpectedProcess -and $listener.OwningProcess -ne $ExpectedProcess.ProcessId) { return $false }
    $process = $null
    $processPath = $null
    try {
      $process = Get-Process -Id ([int]$listener.OwningProcess) -ErrorAction Stop
      # CIM creation times lose fractional ticks. Reject a new occupant of
      # the PID even if it is another profile of the exact same application.
      if ($ExpectedProcess -and ($ExpectedProcess.CreationDate -isnot [datetime] -or
          [Math]::Abs(($process.StartTime.ToUniversalTime() - $ExpectedProcess.CreationDate.ToUniversalTime()).Ticks) -gt 10)) { return $false }
      if ($process.SessionId -ne [Diagnostics.Process]::GetCurrentProcess().SessionId) { return $false }
      $processPath = $process.Path
    } catch {
      return $false
    } finally {
      if ($process) { $process.Dispose() }
    }
    if (-not $processPath -or -not (Test-DreamSkinPathEqual -Left $processPath -Right $Codex.Executable)) {
      return $false
    }
  }
  return $true
}

function Get-DreamSkinVerifiedCdpIdentity {
  param([int]$Port, [Parameter(Mandatory = $true)][object]$Codex, $ExpectedProcess)
  $owner = @{ Port = $Port; Codex = $Codex }
  if ($ExpectedProcess) { $owner.ExpectedProcess = $ExpectedProcess }
  if (-not (Test-DreamSkinCodexPortOwner @owner)) { return $null }
  $browser = Get-DreamSkinCdpBrowserIdentity -Port $Port
  if ($null -eq $browser) { return $null }
  if ($ExpectedProcess -and !(Test-DreamSkinCodexPortOwner @owner)) { return $null }
  $targets = Get-DreamSkinCdpTargets -Port $Port
  if ($targets.Count -eq 0) { return $null }
  if (-not (Test-DreamSkinCodexPortOwner @owner)) { return $null }
  return [pscustomobject]@{
    BrowserId = $browser.BrowserId
    BrowserWebSocketDebuggerUrl = $browser.WebSocketDebuggerUrl
    Browser = $browser.Browser
    TargetCount = $targets.Count
  }
}

function Get-DreamSkinVerifiedCdpIdentityForAnyRegistered {
  # A Store auto-update replaces the "current" package directory while the
  # older version keeps running and owning the verified endpoint.  Accepting
  # any registered OpenAI.Codex install keeps the strict owner validation
  # (every candidate passed the same package identity checks) without
  # restarting a healthy skinned Codex just because the Store updated.
  param([int]$Port,[object]$PreferredInstall)
  # Reuse only a registration resolved by the caller during this operation.
  # Endpoint ownership and browser identity are still checked live, not cached.
  if($null -ne $PreferredInstall){
    $identity=Get-DreamSkinVerifiedCdpIdentity -Port $Port -Codex $PreferredInstall
    if($null -ne $identity){return [pscustomobject]@{Identity=$identity;Codex=$PreferredInstall}}
  }
  foreach ($install in @(Get-DreamSkinRegisteredCodexInstalls)) {
    if($null -ne $PreferredInstall -and $install.PackageFullName -ceq $PreferredInstall.PackageFullName -and
      (Test-DreamSkinPathEqual $install.Executable $PreferredInstall.Executable)){continue}
    $identity = Get-DreamSkinVerifiedCdpIdentity -Port $Port -Codex $install
    if ($null -ne $identity) {
      return [pscustomobject]@{
        Identity = $identity
        Codex = $install
      }
    }
  }
  return $null
}

function Select-DreamSkinPort {
  param([int]$PreferredPort)
  for ($candidate = $PreferredPort; $candidate -le [Math]::Min(65535, $PreferredPort + 100); $candidate++) {
    if (Test-DreamSkinPortAvailable -Port $candidate) { return $candidate }
  }
  throw "No free loopback port was found between $PreferredPort and $([Math]::Min(65535, $PreferredPort + 100))."
}

function Select-DreamSkinRandomPort {
  param([int]$Minimum = 20000, [int]$Maximum = 49151, [int]$Attempts = 64)
  $bytes = New-Object byte[] 4
  $generator = [Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    for ($attempt = 0; $attempt -lt $Attempts; $attempt++) {
      $generator.GetBytes($bytes)
      $candidate = $Minimum + [int]([BitConverter]::ToUInt32($bytes, 0) % [uint32]($Maximum - $Minimum + 1))
      if (Test-DreamSkinPortAvailable -Port $candidate) { return $candidate }
    }
  } finally { $generator.Dispose() }
  return Select-DreamSkinPort -PreferredPort 9345
}

function Wait-DreamSkinPortAvailable {
  param([int]$Port, [int]$TimeoutSeconds = 5)
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  do {
    if (Test-DreamSkinPortAvailable -Port $Port) { return $true }
    Start-Sleep -Milliseconds 200
  } while ((Get-Date) -lt $deadline)
  return $false
}

function Read-DreamSkinState {
  param([Parameter(Mandatory = $true)][string]$Path,[switch]$ReadOnly)
  Read-DreamSkinStateDocument -Path $Path -ReadOnly:$ReadOnly
}

function ConvertTo-DreamSkinHelperStartTime {
  param($Value)
  # Windows PowerShell returns ISO strings. Newer PowerShell can materialize
  # a DateTime instead. Compare both to the UTC identity recorded at launch.
  if ($Value -is [datetime]) { return $Value.ToUniversalTime().ToString('o') }
  $stamp = [datetime]::MinValue
  if ($Value -isnot [string] -or $Value -notmatch '^\d{4}-\d{2}-\d{2}T' -or
      ![datetime]::TryParse($Value,[Globalization.CultureInfo]::InvariantCulture,
        [Globalization.DateTimeStyles]::RoundtripKind,[ref]$stamp) -or $stamp.Kind -eq 'Unspecified') {
    throw 'Invalid helper start time.'
  }
  return $stamp.ToUniversalTime().ToString('o')
}

function Read-DreamSkinStateDocument {
  param([string]$Path,[switch]$InstanceStatus,[switch]$ReadOnly)
  # Keep I/O outside the validation catch. Sharing violations, ACLs and
  # unsafe path types say nothing about the contents of the document.
  try {
    $attributes = [IO.File]::GetAttributes($Path)
    if ($attributes -band ([IO.FileAttributes]::ReparsePoint -bor [IO.FileAttributes]::Directory)) {
      throw 'Unsafe Dream Skin state path.'
    }
    $stream = [IO.File]::Open($Path, 'Open', 'Read', 'Read')
    try {
      $size = $stream.Length
      if ($size -le 1MB) {
        $reader = [IO.BinaryReader]::new($stream)
        try { $bytes = $reader.ReadBytes([int]$size) } finally { $reader.Dispose() }
        if ($bytes.Length -ne $size) { throw 'Incomplete read of Dream Skin state.' }
      }
    } finally { $stream.Dispose() }
  } catch [IO.FileNotFoundException] { return $null }
    catch [IO.DirectoryNotFoundException] { return $null }
  try {
    if ($size -gt 1MB) { throw 'Oversized state document.' }
    $text = ConvertFrom-DreamSkinUtf8Bytes -Bytes $bytes -Path $Path
    if (!$text.TrimStart().StartsWith('{')) { throw 'State root must be an object.' }
    $state = ConvertFrom-Json -InputObject $text -ErrorAction Stop
    if ($state -isnot [pscustomobject]) { throw 'Invalid state object.' }
    if ($InstanceStatus) {
      if ($state.Workers -isnot [array]) { throw 'Invalid worker list.' }
      foreach ($worker in $state.Workers) {
        if ($worker.Id -notmatch '^[1-9]\d{0,9}$' -or [long]$worker.Id -gt [int]::MaxValue -or
            !$worker.StartedAt -or !(Test-DreamSkinBrowserId "$($worker.BrowserId)")) { throw 'Invalid worker identity.' }
        $worker.StartedAt = ConvertTo-DreamSkinHelperStartTime $worker.StartedAt
        Assert-DreamSkinPort $worker.Port
      }
      return $state
    }
    $properties = @($state.PSObject.Properties.Name)
    # Legacy records may lack a version but must identify some part of a
    # session. An empty object would hide a usable recovery intent.
    if (!($state.port -or $state.browserId -or $state.injectorPid -or $state.videoPid -or
          $state.codexExe -or $state.profilePath -or $state.codexPackageRoot)) {
      throw 'Missing session identity.'
    }
    foreach ($field in 'injectorStartedAt','videoStartedAt') {
      if ($null -ne $state.$field) { $state.$field = ConvertTo-DreamSkinHelperStartTime $state.$field }
    }
    if ($properties -contains 'platform' -and "$($state.platform)" -ine 'windows') {
      throw 'State platform is not Windows.'
    }
    $schemaVersion = 1
    if ($properties -contains 'schemaVersion') {
      $schemaVersion = 0
      if (-not [int]::TryParse("$($state.schemaVersion)", [ref]$schemaVersion) -or
        $schemaVersion -lt 1 -or $schemaVersion -gt 3) {
        throw 'State schema is not supported.'
      }
    }
    if ($schemaVersion -ge 3) {
      foreach ($required in @(
        'platform', 'port', 'injectorPid', 'injectorStartedAt', 'injectorPath', 'nodePath',
        'codexExe', 'codexPackageRoot', 'codexPackageFullName', 'codexPackageFamilyName', 'browserId'
      )) {
        if ($properties -notcontains $required -or -not $state.$required) {
          throw "State schema 3 is missing required field: $required"
        }
      }
    }
    # Read-only observers must not turn arrays, numbers or booleans into
    # valid-looking browser IDs, nor select a port through coercion.
    if ($ReadOnly -and $null -ne $state.browserId -and $state.browserId -isnot [string]) {
      throw 'State browser ID is not a string.'
    }
    if ($properties -contains 'port') {
      if ($ReadOnly -and $state.port -isnot [int] -and $state.port -isnot [long] -and
          !($state.port -is [string] -and $state.port -cmatch '^[0-9]{4,5}$')) { throw 'State port is not a number.' }
      $statePort = 0
      if (-not [int]::TryParse("$($state.port)", [ref]$statePort)) { throw 'State port is invalid.' }
      Assert-DreamSkinPort -Port $statePort
    }
    if ($properties -contains 'injectorPid' -and $null -ne $state.injectorPid) {
      $statePid = 0
      if (-not [int]::TryParse("$($state.injectorPid)", [ref]$statePid) -or $statePid -le 0) {
        throw 'State injector PID is invalid.'
      }
    }
    if ($null -ne $state.videoPid) {
      $videoPid = 0
      if (![int]::TryParse("$($state.videoPid)", [ref]$videoPid) -or $videoPid -le 0) { throw 'State video PID is invalid.' }
      if ($schemaVersion -ge 3 -and (!$state.videoStartedAt -or !$state.videoScript -or !$state.videoReadyPath)) {
        throw 'State video identity is incomplete.'
      }
    }
    if ($properties -contains 'browserId' -and $state.browserId -and
      -not (Test-DreamSkinBrowserId -Value "$($state.browserId)")) {
      throw 'State browser ID is invalid.'
    }
    return $state
  } catch {
    # A status check must not consume an intent or rename a damaged record.
    # Only the existing recovery path may quarantine it.
    if ($ReadOnly) { throw }
    if ($size -gt 1MB) {
      if ([IO.FileInfo]::new($Path).Length -ne $size) { throw 'State changed during inspection.' }
    } else {
      Assert-DreamSkinFileUnchanged -Path $Path -ExpectedBytes $bytes
    }
    $archive = Archive-DreamSkinStateFile -Path $Path -Corrupt
    Write-Warning "Invalid Dream Skin state archived for inspection: $archive"
    return $null
  }
}

function Write-DreamSkinState {
  param([Parameter(Mandatory = $true)][string]$Path, [Parameter(Mandatory = $true)][object]$State)
  $json = $State | ConvertTo-Json -Depth 6
  Write-DreamSkinUtf8FileAtomically -Path $Path -Content ($json + "`r`n")
}

# One definition of the session record. The start script and the background monitor
# both write it; the manager, restore and upgrades depend on every field.
function New-DreamSkinSessionState {
  param(
    [Parameter(Mandatory = $true)][string]$StateRoot,
    [Parameter(Mandatory = $true)][object]$Codex,
    [Parameter(Mandatory = $true)][int]$Port,
    [Parameter(Mandatory = $true)][string]$BrowserId,
    [Parameter(Mandatory = $true)][int]$InjectorId,
    [Parameter(Mandatory = $true)][string]$InjectorPath,
    [Parameter(Mandatory = $true)][string]$NodePath,
    [string]$NodeVersion,
    [string]$ProfilePath = (Join-Path $StateRoot 'cdp-profile'),
    [string]$ThemeDirectory = (Join-Path $StateRoot 'active-theme'),
    [string]$PauseFile = (Join-Path $StateRoot 'paused'),
    [bool]$AttachedExisting,
    # videoPid, videoStartedAt, videoScript and videoReadyPath, or nothing for a picture.
    [AllowNull()][object]$Video
  )
  $injectorStartedAt = Get-DreamSkinProcessStartedAt -ProcessId $InjectorId
  if (-not $injectorStartedAt) { throw 'The injector process identity could not be recorded safely.' }
  return [pscustomobject]@{
    schemaVersion = 3
    platform = 'windows'
    port = $Port
    injectorPid = $InjectorId
    injectorStartedAt = $injectorStartedAt
    injectorPath = $InjectorPath
    nodePath = $NodePath
    nodeVersion = $NodeVersion
    codexExe = $Codex.Executable
    codexPackageRoot = $Codex.PackageRoot
    codexPackageFullName = $Codex.PackageFullName
    codexPackageFamilyName = $Codex.PackageFamilyName
    codexVersion = $Codex.Version
    browserId = $BrowserId
    attachedExisting = $AttachedExisting
    profilePath = $ProfilePath
    themeDir = $ThemeDirectory
    pauseFile = $PauseFile
    videoPid = $Video.videoPid
    videoStartedAt = $Video.videoStartedAt
    videoScript = $Video.videoScript
    videoReadyPath = $Video.videoReadyPath
    createdAt = (Get-Date).ToUniversalTime().ToString('o')
  }
}

# The verified Store entry point of Codex. The shortcut launcher opens Codex with
# it before any script runs, also after both session records were removed.
function Write-DreamSkinEntryReceipt {
  param([Parameter(Mandatory = $true)][string]$StateRoot, [Parameter(Mandatory = $true)][object]$Codex)
  try {
    if ("$($Codex.PackageFamilyName)" -cnotmatch '\AOpenAI\.Codex_[A-Za-z0-9]{1,64}\z' -or "$($Codex.ApplicationId)" -cnotmatch '\A[A-Za-z0-9._-]{1,64}\z' -or
        -not (Test-Path -LiteralPath (Join-Path $StateRoot 'installed-files.json') -PathType Leaf)) { return }
    $path = Join-Path $StateRoot 'codex-entry.json'
    $content = [ordered]@{ PackageFamilyName = "$($Codex.PackageFamilyName)"; ApplicationId = "$($Codex.ApplicationId)" } | ConvertTo-Json -Compress
    if ([IO.File]::Exists($path) -and [IO.File]::ReadAllText($path).Trim() -ceq $content) { return }
    Write-DreamSkinUtf8FileAtomically -Path $path -Content ($content + "`r`n")
  } catch { }
}

function Write-DreamSkinRecoveryIntent {
  param([string]$StateRoot,[object]$State)
  # A durable opt-in and recovery hint, never proof of a live process/endpoint.
  Write-DreamSkinState -Path (Join-Path $StateRoot 'recovery-intent.json') -State $State
}

function Read-DreamSkinRecoveryIntent {
  param([string]$StateRoot,[switch]$ReadOnly)
  $path=Join-Path $StateRoot 'recovery-intent.json'
  if(-not (Test-Path -LiteralPath $path)){return $null}
  return Read-DreamSkinState -Path $path -ReadOnly:$ReadOnly
}

function Clear-DreamSkinRecoveryIntent {
  param([string]$StateRoot)
  $path=Join-Path $StateRoot 'recovery-intent.json'
  if(Test-Path -LiteralPath $path){Remove-Item -LiteralPath $path -Force -ErrorAction Stop}
}

function Archive-DreamSkinStateFile {
  param([Parameter(Mandatory = $true)][string]$Path,[switch]$Corrupt)
  if (-not (Test-Path -LiteralPath $Path)) { return $null }
  $directory = [System.IO.Path]::GetDirectoryName([System.IO.Path]::GetFullPath($Path))
  $stamp = (Get-Date).ToString('yyyyMMdd-HHmmss-fff')
  $archivePath = Join-Path $directory "state.stale-$stamp-$([guid]::NewGuid().ToString('N')).json"
  if ($Corrupt) {
    $name = [IO.Path]::GetFileNameWithoutExtension($Path)
    $archivePath = Join-Path $directory "$name.corrupt-pending-$([datetime]::UtcNow.Ticks)-$([guid]::NewGuid().ToString('N')).json"
  }
  Move-Item -LiteralPath $Path -Destination $archivePath -ErrorAction Stop
  return $archivePath
}

# Only called under the existing operation lock. A read-only connection probe
# can quarantine a file, but must never terminate a process. The archive itself
# records that reconciliation is still needed across retries and restarts.
function Resolve-DreamSkinArchivedHelpers {
  param([string]$StateRoot,[int]$TargetPort,[string]$TargetBrowserId,[hashtable]$Workers)
  if (![IO.Directory]::Exists($StateRoot)) { return }
  $archives = @([IO.Directory]::GetFiles($StateRoot,'*.corrupt-pending-*.json') | Where-Object {
    [IO.Path]::GetFileName($_) -cmatch '^(state|recovery-intent|multi-instance-status)\.corrupt-pending-\d{18}-[0-9a-f]{32}\.json$'
  })
  if (!$archives.Count) { return }
  $cutoff = ($archives | ForEach-Object { [long]([IO.Path]::GetFileName($_) -split '-pending-')[-1].Split('-')[0] } |
    Measure-Object -Maximum).Maximum
  $node=Join-Path $StateRoot 'engine/runtime/node/node.exe'
  $remaining=$false
  if ([IO.File]::Exists($node)) {
    $primary=Read-DreamSkinState (Join-Path $StateRoot 'state.json')
    # Match the complete command emitted by this install. Merely mentioning
    # a helper path, --watch, or a recycled PID is never sufficient.
    $arg={param($path) '"?'+[regex]::Escape((Join-Path $StateRoot $path))+'"?'}
    $prefix='^\s*"?'+[regex]::Escape($node)+'"?\s+'
    $watch=$prefix+(& $arg 'engine/scripts/injector.mjs')+'\s+--watch\s+--port\s+(\d{4,5})\s+--browser-id\s+([A-Za-z0-9._-]{1,200})'+
      '\s+--theme-dir\s+'+(& $arg 'active-theme')+'\s+--pause-file\s+'+(& $arg 'paused')+'(?:\s+--video-state\s+'+(& $arg 'video-ready.json')+')?\s*$'
    $video=$prefix+(& $arg 'engine/scripts/video-server.mjs')+'\s+--config\s+'+(& $arg 'video-theme.json')+'\s+--ready\s+'+(& $arg 'video-ready.json')+'\s*$'
    foreach ($row in Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction Stop) {
      if (!(Test-DreamSkinPathEqual $row.ExecutablePath $node)) { continue }
      if (!$row.CommandLine) { throw 'Cannot identify a running local Node helper.' }
      if ($row.CommandLine -match $watch) {
        $port=[int]$Matches[1];$browser=$Matches[2]
        if ($port -lt 1024 -or $port -gt 65535) { continue }
        if ($TargetPort -and ($port -ne $TargetPort -or $browser -cne $TargetBrowserId)) { $remaining=$true;continue }
      } elseif ($row.CommandLine -notmatch $video) { continue }
      $handle=Get-Process -Id $row.ProcessId -ErrorAction SilentlyContinue
      if (!$handle) { continue }
      try {
        $null=$handle.Handle
        if ($handle.HasExited) { continue }
        $started=$handle.StartTime.ToUniversalTime()
        if ($started.Ticks -gt $cutoff -or !(Test-DreamSkinPathEqual $handle.Path $node)) { continue }
        if ($row.CreationDate -isnot [datetime] -or
            [Math]::Abs(($started-$row.CreationDate.ToUniversalTime()).TotalMilliseconds) -ge 1) {
          throw 'Could not confirm the start time of a local wallpaper helper.'
        }
        if (($primary.injectorPid -eq $handle.Id -and $primary.injectorStartedAt -eq $started.ToString('o')) -or
            ($primary.videoPid -eq $handle.Id -and $primary.videoStartedAt -eq $started.ToString('o'))) { continue }
        if ($Workers -and @($Workers.Values | Where-Object { $_.Process.Id -eq $handle.Id -and !$_.Process.HasExited }).Count) { continue }
        if (!$handle.HasExited) {
          Stop-Process -InputObject $handle -Force -ErrorAction Stop
          if (!$handle.WaitForExit(15000)) { throw 'Wallpaper helper did not stop after state recovery.' }
        }
      } finally { $handle.Dispose() }
    }
  }
  if (!$remaining) {
    foreach ($archive in $archives) {
      $name=[IO.Path]::GetFileName($archive).Replace('.corrupt-pending-','.corrupt-')
      [IO.File]::Move($archive,(Join-Path $StateRoot $name))
    }
  }
}

function Get-DreamSkinProcessStartedAt {
  param([int]$ProcessId)
  try {
    return (Get-Process -Id $ProcessId -ErrorAction Stop).StartTime.ToUniversalTime().ToString('o')
  } catch {
    return $null
  }
}

function Stop-DreamSkinRecordedInjector {
  param([AllowNull()][object]$State)
  if ($null -eq $State -or -not $State.injectorPid) { return $true }
  $processId = [int]$State.injectorPid
  $processHandle = Get-Process -Id $processId -ErrorAction SilentlyContinue
  if (-not $processHandle) { return $true }
  # Windows can reuse a dead helper's PID for a protected system process.
  # A non-Node name disproves ownership even when StartTime is inaccessible.
  # This only rejects stale identity; it never authorizes stopping a process.
  if ($processHandle.ProcessName -and $processHandle.ProcessName -ine 'node') { return $false }
  try {
    $startedAt = $processHandle.StartTime.ToUniversalTime().ToString('o')
  } catch {
    if ($processHandle.HasExited) { return $true }
    throw "The recorded injector PID $processId is running, but its start time cannot be inspected. State was preserved."
  }
  # A recycled PID belongs to another process even if its executable or command
  # line cannot be inspected. Archive the stale state without touching it.
  if ($State.injectorStartedAt -and $startedAt -cne "$($State.injectorStartedAt)") {
    return $false
  }
  $process = Get-CimInstance Win32_Process -Filter "ProcessId = $processId" -ErrorAction SilentlyContinue
  if (-not $process) {
    if ($processHandle.HasExited) { return $true }
    throw "The recorded injector PID $processId is running, but its identity cannot be inspected. State was preserved."
  }

  $expectedInjector = if ($State.injectorPath) {
    "$($State.injectorPath)"
  } elseif ($State.skillRoot) {
    Join-Path "$($State.skillRoot)" 'scripts\injector.mjs'
  } else {
    $null
  }
  $processPath = Get-DreamSkinProcessExecutablePath -ProcessInfo $process
  $commandLine = "$($process.CommandLine)"
  if (-not $processPath -or -not $commandLine) {
    if ($processHandle.HasExited) { return $true }
    throw "The recorded injector PID $processId is running, but its identity cannot be inspected. State was preserved."
  }
  $isNodeExecutable = [System.IO.Path]::GetFileName("$processPath") -ieq 'node.exe'
  $nodeMatches = -not $State.nodePath -or
    (Test-DreamSkinPathEqual -Left $processPath -Right "$($State.nodePath)")
  $injectorMatches = [bool]($expectedInjector -and
    (Test-DreamSkinCommandLineToken -CommandLine $commandLine -Token $expectedInjector) -and
    (Test-DreamSkinCommandLineToken -CommandLine $commandLine -Token '--watch'))
  if ($State.port) {
    $portPattern = '(?i)(?:^|\s)--port(?:=|\s+)' + [regex]::Escape("$($State.port)") + '(?=$|\s)'
    $injectorMatches = $injectorMatches -and [regex]::IsMatch($commandLine, $portPattern)
  } else {
    $injectorMatches = $false
  }
  if ($State.browserId) {
    $browserPattern = '(?:^|\s)(?i:--browser-id)(?:=|\s+)' + [regex]::Escape("$($State.browserId)") + '(?=$|\s)'
    $injectorMatches = $injectorMatches -and [regex]::IsMatch($commandLine, $browserPattern)
  }
  $startMatches = -not $State.injectorStartedAt -or $startedAt -eq "$($State.injectorStartedAt)"
  $identityMatches = [bool]($isNodeExecutable -and $nodeMatches -and $injectorMatches -and $startMatches)

  if ($processHandle.HasExited) { return $true }
  if (-not $identityMatches) {
    throw "The recorded injector PID $processId is running, but its visible identity does not match the saved Dream Skin process. State was preserved."
  }

  try {
    Stop-Process -InputObject $processHandle -Force -ErrorAction Stop
    [void]$processHandle.WaitForExit(15000)
  } catch {
    # The watcher can exit naturally with the last window. Only accept the
    # original handle's exit. Never retry the stop against a recycled PID.
    if (-not $processHandle.HasExited) { throw }
  }
  if (-not $processHandle.HasExited) {
    throw "The recorded Dream Skin injector did not stop: PID $processId"
  }
  return $true
}

function Get-DreamSkinCodexProcesses {
  param([Parameter(Mandatory = $true)][object]$Codex)
  # Other people signed in to this computer have a Codex of their own. An administrator could close it.
  $session = [Diagnostics.Process]::GetCurrentProcess().SessionId
  return @(Get-CimInstance Win32_Process -Filter "Name = 'ChatGPT.exe' AND SessionId = $session" -ErrorAction Stop |
    Where-Object {
      $processPath = Get-DreamSkinProcessExecutablePath -ProcessInfo $_
      Test-DreamSkinPathEqual -Left $processPath -Right $Codex.Executable
    })
}

function Get-DreamSkinCodexProcessesExcept {
  param(
    [Parameter(Mandatory = $true)][object]$Codex,
    [AllowEmptyCollection()][int[]]$PreserveProcessIds = @()
  )
  $preserved = @{}
  foreach ($processId in $PreserveProcessIds) {
    if ($processId -gt 0) { $preserved[$processId] = $true }
  }
  return @(
    Get-DreamSkinCodexProcesses -Codex $Codex | Where-Object {
      -not $preserved.ContainsKey([int]$_.ProcessId) -and
      # A preserved Codex starts another helper every now and then.
      -not ($preserved.ContainsKey([int]$_.ParentProcessId) -and (Test-DreamSkinHelperCommandLine $_.CommandLine -Known))
    }
  )
}

# Since 26.1215, closing the last window of Codex only hides it, and the app stays in
# the tray. Without any window it is ending by itself in most cases, so it gets time for
# that. Whatever cannot be found out is no answer. The two probes are in multi-instance.ps1.
function Test-DreamSkinCodexInTray {
  param([AllowEmptyCollection()][object[]]$Processes = @())
  try {
    $main = @(Get-DreamSkinCodexMainProcesses -Processes $Processes)
    foreach ($item in $main) { if (!(Test-DreamSkinProcessOwnsWindow $item.ProcessId -Unknown $false)) { return $false } }
    return $main.Count -gt 0
  } catch { return $false }
}

# Only a window on screen can be waiting for an answer. Every process that is no helper is
# asked, whoever its parent is, and one that cannot be asked counts as a window.
function Test-DreamSkinCodexOnScreen {
  param([AllowEmptyCollection()][object[]]$Processes = @())
  foreach ($item in $Processes) {
    if (Test-DreamSkinHelperCommandLine $item.CommandLine -Known) { continue }
    try { if (Test-DreamSkinProcessHasVisibleWindow $item.ProcessId) { return $true } } catch { return $true }
  }
  return $false
}

# A renderer or another helper that an approved Codex started afterwards. It was never
# approved itself, so it is never stopped, but it ends together with that Codex.
function Test-DreamSkinCodexHelper {
  param([object]$Process, [hashtable]$Approved)
  $started = $Approved[[int]$Process.ParentProcessId]
  return $started -is [datetime] -and $Process.CreationDate -is [datetime] -and $Process.CreationDate -ge $started -and
    !$Approved.ContainsKey([int]$Process.ProcessId) -and (Test-DreamSkinHelperCommandLine $Process.CommandLine -Known)
}

# What an approval covers: the processes it was given for and their helpers. A Codex that was
# opened afterwards is not part of it. Skydive, a component of Codex, opens an ordinary one
# a second or two after its own was ended.
function Select-DreamSkinApprovedProcesses {
  param([AllowEmptyCollection()][object[]]$Processes = @(), [Parameter(Mandatory = $true)][hashtable]$Approved)
  return @($Processes | Where-Object {
      ($Approved.ContainsKey([int]$_.ProcessId) -and $Approved[[int]$_.ProcessId] -eq $_.CreationDate) -or
        (Test-DreamSkinCodexHelper -Process $_ -Approved $Approved)
    })
}

# Whether a Codex that was to be closed is still open. Helpers that do not end do not count.
function Test-DreamSkinCodexStillOpen {
  param([Parameter(Mandatory = $true)][object]$Codex, [AllowEmptyCollection()][object[]]$Processes = @())
  $approved = @{}
  foreach ($item in $Processes) { $approved[[int]$item.ProcessId] = $item.CreationDate }
  return @(Select-DreamSkinApprovedProcesses -Processes @(Get-DreamSkinCodexProcesses -Codex $Codex) -Approved $approved |
      Where-Object { !(Test-DreamSkinHelperCommandLine $_.CommandLine) }).Count -gt 0
}

# Compare whole arguments before removing quotes. A different profile can start with the same path and a space.
function Test-DreamSkinCodexSwitch {
  param([string]$CommandLine, [string]$Token)
  foreach ($part in [regex]::Matches($CommandLine, '(?:[^ \t"]+|"(?:[^"\\]|\\.)*")+')) {
    $argument = $part.Value.Replace('"', '')
    if ($argument -ceq '--') { break }
    if ([string]::Equals($argument, $Token, [StringComparison]::OrdinalIgnoreCase)) { return $true }
  }
  return $false
}

# An empty table means the session ended. A failed lookup must stop both restore and rollback.
function Get-DreamSkinWallpaperPortListeners {
  param([int]$Port)
  try { Get-DreamSkinPortListeners -Port $Port }
  catch { throw 'Windows does not tell which Codex owns the wallpaper port. Nothing was closed; state was preserved.' }
}

# Only what belongs to the Codex with the wallpaper, when there is another one beside it: its
# main process, by the wallpaper profile or the port of the session, and its helpers.
# A recorded session retains the old fallback for a lone main process Windows cannot describe.
function Select-DreamSkinWallpaperProcesses {
  param([AllowEmptyCollection()][object[]]$Processes = @(), [string]$StateRoot, [int]$SessionPort,
    [switch]$AllowSingle, [switch]$AllowUnreadableSingle, [AllowEmptyCollection()][object[]]$Listeners)
  $main = @($Processes | Where-Object {
      $item = $_
      if ($item.CommandLine) { return !(Test-DreamSkinHelperCommandLine $item.CommandLine) }
      # Windows does not tell what this one is. It is a helper only if its parent was there before it.
      !@($Processes | Where-Object { $_.ProcessId -eq $item.ParentProcessId -and $_.CreationDate -is [datetime] -and
          $item.CreationDate -is [datetime] -and $_.CreationDate -le $item.CreationDate }).Count
    })
  if ($AllowUnreadableSingle -and $main.Count -eq 1 -and !$main[0].CommandLine) { return $Processes }
  $unknown = 'Several Codex windows are open and Windows does not tell which one has the wallpaper. Nothing was closed; state was preserved.'
  if (@($main | Where-Object { -not $_.CommandLine }).Count) { throw $unknown }
  $profile = [IO.Path]::GetFullPath((Join-Path $StateRoot 'cdp-profile'))
  $byProfile = @($main | Where-Object { Test-DreamSkinCodexSwitch $_.CommandLine "--user-data-dir=$profile" })
  $byPort = @(if ($SessionPort) { $main | Where-Object { Test-DreamSkinCodexSwitch $_.CommandLine "--remote-debugging-port=$SessionPort" } })
  # The port is only what was written down last. When it leads to another one than the profile, nobody can tell which one is meant.
  if ($byProfile.Count -and @($byPort | Where-Object { $byProfile -notcontains $_ }).Count) { throw $unknown }
  if (!$byProfile.Count -and $SessionPort) {
    # A verified lone Codex may omit the switch, but its main process must still own the port.
    if ($AllowSingle -and $main.Count -eq 1) { $byPort = $main }
    if (!$byPort.Count) { return }
    if (!$PSBoundParameters.ContainsKey('Listeners')) { $Listeners = @(Get-DreamSkinWallpaperPortListeners -Port $SessionPort) }
    $byPort = @($byPort | Where-Object { $Listeners.OwningProcess -contains [int]$_.ProcessId })
    if ($byPort.Count -gt 1) { throw $unknown }
  }
  $approved = @{}
  foreach ($item in $(if ($byProfile.Count) { $byProfile } else { $byPort })) { $approved[[int]$item.ProcessId] = $item.CreationDate }
  return Select-DreamSkinApprovedProcesses -Processes $Processes -Approved $approved
}

# The Codex with the wallpaper profile that is open, whatever the records say and wherever its program
# is. A start that failed and was not allowed to close it again leaves no record of it, and the Store can
# replace the installed version while it runs. An unreadable main process can still own the profile.
function Get-DreamSkinWallpaperCodex {
  param([Parameter(Mandatory = $true)][string]$StateRoot)
  $profile = [IO.Path]::GetFullPath((Join-Path $StateRoot 'cdp-profile'))
  $session = [Diagnostics.Process]::GetCurrentProcess().SessionId
  $unknown = '恢复未完成：restore-inspection-failed'
  $codexPath = '\\OpenAI\.Codex_[^\\]+\\app\\ChatGPT\.exe$'
  try {
    $all = @(Get-CimInstance Win32_Process -Filter "Name = 'ChatGPT.exe'" -ErrorAction Stop)
  } catch {
    # Standalone ChatGPT shares the name. A missing path proves nothing.
    foreach ($item in @(Get-Process -Name ChatGPT -ErrorAction SilentlyContinue)) {
      if ($item.SessionId -ne $session) { continue }
      $path = try { $item.Path } catch { $null }
      if (!$path -or $path -match $codexPath) { throw $unknown }
    }
    return
  }
  # A shared profile can belong to another login. Never close a local window in its place.
  foreach ($item in $all) {
    if ($item.SessionId -ne $session -and (Test-DreamSkinCodexSwitch $item.CommandLine "--user-data-dir=$profile")) {
      throw (New-DreamSkinStartException -Category 'restore-inspection-failed' -Message $unknown)
    }
  }
  $running = @($all | Where-Object { $_.SessionId -eq $session })
  if ([IO.Directory]::Exists($profile)) {
    foreach ($item in @(Get-DreamSkinCodexMainProcesses $running)) {
      if (!$item.CommandLine -and (!$item.ExecutablePath -or $item.ExecutablePath -match $codexPath)) { throw $unknown }
    }
  }
  return $running | Where-Object {
    $_.CommandLine -and !(Test-DreamSkinHelperCommandLine $_.CommandLine) -and
      (Test-DreamSkinCodexSwitch $_.CommandLine "--user-data-dir=$profile")
  }
}

function Test-DreamSkinWallpaperCodexOpen {
  param([Parameter(Mandatory = $true)][string]$StateRoot)
  return @(Get-DreamSkinWallpaperCodex -StateRoot $StateRoot).Count -gt 0
}

function Stop-DreamSkinCodex {
  param(
    [Parameter(Mandatory = $true)][object]$Codex,
    [AllowEmptyCollection()][int[]]$PreserveProcessIds = @(),
    [AllowEmptyCollection()][object[]]$ExpectedProcesses,
    [switch]$AllowForce,
    # The user agreed to a restart. End Codex when closing it only hid its window. A window
    # that is still open can be waiting for an answer, so it is kept.
    [switch]$AllowForceWhenHidden
  )
  $processes = @(Get-DreamSkinCodexProcessesExcept -Codex $Codex -PreserveProcessIds $PreserveProcessIds)
  if (!$processes.Count) { return }
  if (!$PSBoundParameters.ContainsKey('ExpectedProcesses')) { $ExpectedProcesses = $processes }
  # Approval belongs to this snapshot, never to every later ChatGPT.exe.
  $expected = @{}
  foreach ($item in $ExpectedProcesses) { $expected[[int]$item.ProcessId] = $item.CreationDate }
  $pinned = @{}
  $changed = New-DreamSkinStartException -Category 'codex-close-failed' -Message 'Codex changed during restart. The new window was preserved. Close it manually or try again.'
  try {
    foreach ($item in $processes) {
      $processId = [int]$item.ProcessId
      if ($item.CreationDate -isnot [datetime] -or $expected[$processId] -ne $item.CreationDate) {
        # A renderer may have appeared while the user was reading the prompt.
        if (Test-DreamSkinCodexHelper -Process $item -Approved $expected) { continue }
        throw $changed
      }
      $live = Get-Process -Id $processId -ErrorAction SilentlyContinue
      if (!$live) { continue }
      $pinned[$processId] = $live
      $null = $live.Handle
      if ([Math]::Abs(($live.StartTime.ToUniversalTime() - $item.CreationDate.ToUniversalTime()).TotalMilliseconds) -gt 1 -or
          !(Test-DreamSkinPathEqual -Left $live.Path -Right $Codex.Executable)) { throw $changed }
    }
    # Windows may not list a process for a moment. It has not ended before its handle says so.
    $left = {
      $listed = @(Select-DreamSkinApprovedProcesses -Processes @(Get-DreamSkinCodexProcesses -Codex $Codex) -Approved $expected)
      $listed
      foreach ($item in $processes) {
        $live = $pinned[[int]$item.ProcessId]
        if ($live -and !$live.HasExited -and $listed.ProcessId -notcontains $item.ProcessId) { $item }
      }
    }
    $asked = @{}
    $deadline = (Get-Date).AddSeconds(15)
    $unseenSince = $hiddenSince = $null
    while ($true) {
      # Codex can have several windows, and its pet is one. Ask each of them once, and only
      # when the one before is gone: Codex goes to the tray with the last one.
      foreach ($item in $processes) {
        if (Test-DreamSkinHelperCommandLine $item.CommandLine) { continue }
        try {
          $live = $pinned[[int]$item.ProcessId]
          $live.Refresh()
          $window = "$($live.MainWindowHandle)"
          if ($window -ne '0' -and !$asked[$window]) { $asked[$window] = $live.CloseMainWindow() }
        } catch { }
      }
      $remaining = @(& $left)
      if (!$remaining.Count) { return }
      $now = Get-Date
      # Either sighting cancels both timers, including the one used after the deadline.
      $visible = Test-DreamSkinCodexOnScreen -Processes $remaining
      if ($visible -or !(Test-DreamSkinCodexInTray -Processes $remaining)) { $hiddenSince = $null } elseif (!$hiddenSince) { $hiddenSince = $now }
      if ($visible -or (Test-DreamSkinCodexOnScreen -Processes $remaining)) { $unseenSince = $hiddenSince = $null } elseif (!$unseenSince) { $unseenSince = $now }
      if (($AllowForce -or $AllowForceWhenHidden) -and $hiddenSince -and ($now - $hiddenSince).TotalSeconds -ge 1.5) { break }
      if ($now -ge $deadline) {
        if ($AllowForce) { break }
        if (!$AllowForceWhenHidden -or !$unseenSince) {
          throw (New-DreamSkinStartException -Category 'codex-close-failed' -Message 'Codex did not close within 15 seconds. Close it manually or explicitly authorize a forced restart.')
        }
        # Without a window, the approval covers whatever is left: helpers, a Codex that only goes on
        # with a queued task, or one that takes long to exit or start.
        if (($now - $unseenSince).TotalSeconds -ge 1.5) { break }
      }
      Start-Sleep -Milliseconds 250
    }
    # Use the handles that were checked above. No other process can take their numbers.
    foreach ($item in $remaining) {
      $live = $pinned[[int]$item.ProcessId]
      if ($live -and !$live.HasExited) { Stop-Process -InputObject $live -Force -ErrorAction SilentlyContinue }
    }
    # Windows can need a second or more to remove a large process.
    $deadline = (Get-Date).AddSeconds(5)
    do {
      Start-Sleep -Milliseconds 250
      if (!@(& $left).Count) { return }
    } while ((Get-Date) -lt $deadline)
    throw (New-DreamSkinStartException -Category 'codex-close-failed' -Message 'Codex could not be stopped safely.')
  } finally {
    foreach ($live in $pinned.Values) { $live.Dispose() }
  }
}

function New-DreamSkinRestartDialog {
  param([string]$Message,[ValidateSet('Restart','Restore','Close')][string]$Purpose='Restart')
  $ErrorActionPreference='Stop'
  Add-Type -AssemblyName PresentationFramework
  $root=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
  # Reuse the approved MIT-licensed product dialog, including button states.
  $source=[xml](Get-Content (Join-Path $root 'scripts/skin-manager.xaml') -Raw -Encoding UTF8)
  $ns=New-Object Xml.XmlNamespaceManager($source.NameTable)
  $ns.AddNamespace('p','http://schemas.microsoft.com/winfx/2006/xaml/presentation')
  $ns.AddNamespace('x','http://schemas.microsoft.com/winfx/2006/xaml')
  $resources=$source.SelectSingleNode('//p:Window.Resources',$ns).OuterXml
  $panel=$source.SelectSingleNode('//*[@x:Name="ConfirmationOverlay"]/p:Border',$ns).OuterXml
  $markup='<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" Title="CodexPage" SizeToContent="WidthAndHeight" WindowStartupLocation="CenterScreen" WindowStyle="None" AllowsTransparency="True" ResizeMode="NoResize" Background="Transparent" Foreground="#172134" FontFamily="Microsoft YaHei UI, Segoe UI" FontSize="15">'+($resources.Replace(' xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"',''))+$panel+'</Window>'
  $window=[Windows.Markup.XamlReader]::Parse($markup)
  $english=$Message -notmatch '[\u4e00-\u9fff]'
  $window.FindName('ConfirmationTitle').Text=if($Purpose -eq 'Restore'){if($english){'Restore the original appearance?'}else{'恢复 Codex 原始外观？'}}elseif($Purpose -eq 'Close'){if($english){'Close Codex and restore?'}else{'关闭 Codex 并恢复原始外观？'}}else{if($english){'Restart Codex?'}else{'重新启动 Codex？'}}
  $window.FindName('ConfirmationMessage').Text=$Message
  $cancel=$window.FindName('ConfirmCancelButton')
  $cancel.Content=if($english){'Not now'}elseif($Purpose -eq 'Restart'){'暂不重启'}else{'取消'}
  $cancel.IsDefault=$true
  $accept=$window.FindName('ConfirmAcceptButton')
  $accept.Content=if($Purpose -eq 'Restore'){if($english){'Restore and restart'}else{'恢复并重启'}}elseif($Purpose -eq 'Close'){if($english){'Close and restore'}else{'关闭并恢复'}}else{if($english){'Restart now'}else{'重启 Codex'}}
  $asset=Join-Path $root 'appearance/codexpage-wordmark.png'
  $window.FindName('ConfirmationWordmark').Source=[Windows.Media.Imaging.BitmapFrame]::Create([uri]$asset)
  $window.Tag=@{Accepted=$false;Closing=$false;TimedOut=$false;Timer=$null;CloseTimer=$null}
  $close={
    param($sender,$event)
    $w=[Windows.Window]::GetWindow($sender)
    if($w.Tag.Closing){return}
    $w.Tag.Accepted=($sender.Name -eq 'ConfirmAcceptButton')
    $w.Close()
  }
  $accept.Add_Click($close);$cancel.Add_Click($close)
  $window.FindName('ConfirmCloseButton').Add_Click($close)
  $window.Add_PreviewKeyDown({param($w,$e) if($e.Key -eq 'Escape'){$e.Handled=$true;$w.Close()}})
  $window.Add_ContentRendered({param($w,$e)
    $null=$w.FindName('ConfirmCancelButton').Focus()
    if([Windows.SystemParameters]::ClientAreaAnimation){
      $a=New-Object Windows.Media.Animation.DoubleAnimation(0,1,[TimeSpan]::FromMilliseconds(160))
      $w.BeginAnimation([Windows.UIElement]::OpacityProperty,$a)
    }
  })
  $window.Add_Closing({param($w,$e)
    if($w.Tag.Closing){return}
    $w.Tag.Closing=$true
    if($w.Tag.Timer){$w.Tag.Timer.Stop()}
    if([Windows.SystemParameters]::ClientAreaAnimation){
      $e.Cancel=$true;$w.IsEnabled=$false
      $a=New-Object Windows.Media.Animation.DoubleAnimation(0,[TimeSpan]::FromMilliseconds(120))
      $w.BeginAnimation([Windows.UIElement]::OpacityProperty,$a)
      $timer=New-Object Windows.Threading.DispatcherTimer
      $timer.Interval=[TimeSpan]::FromMilliseconds(130)
      $timer.Add_Tick({param($t,$e) $t.Stop();$w.Close()}.GetNewClosure())
      $w.Tag.CloseTimer=$timer;$timer.Start()
    }
  })
  return $window
}

# The manager and its own engine compete for one ticket per request. Once
# consumed by the engine, even a late click cannot interrupt a session change.
# No restart is authorised here. Every restart still needs its own consent.
function Enter-DreamSkinManagerCommit {
  if (!$script:FromManager -or $script:DreamSkinCommitStarted) { return }
  $gate=$null
  try {
    $gate=[Threading.Semaphore]::OpenExisting("Local\CodexPage.Apply.$script:ResultToken")
    if (!$gate.WaitOne(0)) {
      Write-DreamSkinStartResult -StateRoot $script:StateRoot -Token $script:ResultToken -Outcome failure -Category cancelled -AppearanceRecovery retained
      exit 0
    }
    $script:DreamSkinDeadlineSignal=[Threading.EventWaitHandle]::OpenExisting("Local\CodexPage.Deadline.$script:ResultToken")
    $script:DreamSkinCommitStarted=$true
    Write-Host '@manager:commit'
  } finally {
    if ($gate) { $gate.Dispose() }
  }
  Assert-DreamSkinManagerDeadline
}

function Assert-DreamSkinManagerDeadline {
  if ($script:DreamSkinDeadlineSignal -and $script:DreamSkinDeadlineSignal.WaitOne(0)) {
    throw [TimeoutException]::new('CodexPage engine deadline reached.')
  }
}

function Get-DreamSkinManagerOwner {
  # The hidden engine process has no active owner. Resolve only its direct
  # parent, not an arbitrary window with the same product title.
  $process=Get-CimInstance Win32_Process -Filter "ProcessId=$PID" -Property ParentProcessId -OperationTimeoutSec 5 -ErrorAction Stop
  $manager=Get-Process -Id $process.ParentProcessId -ErrorAction Stop
  try {
    $current=Get-Process -Id $PID -ErrorAction Stop
    if ($manager.SessionId -ne $current.SessionId -or $manager.StartTime -gt $current.StartTime -or
        $manager.MainWindowHandle -eq [IntPtr]::Zero -or $manager.MainWindowTitle -cne 'CodexPage') {
      throw 'CodexPage owner window is unavailable.'
    }
    return $manager.MainWindowHandle
  } finally {
    if ($current) { $current.Dispose() }
    $manager.Dispose()
  }
}

function Confirm-DreamSkinRestart {
  param([string]$Message,[ValidateRange(0,300)][int]$TimeoutSeconds=0,[ValidateSet('Restart','Restore','Close')][string]$Purpose='Restart')
  $dialog=$null;$mutex=$null;$owned=$false
  try {
    Assert-DreamSkinManagerDeadline
    $mutex=New-Object Threading.Mutex($false,'Local\CodexPage.RestartConfirmation')
    try{$owned=$mutex.WaitOne(0)}catch [Threading.AbandonedMutexException]{$owned=$true}
    if(-not $owned){
      if($script:FromManager){Write-Host '@confirm:busy'}
      return $false
    }
    if($script:FromManager){
      $owner=Get-DreamSkinManagerOwner
      if(!$TimeoutSeconds){
        $TimeoutSeconds=120
        $Message+=if($Message -match '[\u4e00-\u9fff]'){"`n2 分钟内未确认将自动取消。"}else{"`nThis request will be cancelled after 2 minutes."}
      }
    }
    $dialog=New-DreamSkinRestartDialog -Message $Message -Purpose $Purpose
    if($script:FromManager){
      $interop=[Windows.Interop.WindowInteropHelper]::new($dialog)
      $interop.Owner=$owner
      $dialog.WindowStartupLocation='CenterOwner'
      $dialog.ShowInTaskbar=$false
      if($Purpose -eq 'Restart'){Write-Host '@apply:confirm'}
      elseif($Purpose -eq 'Close'){Write-Host '@apply:confirmClose'}
      else{Write-Host '@apply:confirmRestore'}
    }
    if($TimeoutSeconds -gt 0){
      $timer=New-Object Windows.Threading.DispatcherTimer
      $timer.Interval=[TimeSpan]::FromSeconds($TimeoutSeconds)
      $timer.Add_Tick({
        param($t,$e)
        $t.Stop()
        if(!$dialog.Tag.Closing){$dialog.Tag.TimedOut=$true;$dialog.Close()}
      }.GetNewClosure())
      $dialog.Tag.Timer=$timer;$timer.Start()
    }
    $null=$dialog.ShowDialog()
    if($script:FromManager){
      Assert-DreamSkinManagerDeadline
      if($dialog.Tag.TimedOut){Write-Host '@confirm:timeout'}
      if(!$dialog.Tag.Accepted){Write-Host '@apply:declined'}
      elseif($Purpose -eq 'Restart'){Write-Host '@apply:restart'}
      else{Write-Host '@apply:restore'}
    }
    return [bool]$dialog.Tag.Accepted
  } catch {
    if($script:FromManager){Write-Host '@confirm:unavailable'}
    Write-Warning ('Restart confirmation unavailable; Codex was preserved. '+$_.Exception.Message)
    return $false
  } finally {
    if($dialog -and $dialog.Tag.Timer){$dialog.Tag.Timer.Stop()}
    if($dialog -and $dialog.Tag.CloseTimer){$dialog.Tag.CloseTimer.Stop()}
    if($owned){$mutex.ReleaseMutex()}
    if($mutex){$mutex.Dispose()}
  }
}

# The watcher can outlive the browser. Check both sides of the handshake for port reuse.
function Test-DreamSkinWindowConnection {
  param($Codex, [int]$Port, [int]$ProcessId, [string]$BrowserId)
  if ($ProcessId -le 0 -or !$BrowserId) { return $false }
  $ownsPort = {
    $listeners = @(Get-DreamSkinPortListeners -Port $Port)
    if (!$listeners.Count -or @($listeners | Where-Object { $_.OwningProcess -ne $ProcessId }).Count) { return $false }
    return Test-DreamSkinCodexPortOwner -Port $Port -Codex $Codex -Listeners $listeners
  }
  try {
    if (!(& $ownsPort)) { return $false }
    $browser = Get-DreamSkinCdpBrowserIdentity -Port $Port
    return $browser.BrowserId -ceq $BrowserId -and (& $ownsPort)
  } catch { return $false }
}

# Only the Codex with this connection. Another one may be open beside it.
function Invoke-DreamSkinCodexWindowActivation {
  param([Parameter(Mandatory = $true)][object]$Codex, [Parameter(Mandatory = $true)][int]$Port)
  $listeners = @(Get-DreamSkinPortListeners -Port $Port)
  if (-not (Test-DreamSkinCodexPortOwner -Port $Port -Codex $Codex -Listeners $listeners)) { return $false }
  $shell = New-Object -ComObject WScript.Shell
  foreach ($processId in @($listeners | ForEach-Object { [int]$_.OwningProcess } | Select-Object -Unique)) {
    try {
      if ($shell.AppActivate($processId)) { return $true }
    } catch {}
  }
  return $false
}
