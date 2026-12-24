[CmdletBinding()]
param([string]$RepositoryRoot,[switch]$RequireRelease)
$ErrorActionPreference='Stop'
if(-not $RepositoryRoot){$RepositoryRoot=Split-Path $PSScriptRoot -Parent}
$version=[IO.File]::ReadAllText((Join-Path $RepositoryRoot 'VERSION')).Trim()
if($version -notmatch '^\d+\.\d+\.\d+$'){throw 'Invalid VERSION.'}
$package=[IO.File]::ReadAllText((Join-Path $RepositoryRoot 'package.json')) | ConvertFrom-Json
if($package.version -cne $version){throw 'package.json version differs from VERSION.'}
$changelog=[IO.File]::ReadAllText((Join-Path $RepositoryRoot 'CHANGELOG.md'))
$first=[regex]::Match($changelog,'(?m)^##\s+(\d+\.\d+\.\d+)\b[^\r\n]*')
if(-not $first.Success -or $first.Groups[1].Value -cne $version){throw 'First CHANGELOG release differs from VERSION.'}
$expected='https://github.com/JiPaiFan1109/CodexPage/releases/tag/v'+$version
# Preview branches link to checked-in notes. A tagged build still requires a real release link.
$preview=$first.Value -match '候选版\s*$'
if($preview -and $RequireRelease){throw 'Release builds require a final changelog and tag links.'}
foreach($name in @('README.md','README.en.md')){
  if($preview){
    $english=$name -eq 'README.en.md'
    $expected=if($english){"docs/releases/v$version.en.md"}else{"docs/releases/v$version.md"}
    $title=if($english){"# CodexPage $version release candidate"}else{"# CodexPage $version 候选版"}
    $notes=Join-Path $RepositoryRoot $expected
    if(-not (Test-Path -LiteralPath $notes -PathType Leaf)){throw "Missing preview notes for $version ($name)."}
    $heading=([IO.File]::ReadAllLines($notes) | Select-Object -First 1)
    if($heading -cne $title){throw "Preview notes differ from VERSION ($version)."}
  }
  $text=[IO.File]::ReadAllText((Join-Path $RepositoryRoot $name))
  $row=[regex]::Match($text,'(?m)^\|\s*\d{4}-\d{2}-\d{2}\s*\|\s*\[(\d+\.\d+\.\d+)\]\(([^)]+)\)\s*\|')
  if(-not $row.Success -or $row.Groups[1].Value -cne $version -or $row.Groups[2].Value -cne $expected){throw "$name first release row or link differs from VERSION ($version)."}
}
$node=([IO.File]::ReadAllText((Join-Path $RepositoryRoot 'scripts/node-runtime.json')) | ConvertFrom-Json).version
if([IO.File]::ReadAllText((Join-Path $RepositoryRoot 'SECURITY.md')) -cnotmatch ('Node\.js '+[regex]::Escape($node)+'(?!\.?\d)')){throw "SECURITY.md does not name the pinned Node.js version ($node)."}
Write-Output "PASS release documentation matches $version"
