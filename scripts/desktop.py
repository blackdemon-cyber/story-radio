import os, pathlib, platform, shutil, subprocess, urllib.request, zipfile
root=pathlib.Path(__file__).resolve().parents[1]
work=root/'build'; classes=work/'classes'; packages=work/'packages'; lib=work/'lib'; out=root/'out'
for p in (classes,packages,lib,out):p.mkdir(parents=True,exist_ok=True)
version=(root/'VERSION').read_text().strip()
import re
assert re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+',version)
if platform.system()!='Windows':
    from chromium_desktop import build
    build(root,version,os.environ.get('RADIO_VERIFY')=='1')
    raise SystemExit(0)
version_java=work/'Version.java'
version_java.write_text('package radio; public final class Version { public static final String VALUE = "'+version+'"; }')
dep=lib/'json.jar'
urllib.request.urlretrieve('https://repo.maven.apache.org/maven2/org/json/json/20240303/json-20240303.jar',dep)
osname=platform.system()
arch='aarch64' if platform.machine().lower() in ('arm64','aarch64') else 'x86_64'
target={'Windows':'win32.win32','Linux':'gtk.linux','Darwin':'cocoa.macosx'}[osname]
artifact=f'org.eclipse.swt.{target}.{arch}'
swt_version='3.130.0'
swt=lib/'swt.jar'
swt_base=f'https://repo.maven.apache.org/maven2/org/eclipse/platform/{artifact}/{swt_version}/{artifact}-{swt_version}'
urllib.request.urlretrieve(swt_base+'.jar',swt)
# Preserve upstream licence and notice files inside the original dependency jars.
urllib.request.urlretrieve(swt_base+'-sources.jar',lib/'swt-sources.jar')
subprocess.run(['javac','--release','21','-cp',os.pathsep.join(map(str,[dep,swt])),'-d',str(classes),str(root/'launcher/desktop/Launcher.java'),str(root/'launcher/shared/Updates.java'),str(version_java)],check=True)
shutil.copytree(root/'reader',classes/'web',dirs_exist_ok=True)
manifest=work/'MANIFEST.MF'
manifest.write_text('Class-Path: json.jar swt.jar\n')
subprocess.run(['jar','--create','--file',str(lib/'radio.jar'),'--manifest',str(manifest),'-C',str(classes),'.'],check=True)
osname=platform.system()
kind={'Windows':'exe','Linux':'deb','Darwin':'dmg'}[osname]
options={'Windows':['--win-menu','--win-shortcut','--win-upgrade-uuid','a6fdaea1-2ec3-43b0-9622-a16de07c43b5'],'Linux':['--linux-shortcut','--linux-package-name','story-radio','--linux-package-deps','libgtk-3-0, libwebkit2gtk-4.1-0 | libwebkit2gtk-4.0-37'],'Darwin':['--java-options','-XstartOnFirstThread','--mac-package-identifier','io.github.blackdemoncyber.storyradio']}[osname]
# Account holders can sign on a release machine backed by their certificate store.
if osname=='Darwin' and os.environ.get('RADIO_MAC_SIGNER'):
    options+=['--mac-sign','--mac-signing-key-user-name',os.environ['RADIO_MAC_SIGNER']]
subprocess.run(['jpackage','--type',kind,'--name','Story Radio','--app-version',(root/'VERSION').read_text().strip(),'--vendor','Story Radio','--input',str(lib),'--main-jar','radio.jar','--main-class','radio.Launcher','--add-modules','java.desktop,jdk.httpserver,java.net.http,jdk.crypto.ec,jdk.unsupported,java.logging,java.xml','--dest',str(packages),*options],check=True)
suffix={'Windows':'Windows-x64','Linux':'Linux-x64','Darwin':'macOS-'+('arm64' if platform.machine()=='arm64' else 'x64')}[osname]
installer=out/('Story-Radio-'+suffix+'.'+kind)
shutil.copy2(next(packages.glob('*.'+kind)),installer)
if osname=='Windows' and os.environ.get('RADIO_WINDOWS_CERT_SHA1'):
    signtool=os.environ.get('RADIO_SIGNTOOL','signtool')
    subprocess.run([signtool,'sign','/sha1',os.environ['RADIO_WINDOWS_CERT_SHA1'],'/fd','SHA256','/tr','http://timestamp.digicert.com','/td','SHA256',str(installer)],check=True)
    subprocess.run([signtool,'verify','/pa',str(installer)],check=True)
if osname=='Darwin' and os.environ.get('RADIO_NOTARY_PROFILE'):
    if not os.environ.get('RADIO_MAC_SIGNER'):
        raise RuntimeError('Set RADIO_MAC_SIGNER before notarising.')
    subprocess.run(['xcrun','notarytool','submit',str(installer),'--keychain-profile',os.environ['RADIO_NOTARY_PROFILE'],'--wait'],check=True)
    subprocess.run(['xcrun','stapler','staple',str(installer)],check=True)
    subprocess.run(['xcrun','stapler','validate',str(installer)],check=True)
