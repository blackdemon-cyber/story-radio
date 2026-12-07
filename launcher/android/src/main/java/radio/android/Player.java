package radio.android;
import android.app.*;
import android.os.Bundle;
import android.content.Intent;
import android.net.Uri;
import android.webkit.*;
import android.widget.*;
import android.view.*;
import androidx.webkit.WebViewAssetLoader;
import androidx.core.content.FileProvider;
import org.json.JSONObject;
import radio.Updates;
import java.io.File;

public final class Player extends Activity {
    private Button update;
    private WebView web;
    private DeviceSpeech speech;
    private BookshelfFiles files;
    private final java.util.concurrent.ExecutorService io=java.util.concurrent.Executors.newSingleThreadExecutor();
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        LinearLayout layout=new LinearLayout(this); layout.setOrientation(LinearLayout.VERTICAL);
        layout.setOnApplyWindowInsetsListener((v,i)->{v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i;});
        update=new Button(this);update.setText("Check for updates");layout.addView(update);
        web=new WebView(this);layout.addView(web,new LinearLayout.LayoutParams(-1,0,1));setContentView(layout);
        WebViewAssetLoader loader=new WebViewAssetLoader.Builder().addPathHandler("/assets/",new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.getSettings().setJavaScriptEnabled(true);web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);web.getSettings().setAllowContentAccess(false);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient(){
            public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){WebResourceResponse response=loader.shouldInterceptRequest(r.getUrl()); String path=r.getUrl().getPath(); if(response!=null && path!=null){
                    java.util.Map<String,String> headers=new java.util.HashMap<>();
                    if(response.getResponseHeaders()!=null)headers.putAll(response.getResponseHeaders());
                    headers.put("Cross-Origin-Opener-Policy","same-origin");headers.put("Cross-Origin-Embedder-Policy","require-corp");
                    response.setResponseHeaders(headers);if(path.endsWith(".css"))response.setMimeType("text/css");
                    if(path.endsWith(".mjs")||path.endsWith(".js"))response.setMimeType("text/javascript"); if(path.endsWith(".wasm")) response.setMimeType("application/wasm");}return response;}
            public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                if(r.isForMainFrame() && r.hasGesture()){
                    Uri uri=r.getUrl();
                    String link=uri.toString();
                    if(java.util.Arrays.asList("https://github.com/hexgrad/kokoro","https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX","https://www.npmjs.com/package/kokoro-js","https://github.com/huggingface/transformers.js","https://github.com/microsoft/onnxruntime","https://github.com/espeak-ng/espeak-ng","https://github.com/xenova/phonemizer.js","https://github.com/k2-fsa/sherpa-onnx","https://github.com/coqui-ai/TTS","https://github.com/idiap/coqui-ai-TTS","https://github.com/eclipse-platform/eclipse.platform.swt","https://github.com/stleary/JSON-java","https://adoptium.net/","https://developer.android.com/jetpack/androidx","https://github.com/electron/electron","https://www.chromium.org/","https://github.com/mozilla/pdf.js","https://github.com/Hopding/pdf-lib","https://github.com/supabase/supabase-js").contains(link) || link.equals("https://k2-fsa.github.io/sherpa/onnx/tts/all/Chinese-English/kokoro-multi-lang-v1_1.html") || link.equals("https://huggingface.co/csukuangfj2/sherpa-onnx-apk/resolve/main/tts-engine-new/2.0.3/sherpa-onnx-2.0.3-arm64-v8a-eng-tts-engine-kokoro-multi-lang-v1_1.apk") || link.equals("https://github.com/blackdemon-cyber/story-radio/issues") || link.equals("https://github.com/blackdemon-cyber/story-radio/issues/new?template=bug-report.yml")){
                        try{startActivity(new Intent(Intent.ACTION_VIEW,uri));}
                        catch(android.content.ActivityNotFoundException e){notice("Open https://github.com/blackdemon-cyber/story-radio/issues in a browser to report a problem.");}
                    }
                }
                return true;
            }
        });
        if(androidx.webkit.WebViewFeature.isFeatureSupported(androidx.webkit.WebViewFeature.WEB_MESSAGE_LISTENER)){
            androidx.webkit.WebViewCompat.addWebMessageListener(web,"StoryPreparation",java.util.Collections.singleton("https://appassets.androidplatform.net"),
                (view,message,origin,mainFrame,reply)->{
                    if(!mainFrame)return;
                    Intent job=new Intent(this,PreparationService.class);
                    if("start".equals(message.getData())){
                        try{startForegroundService(job);}
                        catch(IllegalStateException e){reply.postMessage("Keep Story Radio open to finish preparing this chapter.");}
                    }else if("stop".equals(message.getData()))stopService(job);
                });
            files=new BookshelfFiles(this,io);
            androidx.webkit.WebViewCompat.addWebMessageListener(web,"ShelfFiles",java.util.Collections.singleton("https://appassets.androidplatform.net"),
                (view,message,origin,mainFrame,reply)->{if(mainFrame)files.receive(message.getData(),reply);});
            speech=new DeviceSpeech(this);
            androidx.webkit.WebViewCompat.addWebMessageListener(web,"StorySpeech",java.util.Collections.singleton("https://appassets.androidplatform.net"),
                (view,message,origin,mainFrame,reply)->{if(mainFrame)speech.receive(message.getData(),reply);});
        }
        web.loadUrl("https://appassets.androidplatform.net/assets/index.html");
        update.setOnClickListener(v->check());
    }
    private void notice(String message){runOnUiThread(()->{if(!isDestroyed()) new AlertDialog.Builder(this).setMessage(message).setPositiveButton("OK",null).show();});}
    private void check(){
        update.setEnabled(false);
        io.execute(()->{
            try{
                JSONObject asset=Updates.check(getPackageName().endsWith(".preview")?"Story-Radio-Android-preview.apk":"Story-Radio-Android.apk");
                if(asset==null){notice("You have the latest version.");return;}
                runOnUiThread(()->{if(!isDestroyed())new AlertDialog.Builder(this).setMessage("Download version "+asset.optString("version")+"?")
                    .setPositiveButton("Download",(d,w)->download(asset)).setNegativeButton("Cancel",null).show();});
            }catch(Exception e){notice(e.getMessage());}finally{runOnUiThread(()->update.setEnabled(true));}
        });
    }
    private void download(JSONObject asset){
        update.setEnabled(false);
        io.execute(()->{
            try{
                File apk=Updates.download(asset,new File(getCacheDir(),"updates"));
                if(!compatible(apk)){
                    runOnUiThread(()->{if(!isDestroyed())new AlertDialog.Builder(this).setTitle("Back up before changing installations")
                        .setMessage("This installer cannot update your current copy in place. Your books are still here. Keep your current app installed while you make a bookshelf backup.")
                        .setPositiveButton("Back up my books",(d,w)->web.evaluateJavascript("document.getElementById('transfer').open=true;document.getElementById('exportShelf').click()",null))
                        .setNegativeButton("Keep current app",null).show();});
                    return;
                }
                Uri uri=FileProvider.getUriForFile(this,getPackageName()+".updates",apk);
                runOnUiThread(()->{if(!isDestroyed())new AlertDialog.Builder(this).setMessage("Update Story Radio in place? Android will close the old version when you approve the update. Your bookshelf stays on this device.")
                    .setPositiveButton("Install",(d,w)->{
                        web.evaluateJavascript("typeof readyForUpdate === 'function' && readyForUpdate()",ready->{
                        if(!"true".equals(ready)){notice("Finish saving your bookshelf, then try again.");return;}
                        try{startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));}
                        catch(Exception e){notice(e.getMessage());}
                        });
                    }).setNegativeButton("Later",null).show();});
            }catch(Exception e){notice(e.getMessage());}finally{runOnUiThread(()->update.setEnabled(true));}
        });
    }
    @SuppressWarnings("deprecation")
    private boolean compatible(File apk) throws Exception {
        android.content.pm.PackageManager pm=getPackageManager();
        boolean modern=android.os.Build.VERSION.SDK_INT>=28;
        int flags=modern?android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES:android.content.pm.PackageManager.GET_SIGNATURES;
        android.content.pm.PackageInfo next=pm.getPackageArchiveInfo(apk.getPath(),flags), current=pm.getPackageInfo(getPackageName(),flags);
        if(next==null||!getPackageName().equals(next.packageName))return false;
        if(modern){
            if(next.getLongVersionCode()<=current.getLongVersionCode()||current.signingInfo==null||next.signingInfo==null)return false;
            android.content.pm.Signature[] old=current.signingInfo.getApkContentsSigners(), fresh=next.signingInfo.getApkContentsSigners();
            if(sameSigners(old,fresh))return true;
            android.content.pm.Signature[] history=next.signingInfo.getSigningCertificateHistory();
            return old.length==1&&fresh.length==1&&history!=null&&java.util.Arrays.asList(history).contains(old[0]);
        }
        return next.versionCode>current.versionCode&&sameSigners(current.signatures,next.signatures);
    }
    private static boolean sameSigners(android.content.pm.Signature[] a,android.content.pm.Signature[] b){
        return a!=null&&b!=null&&a.length>0&&a.length==b.length&&new java.util.HashSet<>(java.util.Arrays.asList(a)).equals(new java.util.HashSet<>(java.util.Arrays.asList(b)));
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(files!=null&&(request==BookshelfFiles.CREATE||request==BookshelfFiles.OPEN))
            files.result(request,result==RESULT_OK&&data!=null?data.getData():null);
    }
    @Override public void onResume(){super.onResume();if(web!=null)web.evaluateJavascript("window.dispatchEvent(new Event('storyradio-resume'))",null);}
    @Override public void onDestroy(){stopService(new Intent(this,PreparationService.class));if(speech!=null)speech.close();if(files!=null)files.close();web.destroy();io.shutdown();super.onDestroy();}
}
