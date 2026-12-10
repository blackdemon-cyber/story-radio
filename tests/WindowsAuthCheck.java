package radio;

import com.sun.net.httpserver.HttpServer;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;

public final class WindowsAuthCheck {
    static void check(boolean value,String message){if(!value)throw new AssertionError(message);}
    static HttpResponse<String> request(HttpClient http,String path)throws Exception{
        return http.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:37941"+path)).timeout(Duration.ofSeconds(5)).GET().build(),HttpResponse.BodyHandlers.ofString());
    }
    public static void main(String[] args)throws Exception{
        var authorize=Launcher.class.getDeclaredMethod("authorizationUrl",String.class);authorize.setAccessible(true);
        String url="https://uguxkbjscjnsfuyzlbwh.supabase.co/auth/v1/authorize?provider=google&redirect_to="+URLEncoder.encode("http://127.0.0.1:37941/auth-return",StandardCharsets.UTF_8)+"&code_challenge_method=s256&code_challenge="+"A".repeat(43);
        check(Boolean.TRUE.equals(authorize.invoke(null,url)),"valid PKCE URL rejected");
        for(String bad:new String[]{url.replace("https:","http:"),url.replace("supabase.co","supabase.co.evil.example"),url.replace("provider=google","provider=github"),url.replace("s256","plain"),url+"&provider=google",url+"#fragment",url.replace("auth-return","other")}){
            check(Boolean.FALSE.equals(authorize.invoke(null,bad)),"invalid authorization URL accepted");
        }
        var field=Launcher.class.getDeclaredField("authDeadline");field.setAccessible(true);
        AtomicLong deadline=(AtomicLong)field.get(null);
        var serve=Launcher.class.getDeclaredMethod("serve",Consumer.class);serve.setAccessible(true);
        AtomicReference<String> returned=new AtomicReference<>();
        HttpServer server=(HttpServer)serve.invoke(null,(Consumer<String>)returned::set);
        try{
            var http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
            check(request(http,"/auth-return?code=fixture").statusCode()==400,"unsolicited callback accepted");
            deadline.set(System.currentTimeMillis()+60000);
            check(request(http,"/auth-return?code=a&code=b").statusCode()==400,"duplicate code accepted");
            check(request(http,"/auth-return?code=a&access_token=bad").statusCode()==400,"token in URL accepted");
            var subresource=HttpRequest.newBuilder(URI.create("http://127.0.0.1:37941/auth-return?code=fixture")).header("Sec-Fetch-Dest","image").GET().build();
            check(http.send(subresource,HttpResponse.BodyHandlers.ofString()).statusCode()==400,"subresource callback accepted");
            var post=HttpRequest.newBuilder(URI.create("http://127.0.0.1:37941/auth-return?code=fixture")).POST(HttpRequest.BodyPublishers.noBody()).build();
            check(http.send(post,HttpResponse.BodyHandlers.ofString()).statusCode()==400,"POST callback accepted");
            check(deadline.get()>System.currentTimeMillis(),"invalid callback consumed active attempt");
            check(returned.get()==null,"invalid callback delivered");
            var response=request(http,"/auth-return?code=fixture");
            check(response.statusCode()==200,"valid callback rejected");
            check(response.headers().firstValue("Cache-Control").orElse("").equals("no-store"),"callback cache protection missing");
            check(response.headers().firstValue("Referrer-Policy").orElse("").equals("no-referrer"),"callback referrer protection missing");
            check(!response.body().contains("fixture"),"callback code echoed in response");
            check("http://127.0.0.1:37941/auth-return?code=fixture".equals(returned.get()),"callback not delivered");
            check(request(http,"/auth-return?code=fixture").statusCode()==400,"replayed callback accepted");
            deadline.set(System.currentTimeMillis()-1);
            check(request(http,"/auth-return?code=expired").statusCode()==400,"expired callback accepted");
            System.out.println("Windows authorization destination and loopback callback checks passed.");
        }finally{server.stop(0);((ExecutorService)server.getExecutor()).shutdownNow();}
    }
}
