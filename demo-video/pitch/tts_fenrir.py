"""Voice each scene of script_short.json with Gemini TTS Fenrir (Cloud TTS, paid from trial credits via credit_guard).

Gemini often clips a take's last word, so each scene is voiced with a short filler ("Okay, next.") that whisper finds and
cuts off. Takes are cached by text, so re-runs only pay for changed scenes. Writes <out>/<id>.mp3 and durations.json.
Run: uv run --with faster-whisper --with numpy python tts_fenrir.py <out-dir>
"""
import base64, hashlib, json, os, re, subprocess, sys, time, urllib.error, urllib.request
from pathlib import Path

import numpy as np

sys.path.insert(0, os.path.expanduser("~/Documents/YouTube/remotion/scripts"))
import credit_guard  # noqa: E402

HERE = Path(__file__).parent
SR = 24000
DIRECTION = ("You are a warm, confident narrator for a short product demo video of business software for a textile dye house. "
             "Clear and friendly, calm and professional, at a natural pace around 165 words per minute with brief pauses between sentences. "
             "Light emphasis on key words, natural rise and fall in pitch, never flat, never salesy or over the top. "
             "Read ONLY the given text, word for word; never read these instructions aloud and never add words.")
tok = None


def tts(text: str, path: Path) -> None:
    global tok
    tok = tok or subprocess.check_output(["gcloud", "auth", "print-access-token"], text=True).strip()
    body = {"input": {"prompt": DIRECTION, "text": text}, "voice": {"languageCode": "en-US", "name": "Fenrir", "modelName": "gemini-2.5-pro-tts"},
            "audioConfig": {"audioEncoding": "LINEAR16", "sampleRateHertz": SR}}
    for a in range(6):
        try:
            req = urllib.request.Request("https://texttospeech.googleapis.com/v1/text:synthesize", json.dumps(body).encode(),
                                         {"Authorization": f"Bearer {tok}", "x-goog-user-project": "youtube-channel-515417", "Content-Type": "application/json"})
            path.write_bytes(base64.b64decode(json.load(urllib.request.urlopen(req, timeout=180))["audioContent"]))
            return
        except urllib.error.HTTPError as e:
            print("  http", e.code, e.read()[:160], flush=True); time.sleep(8 * (a + 1))
            if e.code == 401:
                tok = subprocess.check_output(["gcloud", "auth", "print-access-token"], text=True).strip()
        except Exception as e:  # network hiccups
            print("  err", e, flush=True); time.sleep(8 * (a + 1))
    sys.exit(f"TTS failed: {text[:60]}")


def pcm(path: Path) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.int16)


def main(out: Path) -> None:
    from faster_whisper import WhisperModel
    model = WhisperModel("small.en", compute_type="int8")
    out.mkdir(parents=True, exist_ok=True)
    cache = HERE / ".fenrir-cache"; cache.mkdir(exist_ok=True)
    scenes = json.loads((HERE / "script_short.json").read_text(encoding="utf-8"))
    key = lambda t: hashlib.md5(("Fenrir|demo|" + t).encode()).hexdigest()[:10]
    todo = [s for s in scenes if not (cache / f"{key(s['text'])}.wav").exists()]
    if todo:
        credit_guard.check(2)
    lengths = {}
    for s in scenes:
        wav = cache / f"{key(s['text'])}.wav"
        if not wav.exists():
            for attempt in range(4):
                raw = cache / f"{key(s['text'])}.raw.wav"
                tts(s["text"] + " Okay, next.", raw)
                a = pcm(raw)
                a16 = np.interp(np.arange(0, len(a), SR / 16000), np.arange(len(a)), a.astype(np.float32)) / 32768
                segs, _ = model.transcribe(a16.astype(np.float32), word_timestamps=True, language="en")
                words = [(w.word.strip(), w.start, w.end) for sg in segs for w in sg.words]
                hit = [i for i, w in enumerate(words) if re.sub(r"[^a-z]", "", w[0].lower()) == "okay"]
                if hit and hit[-1] > 0:
                    cut = (words[hit[-1] - 1][2] + words[hit[-1]][1]) / 2
                    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(raw), "-t", f"{cut:.3f}", "-af",
                                    "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse",
                                    str(wav)], check=True)
                    break
                print("  filler not heard, retake", s["id"], attempt + 1, flush=True)
            else:
                sys.exit(f"could not get a clean take for {s['id']}")
        vol = subprocess.run(['ffmpeg', '-i', str(wav), '-af', 'volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr
        if float(vol.split('max_volume: ')[1].split(' ')[0]) < -25:
            sys.exit(f"{s['id']} came out silent; stopping")
        mp3 = out / f"{s['id']}.mp3"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(wav), "-ar", "48000", "-b:a", "192k", str(mp3)], check=True)
        d = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(mp3)], capture_output=True, text=True).stdout)
        lengths[s["id"]] = round(d, 2)
        print(s["id"], lengths[s["id"]], flush=True)
    if todo:
        credit_guard.record(2)
    (out / "durations.json").write_text(json.dumps(lengths, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
