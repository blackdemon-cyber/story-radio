import json, urllib.request, hashlib
for repo in ['DataCraftsmanAustralia/piper-en_AU-librivox-medium','Supertone/supertonic-3']:
    rev=json.load(urllib.request.urlopen('https://huggingface.co/api/models/'+repo))['sha']
    tree=json.load(urllib.request.urlopen(f'https://huggingface.co/api/models/{repo}/tree/{rev}?recursive=true&expand=false'))
    print(repo,rev)
    for entry in tree:
        path=entry['path']
        if path.startswith(('onnx/','voice_styles/','en_AU-librivox-medium.onnx')) or path in ('ATTRIBUTION.md','LICENSE','README.md'):
            print('PIN',path,entry.get('lfs',{}).get('oid') or hashlib.sha256(urllib.request.urlopen(f'https://huggingface.co/{repo}/resolve/{rev}/{path}').read()).hexdigest())
url='https://creativecommons.org/licenses/by/4.0/legalcode.txt'
print('CCPIN',hashlib.sha256(urllib.request.urlopen(url).read()).hexdigest())
