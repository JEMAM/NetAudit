#define MyAppName "NetAudit"
#define MyAppVersion "0.1.0"
#define MyAppPublisher "NetAudit"
#define MyAppURL "http://localhost:3000"

[Setup]
AppId={{8F2D6F4B-7A1E-4D60-9A61-7D54E4B5A901}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\{#MyAppName}
DefaultGroupName={#MyAppName}
PrivilegesRequired=lowest
OutputDir=..\..\dist
OutputBaseFilename=NetAudit-Setup-win64
Compression=lzma2/normal
SolidCompression=yes
WizardStyle=modern

[Languages]
Name: "brazilianportuguese"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Tasks]
Name: "desktopicon"; Description: "Criar atalho na Area de Trabalho"; GroupDescription: "Atalhos:"; Flags: checkedonce

[Files]
Source: "..\..\dist\NetAudit\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\NetAudit"; Filename: "{app}\NetAudit.bat"
Name: "{group}\Configurar Modelos IA (Ollama)"; Filename: "{app}\Configurar-Ollama.bat"
Name: "{autodesktop}\NetAudit"; Filename: "{app}\NetAudit.bat"; Tasks: desktopicon

[Run]
Filename: "{app}\NetAudit.bat"; Description: "Iniciar NetAudit agora"; Flags: nowait postinstall skipifsilent shellexec
