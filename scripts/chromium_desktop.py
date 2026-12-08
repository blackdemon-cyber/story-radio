"""Build the macOS or Linux window and exercise its bundled offline reader."""
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess

def build(root, version, verify):
    mac = platform.system() == 'Darwin'
    arch = 'arm64' if platform.machine() == 'arm64' else 'x64'
    folder = root / 'build' / 'electron'
    folder.mkdir(parents=True, exist_ok=True)
    for source in ('main.cjs', 'auth-preload.cjs', 'update-manifest.cjs'):
        shutil.copy2(root / 'launcher/electron' / source, folder)
    filename = f'Story-Radio-macOS-{arch}.dmg' if mac else 'Story-Radio-Linux-x64.deb'
    package = {
        'name':'story-radio', 'productName':'Story Radio', 'version':version,
        'author':'Story Radio contributors', 'description':'Offline audiobook reader and chapter editor',
        'homepage':'https://github.com/blackdemon-cyber/story-radio', 'main':'main.cjs',
        'devDependencies':{'electron':'45.6.0','electron-builder':'26.0.12'},
        'build':{'appId':'io.github.blackdemoncyber.storyradio','files':['main.cjs','auth-preload.cjs','update-manifest.cjs'],
                 'extraResources':[{'from':str(root/'reader'),'to':'reader'}],
                 'artifactName':filename,'mac':{'target':'dmg','category':'public.app-category.books'},
                 'linux':{'target':'deb','category':'Audio','maintainer':'Story Radio contributors <blackdemon-cyber@users.noreply.github.com>'}}
    }
    (folder/'package.json').write_text(json.dumps(package,indent=2))
    subprocess.run(['npm','install','--no-audit','--no-fund'],cwd=folder,check=True)
    subprocess.run(['npx','--no-install','electron-builder','--publish','never'],cwd=folder,check=True)
    shutil.copy2(folder/'dist'/filename, root/'out'/filename)
    if mac:
        bundle=next((folder/'dist').glob('mac*/Story Radio.app'))
        installer=root/'out'/f'Story-Radio-macOS-{arch}.pkg'
        subprocess.run(['productbuild','--component',str(bundle),'/Applications',str(installer)],check=True)
    if verify:
        if mac:
            binary=next((folder/'dist').glob('mac*/Story Radio.app/Contents/MacOS/Story Radio'))
            command=[str(binary)]
        else:
            command=['xvfb-run','-a',str(folder/'dist/linux-unpacked/story-radio')]
        subprocess.run(command+['--verify-reader'],check=True,timeout=220)
