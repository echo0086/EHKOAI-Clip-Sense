using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using Microsoft.Win32;

partial class Setup {
 [DllImport("nvcuda.dll"), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
 static extern int cuInit(uint flags);
 [DllImport("nvcuda.dll"), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
 static extern int cuDriverGetVersion(out int version);
 [DllImport("nvcuda.dll"), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
 static extern int cuDeviceGetCount(out int count);
 static bool CudaReady(){
  try{
   int version,count;
   return cuInit(0)==0&&cuDriverGetVersion(out version)==0&&version>=12040&&cuDeviceGetCount(out count)==0&&count>0;
  }catch(DllNotFoundException){return false;}catch(EntryPointNotFoundException){return false;}
 }
 static bool Sized(string file,long size){return File.Exists(file)&&new FileInfo(file).Length==size;}
 void CheckSystem(Part[] parts){
  int build;
  if(!int.TryParse((string)Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows NT\CurrentVersion","CurrentBuildNumber",""),out build)||build<17134||
     !File.Exists(Path.Combine(Environment.SystemDirectory,"curl.exe")))
   throw new IOException("Install the latest updates for Windows 10 or 11 x64 and try again.");
  if(!CudaReady()&&!HostedTest)throw new IOException("Clip Sense requires an NVIDIA GPU with a driver supporting CUDA 12.4. Install the latest NVIDIA driver, restart Windows and try again.");
  long required=250000000;
  foreach(var part in parts){
   if(part.files.Length==0){
    if(!Sized(Path.Combine(AI,part.name),part.size))required+=part.size;
   }else if(part.files.Any(m=>!Sized(Path.Combine(AI,m.path),m.size)))required+=part.size+part.files.Sum(m=>m.size);
  }
  var drive=new DriveInfo(Path.GetPathRoot(root));
  if(drive.AvailableFreeSpace<required)throw new IOException("Free up space on "+drive.Name+" and run setup again. Setup needs about "+Math.Ceiling(required/1e9)+" GB available.");
 }
 void CheckEngine(string name,string args,bool gpu){
  var file=Path.Combine(AI,name);
  using(var child=Process.Start(new ProcessStartInfo(file,args){WorkingDirectory=AI,UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true})){
   var output=child.StandardOutput.ReadToEndAsync();
   var errors=child.StandardError.ReadToEndAsync();
   if(!child.WaitForExit(30000)){child.Kill();throw new IOException("AI startup timed out. Restart Windows and try again.");}
   if(child.ExitCode!=0||gpu&&!(output.Result+errors.Result).Contains("CUDA0:"))
    throw new IOException("Could not start "+Path.GetFileName(name)+". Check your NVIDIA driver and install the Microsoft Visual C++ x64 runtime, then retry.");
  }
 }
}
