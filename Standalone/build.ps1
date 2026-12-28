param([switch]$HostOnly)
Push-Location $PSScriptRoot
try {
 if(!$HostOnly){
  & "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /platform:x64 /optimize+ /out:..\ClipSenseAI\ClipSenseAI-055.exe /reference:System.Web.Extensions.dll ..\ClipSenseAI\Bridge.cs
  if($LASTEXITCODE){throw 'Close the desktop watcher before rebuilding the AI helper, or use -HostOnly.'}
 }
 & "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /platform:x64 /optimize+ '/out:EHKOAI Clip Sense.exe' /win32icon:app\ehko.ico /r:Microsoft.Web.WebView2.WinForms.dll /r:Microsoft.Web.WebView2.Core.dll /r:System.Web.Extensions.dll /r:System.Security.dll /r:System.IO.Compression.dll Host.cs Updates.cs
 if($LASTEXITCODE){throw "Build failed"}
}finally{Pop-Location}

