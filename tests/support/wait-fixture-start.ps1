# Slow Windows PowerShell cold starts should not consume the time budget for
# the operation under test. Keep a separate bound, including nested hosts.
function Wait-FixtureStart {
  param([Diagnostics.Process]$Process, [string]$Marker)
  $timer=[Diagnostics.Stopwatch]::StartNew()
  while (![IO.File]::Exists($Marker)) {
    if ($Process.WaitForExit(50)) { break }
    if ($timer.Elapsed.TotalSeconds -ge 120) { throw 'PowerShell fixture startup timed out' }
  }
  if (![IO.File]::Exists($Marker)) { throw 'PowerShell fixture exited before startup' }
}
