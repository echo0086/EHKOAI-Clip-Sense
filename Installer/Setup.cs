using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Drawing;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;
[assembly:AssemblyVersion("0.6.0.0")]
[assembly:AssemblyProduct("EHKOAI Clip Sense")]
[assembly:AssemblyTitle("EHKOAI Clip Sense Setup")]

class Member { public string path {get;set;} public string sha {get;set;} public long size {get;set;} }
class Part { public string name {get;set;} public long size {get;set;} public Member[] files {get;set;} }

partial class Setup : Form {
 const string Title="EHKOAI Clip Sense";
 static string Folder(Environment.SpecialFolder f){return Environment.GetFolderPath(f);}
 string root=Path.Combine(Folder(Environment.SpecialFolder.LocalApplicationData),"Programs",Title);
 string AI {get{return Path.Combine(root,"ClipSenseAI");}}
 string AppFile {get{return Path.Combine(root,"Standalone",Title+".exe");}}
 string desktop=Folder(Environment.SpecialFolder.DesktopDirectory), menu=Folder(Environment.SpecialFolder.Programs);
 List<string> sources=new List<string>();
 Label status=new Label{Left=28,Top=79,Width=455,Height=32};
 ProgressBar bar=new ProgressBar{Left=30,Top=120,Width=440,Height=10,Maximum=1000};
 volatile bool cancel;
 bool finished;
 long total,done;
 int previous;
#if FIXTURE
 bool HostedTest;
#else
 bool HostedTest {get{return false;}}
#endif
 [STAThread] static int Main(string[] args){
  Application.EnableVisualStyles();
  if(args.Contains("--uninstall")&&String.Equals(Path.GetFileName(Application.ExecutablePath),"Uninstall.exe",StringComparison.OrdinalIgnoreCase))
   return StartRemoval();
  bool first;
  using(var guard=new Mutex(true,@"Local\EHKOAIClipSenseSetup",out first)){
   if(!first)return 1;
   using(var setup=new Setup()){
    int pid;
    if(args.Length==2&&args[0]=="--update"&&int.TryParse(args[1],out pid))setup.previous=pid;
#if FIXTURE
    setup.root=Path.Combine(args.Contains("--uninstall")?Environment.CurrentDirectory:Application.StartupPath,"TestInstall");
    setup.desktop=Path.Combine(setup.root,"Desktop");
    setup.menu=Path.Combine(setup.root,"Menu");
    if(args.Contains("--uninstall"))return setup.RemoveApp();
    setup.HostedTest=args.Contains("--hosted")&&Environment.GetEnvironmentVariable("GITHUB_ACTIONS")=="true";
    if(!args.Contains("--fresh"))setup.sources.Add(Path.GetFullPath(@"..\..\outputs\ClipSenseAI"));
    setup.Install();
    setup.Shortcuts();
    setup.Register();
#else
    if(args.Contains("--uninstall"))return setup.RemoveApp();
    Application.Run(setup);
#endif
    return Environment.ExitCode;
   }
  }
 }
 Setup(){
  Text=Title+" Setup"; ClientSize=new Size(500,165); StartPosition=FormStartPosition.CenterScreen;
  FormBorderStyle=FormBorderStyle.FixedDialog; MaximizeBox=false;
  BackColor=Color.FromArgb(20,24,32); ForeColor=Color.White;
  Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
  Font=new Font("Segoe UI",10);
  Controls.Add(new Label{Text="Installing "+Title,Left=26,Top=26,Width=455,Height=42,
   ForeColor=Color.FromArgb(95,230,211),Font=new Font("Segoe UI",16,FontStyle.Bold)});
  Controls.Add(status); Controls.Add(bar);
  FormClosing+=(s,e)=>{if(!finished){cancel=true;e.Cancel=true;status.Text="Stopping setup…";}};
  Shown+=async(s,e)=>{
   try{
    sources.Add(Path.Combine(Application.StartupPath,"ClipSenseAI"));
    var shortcut=Path.Combine(desktop,Title+".lnk");
    if(File.Exists(shortcut)){
     try{
      string target=Shell().CreateShortcut(shortcut).TargetPath;
      if(Path.GetFileName(target)==Title+".exe")sources.Add(Path.GetFullPath(Path.Combine(Path.GetDirectoryName(target),@"..\ClipSenseAI")));
     }catch{}
    }
    await Task.Run((Action)Install);
    Shortcuts();
    Register();
    Process.Start(new ProcessStartInfo(AppFile){WorkingDirectory=Path.GetDirectoryName(AppFile)});
   }catch(OperationCanceledException){Environment.ExitCode=2;}
   catch(Exception ex){
    Environment.ExitCode=1;
    MessageBox.Show(this,ex.Message+"\n\nClose Clip Sense from the tray and run setup again. Verified files will be reused.",Text,MessageBoxButtons.OK,MessageBoxIcon.Error);
   }finally{finished=true;Close();}
  };
 }
 static dynamic Shell(){return Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));}
 void Shortcuts(){
  foreach(string dir in new[]{menu,desktop}){
   Directory.CreateDirectory(dir);
   dynamic link=Shell().CreateShortcut(Path.Combine(dir,Title+".lnk"));
   link.TargetPath=AppFile;link.WorkingDirectory=Path.GetDirectoryName(AppFile);
   link.IconLocation=AppFile+",0";link.Arguments="";link.Save();
  }
 }
 void Report(string message,long extra=0){
  if(cancel)throw new OperationCanceledException();
  int value=(int)Math.Min(1000,1000*(done+extra)/Math.Max(total,1));
#if FIXTURE
  if(!message.StartsWith("Downloading "))Console.WriteLine(message);
#else
  BeginInvoke((Action)(()=>{if(!cancel){bar.Value=value;status.Text=message+"   "+value/10+"%";}}));
#endif
 }
 static Stream Resource(string name){return Assembly.GetExecutingAssembly().GetManifestResourceStream(name);}
 static T Json<T>(string name){
  using(var reader=new StreamReader(Resource(name)))return new JavaScriptSerializer().Deserialize<T>(reader.ReadToEnd());
 }
 static bool Valid(string path,long size,string sha){
  if(!File.Exists(path)||new FileInfo(path).Length!=size)return false;
  using(var stream=File.OpenRead(path))using(var hash=SHA256.Create())
   return BitConverter.ToString(hash.ComputeHash(stream)).Replace("-","").Equals(sha,StringComparison.OrdinalIgnoreCase);
 }
 static void Promote(string tmp,string path){
  if(File.Exists(path))File.Replace(tmp,path,null);else File.Move(tmp,path);
 }
 static void Write(Stream input,string path,long size=0,string sha=null){
  Directory.CreateDirectory(Path.GetDirectoryName(path));
  string tmp=path+".setup-"+Guid.NewGuid().ToString("N");
  try{
   using(input)using(var output=new FileStream(tmp,FileMode.CreateNew,FileAccess.Write))input.CopyTo(output);
   if(sha!=null&&!Valid(tmp,size,sha))throw new InvalidDataException("Verification failed for "+Path.GetFileName(path));
   Promote(tmp,path);
  }finally{if(File.Exists(tmp))File.Delete(tmp);}
 }
 bool Local(Member m){
  var path=Path.Combine(AI,m.path);
  if(Valid(path,m.size,m.sha))return true;
  foreach(var dir in sources){
   var source=Path.Combine(dir,m.path);
   if(!Valid(source,m.size,m.sha))continue;
   Write(File.OpenRead(source),path,m.size,m.sha);
   return true;
  }
  return false;
 }
 string Fetch(Part p,string url,string sha){
  var partial=Path.Combine(AI,p.name+".part");
  for(int attempt=0;attempt<6;attempt++){
   if(Valid(partial,p.size,sha))return partial;
   if(File.Exists(partial)&&new FileInfo(partial).Length>=p.size)File.Delete(partial);
   var address=url;
   if(attempt%2==1&&url.StartsWith("https://huggingface.co/"))
    address=url.Contains("?")?url.Split('?')[0]:url+"?download=true";
   var args="-q -fL --proto =https --proto-redir =https --connect-timeout 20 --speed-limit 1024 --speed-time 90 -C - -o \""+partial+"\" \""+address+"\"";
   Report("Downloading "+p.name);
   using(var proc=Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"curl.exe"),args){CreateNoWindow=true,UseShellExecute=false})){
    while(!proc.WaitForExit(400)){
     if(cancel){proc.Kill();proc.WaitForExit();throw new OperationCanceledException();}
     Report("Downloading "+p.name,File.Exists(partial)?new FileInfo(partial).Length:0);
    }
    if((proc.ExitCode==33||proc.ExitCode==36)&&File.Exists(partial)&&new FileInfo(partial).Length<p.size)File.Delete(partial);
   }
   Report("Verifying "+p.name,File.Exists(partial)?new FileInfo(partial).Length:0);
   if(Valid(partial,p.size,sha))return partial;
   Thread.Sleep(1000*(attempt+1));
  }
  throw new IOException("Could not download and verify "+p.name+". Check your connection and available disk space.");
 }
 static bool WebReady(){
  const string key=@"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
  return new[]{@"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\",@"HKEY_CURRENT_USER\SOFTWARE\"}
    .Any(k=>new Version((string)Registry.GetValue(k+key,"pv","0.0")??"0.0")>new Version(0,0,0,0));
 }
 void Install(){
  if(previous>0){
   Report("Waiting for Clip Sense to close");
   try{
    using(var app=Process.GetProcessById(previous))
     if(!app.WaitForExit(30000))throw new IOException("Clip Sense is still running.");
   }catch(ArgumentException){}
  }
  var parts=Json<Part[]>("parts");
  var urls=Json<Dictionary<string,string>>("urls");
  var hashes=Json<Dictionary<string,string>>("hashes");
  total=parts.Sum(p=>p.size)+20000000;
  Report("Checking graphics, Windows and storage");
  EnsureClosed();
  CheckSystem(parts);
  Directory.CreateDirectory(AI);
  if(new[]{"vcruntime140.dll","vcruntime140_1.dll","msvcp140.dll"}.Any(n=>!File.Exists(Path.Combine(Environment.SystemDirectory,n)))){
#if FIXTURE
   if(!HostedTest)throw new IOException("Missing VC++ runtime");
#endif
   Report("Installing Microsoft Visual C++");
   string vc=Path.Combine(root,Guid.NewGuid().ToString("N")+".exe");
   Write(Resource("vc"),vc);
   try{
    using(var proc=Process.Start(new ProcessStartInfo(vc,"/install /quiet /norestart"){UseShellExecute=true})){
     proc.WaitForExit();
     if(proc.ExitCode==3010)throw new IOException("Restart Windows to complete the Microsoft runtime installation.");
     if(proc.ExitCode!=0&&proc.ExitCode!=1638)throw new IOException("Microsoft Visual C++ installation failed.");
    }
   }finally{File.Delete(vc);}
  }
  if(!WebReady()){
#if FIXTURE
   if(!HostedTest)throw new Exception("WebView2 missing");
#endif
   Report("Installing Microsoft Edge WebView2");
   string bootstrap=Path.Combine(root,Guid.NewGuid().ToString("N")+".exe");
   Write(Resource("webview"),bootstrap);
   try{
    using(var proc=Process.Start(new ProcessStartInfo(bootstrap,"/silent /install"){UseShellExecute=false,CreateNoWindow=true}))proc.WaitForExit();
   }finally{File.Delete(bootstrap);}
   if(!WebReady())throw new IOException("Microsoft Edge WebView2 could not be installed.");
  }
  foreach(var p in parts){
   Report("Checking "+p.name);
   var sha=hashes[p.name];
   if(p.files.Length==0){
    if(!Local(new Member{path=p.name,size=p.size,sha=sha}))Promote(Fetch(p,urls[p.name],sha),Path.Combine(AI,p.name));
   }else{
    var missing=p.files.Where(m=>!Local(m)).ToList();
    if(missing.Count>0){
     var archive=Fetch(p,urls[p.name],sha);
     Report("Installing AI components",p.size);
     using(var zip=ZipFile.OpenRead(archive)){
      foreach(var m in missing){
       var entry=zip.Entries.Single(e=>e.Name==Path.GetFileName(m.path));
       Write(entry.Open(),Path.Combine(AI,m.path),m.size,m.sha);
      }
     }
     File.Delete(archive);
    }
   }
   done+=p.size;
  }
  Report("Testing speech and graphics");
  CheckEngine(@"speech\whisper-cli.exe","--help",false);
  CheckEngine(@"vision\llama-server.exe","--list-devices",!HostedTest);
  EnsureClosed();
  Report("Installing application files");
  using(var zip=new ZipArchive(Resource("package"))){
   foreach(var entry in zip.Entries.OrderBy(e=>e.Name==Title+".exe")){
    var dest=Path.GetFullPath(Path.Combine(root,entry.FullName));
    if(!dest.StartsWith(root+"\\",StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
    Write(entry.Open(),dest);
   }
  }
  foreach(var license in Assembly.GetExecutingAssembly().GetManifestResourceNames().Where(n=>n.EndsWith("-LICENSE.txt")))
   Write(Resource(license),Path.Combine(AI,license));
  done=total;Report("Creating shortcuts");
 }
#if FIXTURE
 const string FixtureSuffix=".fixture";
#else
 const string FixtureSuffix="";
#endif
}
