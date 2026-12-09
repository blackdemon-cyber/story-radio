"""Non-shipping evaluation. Only fixed, public test phrases enter the CI job."""
import sys, time, json, hashlib, urllib.request, pathlib, resource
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
    a = np.asarray(samples).reshape(-1)
    assert len(a)>4000 and np.isfinite(a).all() and np.max(np.abs(a))>.005, key
    print('AUDIO', key, len(a), round(time.monotonic()-start, 3))

def piper():
    from piper import PiperVoice, SynthesisConfig
    repo = 'DataCraftsmanAustralia/piper-en_AU-librivox-medium'
    name = 'en_AU-librivox-medium.onnx'
    fetch(repo, name+'.json','e0d8d381bf3eedeb7483cfa4ab5333d45284d30822bbc93f39fd10dc2935c1c1')
    model = PiperVoice.load(fetch(repo, name,'f34849bce64d803d0fe90087766d5d6f2a8215a12edad43e486d77072df7dd41'))
    print('Jenny (Dioco) · Jenny TTS dataset · DataCraftsmanAustralia · LibriVox')
    for i in range(10):
        t = time.monotonic()
        cfg = SynthesisConfig(speaker_id=i, length_scale={0:1.25,8:1.25,2:1.08}.get(i,1.0))
        check(i, np.concatenate([x.audio_float_array for x in model.synthesize(AU,syn_config=cfg)]), t)

def supertonic():
    from supertonic import TTS
    print('SDK',importlib.metadata.version('supertonic'))
    tts = TTS(auto_download=not OFFLINE)
    print('MODEL',getattr(tts,'model_dir',None),getattr(tts,'model_name',None))
    for key in ['F1','F2','F3','F4','F5','M1','M2','M3','M4','M5']:
        style = tts.get_voice_style(voice_name=key)
        t = time.monotonic()
        audio, _ = tts.synthesize(KO, voice_style=style, lang='ko')
        check(key, audio, t)

def kokoro():
    import onnxruntime as ort
    from misaki import ja, zh, espeak
    repo = 'onnx-community/Kokoro-82M-v1.0-ONNX'
    pins = json.loads((ROOT/'voices.json').read_text())
    assets = json.loads((ROOT.parent/'scripts/kokoro-sha256.json').read_text())
    vocab = json.loads(pathlib.Path(fetch(repo, 'tokenizer.json', assets['model/tokenizer.json'])).read_text())['model']['vocab']
    session = ort.InferenceSession(fetch(repo,'onnx/model_quantized.onnx',assets['model/onnx/model_quantized.onnx']),providers=['CPUExecutionProvider'])
    errors = []
    for code, sentence in SAMPLES.items():
        try:
            g2p = ja.JAG2P() if code=='j' else zh.ZHG2P(version=None) if code=='z' else espeak.EspeakG2P(language=dict(h='hi',e='es',p='pt-br',i='it',f='fr-fr')[code])
            phones = g2p(sentence)[0]
            print('LANG', code, phones, 'unknown', sorted(set(phones)-vocab.keys()))
            if set(phones)-vocab.keys():
                raise ValueError('Unsupported phoneme')
            tokens = [vocab[c] for c in phones if c in vocab]
            assert 3 <= len(tokens) <= 510
            for key, digest in pins.items():
                if key[0]!=code:
                    continue
                vec = np.fromfile(fetch(repo, 'voices/'+key+'.bin',digest),dtype='<f4').reshape(-1,256)
                t = time.monotonic()
                args = {'input_ids':np.array([[0,*tokens,0]],dtype=np.int64),
                        'style':vec[[len(tokens)]], 'speed':np.array([1.0],dtype=np.float32)}
                check(key,session.run(None,args)[0],t)
        except Exception as exc:
            print('ERROR',code,repr(exc))
            errors.append(code)
    assert not errors, errors

if __name__ == '__main__':
    dict(piper=piper,supertonic=supertonic,kokoro=kokoro)[sys.argv[1]]()
    print('Peak KiB', resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)
