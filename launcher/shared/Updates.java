package radio;
import org.json.*;
import java.io.*;
import java.net.*;
import java.security.*;

public final class Updates {
    public static final String VERSION = Version.VALUE;
    private static final String REPO = "blackdemon-cyber/story-radio";
    private static HttpURLConnection open(URL url) throws IOException {
        for (int i=0; i<6; i++) {
            String h=url.getHost();
            if (!url.getProtocol().equals("https") || !(h.equals("api.github.com") || h.equals("github.com") || h.endsWith(".githubusercontent.com")))
                throw new IOException("Untrusted release host");
            HttpURLConnection c=(HttpURLConnection)url.openConnection();
            c.setInstanceFollowRedirects(false); c.setConnectTimeout(15000); c.setReadTimeout(60000);
            c.setRequestProperty("User-Agent","Story-Radio/"+VERSION);
            int code=c.getResponseCode();
            if(code==200) return c;
            String location=c.getHeaderField("Location"); c.disconnect();
            if(code==404) throw new FileNotFoundException("No published release yet");
            if(code<300 || code>=400 || location==null) throw new IOException("GitHub returned HTTP "+code);
            url=new URL(url,location);
        }
        throw new IOException("Too many redirects");
    }
    private static boolean newer(String version) {
        if(!version.matches("[0-9]+\\.[0-9]+\\.[0-9]+")) return false;
        String[] a=version.split("\\."), b=VERSION.split("\\.");
        for(int i=0;i<3;i++){
            int compare=new java.math.BigInteger(a[i]).compareTo(new java.math.BigInteger(b[i]));
            if(compare!=0) return compare>0;
        }
        return false;
    }
    public static JSONObject check(String assetName) throws Exception {
        HttpURLConnection c=open(new URL("https://api.github.com/repos/"+REPO+"/releases/latest"));
        StringBuilder json=new StringBuilder();
        try(BufferedReader reader=new BufferedReader(new InputStreamReader(c.getInputStream(),"UTF-8"))){
            for(String line;(line=reader.readLine())!=null;) json.append(line);
        } finally { c.disconnect(); }
        JSONObject release=new JSONObject(json.toString());
        String tag=release.getString("tag_name"), version=tag.replaceFirst("^v","");
        if(!newer(version)) return null;
        JSONArray assets=release.getJSONArray("assets");
        for(int i=0;i<assets.length();i++){
            JSONObject a=assets.getJSONObject(i);
            if(!assetName.equals(a.getString("name"))) continue;
            String expected="https://github.com/"+REPO+"/releases/download/"+tag+"/"+assetName;
            if(!expected.equals(a.getString("browser_download_url")) || !a.optString("digest").matches("sha256:[0-9a-fA-F]{64}"))
                throw new IOException("Could not verify release metadata");
            a.put("version",version); return a;
        }
        throw new IOException("This release has no installer for your platform yet");
    }
    public static File download(JSONObject asset,File directory) throws Exception {
        if(!directory.isDirectory() && !directory.mkdirs()) throw new IOException("Cannot create download directory");
        File temp=File.createTempFile("radio-update-",".part",directory);
        HttpURLConnection c=open(new URL(asset.getString("browser_download_url")));
        try {
            MessageDigest digest=MessageDigest.getInstance("SHA-256");
            try(InputStream in=c.getInputStream();OutputStream out=new FileOutputStream(temp)){
                byte[] buffer=new byte[65536];
                for(int n;(n=in.read(buffer))!=-1;){digest.update(buffer,0,n);out.write(buffer,0,n);}
            }
            StringBuilder hex=new StringBuilder("sha256:");
            for(byte b:digest.digest()) hex.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
            if(temp.length()!=asset.getLong("size") || !hex.toString().equalsIgnoreCase(asset.getString("digest"))) throw new IOException("Installer checksum mismatch");
            File result=new File(directory,asset.getString("name"));
            if(result.exists() && !result.delete()) throw new IOException("Cannot replace previous download");
            if(!temp.renameTo(result)) throw new IOException("Cannot save installer");
            return result;
        } finally { c.disconnect(); temp.delete(); }
    }
}
