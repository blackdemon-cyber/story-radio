package radio;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import org.json.JSONObject;

public final class UpdateManifestCheck {
    static void reject(String name,Checked fn)throws Exception{
        try{fn.run();}catch(Exception expected){return;}
        throw new AssertionError("Accepted "+name);
    }
    interface Checked {void run()throws Exception;}
    static byte[] sign(PrivateKey key,byte[] data)throws Exception{
        Signature s=Signature.getInstance("Ed25519");s.initSign(key);s.update(data);return s.sign();
    }
    public static void main(String[] args)throws Exception{
        Path folder=Path.of(args[0]);
        byte[] manifest=Files.readAllBytes(folder.resolve("story-radio-update-v1.txt"));
        byte[] signature=Files.readAllBytes(folder.resolve("story-radio-update-v1.sig"));
        byte[] publicKey=Files.readAllBytes(Path.of(args[1]));
        String name="Story-Radio-Windows-x64.exe",v="1.12.0";
        JSONObject asset=Updates.verifyManifest(manifest,signature,publicKey,v,name);
        Updates.verifyFile(folder.resolve(name).toFile(),asset);
        reject("wrong version",()->Updates.verifyManifest(manifest,signature,publicKey,"1.12.1",name));
        reject("unsigned",()->Updates.verifyManifest(manifest,new byte[0],publicKey,v,name));
        reject("missing asset",()->Updates.verifyManifest(manifest,signature,publicKey,v,"Story-Radio-Android.apk"));
        byte[] tampered=manifest.clone();tampered[0]^=1;
        reject("tampered manifest",()->Updates.verifyManifest(tampered,signature,publicKey,v,name));
        KeyPair wrong=KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
        byte[] wrongPem=("-----BEGIN PUBLIC KEY-----\n"+Base64.getEncoder().encodeToString(wrong.getPublic().getEncoded())+"\n-----END PUBLIC KEY-----\n").getBytes(StandardCharsets.US_ASCII);
        reject("wrong key",()->Updates.verifyManifest(manifest,signature,wrongPem,v,name));
        String text=new String(manifest,StandardCharsets.US_ASCII);
        String[] lines=text.split("\n");
        for(String invalid:List.of(text+lines[1]+"\n",text.replace("blackdemon-cyber","other"),text.replace(name,"../evil.exe"),text.replace("\n","\r\n"),text.stripTrailing())){
            byte[] data=invalid.getBytes(StandardCharsets.US_ASCII);
            reject("signed malformed manifest",()->Updates.verifyManifest(data,sign(wrong.getPrivate(),data),wrongPem,v,name));
        }
        Path bad=Files.createTempFile("sr-invalid-installer-",".exe");
        try{Files.writeString(bad,"tampered");reject("altered installer",()->Updates.verifyFile(bad.toFile(),asset));}finally{Files.deleteIfExists(bad);}
        System.out.println("Java accepted the offline signer fixture and rejected invalid signatures, metadata and installer bytes.");
    }
}
