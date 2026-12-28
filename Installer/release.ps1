param(
 [switch]$Unsigned,
 [string]$Thumbprint,
 [string]$SignTool,
 [string]$WebViewSetup,
 [string]$VCRuntime,
 [switch]$Fixture
)
$ErrorActionPreference='Stop'
if($Unsigned -and $Thumbprint){throw 'Choose either unsigned or certificate signing.'}
if(!$Unsigned){
 if($Thumbprint -notmatch '^[0-9a-f]{40}$'){throw 'Provide a code signing certificate thumbprint or explicitly select -Unsigned.'}
 $cert=Get-Item "Cert:\CurrentUser\My\$Thumbprint"
 $usages=@($cert.Extensions|Where-Object {$_.Oid.Value -eq '2.5.29.37'}|ForEach-Object {$_.EnhancedKeyUsages}|ForEach-Object {$_.Value})
 if(!$cert.HasPrivateKey -or !$cert.Verify() -or $cert.Subject -eq $cert.Issuer -or '1.3.6.1.5.5.7.3.3' -notin $usages){throw 'A trusted code signing identity is required.'}
 if(!$SignTool){$SignTool=(Get-Command signtool.exe -CommandType Application).Source}
 $sig=Get-AuthenticodeSignature -LiteralPath $SignTool
 if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation,'){throw 'Verify your Windows SDK installation.'}
}
function Protect-ClipSenseFile([string]$Path){
 if($Unsigned){return}
 & $SignTool sign /s My /sha1 $Thumbprint /fd SHA256 /tr http://timestamp.acs.microsoft.com /td SHA256 $Path
 if($LASTEXITCODE){throw 'Signing failed'}
 & $SignTool verify /pa /all /tw $Path
 if($LASTEXITCODE){throw 'Signature verification failed'}
 $sig=Get-AuthenticodeSignature -LiteralPath $Path
 if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Thumbprint -ne $Thumbprint -or !$sig.TimeStamperCertificate){throw 'Publisher or timestamp verification failed'}
}
& "$PSScriptRoot\..\Standalone\build.ps1"
Protect-ClipSenseFile "$PSScriptRoot\..\Standalone\EHKOAI Clip Sense.exe"
Protect-ClipSenseFile "$PSScriptRoot\..\ClipSenseAI\ClipSenseAI-055.exe"
$zip='EHKOAI-Clip-Sense-win-x64.zip'
& "$PSScriptRoot\..\Standalone\package.ps1" -OutFile $zip
& "$PSScriptRoot\build.ps1" -Package $zip -WebViewSetup $WebViewSetup -VCRuntime $VCRuntime
Protect-ClipSenseFile (Join-Path $PWD 'EHKOAI-Clip-Sense-Setup.exe')
if($Fixture){& "$PSScriptRoot\build.ps1" -Package $zip -WebViewSetup $WebViewSetup -VCRuntime $VCRuntime -Fixture}
Get-FileHash 'EHKOAI-Clip-Sense-Setup.exe'
