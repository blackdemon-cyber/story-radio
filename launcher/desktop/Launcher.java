package radio;

import com.sun.net.httpserver.HttpServer;
import java.io.File;
import java.io.InputStream;
import java.net.InetSocketAddress;
import java.nio.file.Path;
import org.eclipse.swt.SWT;
import org.eclipse.swt.SWTError;
import org.eclipse.swt.browser.*;
import org.eclipse.swt.layout.FillLayout;
import org.eclipse.swt.widgets.*;
import org.json.JSONObject;

public final class Launcher {
    private static final String BASE="http://127.0.0.1:37941/";
    private static final String ISSUES="https://github.com/blackdemon-cyber/story-radio/issues";
    private static String asset(){
        return switch(SWT.getPlatform()){
            case "win32" -> "Story-Radio-Windows-x64.exe";
            case "cocoa" -> "Story-Radio-macOS-"+(System.getProperty("os.arch").equals("aarch64")?"arm64":"x64")+".dmg";
            default -> "Story-Radio-Linux-x64.deb";
        };
    }
    private static HttpServer serve() throws Exception {
        HttpServer server=HttpServer.create(new InetSocketAddress("127.0.0.1",37941),0);
        server.createContext("/",x->{
            try{
                String path=x.getRequestURI().getPath();
                if(Boolean.getBoolean("radio.verify"))System.out.println("Loading "+path);
                if(path.equals("/"))path="/index.html";
                if(!"127.0.0.1:37941".equals(x.getRequestHeaders().getFirst("Host")) || !x.getRequestMethod().equals("GET") || path.contains("..") || !path.matches("/[A-Za-z0-9_./-]+")){
                    x.sendResponseHeaders(404,-1);return;
                }
                try(InputStream in=Launcher.class.getResourceAsStream("/web"+path)){
                    if(in==null){x.sendResponseHeaders(404,-1);return;}
                    String type=path.endsWith(".html")?"text/html; charset=utf-8":path.matches(".*\\.m?js")?"text/javascript":path.endsWith(".wasm")?"application/wasm":path.endsWith(".json")?"application/json":path.endsWith(".css")?"text/css":path.endsWith(".txt")?"text/plain; charset=utf-8":"application/octet-stream";
                    x.getResponseHeaders().set("Content-Type",type);
                    x.sendResponseHeaders(200,0);in.transferTo(x.getResponseBody());
                }
            }finally{x.close();}
        });
        server.setExecutor(java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor());
        server.start();return server;
    }
    private static int message(Shell shell,String text,int style){
        MessageBox box=new MessageBox(shell,style);box.setText("Story Radio");box.setMessage(text);return box.open();
    }
    private static void external(Shell shell,String url){
        if(!org.eclipse.swt.program.Program.launch(url))message(shell,"Could not open "+url,SWT.OK);
    }
    private static void item(Menu menu,String title,Runnable action){
        MenuItem entry=new MenuItem(menu,SWT.PUSH);entry.setText(title);entry.addListener(SWT.Selection,e->action.run());
    }
    private static void update(Shell shell,Display display,MenuItem button,Browser reader){
        button.setEnabled(false);
        Thread thread=new Thread(()->{
            try{
                JSONObject asset=Updates.check(asset());
                if(asset==null){display.asyncExec(()->message(shell,"You have the latest version.",SWT.OK));return;}
                boolean[] yes={false};
                display.syncExec(()->yes[0]=message(shell,"Download version "+asset.optString("version")+"?",SWT.YES|SWT.NO)==SWT.YES);
                if(!yes[0])return;
                File file=Updates.download(asset,new File(System.getProperty("user.home"),"Downloads/Story Radio"));
                display.asyncExec(()->{
                    if(message(shell,"Close Story Radio and update? Chapter preparation will stop. Follow the installer, then reopen Story Radio from its usual icon.",SWT.YES|SWT.NO)!=SWT.YES)return;
                    if(!Boolean.TRUE.equals(reader.evaluate("return typeof readyForUpdate === 'function' && readyForUpdate();"))){
                        message(shell,"Finish saving your bookshelf, then try again.",SWT.OK);return;
                    }
                    if(org.eclipse.swt.program.Program.launch(file.getAbsolutePath()))shell.close();
                    else message(shell,"Windows could not open the downloaded installer: "+file.getAbsolutePath(),SWT.OK);
                });
            }catch(Exception err){if(!display.isDisposed())display.asyncExec(()->message(shell,err.toString(),SWT.OK));}
            finally{if(!display.isDisposed())display.asyncExec(()->{if(!button.isDisposed())button.setEnabled(true);});}
        },"release-check");
        thread.setDaemon(true);thread.start();
    }
    // Exercise the actual system webview and the same offline worker used by Play.
    private static void verifyReader(Browser reader,Display display){
        long deadline=System.nanoTime()+180_000_000_000L;
        Runnable check=new Runnable(){
            public void run(){
                if(reader.isDisposed())return;
                String state="";
                try{
                    state=(String)reader.evaluate("return window.radioVerification || (document.getElementById('play') && !document.getElementById('play').disabled ? 'start' : 'waiting');");
                    if("start".equals(state))reader.execute("""
                        if (!window.radioVerification) {
                          window.radioVerification='testing playback';
                          (async()=>{
                            const sleep=ms=>new Promise(r=>setTimeout(r,ms));
                            async function verifyMedia(getMedia){
                              for(let i=0;i<500;i++){
                                const media=getMedia();
                                if(media && media.currentTime>0.05 && !media.paused){
                                  const bytes=await (await fetch(media.src)).arrayBuffer();
                                  const decoded=await new OfflineAudioContext(1,1,24000).decodeAudioData(bytes);
                                  if(media.muted || !media.volume || !decoded.getChannelData(0).some(x=>Math.abs(x)>0.01))throw Error('Silent output');
                                  return;
                                }
                                await sleep(100);
                              }
                              throw Error('Audio clock did not start: '+document.getElementById('status').textContent+' '+document.getElementById('narratorStatus').textContent);
                            }
                            startBook();view(true);document.getElementById('previewNarrator').click();
                            await verifyMedia(()=>previewAudio);stopPreview();
                            const text=document.getElementById('text');text.value='Welcome home. Your book is ready to play.';text.oninput();
                            view(false);document.getElementById('play').click();await verifyMedia(()=>audio);
                            window.radioVerification='passed';
                          })().catch(e=>window.radioVerification='error '+e.message);
                        }
                        """);
                }catch(RuntimeException e){System.err.println(e);}
                if("passed".equals(state)){System.out.println("Verified offline speech inside the desktop window.");reader.getShell().close();return;}
                if(System.nanoTime()>deadline || (state!=null && state.startsWith("error")))throw new IllegalStateException("Desktop narration check: "+state);
                display.timerExec(500,this);
            }
        };
        display.timerExec(500,check);
    }
    public static void main(String[] args){
        boolean verify=args.length==1 && args[0].equals("--verify-reader");
        if(verify)System.setProperty("radio.verify","true");
        System.setProperty("org.eclipse.swt.browser.EdgeArgs","--autoplay-policy=no-user-gesture-required");
        Display.setAppName("Story Radio");
        System.setProperty("org.eclipse.swt.browser.EdgeDataDir",Path.of(System.getProperty("user.home"),".story-radio","webview").toString());
        Display display=new Display();Shell shell=new Shell(display);HttpServer server=null;
        try{
            shell.setText("Story Radio");shell.setLayout(new FillLayout());shell.setSize(820,800);
            server=serve();
            Menu bar=new Menu(shell,SWT.BAR);shell.setMenuBar(bar);
            MenuItem root=new MenuItem(bar,SWT.CASCADE);root.setText("Story Radio");
            Menu menu=new Menu(shell,SWT.DROP_DOWN);root.setMenu(menu);
            MenuItem check=new MenuItem(menu,SWT.PUSH);check.setText("Check for updates");
            item(menu,"Open previous browser bookshelf",()->external(shell,BASE));
            Browser reader=new Browser(shell,SWT.getPlatform().equals("win32")?SWT.EDGE:SWT.NONE);
            check.addListener(SWT.Selection,e->update(shell,display,check,reader));
            reader.addLocationListener(new LocationAdapter(){
                public void changing(LocationEvent e){
                    if(e.location.startsWith(BASE)||e.location.equals("about:blank"))return;
                    e.doit=false;
                    if(e.location.equals(ISSUES)||e.location.startsWith(ISSUES+"/"))external(shell,e.location);
                }
            });
            reader.setUrl(BASE);shell.open();if(verify)verifyReader(reader,display);
            while(!shell.isDisposed())if(!display.readAndDispatch())display.sleep();
        }catch(java.net.BindException e){message(shell,"Close the other Story Radio window or launcher and open the app again.",SWT.OK);}
        catch(Exception | SWTError e){if(verify)throw new IllegalStateException(e);message(shell,"Story Radio could not open its reader. "+e.getMessage(),SWT.OK);}
        finally{if(server!=null)server.stop(0);display.dispose();}
    }
}
