$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
$checker=Join-Path $repo 'scripts/check-release-docs.ps1'
if(-not (Test-Path -LiteralPath $checker)){throw 'Missing release documentation checker.'}
$fixture=Join-Path ([IO.Path]::GetTempPath()) ('release-docs-test-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $fixture | Out-Null
function Write-Fixture([string]$Name,[string]$Text){[IO.File]::WriteAllText((Join-Path $fixture $Name),$Text,[Text.UTF8Encoding]::new($false))}
function Reset-Fixture {
  Write-Fixture 'VERSION' '9.2.0'
  Write-Fixture 'package.json' '{"version":"9.2.0"}'
  New-Item -Path (Join-Path $fixture 'scripts') -ItemType Directory -Force | Out-Null
  Write-Fixture 'scripts/node-runtime.json' '{"version":"24.22.1"}'
  Write-Fixture 'SECURITY.md' 'Releases pin Node.js 24.22.1.'
  Write-Fixture 'CHANGELOG.md' "# Changelog`n## 9.2.0 - 2026-11-03`n## 9.1.0 - historical"
  foreach($name in @('README.md','README.en.md')){Write-Fixture $name "| Date | Version | Changes |`n| --- | --- | --- |`n| 2026-11-03 | [9.2.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v9.2.0) | Latest |`n| 2026-10-01 | [9.1.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v9.1.0) | Historical |"}
}
function Expect-Failure([string]$Name,[string]$Text){
  Reset-Fixture
  Write-Fixture $Name $Text
  $failed=$false
  try{& $checker -RepositoryRoot $fixture | Out-Null}catch{$failed=$true}
  if(-not $failed){throw "Checker accepted stale or missing metadata in $Name"}
}
try{
  Reset-Fixture
  & $checker -RepositoryRoot $fixture
  Expect-Failure 'package.json' '{"version":"9.1.0"}'
  Expect-Failure 'SECURITY.md' 'Releases pin Node.js 24.22.0.'
  Expect-Failure 'CHANGELOG.md' "## 9.1.0 - old`n## 9.2.0 - misplaced"
  foreach($name in @('README.md','README.en.md')){
    Expect-Failure $name "Latest 9.2.0`n| 2026-10-01 | [9.1.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v9.1.0) | stale table |"
    Expect-Failure $name '| 2026-11-03 | [9.2.0](https://github.com/JiPaiFan1109/CodexPage/releases/tag/v9.1.0) | wrong target |'
    Expect-Failure $name 'No release table'
  }
  # A candidate is readable before any remote tag exists. Stale local links and release mode still fail.
  Reset-Fixture
  Write-Fixture 'CHANGELOG.md' '## 9.2.0 — 2026-11-03 候选版'
  foreach($name in @('README.md','README.en.md')){Write-Fixture $name '| 2026-11-03 | [9.2.0](docs/releases/v9.2.0.md) | Preview |'}
  function Expect-PreviewFailure([string]$Case,[switch]$RequireRelease){
    $rejected=$false
    try{& $checker -RepositoryRoot $fixture -RequireRelease:$RequireRelease | Out-Null}catch{$rejected=$true}
    if(-not $rejected){throw "Preview docs gate accepted $Case"}
  }
  Write-Fixture 'README.en.md' '| 2026-11-03 | [9.2.0](docs/releases/v9.2.0.en.md) | Preview |'
  Expect-PreviewFailure 'missing notes'
  New-Item -Path (Join-Path $fixture 'docs/releases') -ItemType Directory -Force | Out-Null
  Write-Fixture 'docs/releases/v9.2.0.md' '# CodexPage 9.1.0 候选版'
  Expect-PreviewFailure 'stale notes'
  Write-Fixture 'docs/releases/v9.2.0.en.md' '# CodexPage 9.2.0 release candidate'
  Write-Fixture 'docs/releases/v9.2.0.md' '# CodexPage 9.2.0 候选版'
  & $checker -RepositoryRoot $fixture
  Expect-PreviewFailure 'candidate on release' -RequireRelease
  Write-Fixture 'README.en.md' '| 2026-11-03 | [9.2.0](docs/releases/v9.1.0.md) | Preview |'
  Expect-PreviewFailure 'stale preview link'
  Reset-Fixture
  & $checker -RepositoryRoot $fixture -RequireRelease
  & $checker
  # The homepage image and the installation instructions must follow GitHub Latest.
  $homepage=[IO.File]::ReadAllText((Join-Path $repo 'README.md'))
  $installer='https://github.com/JiPaiFan1109/CodexPage/releases/latest/download/CodexPage-Setup.exe'
  $button=[regex]::Match($homepage,'<a href="([^"]+)"[^>]*>\s*<picture>\s*(?:<source [^>]*>\s*)*<img src="docs/images/download-windows\.svg"')
  $instructions=[regex]::Match($homepage,'\[[^\]\r\n]*CodexPage-Setup\.exe\]\(([^)]+)\)')
  if($button.Groups[1].Value -cne $installer -or $instructions.Groups[1].Value -cne $installer){
    throw 'Use the stable releases/latest/download/CodexPage-Setup.exe URL for both download links.'
  }
  $rows='(?m)^\| \d{4}-\d{2}-\d{2} \| \['
  $visible=[regex]::Replace($homepage,'(?is)<details\s*>.*?</details>','')
  if([regex]::Matches($visible,$rows).Count -ne [Math]::Min(5,[regex]::Matches($homepage,$rows).Count)){
    throw 'Show the five latest releases. Move older rows into the collapsed history table.'
  }
  # The real build must reject stale docs before loading installer code or downloading Node.
  Reset-Fixture
  Write-Fixture 'README.md' 'Stale release table'
  $scripts=Join-Path $fixture 'scripts'
  Copy-Item -LiteralPath $checker -Destination $scripts
  Copy-Item -LiteralPath (Join-Path $repo 'scripts/build-release.ps1') -Destination $scripts
  $blocked=$false
  try{& (Join-Path $scripts 'build-release.ps1') | Out-Null}catch{$blocked=$_.Exception.Message -like 'README.md first release row*'}
  if(-not $blocked){throw 'Build did not stop at the documentation gate.'}
  'PASS release documentation: valid history, stale versions, missing tables and wrong release links'
}finally{
  if([IO.Path]::GetFullPath($fixture).StartsWith([IO.Path]::GetFullPath([IO.Path]::GetTempPath()),[StringComparison]::OrdinalIgnoreCase)) {Remove-Item -LiteralPath $fixture -Recurse -Force}
}
