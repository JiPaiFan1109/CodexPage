$ErrorActionPreference='Stop'
$pin=Get-Content -LiteralPath (Join-Path $PSScriptRoot '../scripts/ffmpeg-runtime.json') -Raw|ConvertFrom-Json
$pattern='^https://github\.com/BtbN/FFmpeg-Builds/releases/download/(autobuild-(\d{4})-(\d{2})-(\d{2})-\d\d-\d\d)/([^/]+)\.zip$'
if($pin.sha256 -cnotmatch '^[0-9a-f]{64}$'){throw 'Missing pinned upstream archive'}
if($pin.url -cnotmatch $pattern){throw 'Expected dated upstream URL'}
if([int]$Matches[4] -ne [datetime]::DaysInMonth([int]$Matches[2],[int]$Matches[3]) -or $Matches[5] -cne $pin.directory -or !$pin.build.EndsWith($Matches[1])){throw 'Use a retained month-end release with matching metadata'}
$global:pinCalls=0
function Invoke-WebRequest { $global:pinCalls++; throw 'offline' }
function Invoke-RestMethod { throw 'Unexpected alternative download' }
$dest=Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString('N'))
try {
  & (Join-Path $PSScriptRoot '../scripts/prepare-media-tools.ps1') -Destination $dest
  throw 'Unexpected success'
} catch { if ($global:pinCalls -ne 1 -or $_.Exception.Message -notlike '*固定版本*') { throw } }
if(Test-Path -LiteralPath $dest){throw 'Unexpected installation'}
