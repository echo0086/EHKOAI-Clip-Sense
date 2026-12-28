using System;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using JsonMap=System.Collections.Generic.Dictionary<string,object>;

sealed class Updates : IDisposable {
 public const string Current="0.5.9";
 const string Repo="echo0086/EHKOAI-Clip-Sense", Asset="EHKOAI-Clip-Sense-Setup.exe";

 static async Task<string> Api(string path,string output=null){
  System.Net.ServicePointManager.SecurityProtocol=System.Net.SecurityProtocolType.Tls12;
  using(var client=new System.Net.WebClient()){
   client.Headers["User-Agent"]="EHKOAI-Clip-Sense/"+Current;
   var url="https://api.github.com/repos/"+Repo+"/releases/"+path;
   if(output==null)return await client.DownloadStringTaskAsync(url);
   client.Headers["Accept"]="application/octet-stream";
   using(var file=new FileStream(output,FileMode.CreateNew,FileAccess.Write))
   using(var stream=await client.OpenReadTaskAsync(url))await stream.CopyToAsync(file);
   return null;
  }
 }
 readonly Form owner;
 readonly Func<bool> watching;
 readonly Action quit;
 readonly Action<string> status;
 readonly Timer hourly=new Timer{Interval=3600000}, idle=new Timer{Interval=5000};
 bool busy,disposed;
 string announced;
 Form popup;
 Package queued;
 internal class Package {
  internal string Tag,Digest;
  internal long Id,Size;
 }
 public Updates(Form window,Func<bool> active,Action exit,Action<string> notify){
  owner=window;watching=active;quit=exit;status=notify;
  hourly.Tick+=async delegate{await CheckAsync(true);};
  idle.Tick+=delegate{
   if(queued!=null&&!watching()&&!disposed){
    idle.Stop();
    try{Launch(queued);}
    catch{queued=null;Failure();}
   }
  };
  hourly.Start();
  owner.BeginInvoke((Action)(async delegate{await CheckAsync(true);}));
 }
 public void Dispose(){
  disposed=true;hourly.Dispose();idle.Dispose();
  if(popup!=null)popup.Close();
 }
 internal static Package Parse(string data,string current){
  var release=new JavaScriptSerializer().Deserialize<JsonMap>(data);
  var tag=(string)release["tag_name"];
  if(!Regex.IsMatch(tag,@"^v[0-9]+\.[0-9]+\.[0-9]+$"))throw new InvalidDataException();
  if(new Version(tag.Substring(1))<=new Version(current))return null;
  foreach(JsonMap item in (System.Collections.IEnumerable)release["assets"]){
   if((string)item["name"]!=Asset)continue;
   var pkg=new Package{Tag=tag,Id=Convert.ToInt64(item["id"]),Size=Convert.ToInt64(item["size"]),Digest=item["digest"] as string};
   if(pkg.Id>0&&pkg.Size>0&&pkg.Size<=200000000&&pkg.Digest!=null&&Regex.IsMatch(pkg.Digest,@"^sha256:[a-fA-F0-9]{64}\z"))return pkg;
  }
  throw new InvalidDataException();
 }
 public async Task<string> CheckAsync(bool automatic){
  if(disposed||busy)return "Checking for updates…";
  if(queued!=null)return "Update queued until watching stops.";
  busy=true;
  Package pkg;
  try{pkg=Parse(await Api("latest"),Current);}
  catch{return "Update check failed. Try again later.";}
  finally{busy=false;}
  if(disposed||pkg==null)return "Up to date.";
  if(automatic){
   if(announced!=pkg.Tag){status(pkg.Tag+" available");Notify(pkg);}
   return pkg.Tag+" available.";
  }
  if(popup!=null)popup.Close();
  return await Install(pkg);
 }
 void Notify(Package pkg){
  if(popup!=null)popup.Close();
  announced=pkg.Tag;
  var box=popup=new Form{Text="EHKOAI Clip Sense",Icon=owner.Icon,StartPosition=FormStartPosition.CenterScreen,
   FormBorderStyle=FormBorderStyle.FixedDialog,MaximizeBox=false,MinimizeBox=false,ClientSize=new System.Drawing.Size(410,155),
   Font=new System.Drawing.Font("Segoe UI",10)};
  box.Controls.Add(new Label{Left=20,Top=18,Width=375,Height=78,Text="Clip Sense "+pkg.Tag+" is available.\n\n"+(watching()?"The app will restart after you stop watching.":"Updating will restart Clip Sense.")});
  var later=new Button{Left=137,Top=103,Width=90,Height=34,Text="Later"};
  var install=new Button{Left=235,Top=103,Width=155,Height=34,Text="Update"};
  later.Click+=delegate{box.Close();};
  install.Click+=async delegate{
   if(busy||disposed)return;
   box.Close();
   await Install(pkg);
  };
  box.Controls.Add(later);box.Controls.Add(install);
  box.FormClosed+=delegate{popup=null;};
  box.Show();
 }
 static string Target(Package pkg){
  return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"ClipSense","Updates",pkg.Tag,Asset);
 }
 internal static async Task Download(Package pkg,string path){
  Directory.CreateDirectory(Path.GetDirectoryName(path));
  if(File.Exists(path)&&Verified(path,pkg.Digest))return;
  var temp=path+"."+Guid.NewGuid().ToString("N")+".part";
  try{
   await Api("assets/"+pkg.Id,temp);
   if(new FileInfo(temp).Length!=pkg.Size||!Verified(temp,pkg.Digest))throw new InvalidDataException();
   if(File.Exists(path))File.Replace(temp,path,null);else File.Move(temp,path);
  }finally{if(File.Exists(temp))File.Delete(temp);}
 }
 async Task<string> Install(Package pkg){
  busy=true;
  try{
   status("Downloading "+pkg.Tag+"…");
   await Download(pkg,Target(pkg));
   if(disposed)return "";
   if(watching()){
    queued=pkg;idle.Start();
    status("Update ready when watching stops.");
    return "Update ready when watching stops.";
   }
   Launch(pkg);
   return "Restarting…";
  }catch{Failure();return "Update failed.";}
  finally{busy=false;}
 }
 void Failure(){
  if(!disposed)status("Update failed.");
  if(!disposed)MessageBox.Show("Could not install the update. Please try Update again.","EHKOAI Clip Sense");
 }
 void Launch(Package pkg){
  var path=Target(pkg);
  using(var locked=File.OpenRead(path)){
   if(!Verified(path,pkg.Digest))throw new InvalidDataException();
   using(var installer=Process.Start(new ProcessStartInfo(path,"--update "+Process.GetCurrentProcess().Id){
    WorkingDirectory=Path.GetDirectoryName(path),UseShellExecute=false
   })){
    if(installer==null)throw new IOException();
   }
  }
  quit();
 }
 static bool Verified(string file,string expected){
  using(var input=File.OpenRead(file))using(var hash=SHA256.Create()){
   var actual="sha256:"+BitConverter.ToString(hash.ComputeHash(input)).Replace("-","");
   return String.Equals(actual,expected,StringComparison.OrdinalIgnoreCase);
  }
 }
}
