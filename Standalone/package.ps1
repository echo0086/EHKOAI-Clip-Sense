param([string]$OutFile='EHKOAI-Clip-Sense-win-x64.zip')
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$destination=$ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutFile)
$files=@('EHKOAI Clip Sense.exe','player.js','README.txt','LICENSE.txt','NOTICE.txt',
 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll')
$helper=[regex]::Match((Get-Content -LiteralPath "$PSScriptRoot\Host.cs" -Raw),'ClipSenseAI-[0-9]+\.exe').Value
if(!$helper){throw 'Unable to identify the AI helper.'}
$app=Get-ChildItem -LiteralPath "$PSScriptRoot\app" -Recurse -File | Where-Object {
 $_.Extension -in '.js','.html','.css','.ico','.wasm','.mjs','.tflite','.png','.svg' -or $_.Name -in 'LICENSE','NOTICE'
}
$files+=@($app|ForEach-Object { $_.FullName.Substring($PSScriptRoot.Length+1) })
if('app\index.html' -notin $files -or 'app\ehko.ico' -notin $files){throw 'Missing app resources.'}
$temp=$destination+'.'+[guid]::NewGuid().ToString('N')+'.part'
try {
 $zip=[IO.Compression.ZipFile]::Open($temp,[IO.Compression.ZipArchiveMode]::Create)
 try {
  foreach($name in $files){
   $null=[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,"$PSScriptRoot\$name",'Standalone/'+$name.Replace('\','/'))
  }
  $null=[IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,"$PSScriptRoot\..\ClipSenseAI\$helper","ClipSenseAI/$helper")
 } finally { $zip.Dispose() }
 Move-Item -LiteralPath $temp -Destination $destination -Force
 Get-FileHash -LiteralPath $destination -Algorithm SHA256
} finally {
 if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp}
}
