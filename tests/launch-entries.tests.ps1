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
  Assert ((Restore-DreamSkinLaunchEntries $root) -eq 1) 'The edited link leads to a program that is about to be removed'
  Assert ((Get-FileHash $plain).Hash -ceq $original) 'Restore must put original link bytes back'
  Assert (-not (Test-Path (Join-Path $desktop 'Codex.lnk'))) 'Restore must remove the generated entry'
  Assert ((Get-FileHash $package).Hash -ceq $edited) 'Restore must preserve a subsequently edited link'
  Remove-Item -LiteralPath $package
  Assert ((Restore-DreamSkinLaunchEntries $root) -eq 0) 'A link that is gone was still reported'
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
  Assert ((Restore-DreamSkinLaunchEntries $root) -eq 1) 'Only the link with the chosen icon still leads to this program'
  Assert ((Get-FileHash $own).Hash -ceq $ownOriginal) 'A repaired link must still be restored exactly'
  Assert ((Get-FileHash $made).Hash -ceq $chosen) 'Restore removed a link the user had changed'
  Remove-Item -LiteralPath $made
  # The copy of the icon is removed with the program. A link that leads back to Codex keeps a picture, one that is still ours or has its own is not touched.
  $links=@{}
  foreach($name in 'back','ours','own'){$links[$name]=Join-Path $start "$name.lnk";$link=New-DreamSkinUnicodeShortcut $links[$name];$link.TargetPath=$versions[1].Executable;$link.Save()}
  foreach($part in 'ChatGPT.exe','resources/chatgpt-app-light.ico'){
    $file=Join-Path (Split-Path $versions[1].Executable) $part
    [IO.Directory]::CreateDirectory((Split-Path $file))|Out-Null;[IO.File]::WriteAllText($file,'fixture')
  }
  $null=Set-DreamSkinLaunchEntries $root @($start) @($versions[1])
  foreach($name in 'back','ours','own'){
    $link=New-DreamSkinUnicodeShortcut $links[$name];$link.Description='User edited'
    if($name -ne 'ours'){$link.TargetPath=$versions[1].Executable}
    if($name -eq 'own'){$link.IconLocation='C:\Mine\own.ico,0'}
    $link.Save()
  }
  # One that still leads to this program stays as it is, but setup has to mention it.
  Assert ((Restore-DreamSkinLaunchEntries $root) -eq 1) 'One link will not work any more, the other two will'
  $left=@(Read-DreamSkinUtf8File (Join-Path $root 'backups/launch-entries/entries.json')|ConvertFrom-Json|ForEach-Object {$_})
  Assert ($left.Count -eq 1 -and $left[0].Path -ieq $links.ours) 'The wrong link was reported'
  # Installed again, it works as before, and the next uninstall mentions it as well. The other two are routed again.
  $list=Join-Path $root 'backups/launch-entries/entries.json'
  function Read-Paths {return (@(Read-DreamSkinUtf8File $list|ConvertFrom-Json|ForEach-Object {$_})|ForEach-Object {Split-Path $_.Path -Leaf}|Sort-Object) -join ' '}
  $saved=@{};foreach($name in 'back','own'){$saved[$name]=[IO.File]::ReadAllBytes($links[$name])}
  $null=Set-DreamSkinLaunchEntries $root @($start) @($versions[1])
  Assert ((Read-Paths) -eq 'back.lnk ours.lnk own.lnk' -and [IO.File]::ReadAllText($list) -notmatch 'Left') "Wrong records: $(Read-Paths)"
  Assert ((Restore-DreamSkinLaunchEntries $root) -eq 1 -and (Read-Paths) -eq 'ours.lnk') 'The link that still leads here was forgotten'
  foreach($name in 'back','own'){Assert (@(Compare-Object $saved[$name] ([IO.File]::ReadAllBytes($links[$name]))).Count -eq 0) "$name was not put back"}
  $copy=[IO.Path]::GetFullPath((Join-Path $root 'icons/chatgpt-app-light.ico'))
  foreach($case in @('back',$versions[1].Executable,$versions[1].Executable),@('ours',$launcher,$copy),@('own',$versions[1].Executable,'C:\Mine\own.ico')){
    $link=New-DreamSkinUnicodeShortcut $links[$case[0]]
    Assert ($link.Description -eq 'User edited' -and (Test-DreamSkinPathEqual $link.TargetPath $case[1]) -and $link.IconLocation -ieq ($case[2]+',0')) "$($case[0]): $($link.TargetPath), $($link.IconLocation)"
  }
  # Deleted as setup told, or replaced by an own one: a new installation starts afresh with both.
  $again=Join-Path $root 'again';[IO.Directory]::CreateDirectory($again)|Out-Null
  $links=@{made=(Join-Path $again 'Codex.lnk');mine=(Join-Path $again 'Mine.lnk')}
  function Save-Own {$link=New-DreamSkinUnicodeShortcut $links.mine;$link.TargetPath=$versions[1].Executable;$link.Save()}
  $setup={$null=Set-DreamSkinLaunchEntries $root @($again) @($versions[1]) $again}
  Remove-Item -LiteralPath $list;Save-Own;& $setup
  foreach($path in $links.Values){$link=New-DreamSkinUnicodeShortcut $path;$link.Description='User edited';$link.Save()}
  Assert ((Restore-DreamSkinLaunchEntries $root) -eq 2) 'Both links are left'
  Remove-Item -LiteralPath $links.made,$links.mine;Save-Own;& $setup
  foreach($path in $links.Values){Assert ((Test-Path -LiteralPath $path) -and (New-DreamSkinUnicodeShortcut $path).TargetPath -ieq $launcher) "A new installation skipped $path"}
  # From here on it is up to the user again whether there is one on the desktop.
  Remove-Item -LiteralPath $links.made;& $setup
  Assert (-not (Test-Path -LiteralPath $links.made)) 'An update brought back a link that the user had deleted'
  # Intercept the file probe. Even a failing test must never contact a share.
  & {
    $body=(Get-Command Restore-DreamSkinLaunchEntries).Definition.Replace('[IO.File]::Exists($link.TargetPath)','(Test-FixtureTarget $link.TargetPath)')
    $restore=[scriptblock]::Create($body)
    function Test-FixtureTarget($Path){$script:probed+=$Path;return $true}
    function Get-DreamSkinShortcutDriveType($Drive){
      $script:drives+=$Drive
      if($Drive -eq 'Z:\'){return [IO.DriveType]::Network}
      return [IO.DriveType]::Fixed
    }
    function New-DreamSkinUnicodeShortcut($Path){return $fixture}
    foreach($target in '\\server\share\app.exe','\\?\UNC\server\share\app.exe','//server/share/app.exe','Z:\app.exe','C:\app.exe'){
      $script:probed=@();$script:drives=@()
      $fixture=[pscustomobject]@{TargetPath=$target;IconLocation=$copy+',0';Saved=$false}
      $fixture|Add-Member ScriptMethod Save {$this.Saved=$true}
      Write-DreamSkinUtf8FileAtomically $list (ConvertTo-Json -InputObject @(@{Path=$links.mine;ManagedHash='edited';Created=$true}))
      $left=& $restore $root
      Assert ($left -eq 0 -and (Test-Path -LiteralPath $links.mine)) "Lost or reported an edited link to $target"
      if($target -eq 'C:\app.exe'){
        Assert ($script:probed.Count -eq 1 -and $fixture.Saved -and $fixture.IconLocation -eq ($target+',0')) 'A local icon was not repaired'
      }else{
        Assert (!$script:probed.Count -and !$fixture.Saved -and $fixture.IconLocation -eq ($copy+',0')) "Probed or edited $target"
        if($target -notlike 'Z:*'){Assert (!$script:drives.Count) 'UNC must be rejected before a drive query'}
      }
    }
  }
  'PASS: real Unicode shortcuts, verified targets, custom profile exclusion, package links, idempotence, icons across Codex updates, exact restoration and user-edit preservation'
}finally{
  $resolved=[IO.Path]::GetFullPath($root)
  if(-not $resolved.StartsWith((Join-Path ([IO.Path]::GetTempPath()) 'skin-entries-'),[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe cleanup'}
  if(Test-Path -LiteralPath $resolved){Remove-Item -LiteralPath $resolved -Recurse -Force}
}
