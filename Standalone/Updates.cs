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
 public const string Current="0.5.6";
 const string Repo="echo0086/EHKOAI-Clip-Sense", Asset="EHKOAI-Clip-Sense-win-x64.zip";
 static bool busy;
 static string Cli(){
  var config=Path.Combine(Application.StartupPath,"gh-path.txt");
  var configured=File.Exists(config)?File.ReadAllText(config).Trim():"";
  foreach(var file in new[]{Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),@"GitHub CLI\gh.exe"),configured})
   if(Path.IsPathRooted(file)&&String.Equals(Path.GetFileName(file),"gh.exe",StringComparison.OrdinalIgnoreCase)&&File.Exists(file))return file;
  throw new FileNotFoundException();
 }
 static async Task<string> Api(string path,string output=null){
  var info=new ProcessStartInfo(Cli(),"api --hostname github.com repos/"+Repo+"/releases/"+path+(output==null?"":" -H Accept:application/octet-stream")){
   UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true,WorkingDirectory=Application.StartupPath
  };
  info.EnvironmentVariables["GH_PROMPT_DISABLED"]="1";
  info.EnvironmentVariables["GH_NO_UPDATE_NOTIFIER"]="1";
  using(var proc=Process.Start(info)){
   proc.BeginErrorReadLine();
   using(var file=output==null?null:new FileStream(output,FileMode.CreateNew,FileAccess.Write)){
    Task<string> text=output==null?proc.StandardOutput.ReadToEndAsync():null;
    Task read=file==null?(Task)text:proc.StandardOutput.BaseStream.CopyToAsync(file);
    var wait=Task.Run(()=>proc.WaitForExit());
    var done=Task.WhenAll(wait,read);
    if(await Task.WhenAny(done,Task.Delay(output==null?10000:180000))!=done){
     if(!proc.HasExited)proc.Kill();
     throw new TimeoutException();
    }
    await done;
    if(proc.ExitCode!=0)throw new IOException();
    return text==null?null:text.Result;
   }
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
   catch{return Browser(owner,"Could not check releases. Check your connection and GitHub CLI sign-in.");}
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
    MessageBox.Show(owner,"Verified "+tag+". Exit EHKOAI Clip Sense, then extract the ZIP into the folder containing Standalone and ClipSenseAI. Keep the existing AI models and replace the updated app files. Reopen EHKOAI Clip Sense.exe.","EHKOAI Clip Sense");
    return "Downloaded "+tag+". Exit to install.";
   }
   return Browser(owner,"No verifiable Windows package found for "+tag+".");
  }catch{return Browser(owner,"Download failed. Check your release access and Downloads folder.");}
  finally{busy=false;}
 }
 static bool Verified(string file,string expected){
  using(var input=File.OpenRead(file))using(var hash=SHA256.Create()){
   var actual="sha256:"+BitConverter.ToString(hash.ComputeHash(input)).Replace("-","");
   return String.Equals(actual,expected,StringComparison.OrdinalIgnoreCase);
  }
 }
}
