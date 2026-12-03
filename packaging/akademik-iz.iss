; Akademik İz kurulum dosyası (Inno Setup 6).
;
;   1) .venv\Scripts\python -m PyInstaller packaging\akademik-iz.spec --noconfirm --distpath dist --workpath build
;   2) "%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" packaging\akademik-iz.iss
;
; Çıktı: dist\AkademikIz-Kurulum.exe. Kullanıcı başına kurulur (yönetici izni istemez): uygulama ayarları, anahtarlar
; ve indirilen veri kurulum klasöründe tutulduğu için klasörün yazılabilir olması gerekir.

#define AppName "Akademik İz"
#define AppVersion "1.0.0"
#define AppExe "AkademikIz.exe"

[Setup]
AppId={{6B2E7C1A-3F4D-4E8B-9A51-2C7D8E9F0A11}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher=Akademik İz
AppComments=Akademisyen, üniversite ve firma keşif platformu
DefaultDirName={localappdata}\Programs\AkademikIz
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\dist
OutputBaseFilename=AkademikIz-Kurulum
; Kurulum dosyasının simgesi: logo açık bir kurulum kutusunun içinde (packaging/make_icon.py).
SetupIconFile=akademik-iz-setup.ico
UninstallDisplayIcon={app}\{#AppExe}
UninstallDisplayName={#AppName}
WizardStyle=modern
WizardImageFile=wizard-large.bmp
WizardSmallImageFile=wizard-small.bmp
Compression=lzma2/max
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0

[Languages]
Name: "turkish"; MessagesFile: "compiler:Languages\Turkish.isl"

[Tasks]
Name: "desktopicon"; Description: "Masaüstüne kısayol oluştur"; GroupDescription: "Kısayollar:"

[Files]
Source: "..\dist\AkademikIz\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
; Uygulama penceresi Edge WebView2 ister; yoksa Microsoft'un küçük kurucusu çalışır (internetten indirir).
Source: "MicrosoftEdgeWebview2Setup.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall; Check: NeedsWebView2

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\{#AppExe}"
Name: "{group}\{#AppName} kaldır"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExe}"; Tasks: desktopicon

[Run]
Filename: "{tmp}\MicrosoftEdgeWebview2Setup.exe"; Parameters: "/silent /install"; StatusMsg: "Microsoft Edge WebView2 kuruluyor…"; Flags: waituntilterminated; Check: NeedsWebView2
; Hazır veri (dergi çeyrekleri, üniversiteler, firma/üniversite logoları, Ar-Ge listesi) kurulurken bir kere iner;
; uygulama ilk açılışta indirme beklemez. İnternet yoksa adım sessizce geçer, uygulama gerekince indirir.
Filename: "{app}\{#AppExe}"; Parameters: "--fetch-data"; StatusMsg: "Hazır veriler indiriliyor (logolar, üniversiteler, firmalar, dergi çeyrekleri)…"; Flags: runhidden waituntilterminated
Filename: "{app}\{#AppExe}"; Description: "{#AppName} uygulamasını şimdi başlat"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Uygulamanın çalışırken oluşturduğu veri, ayar ve önbellek dosyaları da kaldırılır.
Type: filesandordirs; Name: "{app}\_internal\data"
Type: filesandordirs; Name: "{app}\_internal\.cache"
Type: files; Name: "{app}\_internal\.ai-settings.json"
Type: files; Name: "{app}\_internal\.app-settings.json"
Type: files; Name: "{app}\_internal\.mail-settings.json"

[Code]
const WV2 = '\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';

function HasWebView2(Root: Integer; Key: String): Boolean;
var V: String;
begin
  Result := RegQueryStringValue(Root, Key + WV2, 'pv', V) and (V <> '') and (V <> '0.0.0.0');
end;

{ WebView2 makine geneline (HKLM) ya da kullanıcıya (HKCU) kurulmuş olabilir. }
function NeedsWebView2: Boolean;
begin
  Result := not (HasWebView2(HKLM, 'SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients')
              or HasWebView2(HKLM, 'SOFTWARE\Microsoft\EdgeUpdate\Clients')
              or HasWebView2(HKCU, 'Software\Microsoft\EdgeUpdate\Clients'));
end;
