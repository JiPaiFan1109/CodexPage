# Builds the cloud wallpaper catalog, signs it with the CodexPage update key and
# publishes it through the Worker (PUT /v1/catalog). Every listed file must
# already be uploaded (tools/cloud/upload-blobs.mjs); the Worker checks that
# and refuses unsigned or older catalogs.
#   powershell -File publish-catalog.ps1 -ItemsPath items.json -Sequence 1 [-BaseUrl ...] [-DryRun]
# items.json: [{ "id": "<32 hex>", "kind": "Video"|"Image", "name": "...", "file": "<path>",
#                "thumbnail": "<png path>", "extension": "mp4"|"png"|... }]
param(
  [Parameter(Mandatory)][string]$ItemsPath,
  [Parameter(Mandatory)][ValidateRange(1, 9007199254740991)][long]$Sequence,
  [string]$BaseUrl = 'https://codexpage-share.jipaifanyyds.workers.dev',
  [string]$SigningKeyPath = (Join-Path $env:LOCALAPPDATA 'CodexDynamicSkinReleaseKeys/update-rsa.dpapi'),
  [string]$PublicKeyPath = (Join-Path $PSScriptRoot '../../scripts/update-public-key.xml'),
  [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
function Sha([string]$Path) { (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }
$items = Get-Content -LiteralPath $ItemsPath -Raw -Encoding UTF8 | ConvertFrom-Json
$entries = @(foreach ($item in $items) {
    if ($item.id -cnotmatch '^[0-9a-f]{32}$' -or $item.kind -cnotin @('Image', 'Video')) { throw "Invalid item: $($item.id)" }
    [ordered]@{
      id = $item.id; kind = $item.kind; name = $item.name; extension = $item.extension
      size = (Get-Item -LiteralPath $item.file).Length; sha256 = Sha $item.file
      thumbnailSize = (Get-Item -LiteralPath $item.thumbnail).Length; thumbnailSha256 = Sha $item.thumbnail
      importedAtUtc = [datetime]::UtcNow.ToString('o')
    }
  })
$index = [ordered]@{ schema = 'codexpage-catalog/1'; sequence = $Sequence; generatedAt = [datetime]::UtcNow.ToString('o'); items = $entries } | ConvertTo-Json -Depth 5 -Compress
$bytes = [Text.Encoding]::UTF8.GetBytes($index)
$rsa = New-Object Security.Cryptography.RSACryptoServiceProvider; $rsa.PersistKeyInCsp = $false
try {
  Add-Type -AssemblyName System.Security
  $privateXml = [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($SigningKeyPath), $null, [Security.Cryptography.DataProtectionScope]::CurrentUser))
  $rsa.FromXmlString($privateXml); $privateXml = $null
  $signature = [Convert]::ToBase64String($rsa.SignData($bytes, 'SHA256'))
} finally { $privateXml = $null; $rsa.Dispose() }
$verify = New-Object Security.Cryptography.RSACryptoServiceProvider; $verify.PersistKeyInCsp = $false
try { $verify.FromXmlString([IO.File]::ReadAllText($PublicKeyPath)); if (-not $verify.VerifyData($bytes, 'SHA256', [Convert]::FromBase64String($signature))) { throw 'Signature does not verify with the shipped public key.' } } finally { $verify.Dispose() }
"catalog: $($entries.Count) items, signature verified with the shipped public key"
if ($DryRun) { return }
$body = @{ index = $index; signature = $signature } | ConvertTo-Json -Compress
$response = Invoke-WebRequest -Uri ($BaseUrl + '/v1/catalog') -Method Put -Body ([Text.Encoding]::UTF8.GetBytes($body)) -ContentType 'application/json' -UseBasicParsing
"published: $($response.StatusCode) $($response.Content)"
