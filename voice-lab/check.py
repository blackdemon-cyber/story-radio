"""Non-shipping evaluation. Only fixed, public test phrases enter the CI job."""
import sys, time, json, hashlib, urllib.request, pathlib, wave
try:
    import resource
except ImportError:
    resource = None
import numpy as np

import os, socket, importlib.metadata
OFFLINE = '--offline' in sys.argv
if OFFLINE:
    os.environ['HF_HUB_OFFLINE'] = '1'
    def reject_network(*args, **kwargs):
        raise RuntimeError('Offline run attempted a connection')
    socket.socket.connect = reject_network
    socket.socket.connect_ex = reject_network

ROOT = pathlib.Path(__file__).resolve().parent
AU = "The train left Geelong for Melbourne on a sunny afternoon."
KO = "오늘 오후 세 시에 만나요."
SAMPLES = dict(j="東京駅で会いましょう。", z="今天下午三点见。", h="आज मौसम बहुत अच्छा है।",
               e="La mañana está tranquila.", p="Hoje o céu está azul.",
               i="Oggi il cielo è sereno.", f="Le soleil brille ce matin.")

def fetch(repo, path, digest=None):
    url = 'https://huggingface.co/' + repo + '/resolve/main/' + path + '?download=true'
    dest = pathlib.Path(path).name
    if not digest:
        raise ValueError('Missing pin for '+path)
    if OFFLINE:
        data = pathlib.Path(dest).read_bytes()
    else:
        with urllib.request.urlopen(url, timeout=150) as response:
            data = response.read()
    actual = hashlib.sha256(data).hexdigest()
    print('ASSET', path, actual, len(data))
    if digest and digest != actual:
        raise ValueError(path)
    if not OFFLINE:
        pathlib.Path(dest).write_bytes(data)
    return dest

def check(key, samples, start):
    if REQUEST and str(key) != REQUEST:
        raise ValueError('Unexpected speaker')
    a = np.asarray(samples).reshape(-1)
    if len(a)<=4000 or not np.isfinite(a).all() or np.max(np.abs(a))<=.005:
        raise ValueError(f'{key}: invalid waveform, samples={len(a)}, nonfinite={np.count_nonzero(~np.isfinite(a))}')
    if REQUEST:
        pcm = (np.clip(a, -1, 1)*32767).astype('<i2')
        with open(OUTPUT, 'xb') as dest, wave.open(dest, 'wb') as out:
            out.setparams((1, 2, 22050 if sys.argv[1]=='piper' else 44100 if sys.argv[1]=='supertonic' else 24000, 0, 'NONE', 'NONE'))
            out.writeframes(pcm.tobytes())
    print('AUDIO', key, len(a), round(time.monotonic()-start, 3))

def piper():
    from piper import PiperVoice, SynthesisConfig
    repo = 'DataCraftsmanAustralia/piper-en_AU-librivox-medium'
    name = 'en_AU-librivox-medium.onnx'
    fetch(repo, name+'.json','e0d8d381bf3eedeb7483cfa4ab5333d45284d30822bbc93f39fd10dc2935c1c1')
    model = PiperVoice.load(fetch(repo, name,'f34849bce64d803d0fe90087766d5d6f2a8215a12edad43e486d77072df7dd41'))
    print('Jenny (Dioco) · Jenny TTS dataset · DataCraftsmanAustralia · LibriVox')
    for i in range(10):
        if REQUEST and str(i)!=REQUEST:
            continue
        t = time.monotonic()
        cfg = SynthesisConfig(speaker_id=i, length_scale={0:1.25,8:1.25,2:1.08}.get(i,1.0))
        check(i, np.concatenate([x.audio_float_array for x in model.synthesize(TEXT or AU,syn_config=cfg)]), t)

def supertonic():
    from supertonic import TTS
    print('SDK',importlib.metadata.version('supertonic'))
    tts = TTS(auto_download=not OFFLINE)
    print('MODEL',getattr(tts,'model_dir',None),getattr(tts,'model_name',None))
    for key in ['F1','F2','F3','F4','F5','M1','M2','M3','M4','M5']:
        if REQUEST and key!=REQUEST:
            continue
        style = tts.get_voice_style(voice_name=key)
        t = time.monotonic()
        audio, _ = tts.synthesize(TEXT or KO, voice_style=style, lang='ko')
        check(key, audio, t)

def kokoro():
    import onnxruntime as ort
    from misaki import ja, zh, espeak
    repo = 'onnx-community/Kokoro-82M-v1.0-ONNX'
    pins = json.loads((ROOT/'voices.json').read_text())
    assets = json.loads((ROOT.parent/'scripts/kokoro-sha256.json').read_text())
    vocab = json.loads(pathlib.Path(fetch(repo, 'tokenizer.json', assets['model/tokenizer.json'])).read_text())['model']['vocab']
    session = ort.InferenceSession(fetch(repo,'onnx/model.onnx','8fbea51ea711f2af382e88c833d9e288c6dc82ce5e98421ea61c058ce21a34cb'),providers=['CPUExecutionProvider'])
    errors = []
    for code, sentence in SAMPLES.items():
        if REQUEST and REQUEST[0]!=code:
            continue
        try:
            g2p = ja.JAG2P() if code=='j' else zh.ZHG2P(version=None) if code=='z' else espeak.EspeakG2P(language=dict(h='hi',e='es',p='pt-br',i='it',f='fr-fr')[code])
            phones = g2p(TEXT or sentence)[0]
            print('LANG', code, len(phones))
            if set(phones)-vocab.keys():
                raise ValueError('Unsupported phoneme')
            tokens = [vocab[c] for c in phones if c in vocab]
            assert 3 <= len(tokens) <= 510
            for key, digest in pins.items():
                if key[0]!=code or (REQUEST and key!=REQUEST):
                    continue
                vec = np.fromfile(fetch(repo, 'voices/'+key+'.bin',digest),dtype='<f4').reshape(-1,256)
                t = time.monotonic()
                args = {'input_ids':np.array([[0,*tokens,0]],dtype=np.int64),
                        'style':vec[[len(tokens)]], 'speed':np.array([1.0],dtype=np.float32)}
                check(key,session.run(None,args)[0],t)
        except Exception as exc:
            print('ERROR',code,type(exc).__name__ if REQUEST else repr(exc))
            errors.append(code)
    assert not errors, errors

REQUEST = TEXT = OUTPUT = None
if __name__ == '__main__':
    if '--render' in sys.argv:
        if not OFFLINE or len(sys.argv)!=6 or sys.argv[2:4]!=['--offline','--render']:
            raise SystemExit('Use ENGINE --offline --render SPEAKER new.wav with a short line on stdin')
        REQUEST, OUTPUT = sys.argv[4:6]
        allowed = {'piper':list('0123456789'), 'supertonic':[a+b for a in 'MF' for b in '12345'],
                   'kokoro':json.loads((ROOT/'voices.json').read_text())}
        if REQUEST not in allowed[sys.argv[1]]:
            raise SystemExit('Unknown voice')
        TEXT = sys.stdin.read(201).strip()
        if not TEXT or len(TEXT)>180 or '\\n' in TEXT:
            raise SystemExit('Use one short sentence up to 180 characters')
    dict(piper=piper,supertonic=supertonic,kokoro=kokoro)[sys.argv[1]]()
    if resource: print('Peak KiB', resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)
