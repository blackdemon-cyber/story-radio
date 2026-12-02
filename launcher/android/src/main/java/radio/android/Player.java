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
            public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){WebResourceResponse response=loader.shouldInterceptRequest(r.getUrl()); String path=r.getUrl().getPath(); if(response!=null && path!=null){if(path.endsWith(".mjs")||path.endsWith(".js"))response.setMimeType("text/javascript"); if(path.endsWith(".wasm")) response.setMimeType("application/wasm");}return response;}
            public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                if(r.isForMainFrame() && r.hasGesture()){
                    Uri uri=r.getUrl();
                    String link=uri.toString();
                    if(link.equals("https://k2-fsa.github.io/sherpa/onnx/tts/all/Chinese-English/kokoro-multi-lang-v1_1.html") || link.equals("https://huggingface.co/csukuangfj2/sherpa-onnx-apk/resolve/main/tts-engine-new/2.0.3/sherpa-onnx-2.0.3-arm64-v8a-eng-tts-engine-kokoro-multi-lang-v1_1.apk") || link.equals("https://github.com/blackdemon-cyber/story-radio/issues") || link.equals("https://github.com/blackdemon-cyber/story-radio/issues/new?template=bug-report.yml")){
                        try{startActivity(new Intent(Intent.ACTION_VIEW,uri));}
                        catch(android.content.ActivityNotFoundException e){notice("Open https://github.com/blackdemon-cyber/story-radio/issues in a browser to report a problem.");}
                    }
                }
                return true;
            }
        });
        if(androidx.webkit.WebViewFeature.isFeatureSupported(androidx.webkit.WebViewFeature.WEB_MESSAGE_LISTENER)){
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
                JSONObject asset=Updates.check("Story-Radio-Android.apk");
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
                Uri uri=FileProvider.getUriForFile(this,getPackageName()+".updates",apk);
                runOnUiThread(()->{if(!isDestroyed())new AlertDialog.Builder(this).setMessage("Installer verified. Install the update?")
                    .setPositiveButton("Install",(d,w)->{
                        try{startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));}
                        catch(Exception e){notice(e.getMessage());}
                    }).setNegativeButton("Later",null).show();});
            }catch(Exception e){notice(e.getMessage());}finally{runOnUiThread(()->update.setEnabled(true));}
        });
    }
    @Override public void onResume(){super.onResume();if(web!=null)web.evaluateJavascript("window.dispatchEvent(new Event('storyradio-resume'))",null);}
    @Override public void onDestroy(){if(speech!=null)speech.close();web.destroy();io.shutdownNow();super.onDestroy();}
}
