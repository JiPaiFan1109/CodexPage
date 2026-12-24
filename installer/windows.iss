#ifndef SourceRoot
  #error SourceRoot is required; use scripts/build-app.ps1
#endif
#ifndef AppVersion
  #error AppVersion is required
#endif
#ifdef TestProgramsRoot
  #ifndef TestInstallRoot
    #error TestProgramsRoot requires an isolated TestInstallRoot
  #endif
  #define ProgramsRoot TestProgramsRoot
#else
  #define ProgramsRoot "{userprograms}"
#endif

[Setup]
#ifdef TestInstallRoot
AppId={{0E7720A7-D16D-4441-85E5-522908601905}
#else
AppId={{97EC4AF8-3971-4B65-A78E-16B0D870C41D}
#endif
AppName=CodexPage
AppVersion={#AppVersion}
AppPublisher=CodexPage contributors
AppPublisherURL=https://github.com/JiPaiFan1109/CodexPage
AppSupportURL=https://github.com/JiPaiFan1109/CodexPage/issues
#ifdef TestInstallRoot
DefaultDirName={#TestInstallRoot}
#else
DefaultDirName={localappdata}\CodexPage
#endif
UsePreviousAppDir=yes
DisableDirPage=no
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
SetupIconFile={#SourceRoot}\appearance\skin-manager.ico
UninstallDisplayIcon={app}\CodexSkinManager.exe
OutputBaseFilename=CodexPage-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
LicenseFile={#SourceRoot}\LICENSE
AppMutex=CodexDynamicSkinManager
CloseApplications=no
RestartApplications=no
Uninstallable=yes

[Languages]
Name: "chinesesimplified"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; Flags: checkedonce

[Files]
Source: "{#SourceRoot}\engine\*"; DestDir: "{app}\engine"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#SourceRoot}\scripts\*"; DestDir: "{app}\scripts"; Excludes: "check-upgrade.ps1"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "{#SourceRoot}\scripts\check-upgrade.ps1"; Flags: dontcopy
Source: "{#SourceRoot}\appearance\*"; DestDir: "{app}\appearance"; Flags: ignoreversion
Source: "{#SourceRoot}\CodexSkinManager.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#SourceRoot}\VERSION"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#SourceRoot}\LICENSE"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#SourceRoot}\THIRD_PARTY_NOTICES.md"; DestDir: "{app}"; Flags: ignoreversion

Source: "{#SourceRoot}\installed-files.json"; DestDir: "{app}"; Flags: ignoreversion

[UninstallDelete]
; MineCodex editor WebView2 cache only. User wallpapers and works are kept, as before.
Type: filesandordirs; Name: "{app}\editor-runtime"
; The copy of the Codex icon that the replaced shortcuts used.
Type: files; Name: "{app}\icons\chatgpt-app-light.ico"
Type: dirifempty; Name: "{app}\icons"
#ifndef TestInstallRoot
; The uninstall helper has already checked ownership of the shared media cache.
Type: dirifempty; Name: "{localappdata}\CodexPage"
#endif

[InstallDelete]
; Retired 4.0.4 payload only. Preserve edited files, user libraries and offline caches.
Type: files; Name: "{app}\appearance\apply-wallpaper.png"; Check: IsRetiredFile('appearance\apply-wallpaper.png', '1d4d61962cf3fed6d54927403ad535608f9c1a03b263b214041d652c8132a342')
Type: files; Name: "{app}\appearance\chatgpt-app-light.ico"; Check: IsRetiredFile('appearance\chatgpt-app-light.ico', '71ba5fa66eb84fd759033af7d8aa460ef69bdf186d7a2e1e2ead853ca2c00a8b')
Type: files; Name: "{app}\appearance\wallpaper-engine.png"; Check: IsRetiredFile('appearance\wallpaper-engine.png', '1e851e9f708178daf56d3e8c5edbd32f3402423f37cf97e26adb92a53bcf7498')
Type: files; Name: "{app}\engine\minecodex\previews\bit.jpg"; Check: IsRetiredFile('engine\minecodex\previews\bit.jpg', 'bd83e8eb5edcdda0326106b9f1d25782b5c5c88b16dec00930be798fd351ebb8')
Type: files; Name: "{app}\engine\minecodex\previews\gallery-giyu.jpg"; Check: IsRetiredFile('engine\minecodex\previews\gallery-giyu.jpg', 'd0a1ca9c3791b2c943945abe8b25defb5ee0c63b2ba5c8ec9eceb5a03d01922d')
Type: files; Name: "{app}\engine\minecodex\previews\gallery-gyomei.jpg"; Check: IsRetiredFile('engine\minecodex\previews\gallery-gyomei.jpg', '47a0757060591540fced26553acb17fa900e6ff2fd22f21a86f6e64d01769aed')
Type: files; Name: "{app}\engine\minecodex\previews\gallery-mitsuri.jpg"; Check: IsRetiredFile('engine\minecodex\previews\gallery-mitsuri.jpg', 'e70b874672acdb399021fa0053d91aa3dee3c0e9a2b443fb2c2ae1e68222568e')
Type: files; Name: "{app}\engine\minecodex\previews\gallery-muichiro.jpg"; Check: IsRetiredFile('engine\minecodex\previews\gallery-muichiro.jpg', '8110172ec781c9fadb5c4d43f649e85a01d8f2597d6731a6331b2ed0e6b95000')
Type: files; Name: "{app}\engine\minecodex\previews\gallery-obanai.jpg"; Check: IsRetiredFile('engine\minecodex\previews\gallery-obanai.jpg', '272db105070dfc482b62b67b4b4bdeb6dd42363b786b9436b9a7d99321738e15')
Type: files; Name: "{app}\engine\minecodex\previews\gallery-rengoku.jpg"; Check: IsRetiredFile('engine\minecodex\previews\gallery-rengoku.jpg', '505ca7555c531a5227bdd7dc9e7cd6de40fee6ffcc59d12b1b8dddf176b67fa9')
Type: files; Name: "{app}\engine\minecodex\previews\gallery-sanemi.jpg"; Check: IsRetiredFile('engine\minecodex\previews\gallery-sanemi.jpg', '2d13cca482b92d2d838d59deb972c8f9e7eef3c48d0f31ccfb1af67ff6d20765')
Type: files; Name: "{app}\engine\minecodex\previews\gallery-shinobu.jpg"; Check: IsRetiredFile('engine\minecodex\previews\gallery-shinobu.jpg', '5922f68200c9f60aa61f01a5433b01db74f509c17e312ecac72bbb2efe1b27ce')
Type: files; Name: "{app}\engine\minecodex\previews\gallery-tengen.jpg"; Check: IsRetiredFile('engine\minecodex\previews\gallery-tengen.jpg', '6b98014e008fb62128888d9e0d2cc7a13ee7220d5c52eb6fb33e17d085446e9a')
Type: files; Name: "{app}\scripts\minecodex\theme-art\pillars\opening-preview.webp"; Check: IsRetiredFile('scripts\minecodex\theme-art\pillars\opening-preview.webp', '4cbb3dc702e9fe4ca67b53a3ae2ce85ab9abb63b4960249eab033e0f4b2708a1')
Type: files; Name: "{app}\scripts\wallpaper-engine.ps1"; Check: IsRetiredFile('scripts\wallpaper-engine.ps1', 'e45c98aa068bfe7fafc9bec361a29105c2dca13907e5a2cbf3a94895d7d4946c')
#if !defined(TestInstallRoot) || defined(TestProgramsRoot)
Type: files; Name: "{#ProgramsRoot}\Codex Dream Skin.lnk"
Type: files; Name: "{#ProgramsRoot}\Codex Dream Skin - Tray.lnk"
Type: files; Name: "{#ProgramsRoot}\CodexPage\CodexPage.lnk"
Type: files; Name: "{#ProgramsRoot}\CodexPage\打开换肤版 Codex.lnk"
Type: files; Name: "{#ProgramsRoot}\CodexPage\卸载.lnk"
Type: dirifempty; Name: "{#ProgramsRoot}\CodexPage"
Type: files; Name: "{#ProgramsRoot}\Codex 换肤管理中心\Codex 换肤管理中心.lnk"
Type: files; Name: "{#ProgramsRoot}\Codex 换肤管理中心\打开换肤版 Codex.lnk"
Type: files; Name: "{#ProgramsRoot}\Codex 换肤管理中心\卸载.lnk"
Type: dirifempty; Name: "{#ProgramsRoot}\Codex 换肤管理中心"
#endif
#ifndef TestInstallRoot
Type: files; Name: "{userdesktop}\Codex 换肤管理中心.lnk"
#endif
Type: files; Name: "{app}\engine\assets\dream-skin.css"
Type: files; Name: "{app}\engine\assets\theme-package-validator.mjs"
Type: files; Name: "{app}\engine\assets\dream-reference.jpg"
Type: files; Name: "{app}\engine\scripts\tray-dream-skin.ps1"
Type: files; Name: "{app}\engine\scripts\apply-community-theme.ps1"
Type: files; Name: "{app}\engine\scripts\check-update.ps1"
Type: files; Name: "{app}\engine\scripts\install-dream-skin.ps1"
Type: files; Name: "{app}\engine\scripts\verify-dream-skin.ps1"

[Icons]
#if !defined(TestInstallRoot) || defined(TestProgramsRoot)
Name: "{#ProgramsRoot}\CodexPage"; Filename: "{app}\CodexSkinManager.exe"; AppUserModelID: "CodexDynamicSkin.Manager"
#endif
#ifndef TestInstallRoot
Name: "{userdesktop}\CodexPage"; Filename: "{app}\CodexSkinManager.exe"; AppUserModelID: "CodexDynamicSkin.Manager"; Tasks: desktopicon
#endif

[Run]
#ifndef TestInstallRoot
Filename: "{app}\CodexSkinManager.exe"; Description: "打开 CodexPage"; Flags: nowait postinstall skipifsilent
#endif

[Code]
var
  UpdateGate: THandle;
  UpdateGateHeld: Boolean;
  FreshQualityDefaults: Boolean;

function CreateFileW(FileName: String; Access, Share: LongWord; Security: NativeUInt; Creation, Flags: LongWord; Template: THandle): THandle;
  external 'CreateFileW@kernel32.dll stdcall';
function CloseHandle(Handle: THandle): Boolean;
  external 'CloseHandle@kernel32.dll stdcall';

function IsRetiredFile(RelativePath, OriginalHash: String): Boolean;
var
  FileName: String;
begin
  Result := False;
  FileName := ExpandConstant('{app}\') + RelativePath;
  if not FileExists(FileName) then Exit;
  try
    Result := CompareText(GetSHA256OfFile(FileName), OriginalHash) = 0;
  except
    Log('Preserving an unreadable file from an earlier installation.');
  end;
end;

procedure DeinitializeSetup();
begin
  if UpdateGateHeld then begin
    CloseHandle(UpdateGate);
    UpdateGateHeld := False;
  end;
end;

{ The folder of an existing installation, unless it is the chosen one. }
function OtherInstallation(): String;
var
  Previous: String;
begin
  Result := '';
  if RegQueryStringValue(HKCU, ExpandConstant('Software\Microsoft\Windows\CurrentVersion\Uninstall\{#SetupSetting("AppId")}_is1'), 'Inno Setup: App Path', Previous) and
    (CompareText(RemoveBackslashUnlessRoot(Previous), RemoveBackslashUnlessRoot(WizardDirValue)) <> 0) and
    FileExists(AddBackslash(Previous) + 'CodexSkinManager.exe') then
    Result := Previous;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Previous: String;
begin
  Result := True;
  { An update names its own folder and must not stop here. }
  if (CurPageID <> wpSelectDir) or WizardSilent then Exit;
  { A second copy would take over the uninstall entry, while the background task of
    the first one keeps putting its own wallpaper into the same Codex. }
  Previous := OtherInstallation();
  if Previous = '' then Exit;
  MsgBox('CodexPage 已经安装在：' + #13#10 + Previous + #13#10#13#10 +
    '装两份会互相干扰。请把安装位置改回这里再继续。想换位置，请先卸载现在的 CodexPage，再重新安装，壁纸库会留在原来的文件夹里。', mbInformation, MB_OK);
  Result := False;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  ExitCode: Integer;
  Params: String;
  BlockReason: AnsiString;
  GateAttempt: Integer;
begin
  Result := '';
  if not UpdateGateHeld then begin
    if not ForceDirectories(ExpandConstant('{app}')) then begin
      Result := '无法在所选位置安装 CodexPage。请重新运行安装程序并使用默认安装位置。';
      Exit;
    end;
    { A monitor may briefly hold a shared lease during its poll. Allow it to finish. }
    for GateAttempt := 1 to 50 do begin
      UpdateGate := CreateFileW(ExpandConstant('{app}\.update-gate'), $C0000000, 0, 0, 4, $80, 0);
      if UpdateGate <> THandle(-1) then Break;
      Sleep(100);
    end;
    if UpdateGate = THandle(-1) then begin
      Result := 'CodexPage 仍在运行，或另一项安装尚未结束。请关闭 CodexPage，并等其他安装完成后再试。';
      Exit;
    end;
    UpdateGateHeld := True;
  end;
  FreshQualityDefaults := not FileExists(ExpandConstant('{app}\VERSION')) and
    not DirExists(ExpandConstant('{app}\minecodex')) and
    not DirExists(ExpandConstant('{app}\wallpaper-library')) and
    not DirExists(ExpandConstant('{app}\active-theme'));
  ExtractTemporaryFile('check-upgrade.ps1');
  Params := '-NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "' + ExpandConstant('{tmp}\check-upgrade.ps1') + '" -InstallRoot "' + ExpandConstant('{app}') + '" -TargetVersion "{#AppVersion}" -ResultPath "' + ExpandConstant('{tmp}\upgrade-check-result.txt') + '"';
  if not Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), Params, '', SW_HIDE, ewWaitUntilTerminated, ExitCode) then
    Result := '无法完成安装前检查，本次安装未替换文件。请重新运行安装程序。'
  else if ExitCode = 11 then
    Result := '此安装包的版本低于已安装的版本，或无法核实版本。请检查安装目录中的 VERSION 文件，并使用当前版本或更新版本的安装包。'
  else if ExitCode <> 0 then begin
    if LoadStringFromFile(ExpandConstant('{tmp}\upgrade-check-result.txt'), BlockReason) and (Length(BlockReason) > 0) then begin
      Log(UTF8Decode(BlockReason));
      Result := '暂时无法安全开始安装，本次尚未替换程序文件。请关闭 CodexPage 后重新运行安装程序；若仍失败，请联系作者。';
    end
    else
      Result := '暂时无法安全开始安装，本次尚未替换程序文件。请关闭 CodexPage 后重新运行安装程序。';
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  ExitCode: Integer;
  Params: String;
begin
  if CurUninstallStep <> usUninstall then Exit;
  { This event runs after uninstall confirmation and before any files are deleted. }
  Params := '-NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "' + ExpandConstant('{app}\scripts\uninstall-app.ps1') + '"';
#ifdef TestInstallRoot
  Params := Params + ' -MediaCache Isolated';
#else
  Params := Params + ' -MediaCache Account';
#endif
  if UninstallSilent then Params := Params + ' -Silent';
  if not Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), Params, '', SW_HIDE, ewWaitUntilTerminated, ExitCode) then
    RaiseException('卸载已停止。请先打开 CodexPage，在“管理与更新”中恢复原始外观，完成后再卸载。');
  if ExitCode = 2 then Abort;
  if ExitCode = 3 then begin
    Log('Some Codex shortcuts could not be restored.');
    if not UninstallSilent then
      MsgBox('有些 Codex 快捷方式没能改回原样，卸载会继续。如果卸载后点它们没有反应，请删除它们，再从开始菜单打开 Codex。', mbInformation, MB_OK);
  end
  else if ExitCode <> 0 then
    RaiseException('卸载已停止，因为还未恢复 Codex 的原始外观。请在 CodexPage 的“管理与更新”中恢复原始外观，完成后再卸载。');
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  MonitorExitCode: Integer;
begin
  if (CurStep = ssPostInstall) and UpdateGateHeld then begin
    if FreshQualityDefaults and not FileExists(ExpandConstant('{app}\animation-quality.json')) then
      if not SaveStringToFile(ExpandConstant('{app}\animation-quality.json'),
          '{"schema":1,"mode":"auto","revision":"initial"}', False) then
        Log('Could not initialize automatic quality. Keeping original rendering.');
    CloseHandle(UpdateGate);
    UpdateGateHeld := False;
  end;
#ifndef TestInstallRoot
  if CurStep = ssPostInstall then begin
    if not Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
      '-NoProfile -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "' + ExpandConstant('{app}\engine\scripts\background-task.ps1') + '" -Action Enable',
      '', SW_HIDE, ewWaitUntilTerminated, MonitorExitCode) then
      Log('Could not register background monitor; the manager will retry.')
    else if MonitorExitCode <> 0 then
      Log('Background monitor registration failed; the manager will retry.');
  end;
#endif
end;
