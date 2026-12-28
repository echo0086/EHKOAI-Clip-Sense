using System;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using JsonMap=System.Collections.Generic.Dictionary<string,object>;

static class Updates {
 public const string Current="0.5.8";
 const string Repo="echo0086/EHKOAI-Clip-Sense", Asset="EHKOAI-Clip-Sense-Setup.exe";
 static bool busy;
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
 static bool Ask(Form owner,string message){
  return !owner.IsDisposed&&MessageBox.Show(owner,message,"EHKOAI Clip Sense",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)==DialogResult.Yes;
 }
 static string Browser(Form owner,string message){
  if(Ask(owner,message+"\n\nOpen the GitHub releases page in your browser?")){
   try{Process.Start("https://github.com/"+Repo+"/releases");return "Opened GitHub releases.";}catch{}
  }
  return message;
 }
 public static async Task<string> CheckAsync(Form owner){
  if(busy)return "Update check in progress.";
  busy=true;
  try{
   JsonMap release;
   try{release=new JavaScriptSerializer().Deserialize<JsonMap>(await Api("latest"));}
   catch{return Browser(owner,"Could not check releases. Check your internet connection.");}
   var tag=(string)release["tag_name"];
   if(!Regex.IsMatch(tag,@"^v[0-9]+\.[0-9]+\.[0-9]+$"))throw new InvalidDataException();
   if(new Version(tag.Substring(1))<=new Version(Current))return "Up to date.";
   foreach(JsonMap item in (System.Collections.IEnumerable)release["assets"]){
    if((string)item["name"]!=Asset)continue;
    var id=Convert.ToInt64(item["id"]);
    var digest=item.ContainsKey("digest")?item["digest"] as string:null;
    if(id<1||digest==null||!Regex.IsMatch(digest,"^sha256:[a-fA-F0-9]{64}$")||Convert.ToInt64(item["size"])>200000000)break;
    if(!Ask(owner,"Download "+tag+" from "+Repo+" to your Downloads folder?"))return tag+" available.";
    var dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),"Downloads","EHKOAI Clip Sense",tag);
    Directory.CreateDirectory(dir);
    var target=Path.Combine(dir,Asset);
    if(!File.Exists(target)||!Verified(target,digest)){
     if(File.Exists(target))target=Path.Combine(dir,Guid.NewGuid().ToString("N")+"-"+Asset);
     var temp=target+"."+Guid.NewGuid().ToString("N")+".part";
     await Api("assets/"+id,temp);
     if(!Verified(temp,digest))throw new InvalidDataException();
     File.Move(temp,target);
    }
    if(owner.IsDisposed)return "Update downloaded.";
    Process.Start("explorer.exe","/select,\""+target+"\"");
    MessageBox.Show(owner,"Verified "+tag+". Exit EHKOAI Clip Sense, then run the downloaded installer.","EHKOAI Clip Sense");
    return "Downloaded "+tag+". Exit to install.";
   }
   return Browser(owner,"No verifiable Windows package found for "+tag+".");
  }catch{return Browser(owner,"Download failed. Check your connection and Downloads folder.");}
  finally{busy=false;}
 }
 static bool Verified(string file,string expected){
  using(var input=File.OpenRead(file))using(var hash=SHA256.Create()){
   var actual="sha256:"+BitConverter.ToString(hash.ComputeHash(input)).Replace("-","");
   return String.Equals(actual,expected,StringComparison.OrdinalIgnoreCase);
  }
 }
}
