import base64, hashlib, urllib.request
for url, pin in [["https://huggingface.co/DataCraftsmanAustralia/piper-en_AU-librivox-medium/resolve/7f35faf19fe1789ece4b14233448f7c04e35a84f/ATTRIBUTION.md","63e08b28b3ed811ad894fec9cd46908609c6b629553638190051469f91979e77"],["https://huggingface.co/Supertone/supertonic-3/resolve/3cadd1ee6394adea1bd021217a0e650ede09a323/LICENSE","0d944a9110fed9a9602d60e0423a272903e7bd21ab060490774efc77c2275e9f"]]:
    data=urllib.request.urlopen(url).read()
    assert hashlib.sha256(data).hexdigest()==pin
    for i in range(0,len(data),1500):
        print('LEGAL',pin,i,base64.b64encode(data[i:i+1500]).decode())
