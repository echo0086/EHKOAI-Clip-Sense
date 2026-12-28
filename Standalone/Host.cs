using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Drawing;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Map=System.Collections.Generic.Dictionary<string,object>;
[assembly:System.Reflection.AssemblyTitle("EHKOAI Clip Sense")]
[assembly:System.Reflection.AssemblyProduct("EHKOAI Clip Sense")]
[assembly:System.Reflection.AssemblyVersion("0.6.0.0")]
[assembly:System.Reflection.AssemblyFileVersion("0.6.0.0")]
[assembly:System.Reflection.AssemblyInformationalVersion("0.6.0")]
class Host:Form {
 const string AppName="EHKOAI Clip Sense";
 const string RestoreSignal=@"Local\EHKOAIClipSense.Show";
 bool closeToTray=true,exiting,notified;
 Updates updates;
 NotifyIcon tray;
 ContextMenuStrip trayMenu;
 ToolStripItem trayStatus;
 System.Threading.EventWaitHandle restoreSignal;
 System.Threading.RegisteredWaitHandle restoreWait;
 string root=AppDomain.CurrentDomain.BaseDirectory,home=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"ClipSense");
 JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=2000000};
 WebView2 ui=new WebView2(),tw;
 Form player;
 CoreWebView2Environment env;
 Process ai;
 string channel,session;
 bool test;
 string folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),"Downloads","ClipSense");
 [STAThread] static void Main(string[] args){
  bool testing=args.Length==1&&args[0]=="--test";
  bool first;
  using(var single=new System.Threading.Mutex(true,@"Local\ClipSenseStandalone"+(testing?".test":""),out first)){
   if(!first){
    if(testing)return;
    for(int i=0;i<10;i++){
     try{using(var signal=System.Threading.EventWaitHandle.OpenExisting(RestoreSignal)){signal.Set();return;}}
     catch(System.Threading.WaitHandleCannotBeOpenedException){System.Threading.Thread.Sleep(100);}
    }
    MessageBox.Show("Close the previous ClipSense window before opening this version.",AppName);
    return;
   }
   Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
   Application.Run(new Host(testing));
  }
 }
 Host(bool testing){
  test=testing;
  Text=AppName;Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
  Width=1210;Height=850;MinimumSize=new Size(880,610);StartPosition=FormStartPosition.CenterScreen;
  BackColor=Color.FromArgb(17,18,22);ui.Dock=DockStyle.Fill;Controls.Add(ui);
  if(test){home=Path.Combine(home,"LocalTest");Opacity=0;ShowInTaskbar=false;folder=Path.Combine(root,@"..\..\work\capture");}
  Shown+=async delegate{
   try{
    if(!test)SetupTray();
    Directory.CreateDirectory(home);
    env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(home,"WebView"),new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows"));
    await ui.EnsureCoreWebView2Async(env);
    var web=ui.CoreWebView2;
    Secure(web);
    web.SetVirtualHostNameToFolderMapping("app.clipsense.invalid",Path.Combine(root,"app"),CoreWebView2HostResourceAccessKind.Deny);
    web.NavigationStarting+=(s,e)=>e.Cancel=e.Uri!=origin+"index.html";
    web.WebMessageReceived+=Message;
    web.Navigate(origin+"index.html");
    if(!test)updates=new Updates(this,()=>session!=null||file!=null,Quit,text=>Send(new{updateStatus=text}));
   }catch(Exception ex){if(!test)MessageBox.Show(ex.Message,AppName);Quit();}
  };
  FormClosing+=(sender,e)=>{
   if(!test&&!exiting&&closeToTray&&e.CloseReason==CloseReason.UserClosing&&tray!=null){
    e.Cancel=true;HideToTray();return;
   }
   exiting=true;
   if(updates!=null)updates.Dispose();
   if(restoreWait!=null)restoreWait.Unregister(null);
   if(restoreSignal!=null)restoreSignal.Dispose();
   if(tray!=null){tray.Visible=false;tray.Dispose();trayMenu.Dispose();}
   End();AbortFile();
  };
 }
 void Quit(){exiting=true;Close();}
 void ShowFolder(){
  Directory.CreateDirectory(folder);
  Process.Start("explorer.exe","\""+folder+"\"");
 }
 void SetupTray(){
  trayMenu=new ContextMenuStrip();
  trayStatus=trayMenu.Items.Add(AppName);trayStatus.Enabled=false;
  trayMenu.Items.Add("Show dashboard",null,delegate{RestoreDashboard();});
  trayMenu.Items.Add("Open clips folder",null,delegate{
   try{ShowFolder();}catch(Exception ex){MessageBox.Show(ex.Message,AppName);}
  });
  trayMenu.Items.Add(new ToolStripSeparator());
  trayMenu.Items.Add("Exit",null,delegate{Quit();});
  tray=new NotifyIcon{Icon=Icon,Text=AppName,ContextMenuStrip=trayMenu,Visible=true};
  tray.MouseClick+=(s,e)=>{if(e.Button==MouseButtons.Left)RestoreDashboard();};
  restoreSignal=new System.Threading.EventWaitHandle(false,System.Threading.EventResetMode.AutoReset,RestoreSignal);
  restoreWait=System.Threading.ThreadPool.RegisterWaitForSingleObject(restoreSignal,(state,timeout)=>{
   try{BeginInvoke(new Action(RestoreDashboard));}catch(InvalidOperationException){}
  },null,System.Threading.Timeout.Infinite,false);
 }
 void TrayStatus(){
  if(tray==null||exiting)return;
  trayStatus.Text=tray.Text=session==null?AppName:AppName+" • "+channel;
 }
 void HideToTray(){
  if(test||exiting||tray==null)return;
  if(player!=null)player.Hide();
  Hide();
  if(!notified){
   tray.ShowBalloonTip(2500,AppName,"Running in the background. Click this icon to restore the dashboard or right-click to exit.",ToolTipIcon.Info);
   notified=true;
  }
 }
 void RestoreDashboard(){
  if(test||exiting||IsDisposed)return;
  if(player!=null&&!player.Visible)player.Show();
  Show();
  if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
  BringToFront();Activate();
 }
 async void CheckUpdates(int id){
  if(updates==null){Send(new{id,value="Update check unavailable."});return;}
  try{
   string message=await updates.CheckAsync(false);
   if(!exiting)Send(new{id,value=message});
  }catch{if(!exiting)Send(new{id,error="Could not check for updates. Please try again."});}
 }
 const string origin="https://app.clipsense.invalid/";
 void Secure(CoreWebView2 web){
  web.Settings.AreHostObjectsAllowed=false;web.Settings.AreDevToolsEnabled=false;
  web.Settings.AreBrowserAcceleratorKeysEnabled=false;web.Settings.AreDefaultContextMenusEnabled=false;
  web.NewWindowRequested+=(s,e)=>e.Handled=true;
  web.PermissionRequested+=(s,e)=>e.State=CoreWebView2PermissionState.Deny;
 }
 void Send(object m){if(!IsDisposed&&ui.CoreWebView2!=null)ui.CoreWebView2.PostWebMessageAsJson(json.Serialize(m));}
 void End(){
  session=null;
  TrayStatus();
  var old=player;player=null;tw=null;if(old!=null)old.Close();
  if(ai!=null){try{ai.StandardInput.Close();}catch{}ai=null;}
 }
 async Task Play(string login,string key){
  if(!Regex.IsMatch(login,"^[a-z0-9_]{1,25}$"))throw new Exception();
  End();channel=login;session=key;
  TrayStatus();
  var form=player=new Form{Text=AppName+"  •  "+login,Width=1180,Height=780,Icon=Icon,BackColor=BackColor};
  var view=tw=new WebView2{Dock=DockStyle.Fill};
  form.Controls.Add(view);
  if(test){form.Opacity=0;form.ShowInTaskbar=false;}
  form.FormClosed+=delegate{if(player==form){player=null;tw=null;Send(new {closed=key});End();}};
  form.Show();
  if(!test&&!Visible)form.Hide();
  await view.EnsureCoreWebView2Async(env);
  if(view!=tw)return;
  var web=view.CoreWebView2;Secure(web);web.IsMuted=true;
  web.DownloadStarting+=(s,e)=>e.Cancel=true;
  string url="https://www.twitch.tv/"+login;
  web.NavigationStarting+=(s,e)=>{if(e.Uri!=url)e.Cancel=true;};
  web.WebMessageReceived+=(s,e)=>{
   if(view!=tw||e.Source!=url||web.Source!=url)return;
   string raw=e.WebMessageAsJson;
   if(raw.Length<64000)ui.CoreWebView2.PostWebMessageAsJson("{\"player\":"+raw+",\"key\":"+json.Serialize(key)+"}");
  };
  web.DOMContentLoaded+=async delegate{
   try{if(view==tw&&web.Source==url)await web.ExecuteScriptAsync(File.ReadAllText(Path.Combine(root,"player.js")));}catch{}
  };
  web.Navigate(url);
 }
 void Model(string task,string data,int id){
  if(session==null||!Regex.IsMatch(task,"^(speech|speechFast|vision|review|title|verifyTitle|health|scene|sceneTitle|writerReady|dialogue|checkScene)$"))throw new Exception();
  if(ai==null||ai.HasExited){
   string dir=Path.GetFullPath(Path.Combine(root,@"..\ClipSenseAI"));
   var proc=ai=Process.Start(new ProcessStartInfo(Path.Combine(dir,"ClipSenseAI-055.exe")){WorkingDirectory=dir,CreateNoWindow=true,UseShellExecute=false,RedirectStandardInput=true,RedirectStandardOutput=true});
   Task.Run(delegate{
    try{using(var r=new BinaryReader(proc.StandardOutput.BaseStream)){
     while(true){
      int size=r.ReadInt32();if(size>512000||size<2)break;
      var message=Encoding.UTF8.GetString(r.ReadBytes(size));
      BeginInvoke(new Action(delegate{if(proc==ai)ui.CoreWebView2.PostWebMessageAsJson(message);}));
     }
    }}catch{}
   });
  }
  var b=Encoding.UTF8.GetBytes(json.Serialize(new {cmd=task,data,id}));
  if(b.Length>1000000)throw new Exception();
  var writer=new BinaryWriter(ai.StandardInput.BaseStream);writer.Write(b.Length);writer.Write(b);writer.Flush();
 }
 void Message(object sender,CoreWebView2WebMessageReceivedEventArgs e){
  if(e.Source!=origin+"index.html")return;
  int id=0;
  try{
   var m=json.Deserialize<Map>(e.WebMessageAsJson);
   id=(int)m["id"];string cmd=(string)m["cmd"],d=(string)m["data"];
   string vault=Path.Combine(home,"account.dat");
   object value=true;
   switch(cmd){
    case "init":value=test;break;
    case "tray":HideToTray();break;
    case "toTray":closeToTray=d=="yes";break;
    case "quit":if(!test)Quit();return;
    case "update":CheckUpdates(id);return;
    case "test":if(test&&Regex.IsMatch(d,@"^[A-Za-z0-9 .,:_-]{1,180}$"))File.AppendAllText(Path.Combine(root,@"..\..\work\app-test.txt"),d+"\n");break;
    case "exit":if(test)Close();return;
    case "play":Play(d,(string)m["key"]).ContinueWith(t=>{if(t.IsFaulted)BeginInvoke(new Action(delegate{Send(new{closed=(string)m["key"]});}));});break;
    case "end":End();break;
    case "focus":if(player!=null){player.Show();player.WindowState=FormWindowState.Normal;player.Activate();}break;
    case "pin":TopMost=d=="yes";break;
    case "mute":if(tw!=null&&tw.CoreWebView2!=null)tw.CoreWebView2.IsMuted=d=="yes";break;
    case "signal":if(tw!=null&&tw.CoreWebView2!=null&&session==(string)m["key"])tw.CoreWebView2.PostWebMessageAsJson(d);break;
    case "model":Model((string)m["task"],d,id);return;
    case "save":var bytes=ProtectedData.Protect(Encoding.UTF8.GetBytes(d),null,DataProtectionScope.CurrentUser);
     using(var output=new FileStream(vault+".new",FileMode.Create,FileAccess.Write,FileShare.None)){
      output.Write(bytes,0,bytes.Length);output.Flush(true);
     }
     CommitVault(vault);break;
    case "read":value=ReadVault(vault);break;
    case "forget":File.Delete(vault+".new");File.Delete(vault);break;
    case "file":
     if(!Regex.IsMatch(d,@"^[a-zA-Z0-9_-]{1,175}\.webm$"))throw new Exception();
     AbortFile();Directory.CreateDirectory(folder);target=Path.Combine(folder,d);
     file=new FileStream(target+".part",FileMode.CreateNew,FileAccess.Write);break;
    case "chunk":if(file==null||file.Length>100000000)throw new Exception();var chunk=Convert.FromBase64String(d);file.Write(chunk,0,chunk.Length);break;
    case "finish":if(file==null||file.Length<1024)throw new Exception();file.Dispose();File.Move(target+".part",target);file=null;break;
    case "folder":ShowFolder();break;
    case "activate":
     if(!test)Process.Start(Regex.IsMatch(d,@"^https://www\.twitch\.tv/activate\?device-code=[a-zA-Z0-9_-]{4,32}\z")?d:"https://www.twitch.tv/activate");
     break;
    case "link":if(Regex.IsMatch(d,@"^https://clips\.twitch\.tv/[a-zA-Z0-9_-]+$"))Process.Start(d);break;
    default:throw new Exception();
   }
   Send(new{id,value});
  }catch{Send(new{id,error="Desktop operation failed. Check the player and local files."});}
 }
 static void CommitVault(string vault){
  if(File.Exists(vault))File.Replace(vault+".new",vault,null);
  else File.Move(vault+".new",vault);
 }
 static string DecryptVault(string path){
  return Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(path),null,DataProtectionScope.CurrentUser));
 }
 static string ReadVault(string vault){
  // A crash after the encrypted write may leave the newest renewal waiting for replacement.
  if(File.Exists(vault+".new")){
   string next=null;
   try{next=DecryptVault(vault+".new");}catch(CryptographicException){if(!File.Exists(vault))throw;}
   if(next!=null){CommitVault(vault);return next;}
  }
  return File.Exists(vault)?DecryptVault(vault):"null";
 }
 FileStream file;
 string target;
 void AbortFile(){if(file==null)return;file.Dispose();file=null;try{File.Delete(target+".part");}catch{}}
}

