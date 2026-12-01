package radio;
import java.awt.*;
import java.io.*;
import java.net.*;
import java.util.*;
import javax.swing.*;
import com.sun.net.httpserver.*;
import org.json.JSONObject;

public final class Launcher {
    private static final String BASE="http://127.0.0.1:37941/";
    private static String asset(){
        String os=System.getProperty("os.name").toLowerCase(Locale.ROOT);
        if(os.contains("win")) return "Story-Radio-Windows-x64.exe";
        if(os.contains("mac")) return "Story-Radio-macOS-"+(System.getProperty("os.arch").equals("aarch64")?"arm64":"x64")+".dmg";
        return "Story-Radio-Linux-x64.deb";
    }
    public static void main(String[] args) throws Exception {
        HttpServer server=HttpServer.create(new InetSocketAddress("127.0.0.1",37941),0);
        server.createContext("/",x->{
            String path=x.getRequestURI().getPath();
            if(path.equals("/")) path="/index.html";
            if(path.contains("..") || !x.getRequestMethod().equals("GET") || !path.matches("/[A-Za-z0-9_./-]+") || !("127.0.0.1:37941").equals(x.getRequestHeaders().getFirst("Host"))){
                x.sendResponseHeaders(404,-1);x.close();return;
            }
            try(InputStream in=Launcher.class.getResourceAsStream("/web"+path)){
                if(in==null){x.sendResponseHeaders(404,-1);return;}
                String type=path.endsWith(".html")?"text/html; charset=utf-8":(path.endsWith(".js")||path.endsWith(".mjs"))?"text/javascript":path.endsWith(".wasm")?"application/wasm":path.endsWith(".json")?"application/json":"application/octet-stream";
                x.getResponseHeaders().set("Content-Type",type);
                x.sendResponseHeaders(200,0);in.transferTo(x.getResponseBody());
            } finally {x.close();}
        });
        server.start();
        SwingUtilities.invokeLater(()->{
            JFrame frame=new JFrame("Story Radio "+Updates.VERSION);
            frame.setDefaultCloseOperation(JFrame.EXIT_ON_CLOSE);
            JPanel panel=new JPanel();panel.setBorder(BorderFactory.createEmptyBorder(18,18,18,18));
            JButton read=new JButton("Open reader"), update=new JButton("Check for updates");
            panel.add(read);panel.add(update);
            read.addActionListener(e->{try{Desktop.getDesktop().browse(URI.create(BASE));}catch(Exception err){JOptionPane.showMessageDialog(frame,"Open "+BASE+" in your browser.");}});
            update.addActionListener(e->{update.setEnabled(false);new Thread(()->{
                try {
                    JSONObject a=Updates.check(asset());
                    if(a==null){SwingUtilities.invokeLater(()->JOptionPane.showMessageDialog(frame,"You have the latest version."));return;}
                    int[] choice={1};
                    SwingUtilities.invokeAndWait(()->choice[0]=JOptionPane.showConfirmDialog(frame,"Download version "+a.optString("version")+"?","Story Radio update",JOptionPane.YES_NO_OPTION));
                    if(choice[0]!=0) return;
                    File file=Updates.download(a,new File(System.getProperty("user.home"),"Downloads/Story Radio"));
                    SwingUtilities.invokeAndWait(()->choice[0]=JOptionPane.showConfirmDialog(frame,"Installer verified. Open it now?","Story Radio update",JOptionPane.YES_NO_OPTION));
                    if(choice[0]==0){Desktop.getDesktop().open(file);System.exit(0);}
                } catch(Exception err){SwingUtilities.invokeLater(()->JOptionPane.showMessageDialog(frame,err.getMessage()));}
                finally {SwingUtilities.invokeLater(()->update.setEnabled(true));}
            },"release-check").start();});
            frame.setContentPane(panel);frame.pack();frame.setLocationRelativeTo(null);frame.setVisible(true);read.doClick();
        });
    }
}
