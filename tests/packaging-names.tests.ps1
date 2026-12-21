$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot -Parent
$release=[IO.File]::ReadAllText((Join-Path $repo 'scripts/build-release.ps1'))
$app=[IO.File]::ReadAllText((Join-Path $repo 'scripts/build-app.ps1'))
function Assert([bool]$condition,[string]$message){if(-not $condition){throw $message}}
Assert ($release -match 'CodexPage-\$version-windows-x64\.zip') 'Release build must emit the canonical CodexPage ZIP name.'
Assert ($release -match 'Codex-Dynamic-Skin-\$version-windows-x64\.zip') 'Release build must retain the legacy ZIP name.'
Assert ($release -match 'Copy-Item -LiteralPath \$zipPath -Destination \$legacyZipPath') 'Legacy ZIP must be a byte-identical copy.'
Assert ($app -match "\$canonicalSetupName='CodexPage-Setup\.exe'") 'App build must define canonical setup name.'
Assert ($app -match "\$legacySetupName='Codex-Skin-Manager-Setup\.exe'") 'App build must retain legacy setup name.'
Assert ($app -match 'Copy-Item -LiteralPath \$generatedSetup -Destination \$canonicalSetup') 'Canonical setup must alias the compiled installer.'
Assert ($app -match 'Copy-Item -LiteralPath \$generatedSetup -Destination \$setup') 'Legacy setup must alias the compiled installer.'
$installer=[IO.File]::ReadAllText((Join-Path $repo 'installer/windows.iss'))
$icons=($installer -split '\[Icons\]')[1] -split '\[Run\]' | Select-Object -First 1
$menuIcons=@($icons -split '\r?\n' | Where-Object {$_ -match '^Name: "\{#ProgramsRoot\}'})
Assert ($menuIcons.Count -eq 1 -and $menuIcons[0].StartsWith('Name: "{#ProgramsRoot}\CodexPage"; Filename: "{app}\CodexSkinManager.exe"')) 'Start menu must expose only the direct CodexPage manager entry.'
$cleanup=($installer -split '\[InstallDelete\]')[1] -split '\[Icons\]' | Select-Object -First 1
foreach($old in @('Codex Dream Skin.lnk','Codex Dream Skin - Tray.lnk','CodexPage\CodexPage.lnk','CodexPage\打开换肤版 Codex.lnk','CodexPage\卸载.lnk')){
  Assert ($cleanup.Contains('Type: files; Name: "{#ProgramsRoot}\'+$old+'"')) ('Missing legacy menu cleanup: '+$old)
}
Assert ($cleanup.Contains('Type: dirifempty; Name: "{#ProgramsRoot}\CodexPage"')) 'Only remove the old menu folder when empty.'
Assert (-not $cleanup.Contains('filesandordirs')) 'Menu migration must not recursively delete user files.'
# The converter cache is shared by every copy on this account. Only the released build may remove it.
$uninstall=($installer -split '\[UninstallDelete\]')[1] -split '\[InstallDelete\]' | Select-Object -First 1
$shared=[regex]::Match($uninstall,'(?s)#ifndef TestInstallRoot(.+?)#endif').Groups[1].Value
Assert (!$uninstall.Contains('MediaTools') -and !$uninstall.Contains('download-*')) 'Media cleanup must never recursively delete unverified data.'
Assert ($installer -match "(?s)#ifdef TestInstallRoot\s+Params := Params \+ ' -MediaCache Isolated';\s+#else\s+Params := Params \+ ' -MediaCache Account';\s+#endif") 'Only production uninstall may request account cache cleanup.'
Assert (-not ($uninstall.Replace($shared,'')).Contains('{localappdata}')) 'A test build must not remove the shared converter.'
Assert (@($uninstall -split '\r?\n' | Where-Object {$_ -match '^Type: filesandordirs' -and $_ -notmatch '\\editor-runtime"\s*$'}).Count -eq 0) 'Uninstall must keep wallpapers, works and settings.'
Assert ($installer -match '(?m)^OutputBaseFilename=CodexPage-Setup\s*$') 'Compiler must emit the canonical installer name.'
Assert ($app -match 'Write-Output \$canonicalSetup\b') 'Build output must return the canonical installer path.'
foreach($readme in @('README.md','README.en.md')){
  $text=[IO.File]::ReadAllText((Join-Path $repo $readme))
  Assert ($text.Contains('/releases/latest/download/CodexPage-Setup.exe')) 'Primary download must use CodexPage.'
  Assert (-not $text.Contains('Codex-Skin-Manager-Setup.exe')) 'README must not direct users to the legacy alias.'
}
$workflow=[IO.File]::ReadAllText((Join-Path $repo '.github/workflows/release-windows.yml'))
Assert ($workflow.Contains('uses: ./.github/workflows/stage-reviewed-release.yml') -and $workflow -notmatch '-Publish') 'Only reviewed drafts are allowed'
foreach($file in Get-ChildItem -LiteralPath (Join-Path $repo '.github/workflows') -Filter '*.yml'){
  $yaml=[IO.File]::ReadAllText($file.FullName)
  Assert ($yaml -notmatch 'uses: actions/[^@]+@(?![a-f0-9]{40}\b)') 'Action SHA required'
  Assert ([regex]::Matches($yaml,'actions/checkout@').Count -eq [regex]::Matches($yaml,'persist-credentials: false').Count) 'Do not persist credentials'
}
$publisher=[IO.File]::ReadAllText((Join-Path $repo 'scripts/publish-release-assets.ps1'))
Assert ($publisher.Contains('get-release-assets.ps1')) 'Publisher must validate the complete release inventory.'
Assert ($publisher.Contains('foreach($name in $names)')) 'Publisher must process all validated assets.'
Assert ($publisher.Contains("'--title',('CodexPage '")) 'Release title must use CodexPage.'
$verification=[IO.File]::ReadAllText((Join-Path $repo '.github/workflows/verify-windows.yml'))
Assert (-not $verification.Contains('Expand-Archive .\dist\*.zip')) 'CI extraction must select the canonical ZIP, not both aliases.'
$updater=[IO.File]::ReadAllText((Join-Path $repo 'scripts/app-update.ps1'))
Assert (-not $updater.Contains('JiPaiFan1109/Codex-SkinDIY/')) 'Update discovery must use the current repository.'
'PASS canonical downloads, CI inventory and byte-identical compatibility aliases'

$stage=[IO.File]::ReadAllText((Join-Path $repo '.github/workflows/stage-reviewed-release.yml'))
foreach($guard in @('refs/heads/main','refs/tags/','verify-windows.yml','$run.workflow_id -ne $workflow.id',
  '$run.head_repository.full_name','$run.head_sha -ne $sha',"$([char]36)run.event -ne 'push'",
  '$draft.target_commitish -cne $sha','-not $draft.draft','Existing draft asset differs')){
  Assert ($stage.Contains($guard)) "Missing reviewed draft guard $guard"
}
Assert ($stage -notmatch '--clobber|--latest|release edit|-Publish') 'A draft job cannot overwrite assets or promote a release'
foreach($file in @('cloud-publish','manager-pending','rollback-confirm','connection-performance','work-read-lock')){
  Assert ($verification.Contains("$file.tests.ps1")) "Regression absent from CI: $file"
}
