package radio;
import org.json.*;
import java.io.*;
import java.net.*;
import java.security.*;

public final class Updates {
    public static final String VERSION = Version.VALUE;
    private static final String REPO = "blackdemon-cyber/story-radio";
    private static final String MANIFEST = "story-radio-update-v1.txt", SIGNATURE = "story-radio-update-v1.sig";
    private static final long MAX_INSTALLER=2L*1024*1024*1024;
    private static boolean versionFormat(String v) { return v.matches("(0|[1-9][0-9]{0,5})\\.(0|[1-9][0-9]{0,5})\\.(0|[1-9][0-9]{0,5})"); }
    private static boolean allowedAsset(String name) {
        return name.matches("Story-Radio-(Windows-x64\\.exe|Linux-x64\\.deb|macOS-(arm64|x64)\\.(pkg|dmg)|Android(-preview)?\\.apk)");
    }
    private static boolean androidAsset(String name) { return name.equals("Story-Radio-Android.apk") || name.equals("Story-Radio-Android-preview.apk"); }
    private static String assetURL(String version,String name) throws IOException {
        if(!versionFormat(version)||!(allowedAsset(name)||name.equals(MANIFEST)||name.equals(SIGNATURE)))throw new IOException("Invalid release asset");
        return "https://github.com/"+REPO+"/releases/download/v"+version+"/"+name;
    }
    static byte[] bounded(InputStream in,int limit) throws IOException {
        ByteArrayOutputStream result=new ByteArrayOutputStream();
        byte[] buf=new byte[4096];
        for(int n;(n=in.read(buf))!=-1;){if(result.size()+n>limit)throw new IOException("Release metadata exceeds size limit");result.write(buf,0,n);}
        return result.toByteArray();
    }
    private static byte[] fetchSmall(String url,int limit) throws IOException {
        HttpURLConnection c=open(new URL(url));
        try(InputStream in=c.getInputStream()){return bounded(in,limit);}finally{c.disconnect();}
    }
    // Desktop Java 21 verifies Ed25519. Android retains its independent APK signer check.
    public static JSONObject verifyManifest(byte[] bytes,byte[] signature,byte[] pem,String version,String name) throws Exception {
        if(!versionFormat(version)||!allowedAsset(name)||bytes.length==0||bytes.length>16384||signature.length!=64)throw new IOException("Invalid signed update manifest");
        String keyText=new String(pem,java.nio.charset.StandardCharsets.US_ASCII).trim();
        if(!keyText.matches("-----BEGIN PUBLIC KEY-----\\s+[A-Za-z0-9+/=\\r\\n]+\\s*-----END PUBLIC KEY-----"))throw new IOException("Publisher update key not configured");
        byte[] der=java.util.Base64.getDecoder().decode(keyText.replace("-----BEGIN PUBLIC KEY-----","").replace("-----END PUBLIC KEY-----","").replaceAll("\\s",""));
        PublicKey key=KeyFactory.getInstance("Ed25519").generatePublic(new java.security.spec.X509EncodedKeySpec(der));
        Signature verifier=Signature.getInstance("Ed25519");verifier.initVerify(key);verifier.update(bytes);
        if(!verifier.verify(signature))throw new IOException("Publisher signature verification failed");
        for(byte b:bytes)if(b!=9&&b!=10&&(b<32||b>126))throw new IOException("Invalid manifest encoding");
        String[] lines=new String(bytes,java.nio.charset.StandardCharsets.US_ASCII).split("\n",-1);
        if(lines.length<3||lines.length>10||!lines[0].equals("story-radio-update-v1\t"+REPO+"\t"+version)||!lines[lines.length-1].isEmpty())throw new IOException("Invalid manifest version or repository");
        java.util.Set<String> seen=new java.util.HashSet<>();
        JSONObject selected=null;
        for(int i=1;i<lines.length-1;i++){
            String[] p=lines[i].split("\t",-1);
            if(p.length!=3||!allowedAsset(p[0])||!seen.add(p[0])||!p[1].matches("[1-9][0-9]{0,9}")||!p[2].matches("[a-f0-9]{64}"))throw new IOException("Invalid signed installer entry");
            long size=Long.parseLong(p[1]);if(size>MAX_INSTALLER)throw new IOException("Invalid signed installer size");
            if(name.equals(p[0]))selected=new JSONObject().put("name",name).put("size",size).put("digest","sha256:"+p[2]).put("version",version).put("browser_download_url",assetURL(version,name));
        }
        if(selected==null)throw new IOException("No publisher-signed installer for this platform");
        return selected;
    }
    private static JSONObject signedDesktopAsset(String version,String name) throws Exception {
        byte[] key;
        try(InputStream in=Updates.class.getResourceAsStream("/web/update-public-key.pem")){
            if(in==null)throw new IOException("Publisher update key not configured. Automatic desktop updates are disabled.");
            key=bounded(in,4096);
        }
        return verifyManifest(fetchSmall(assetURL(version,MANIFEST),16384),fetchSmall(assetURL(version,SIGNATURE),64),key,version,name);
    }
    private static HttpURLConnection open(URL url) throws IOException {
        for (int i=0; i<6; i++) {
            String h=url.getHost();
            if (!url.getProtocol().equals("https") || url.getUserInfo()!=null || (url.getPort()!=-1 && url.getPort()!=443) || !(h.equals("api.github.com") || h.equals("github.com") || h.equals("release-assets.githubusercontent.com") || h.equals("objects.githubusercontent.com")))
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
        if(!versionFormat(version)) return false;
        String[] a=version.split("\\."), b=VERSION.split("\\.");
        for(int i=0;i<3;i++){
            int compare=new java.math.BigInteger(a[i]).compareTo(new java.math.BigInteger(b[i]));
            if(compare!=0) return compare>0;
        }
        return false;
    }
    public static JSONObject check(String assetName) throws Exception {
        if(!allowedAsset(assetName))throw new IOException("Unknown installer platform");
        JSONObject release=new JSONObject(new String(fetchSmall("https://api.github.com/repos/"+REPO+"/releases/latest",1024*1024),java.nio.charset.StandardCharsets.UTF_8));
        String tag=release.getString("tag_name"), version=tag.replaceFirst("^v","");
        if(!versionFormat(version)||!tag.equals("v"+version))throw new IOException("Invalid release version");
        if(!newer(version)) return null;
        if(!androidAsset(assetName))return signedDesktopAsset(version,assetName);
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
    public static void verifyFile(File file,JSONObject asset) throws Exception {
        long expected=asset.getLong("size"),total=0;MessageDigest digest=MessageDigest.getInstance("SHA-256");
        try(InputStream in=new FileInputStream(file)){byte[] buf=new byte[65536];for(int n;(n=in.read(buf))!=-1;){total+=n;if(total>expected)throw new IOException("Installer exceeds expected size");digest.update(buf,0,n);}}
        StringBuilder hex=new StringBuilder("sha256:");for(byte b:digest.digest())hex.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
        if(total!=expected||!hex.toString().equalsIgnoreCase(asset.getString("digest")))throw new IOException("Installer checksum mismatch");
    }
    public static File download(JSONObject asset,File directory) throws Exception {
        if(!directory.isDirectory() && !directory.mkdirs()) throw new IOException("Cannot create download directory");
        String name=asset.getString("name"),version=asset.getString("version");
        long expected=asset.getLong("size");
        if(!allowedAsset(name)||!newer(version)||expected<=0||expected>MAX_INSTALLER||!assetURL(version,name).equals(asset.getString("browser_download_url"))||!asset.getString("digest").matches("sha256:[0-9a-fA-F]{64}"))throw new IOException("Invalid installer metadata");
        if(!androidAsset(name)){
            JSONObject signed=signedDesktopAsset(version,name);
            if(expected!=signed.getLong("size")||!asset.getString("digest").equals(signed.getString("digest")))throw new IOException("Installer metadata differs from publisher signature");
        }
        File temp=File.createTempFile("radio-update-",".part",directory);
        HttpURLConnection c=null;
        try {
            c=open(new URL(asset.getString("browser_download_url")));
            MessageDigest digest=MessageDigest.getInstance("SHA-256");
            try(InputStream in=c.getInputStream();OutputStream out=new FileOutputStream(temp)){
                byte[] buffer=new byte[65536];
                long total=0;for(int n;(n=in.read(buffer))!=-1;){total+=n;if(total>expected)throw new IOException("Installer exceeds expected size");digest.update(buffer,0,n);out.write(buffer,0,n);}
            }
            StringBuilder hex=new StringBuilder("sha256:");
            for(byte b:digest.digest()) hex.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
            if(temp.length()!=asset.getLong("size") || !hex.toString().equalsIgnoreCase(asset.getString("digest"))) throw new IOException("Installer checksum mismatch");
            File targetDir=androidAsset(name)?directory:java.nio.file.Files.createTempDirectory(directory.toPath(),"verified-").toFile();
            File result=new File(targetDir,name);
            if(result.exists() && !result.delete()) throw new IOException("Cannot replace previous download");
            if(!temp.renameTo(result)) throw new IOException("Cannot save installer");
            return result;
        } finally { if(c!=null)c.disconnect(); temp.delete(); }
    }
}
