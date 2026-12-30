#define Name "Rafferty AI"
[Setup]
AppId={{8E0C4B1C-6E6B-4B1E-9B53-6E1C7B0F3A52}
AppName={#Name}
AppVersion={#Version}
AppPublisher=Rafferty AI
VersionInfoVersion={#Version}
DefaultDirName={localappdata}\Programs\{#Name}
DisableProgramGroupPage=yes
DisableWelcomePage=no
DisableReadyPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
OutputDir=out
OutputBaseFilename=engine
SetupIconFile=art\icon.ico
UninstallDisplayIcon={app}\Rafferty AI.exe
UninstallDisplayName={#Name}
Compression=lzma2/normal
LZMANumBlockThreads=4
SolidCompression=yes
WizardStyle=modern dark
CloseApplications=force
RestartApplications=no

[Languages]
Name: "ru"; MessagesFile: "compiler:Languages\Russian.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
ru.Wipe=Удалить также ваши ключи, чаты, картинки и скачанные модели?%n%nЕсли собираетесь установить Rafferty AI снова, выберите «Нет».
en.Wipe=Also delete your keys, chats, images and downloaded models?%n%nChoose No if you plan to install Rafferty AI again.

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"

[InstallDelete]
Type: filesandordirs; Name: "{app}\resources\app"

[Files]
Source: "out\Rafferty AI-win32-x64\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{autoprograms}\{#Name}"; Filename: "{app}\Rafferty AI.exe"
Name: "{autodesktop}\{#Name}"; Filename: "{app}\Rafferty AI.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Rafferty AI.exe"; Description: "{cm:LaunchProgram,{#Name}}"; Flags: nowait postinstall skipifsilent
Filename: "{app}\Rafferty AI.exe"; Flags: nowait; Check: NeedRelaunch

[Code]
function NeedRelaunch: Boolean;
begin
  Result := WizardSilent and (ExpandConstant('{param:RELAUNCH|0}') = '1');
end;

// Окно установщика читает отсюда, сколько уже сделано
procedure CurInstallProgressChanged(CurProgress, MaxProgress: Integer);
var
  Mark: String;
begin
  Mark := ExpandConstant('{param:PROGRESS|}');
  if (Mark <> '') and (MaxProgress > 0) then
    SaveStringToFile(Mark, IntToStr(Round(CurProgress * 100.0 / MaxProgress)), False);
end;

// В списке программ Windows кнопка «Удалить» открывает наше окно
procedure CurStepChanged(Step: TSetupStep);
begin
  if Step = ssPostInstall then
    RegWriteStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{8E0C4B1C-6E6B-4B1E-9B53-6E1C7B0F3A52}_is1', 'UninstallString', ExpandConstant('"{app}\Uninstall Rafferty AI.exe"'));
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
var
  Data: String;
begin
  Data := ExpandConstant('{localappdata}\Rafferty AI');
  if (Step = usPostUninstall) and DirExists(Data) then
    if (ExpandConstant('{param:WIPE|0}') = '1') or (not UninstallSilent and (MsgBox(CustomMessage('Wipe'), mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES)) then
      DelTree(Data, True, True, True);
end;
