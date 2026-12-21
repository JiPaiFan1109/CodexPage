# Media fixtures must never contend with another test or the installed monitor.
# Keep real Windows mutexes, scoped to a single temporary test environment.
$script:mediaLockName='Local\CodexPage.MediaTest.'+[guid]::NewGuid().ToString('N')
function Get-DreamSkinMediaManagerMutexName { $script:mediaLockName+'.Media' }
function Enter-DreamSkinOperationLock {
  param([int]$TimeoutMilliseconds=20000)
  $mutex=[Threading.Mutex]::new($false,$script:mediaLockName+'.Operation')
  if (!$mutex.WaitOne($TimeoutMilliseconds)) { $mutex.Dispose(); throw 'Fixture operation timed out' }
  return $mutex
}
