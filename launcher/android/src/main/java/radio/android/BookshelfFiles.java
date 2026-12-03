package radio.android;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.webkit.JavaScriptReplyProxy;
import java.io.*;
import java.util.concurrent.ExecutorService;
import org.json.JSONObject;

/** Only the bundled main frame can request a user-selected document. */
final class BookshelfFiles {
    static final int CREATE=4120, OPEN=4121;
    private final Activity activity;
    private final ExecutorService io;
    private JavaScriptReplyProxy picker;
    private InputStream input;
    private OutputStream output;
    BookshelfFiles(Activity activity,ExecutorService io){this.activity=activity;this.io=io;}
    private void answer(JavaScriptReplyProxy reply,String key,String value){
        activity.runOnUiThread(()->{
            if(!activity.isDestroyed())try{reply.postMessage(new JSONObject().put(key,value).toString());}catch(Exception ignored){}
        });
    }
    void receive(String raw,JavaScriptReplyProxy reply){
        try{
            JSONObject request=new JSONObject(raw);
            String op=request.getString("op");
            if(op.equals("create")||op.equals("open")){
                if(picker!=null){answer(reply,"error","Finish the open file picker first.");return;}
                boolean create=op.equals("create");
                Intent intent=new Intent(create?Intent.ACTION_CREATE_DOCUMENT:Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE).setType(create?"application/json":"*/*");
                if(create)intent.putExtra(Intent.EXTRA_TITLE,"Story-Radio-bookshelf.json");
                picker=reply;activity.startActivityForResult(intent,create?CREATE:OPEN);return;
            }
            io.execute(()->{
                try{
                    if(op.equals("read") && input!=null){
                        byte[] buffer=new byte[49152];int n=input.read(buffer);
                        if(n<0){closeStreams();answer(reply,"done","");}
                        else answer(reply,"chunk",Base64.encodeToString(buffer,0,n,Base64.NO_WRAP));
                    }else if(op.equals("write") && output!=null){
                        String chunk=request.getString("chunk");if(chunk.length()>65536)throw new IOException();
                        output.write(Base64.decode(chunk,Base64.DEFAULT));answer(reply,"ok","");
                    }else if(op.equals("close")){closeStreams();answer(reply,"ok","");}
                    else throw new IOException();
                }catch(Exception e){cleanup();answer(reply,"error","File operation failed. Check free space and try again.");}
            });
        }catch(Exception e){picker=null;answer(reply,"error","Could not open the Android file picker.");}
    }
    void result(int code,Uri uri){
        JavaScriptReplyProxy reply=picker;picker=null;if(reply==null)return;
        if(uri==null){answer(reply,"cancel","");return;}
        io.execute(()->{
            try{
                closeStreams();
                if(code==CREATE){output=activity.getContentResolver().openOutputStream(uri,"wt");if(output==null)throw new IOException();}
                else{input=activity.getContentResolver().openInputStream(uri);if(input==null)throw new IOException();}
                answer(reply,"ok","");
            }catch(Exception e){cleanup();answer(reply,"error","Unable to access the selected file.");}
        });
    }
    private void closeStreams() throws IOException{
        try{if(output!=null)output.close();}finally{output=null;try{if(input!=null)input.close();}finally{input=null;}}
    }
    private void cleanup(){try{closeStreams();}catch(IOException ignored){}}
    void close(){io.execute(this::cleanup);}
}
