param(
  [Parameter(Mandatory=$true)][string]$EsbuildPath,
  [Parameter(Mandatory=$true)][string]$OutputPath,
  [switch]$VerifyCheckedIn
)
$ErrorActionPreference='Stop'
$esbuild=(Resolve-Path -LiteralPath $EsbuildPath).Path
$version=& $esbuild --version
if($LASTEXITCODE -ne 0 -or $version -cne '0.25.12'){throw 'Use esbuild 0.25.12 for this isolated build.'}
$output=[IO.Path]::GetFullPath($OutputPath)
if(Test-Path -LiteralPath $output){throw 'Use a new isolated output file.'}
$entry=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../../engine/minecodex/renderer-entry.mjs')).Path
# esbuild uses its working directory when naming modules in the browser bundle.
Push-Location -LiteralPath (Join-Path $PSScriptRoot '../..')
try {
  & $esbuild $entry --bundle --platform=browser --format=iife --global-name=MineCodexRenderer --target=chrome118 "--outfile=$output"
} finally {
  Pop-Location
}
if($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $output -PathType Leaf)){throw 'MineCodex renderer build failed.'}
if($VerifyCheckedIn){
  $checkedIn=Join-Path $PSScriptRoot '../../engine/minecodex/renderer-bundle.js'
  # Git may normalize CRLF on Windows checkouts. Keep all other bytes significant.
  $source=[IO.File]::ReadAllText($checkedIn).Replace("`r`n","`n")
  $generated=[IO.File]::ReadAllText($output).Replace("`r`n","`n")
  if(-not [string]::Equals($source,$generated,[StringComparison]::Ordinal)){
    throw 'renderer-bundle.js differs from pinned esbuild output. Rebuild it from renderer-entry.mjs.'
  }
}
Get-FileHash -LiteralPath $output -Algorithm SHA256
