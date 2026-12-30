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
OutputBaseFilename=Rafferty-AI-Setup
SetupIconFile=art\icon.ico
UninstallDisplayIcon={app}\Rafferty AI.exe
UninstallDisplayName={#Name}
Compression=lzma2/normal
LZMANumBlockThreads=4
SolidCompression=yes
WizardStyle=modern dark hidebevels includetitlebar
WizardSizePercent=110
WizardBackImageFile=art\back.png
WizardImageFile=art\side.png
WizardSmallImageFile=art\small.png
CloseApplications=force
RestartApplications=no

[Languages]
Name: "ru"; MessagesFile: "compiler:Languages\Russian.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[Messages]
ru.WelcomeLabel1=Rafferty AI
ru.WelcomeLabel2=Все сильные ИИ в одном окне: чат, картинки, агенты.%n%nОфлайн-модели можно скачать позже, прямо в приложении.
ru.FinishedHeadingLabel=Готово
ru.FinishedLabel=Rafferty AI установлена.
ru.FinishedLabelNoIcons=Rafferty AI установлена.
ru.ClickFinish=Нажмите «Завершить», чтобы закрыть установщик.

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

procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
  if Step = usPostUninstall then
    if DirExists(ExpandConstant('{localappdata}\Rafferty AI')) then
      if SuppressibleMsgBox(CustomMessage('Wipe'), mbConfirmation, MB_YESNO or MB_DEFBUTTON2, IDNO) = IDYES then
        DelTree(ExpandConstant('{localappdata}\Rafferty AI'), True, True, True);
end;
