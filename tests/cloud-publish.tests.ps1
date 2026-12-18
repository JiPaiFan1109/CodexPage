$ErrorActionPreference = 'Stop'
$root = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString('N'))
$null = [IO.Directory]::CreateDirectory($root)
Add-Type -AssemblyName System.Security
$rsa = New-Object Security.Cryptography.RSACryptoServiceProvider 2048
$rsa.PersistKeyInCsp = $false
try {
  $pub = Join-Path $root 'public.xml'
  $key = Join-Path $root 'test.bin'
  $path = Join-Path $root 'items.json'
  [IO.File]::WriteAllText($pub, $rsa.ToXmlString($false))
  [IO.File]::WriteAllBytes($key, [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($rsa.ToXmlString($true)), $null, 'CurrentUser'))
  $items = foreach ($id in 'a','b') {
    @{ id = $id * 32; kind = 'Image'; name = $id; extension = 'png'; file = $pub; thumbnail = $pub }
  }
  [IO.File]::WriteAllText($path, ($items | ConvertTo-Json))
  $output = & (Join-Path $PSScriptRoot '../tools/cloud/publish-catalog.ps1') -ItemsPath $path -Sequence 2 -SigningKeyPath $key -PublicKeyPath $pub -DryRun
  if ($output -notmatch '2 items, signature verified') { throw 'Two signed items expected' }
  "PASS: PowerShell $($PSVersionTable.PSVersion) signed two local items"
} finally {
  $rsa.Dispose()
  [IO.Directory]::Delete($root, $true)
}
