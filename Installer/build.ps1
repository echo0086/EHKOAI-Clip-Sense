param([Parameter(Mandatory)][string]$Package,[string]$WebViewSetup,[string]$VCRuntime,[switch]$Fixture)
$ErrorActionPreference='Stop'
if(!$WebViewSetup){
 $WebViewSetup=Join-Path $PWD 'WebViewSetup.exe'
 Invoke-WebRequest 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $WebViewSetup -UseBasicParsing
}
$sig=Get-AuthenticodeSignature $WebViewSetup
if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'CN=Microsoft Corporation,'){throw 'Invalid Microsoft bootstrapper signature'}
if(!$VCRuntime){
 $VCRuntime=Join-Path $PWD 'vcredist.exe'
 Invoke-WebRequest 'https://aka.ms/vs/17/release/vc_redist.x64.exe' -OutFile $VCRuntime -UseBasicParsing
}
$sig=Get-AuthenticodeSignature $VCRuntime
if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'CN=Microsoft Corporation,'){throw 'Invalid Microsoft VC runtime signature'}
$ai="$PSScriptRoot\..\ClipSenseAI"
$resources=@("/resource:$Package,package","/resource:$WebViewSetup,webview","/resource:$PSScriptRoot\files.json,parts","/resource:$ai\sources.json,urls","/resource:$PSScriptRoot\..\checksums.json,hashes")
Get-ChildItem "$ai\*-LICENSE.txt" | ForEach-Object { $resources+="/resource:$($_.FullName),$($_.Name)" }
$resources+=@("/resource:$VCRuntime,vc","$PSScriptRoot\Compatibility.cs","$PSScriptRoot\Removal.cs")
$flags=@('/target:winexe','/out:EHKOAI-Clip-Sense-Setup.exe')
if($Fixture){$flags=@('/define:FIXTURE','/target:exe','/out:TestSetup.exe')}
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /platform:x64 /optimize+ @flags @resources "/win32icon:$PSScriptRoot\..\Standalone\app\ehko.ico" /r:System.Web.Extensions.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:Microsoft.CSharp.dll "$PSScriptRoot\Setup.cs"
if($LASTEXITCODE){throw 'Installer compilation failed'}
