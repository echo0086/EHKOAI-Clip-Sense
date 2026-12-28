using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

partial class Setup {
#if FIXTURE
 const string Registration=@"Software\EHKOAIClipSenseFixture\Removal";
#else
 const string Registration=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\EHKOAIClipSense";
#endif
 string Uninstaller {get{return Path.Combine(root,"Uninstall.exe");}}
 // Never try to move a running executable across drives. Run the removal UI
 // from a private temporary copy so the installed image can be deleted.
 static int StartRemoval(){
  try{
   var helper=Path.Combine(Path.GetTempPath(),"ClipSense-"+Guid.NewGuid().ToString("N")+".exe");
   File.Copy(Application.ExecutablePath,helper);
   using(var stream=File.OpenRead(helper)){
    using(var hash=System.Security.Cryptography.SHA256.Create())
    using(var original=File.OpenRead(Application.ExecutablePath))
     if(!hash.ComputeHash(original).SequenceEqual(hash.ComputeHash(stream)))throw new IOException("Uninstaller verification failed.");
    var start=new ProcessStartInfo(helper,"--uninstall"){UseShellExecute=false,CreateNoWindow=true,
     WorkingDirectory=Path.GetDirectoryName(Application.StartupPath)};
    using(var child=Process.Start(start)){if(child==null)throw new IOException("Could not start removal.");}
   }
   return 0;
  }catch(Exception ex){
#if FIXTURE
   Console.WriteLine(ex.Message);
#else
   MessageBox.Show(ex.Message,Title,MessageBoxButtons.OK,MessageBoxIcon.Error);
#endif
   return 1;
  }
 }
 void Register(){
  Write(File.OpenRead(Application.ExecutablePath),Uninstaller);
  using(var key=Registry.CurrentUser.CreateSubKey(Registration)){
   key.SetValue("DisplayName",Title);
   key.SetValue("DisplayVersion",Assembly.GetExecutingAssembly().GetName().Version.ToString(3));
   key.SetValue("Publisher","EHKOAI");
   key.SetValue("DisplayIcon",AppFile);
   key.SetValue("InstallLocation",root);
   key.SetValue("UninstallString","\""+Uninstaller+"\" --uninstall");
   key.SetValue("NoModify",1);key.SetValue("NoRepair",1);
  }
 }
 IEnumerable<string> Inventory(){
  using(var zip=new ZipArchive(Resource("package")))
   foreach(var entry in zip.Entries)yield return entry.FullName;
  foreach(var part in Json<Part[]>("parts")){
   yield return "ClipSenseAI/"+part.name+".part";
   if(part.files.Length==0)yield return "ClipSenseAI/"+part.name;
   foreach(var member in part.files)yield return "ClipSenseAI/"+member.path;
  }
  foreach(var license in Assembly.GetExecutingAssembly().GetManifestResourceNames().Where(n=>n.EndsWith("-LICENSE.txt")))
   yield return "ClipSenseAI/"+license;
 }
 static void NoLinks(string dir){
  if(Directory.Exists(dir)&&(File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)
   throw new IOException("The installation contains a redirected directory. Restore the installation folder before uninstalling.");
 }
 void EnsureClosed(){
  using(var probe=new Mutex(false,@"Local\ClipSenseStandalone"+FixtureSuffix)){
   try{if(!probe.WaitOne(0))throw new IOException("Exit Clip Sense from the tray and try again.");}
   catch(AbandonedMutexException){}
   probe.ReleaseMutex();
  }
 }
 int RemoveApp(){
  try{
#if !FIXTURE
   if(MessageBox.Show("Remove Clip Sense and its AI models? Your recordings, settings and saved sign-in will stay on this PC. To remove Twitch access, disconnect in Clip Sense first.",Title,MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return 0;
#endif
   EnsureClosed();
   var dirs=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
   NoLinks(root);
   var files=Inventory().Select(n=>Path.GetFullPath(Path.Combine(root,n))).ToArray();
   foreach(var path in files){
    if(!path.StartsWith(root+"\\",StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
    for(var dir=Path.GetDirectoryName(path);dir!=root;dir=Path.GetDirectoryName(dir))
     if(dirs.Add(dir))NoLinks(dir);
   }
   foreach(var path in files)File.Delete(path);
   foreach(var dir in new[]{menu,desktop}){
    var link=Path.Combine(dir,Title+".lnk");
    if(File.Exists(link)&&String.Equals((string)Shell().CreateShortcut(link).TargetPath,AppFile,StringComparison.OrdinalIgnoreCase))File.Delete(link);
   }
   foreach(var dir in dirs.OrderByDescending(d=>d.Length))
    if(Directory.Exists(dir)&&!Directory.EnumerateFileSystemEntries(dir).Any())Directory.Delete(dir);
   for(int i=0;;i++){
    try{File.Delete(Uninstaller);break;}
    catch(IOException){if(i>=30)throw;Thread.Sleep(100);}
    catch(UnauthorizedAccessException){if(i>=30)throw;Thread.Sleep(100);}
   }
   Registry.CurrentUser.DeleteSubKey(Registration,false);
   if(Directory.Exists(root)&&!Directory.EnumerateFileSystemEntries(root).Any())Directory.Delete(root);
   return 0;
  }catch(Exception e){
#if FIXTURE
   Console.WriteLine(e);
#else
   MessageBox.Show(e.Message,Title,MessageBoxButtons.OK,MessageBoxIcon.Error);
#endif
   return 1;
  }
 }
}
