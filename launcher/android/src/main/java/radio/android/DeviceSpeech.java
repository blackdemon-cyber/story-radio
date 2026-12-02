package radio.android;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import androidx.webkit.JavaScriptReplyProxy;
import org.json.*;
import java.io.*;
import java.util.LinkedHashMap;
import java.util.Map;

/** Accessed only by the bundled reader's main frame, on the UI thread. */
final class DeviceSpeech {
    private final Context context;
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final Map<String,String> engines=new LinkedHashMap<>();
    private TextToSpeech engine;
    private String activeEngine="", pending="";
    private File output;
    private JavaScriptReplyProxy response;
    private boolean ready;

    DeviceSpeech(Context context){this.context=context;}
    private void scan(){
        engines.clear();
        Intent query=new Intent(TextToSpeech.Engine.INTENT_ACTION_TTS_SERVICE);
        for(ResolveInfo info:context.getPackageManager().queryIntentServices(query,0)){
            if(info.serviceInfo==null||!info.serviceInfo.exported)continue;
            engines.put(info.serviceInfo.packageName,info.loadLabel(context.getPackageManager()).toString());
        }
    }
    void receive(String raw,JavaScriptReplyProxy reply){
        try{
            JSONObject request=new JSONObject(raw);
            String id=request.getString("id"),op=request.getString("op");
            if(!id.matches("[a-zA-Z0-9-]{1,80}"))return;
            if(op.equals("list")){
                scan();reply.postMessage(new JSONObject().put("id",id).put("engines",new JSONObject(engines)).toString());return;
            }
            if(op.equals("cancel")){if(id.equals(pending))close();return;}
            if(!op.equals("render"))return;
            String name=request.getString("engine"),text=request.getString("text");
            if(!engines.containsKey(name)||text.isEmpty()||text.length()>TextToSpeech.getMaxSpeechInputLength()){
                reply.postMessage(new JSONObject().put("id",id).put("error","Voice unavailable. Choose an installed engine or a bundled voice.").toString());return;
            }
            if(!pending.isEmpty()){finish(pending,"Previous request interrupted.");}
            pending=id;response=reply;
            if(ready&&name.equals(activeEngine)){render(id,text);return;}
            releaseEngine();activeEngine=name;
            engine=new TextToSpeech(context,status->ui.post(()->{
                if(!id.equals(pending))return;
                if(status!=TextToSpeech.SUCCESS){finish(id,"Could not open this TTS engine.");return;}
                ready=true;
                engine.setOnUtteranceProgressListener(new UtteranceProgressListener(){
                    public void onStart(String key){}
                    public void onDone(String key){ui.post(()->finish(key,null));}
                    public void onError(String key){ui.post(()->finish(key,"The engine could not read this text."));}
                });
                render(id,text);
            }),name);
        }catch(Exception e){if(!pending.isEmpty())finish(pending,"Device speech request failed.");}
    }
    private void render(String id,String text){
        try{
            output=File.createTempFile("device-voice-",".wav",context.getCacheDir());
            if(engine.synthesizeToFile(text,new Bundle(),output,id)!=TextToSpeech.SUCCESS)finish(id,"The engine declined this passage.");
        }catch(IOException e){finish(id,"Could not prepare temporary audio.");}
    }
    private void finish(String id,String error){
        if(!id.equals(pending))return;
        try{
            JSONObject msg=new JSONObject().put("id",id);
            if(error==null){
                if(output==null||output.length()<=44||output.length()>8*1024*1024)error="Engine returned unusable audio.";
                else try(DataInputStream input=new DataInputStream(new FileInputStream(output))){
                    byte[] data=new byte[(int)output.length()];input.readFully(data);
                    msg.put("wav",Base64.encodeToString(data,Base64.NO_WRAP));
                }catch(IOException e){error="Could not read generated audio.";}
            }
            if(error!=null)msg.put("error",error);
            response.postMessage(msg.toString());
        }catch(Exception ignored){}finally{clear();}
    }
    private void clear(){pending="";response=null;if(output!=null){output.delete();output=null;}}
    private void releaseEngine(){ready=false;if(engine!=null){engine.stop();engine.shutdown();engine=null;}}
    void close(){clear();releaseEngine();}
}
