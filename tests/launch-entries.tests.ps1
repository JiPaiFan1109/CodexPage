$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot '../engine/scripts/common-windows.ps1')
. (Join-Path $PSScriptRoot '../engine/scripts/launch-entries.ps1')
function Assert($Condition,$Message){if(-not $Condition){throw $Message}}
$root=Join-Path ([IO.Path]::GetTempPath()) ('skin-entries-'+[guid]::NewGuid().ToString('N'))
try{
  $desktop=Join-Path $root '桌面';$menu=Join-Path $root '菜单';$launcher=Join-Path $root 'engine/launcher/CodexDynamicSkinLauncher.exe'
  foreach($directory in @($desktop,$menu,(Split-Path $launcher))){[IO.Directory]::CreateDirectory($directory)|Out-Null}
  [IO.File]::WriteAllText($launcher,'fixture')
  $install=[pscustomobject]@{Executable='C:\VerifiedCodex\ChatGPT.exe';PackageFamilyName='OpenAI.Codex_fixture'}
  $plain=Join-Path $menu 'Codex.lnk';$custom=Join-Path $menu 'Custom Codex.lnk';$other=Join-Path $menu 'ChatGPT.lnk';$package=Join-Path $menu 'Package Codex.lnk'
  foreach($path in @($plain,$custom,$other,$package)){
    $link=(New-DreamSkinUnicodeShortcut $path);$link.TargetPath=$install.Executable
    if($path -eq $custom){$link.Arguments='--user-data-dir=C:\other-profile'}
    if($path -eq $other){$link.TargetPath='C:\OtherChatGPT\ChatGPT.exe'}
    if($path -eq $package){$link.TargetPath=Join-Path $env:WINDIR 'explorer.exe';$link.Arguments='shell:AppsFolder\OpenAI.Codex_fixture!App'}
    $link.Save()
  }
  $original=(Get-FileHash $plain).Hash;$customHash=(Get-FileHash $custom).Hash;$otherHash=(Get-FileHash $other).Hash
  $entries=@(Set-DreamSkinLaunchEntries $root @($desktop,$menu) @($install) $desktop)
  Assert ($entries.Count -eq 3) 'Must route plain/package links and create desktop entry'
  Assert ((New-DreamSkinUnicodeShortcut $plain).TargetPath -ieq $launcher) 'Plain launch must use wallpaper launcher'
  Assert ((Get-FileHash $custom).Hash -ceq $customHash -and (Get-FileHash $other).Hash -ceq $otherHash) 'Custom profiles and other applications must stay unchanged'
  $link=(New-DreamSkinUnicodeShortcut $package);$link.Description='User edited';$link.Save();$edited=(Get-FileHash $package).Hash
  $again=@(Set-DreamSkinLaunchEntries $root @($desktop,$menu) @($install) $desktop)
  Assert ($again.Count -eq 3 -and (Get-FileHash $package).Hash -ceq $edited) 'Repeated setup must retain backups and user changes'
  Restore-DreamSkinLaunchEntries $root
  Assert ((Get-FileHash $plain).Hash -ceq $original) 'Restore must put original link bytes back'
  Assert (-not (Test-Path (Join-Path $desktop 'Codex.lnk'))) 'Restore must remove the generated entry'
  Assert ((Get-FileHash $package).Hash -ceq $edited) 'Restore must preserve a subsequently edited link'
  # The Store replaces the whole versioned folder on every Codex update.
  $versions=foreach($number in 1,2){
    $app=Join-Path $root "store/OpenAI.Codex_$number/app"
    [IO.Directory]::CreateDirectory((Join-Path $app 'resources'))|Out-Null
    [IO.File]::WriteAllText((Join-Path $app 'ChatGPT.exe'),'program')
    [pscustomobject]@{Executable=[IO.Path]::GetFullPath((Join-Path $app 'ChatGPT.exe'));PackageFamilyName='OpenAI.Codex_fixture'}
  }
  $start=Join-Path $root 'start';[IO.Directory]::CreateDirectory($start)|Out-Null
  $made=Join-Path $start 'Codex.lnk';$own=Join-Path $start 'Codex own.lnk'
  $link=New-DreamSkinUnicodeShortcut $own;$link.TargetPath=$versions[0].Executable;$link.Save();$ownOriginal=(Get-FileHash $own).Hash
  # Without the icon file the program path is all there is, as in earlier versions.
  $null=Set-DreamSkinLaunchEntries $root @($start) @($versions[0]) $start
  Assert ((New-DreamSkinUnicodeShortcut $made).IconLocation -ieq ($versions[0].Executable+',0')) 'Codex without an icon file must keep its program icon'
  Remove-Item -LiteralPath (Join-Path $root 'store/OpenAI.Codex_1') -Recurse -Force
  [IO.File]::WriteAllText((Join-Path (Split-Path $versions[1].Executable) 'resources/chatgpt-app-light.ico'),'icon')
  $repaired=@(Set-DreamSkinLaunchEntries $root @($start) @($versions[1]) $start)
  Assert ($repaired.Count -eq 2) 'Repairing an icon must not add records'
  Remove-Item -LiteralPath (Join-Path $root 'store/OpenAI.Codex_2') -Recurse -Force
  foreach($path in $made,$own){
    $link=New-DreamSkinUnicodeShortcut $path
    $picture=$link.IconLocation -replace ',0$',''
    Assert (Test-Path -LiteralPath $picture -PathType Leaf) ('A Codex update left a shortcut without its icon: '+$picture)
    Assert ($link.TargetPath -ieq $launcher) 'Repairing an icon changed the target'
  }
  $link=New-DreamSkinUnicodeShortcut $made;$link.IconLocation='C:\Mine\own.ico,0';$link.Save();$chosen=(Get-FileHash $made).Hash
  $null=Set-DreamSkinLaunchEntries $root @($start) @($versions[1]) $start
  Assert ((Get-FileHash $made).Hash -ceq $chosen) 'An icon chosen by the user was replaced'
  Restore-DreamSkinLaunchEntries $root
  Assert ((Get-FileHash $own).Hash -ceq $ownOriginal) 'A repaired link must still be restored exactly'
  Assert ((Get-FileHash $made).Hash -ceq $chosen) 'Restore removed a link the user had changed'
  'PASS: real Unicode shortcuts, verified targets, custom profile exclusion, package links, idempotence, icons across Codex updates, exact restoration and user-edit preservation'
}finally{
  $resolved=[IO.Path]::GetFullPath($root)
  if(-not $resolved.StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'skin-entries-'),[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe cleanup'}
  if(Test-Path -LiteralPath $resolved){Remove-Item -LiteralPath $resolved -Recurse -Force}
}
