package radio;

import com.sun.net.httpserver.HttpServer;
import java.io.File;
import java.io.InputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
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
    private static final String AUTH_RETURN=BASE+"auth-return";
    private static final String AUTH_PROJECT="https://uguxkbjscjnsfuyzlbwh.supabase.co";
    private static final AtomicLong authDeadline=new AtomicLong();
    private static Map<String,String> query(URI uri){
        Map<String,String> values=new HashMap<>();
        String raw=uri.getRawQuery();
        if(raw==null)return values;
        if(raw.length()>4096)throw new IllegalArgumentException("Invalid query");
        for(String part:raw.split("&",-1)){
            String[] pair=part.split("=",2);
            String key=URLDecoder.decode(pair[0],StandardCharsets.UTF_8);
            String value=URLDecoder.decode(pair.length==2?pair[1]:"",StandardCharsets.UTF_8);
            if(values.putIfAbsent(key,value)!=null)throw new IllegalArgumentException("Duplicate parameter");
        }
        return values;
    }
    private static boolean authorizationUrl(String raw){
        try{
            URI uri=URI.create(raw);Map<String,String> q=query(uri);
            return "https".equals(uri.getScheme())&&"uguxkbjscjnsfuyzlbwh.supabase.co".equals(uri.getHost())&&uri.getPort()==-1&&uri.getUserInfo()==null&&uri.getFragment()==null&&"/auth/v1/authorize".equals(uri.getRawPath())&&"google".equals(q.get("provider"))&&AUTH_RETURN.equals(q.get("redirect_to"))&&"s256".equalsIgnoreCase(q.get("code_challenge_method"))&&q.getOrDefault("code_challenge","").matches("[A-Za-z0-9_-]{43}");
        }catch(IllegalArgumentException e){return false;}
    }
    private static String asset(){
        return switch(SWT.getPlatform()){
            case "win32" -> "Story-Radio-Windows-x64.exe";
            case "cocoa" -> "Story-Radio-macOS-"+(System.getProperty("os.arch").equals("aarch64")?"arm64":"x64")+".dmg";
            default -> "Story-Radio-Linux-x64.deb";
        };
    }
    private static HttpServer serve(java.util.function.Consumer<String> onAuthReturn) throws Exception {
        HttpServer server=HttpServer.create(new InetSocketAddress("127.0.0.1",37941),0);
        server.createContext("/",x->{
            try{
                String path=x.getRequestURI().getPath();
                if(Boolean.getBoolean("radio.verify"))System.out.println("Loading "+path);
                if("/auth-return".equals(path)){
                    x.getResponseHeaders().set("Cache-Control","no-store");
                    x.getResponseHeaders().set("Referrer-Policy","no-referrer");
                    x.getResponseHeaders().set("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'");
                    if(!"127.0.0.1:37941".equals(x.getRequestHeaders().getFirst("Host"))||!"GET".equals(x.getRequestMethod())||!"/auth-return".equals(x.getRequestURI().getRawPath())||x.getRequestURI().isAbsolute()||(x.getRequestHeaders().getFirst("Sec-Fetch-Dest")!=null&&!"document".equals(x.getRequestHeaders().getFirst("Sec-Fetch-Dest")))){
                        x.sendResponseHeaders(400,-1);return;
                    }
                    Map<String,String> q;
                    try{q=query(x.getRequestURI());}catch(IllegalArgumentException e){x.sendResponseHeaders(400,-1);return;}
                    String code=q.getOrDefault("code","");
                    long deadline=authDeadline.get();
                    if(deadline<=System.currentTimeMillis()||q.containsKey("access_token")||q.containsKey("refresh_token")||code.length()>2048||(code.isEmpty()&&!q.containsKey("error")&&!q.containsKey("error_code"))||!authDeadline.compareAndSet(deadline,0)){
                        x.sendResponseHeaders(400,-1);return;
                    }
                    onAuthReturn.accept(BASE.substring(0,BASE.length()-1)+x.getRequestURI().toASCIIString());
                    byte[] body="Return to Story Radio to finish signing in.".getBytes(StandardCharsets.UTF_8);
                    x.getResponseHeaders().set("Content-Type","text/plain; charset=utf-8");
                    x.sendResponseHeaders(200,body.length);x.getResponseBody().write(body);return;
                }
                if(path.equals("/"))path="/index.html";
                if(!"127.0.0.1:37941".equals(x.getRequestHeaders().getFirst("Host")) || !x.getRequestMethod().equals("GET") || path.contains("..") || !path.matches("/[A-Za-z0-9_./-]+")){
                    x.sendResponseHeaders(404,-1);return;
                }
                try(InputStream in=Launcher.class.getResourceAsStream("/web"+path)){
                    if(in==null){x.sendResponseHeaders(404,-1);return;}
                    String type=path.endsWith(".html")?"text/html; charset=utf-8":path.matches(".*\\.m?js")?"text/javascript":path.endsWith(".wasm")?"application/wasm":path.endsWith(".json")?"application/json":path.endsWith(".css")?"text/css":path.endsWith(".txt")?"text/plain; charset=utf-8":"application/octet-stream";
                    try(InputStream policy=Launcher.class.getResourceAsStream("/web/security-policy.txt")){
                        if(policy==null){x.sendResponseHeaders(500,-1);return;}
                        String csp=new String(policy.readAllBytes(),StandardCharsets.UTF_8).trim();
                        if(csp.isEmpty()){x.sendResponseHeaders(500,-1);return;}
                        x.getResponseHeaders().set("Content-Security-Policy",csp);
                    }
                    x.getResponseHeaders().set("X-Content-Type-Options","nosniff");
                    x.getResponseHeaders().set("Referrer-Policy","no-referrer");
                    x.getResponseHeaders().set("Cross-Origin-Opener-Policy","same-origin");
                    x.getResponseHeaders().set("Cross-Origin-Embedder-Policy","require-corp");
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
    // Initialise the native browser in a visible shell before registering JavaScript bridges.
    // Wait for an inert page, not the account UI, so the bridge exists before account.js runs.
    private static boolean initialiseBrowser(Browser reader,Shell shell,Display display){
        boolean[] loaded={false},expired={false};
        ProgressListener listener=new ProgressAdapter(){
            @Override public void completed(ProgressEvent event){loaded[0]=true;}
        };
        Runnable timeout=()->expired[0]=true;
        reader.addProgressListener(listener);
        display.timerExec(30000,timeout);
        try{
            shell.open();
            if(!reader.setUrl("about:blank"))throw new IllegalStateException("Could not initialise the desktop browser.");
            while(!shell.isDisposed()&&!loaded[0]&&!expired[0])
                if(!display.readAndDispatch())display.sleep();
            if(shell.isDisposed())return false;
            if(!loaded[0])throw new IllegalStateException("Desktop browser initialisation timed out.");
            return true;
        }finally{
            display.timerExec(-1,timeout);
            if(!reader.isDisposed())reader.removeProgressListener(listener);
        }
    }
    // Exercise the actual system webview and the same offline worker used by Play.
    private static void verifyReader(Browser reader,Display display,boolean[] verified){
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
                            if(!window.crossOriginIsolated || typeof SharedArrayBuffer!=='function')
                              throw Error('Windows reader lacks isolation for threaded narration');
                            const sleep=ms=>new Promise(r=>setTimeout(r,ms));
                            for(let i=0;i<50 && document.getElementById('sr-account-google')?.disabled;i++)await sleep(100);
                            if(typeof window.srWindowsAuthOpen!=='function'||typeof window.srWindowsAuthCancel!=='function')
                              throw Error('Native authentication functions unavailable');
                            if(document.getElementById('sr-account-google')?.disabled!==false)throw Error('Sign-in button disabled');
                            if(window.srWindowsAuthOpen('https://example.invalid/')!==false)throw Error('Invalid URL accepted');
                            if(window.srWindowsAuthCancel()!==true)throw Error('Native cancellation failed');
                            const pdf=await buildStoryExport({title:'Security fixture',chapters:[{title:'Test',text:'Offline PDF verification.'}]},'pdf');
                            const imported=await importPdf(pdf.bytes);
                            if(!imported.chapters.some(c=>c.text.includes('Offline PDF verification.')))throw Error('PDF round trip failed under security policy');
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
                if("passed".equals(state)){verified[0]=true;System.out.println("Verified offline speech inside the desktop window.");reader.getShell().close();return;}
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
            shell.setText("Story Radio");shell.setLayout(new FillLayout());var workArea=display.getPrimaryMonitor().getClientArea();shell.setSize(Math.min(1280,workArea.width),Math.min(880,workArea.height));
            final Browser[] authReader={null};
            server=serve(callback->display.asyncExec(()->{
                Browser reader=authReader[0];
                if(reader==null||reader.isDisposed()||!reader.getUrl().startsWith(BASE))return;
                reader.execute("window.dispatchEvent(new CustomEvent('sr-google-return',{detail:"+JSONObject.quote(callback)+"}))");
                shell.forceActive();
            }));
            Menu bar=new Menu(shell,SWT.BAR);shell.setMenuBar(bar);
            MenuItem root=new MenuItem(bar,SWT.CASCADE);root.setText("Story Radio");
            Menu menu=new Menu(shell,SWT.DROP_DOWN);root.setMenu(menu);
            MenuItem check=new MenuItem(menu,SWT.PUSH);check.setText("Check for updates");
            item(menu,"Open previous browser bookshelf",()->external(shell,BASE));
            Browser reader=new Browser(shell,SWT.getPlatform().equals("win32")?SWT.EDGE:SWT.NONE);
            authReader[0]=reader;
            check.addListener(SWT.Selection,e->update(shell,display,check,reader));
            reader.addLocationListener(new LocationAdapter(){
                public void changing(LocationEvent e){
                    if(e.location.startsWith(BASE)||e.location.equals("about:blank"))return;
                    e.doit=false;
                    if(e.location.equals(ISSUES)||e.location.startsWith(ISSUES+"/")||java.util.Set.of("https://github.com/hexgrad/kokoro","https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX","https://www.npmjs.com/package/kokoro-js","https://github.com/huggingface/transformers.js","https://github.com/microsoft/onnxruntime","https://github.com/espeak-ng/espeak-ng","https://github.com/xenova/phonemizer.js","https://github.com/k2-fsa/sherpa-onnx","https://github.com/coqui-ai/TTS","https://github.com/idiap/coqui-ai-TTS","https://github.com/eclipse-platform/eclipse.platform.swt","https://github.com/stleary/JSON-java","https://adoptium.net/","https://developer.android.com/jetpack/androidx","https://github.com/electron/electron","https://www.chromium.org/","https://github.com/mozilla/pdf.js","https://github.com/Hopding/pdf-lib","https://github.com/supabase/supabase-js").contains(e.location))external(shell,e.location);
                }
            });
            if(!initialiseBrowser(reader,shell,display)){
                if(verify)throw new IllegalStateException("Desktop browser closed before verification.");
                return;
            }
            new BrowserFunction(reader,"srWindowsAuthOpen"){
                @Override public Object function(Object[] args){
                    if(!reader.getUrl().startsWith(BASE)||args.length!=1||!(args[0] instanceof String url)||!authorizationUrl(url))return false;
                    authDeadline.set(System.currentTimeMillis()+600000);
                    if(!org.eclipse.swt.program.Program.launch(url)){authDeadline.set(0);return false;}
                    return true;
                }
            };
            new BrowserFunction(reader,"srWindowsAuthCancel"){
                @Override public Object function(Object[] args){
                    if(!reader.getUrl().startsWith(BASE)||args.length!=0)return false;
                    authDeadline.set(0);return true;
                }
            };
            reader.addProgressListener(new ProgressAdapter(){
                @Override public void completed(ProgressEvent event){
                    if(reader.getUrl().startsWith(BASE))
                        reader.execute("window.dispatchEvent(new Event('sr-windows-bridge-ready'));");
                }
            });
            if(!reader.setUrl(BASE))throw new IllegalStateException("Could not open the local reader.");
            boolean[] verified={false};
            if(verify)verifyReader(reader,display,verified);
            while(!shell.isDisposed())if(!display.readAndDispatch())display.sleep();
            if(verify&&!verified[0])throw new IllegalStateException("Desktop verification did not finish.");
        }catch(java.net.BindException e){if(verify)throw new IllegalStateException(e);message(shell,"Close the other Story Radio window or launcher and open the app again.",SWT.OK);}
        catch(Exception | SWTError e){if(verify)throw new IllegalStateException(e);message(shell,"Story Radio could not open its reader. "+e.getMessage(),SWT.OK);}
        finally{if(server!=null)server.stop(0);display.dispose();}
    }
}
