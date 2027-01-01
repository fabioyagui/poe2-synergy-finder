"""Reconhecimento local. Uma fila curta para até três canais. Sem áudio ou falas em disco."""
import re
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4] / "data/hideout/radar-ai"
MODEL = ROOT / "en_pb"
LIBS = ROOT / "libs"
LIMIT = 3
MAX_BYTES = 16000 * 2 * 7
PROMPT = "Path of Exile 2. Critical damage, cast speed, attack speed, jewels, divine orbs, builds, farming strategy."
PT_PROMPT = "Path of Exile 2. Joias, dano crítico, velocidade de ataque, divines, builds, estratégia de farm."
NOISE = re.compile(r"^(?:thanks? (?:for watching|you)|thank you(?: for watching)?|please subscribe|"
                   r"subscribe|you|music|applause|silence|bye|obrigad[oa](?: por assistir)?|música|aplausos|silêncio)[ .!,]*$", re.I)
GLOSSARY = (
    ("cast speed", r"velocidade de (?:elenco|lancamento|lançamento|molde|fundição)", "velocidade de conjuração"),
    ("farming", r"estratégia (?:agrícola|de agricultura)", "estratégia de farm"),
    ("divine orb", r"(?:[óo]rbitas?|orbes?) divin[oa]s?", "Divine Orb(s)"),
    ("build", r"\bconstrução\b", "build"),
)


def translate_terms(original, pt):
    for term, pattern, replacement in GLOSSARY:
        if term in original.lower():
            pt = re.sub(pattern, replacement, pt, flags=re.I)
    return pt


class Engine:
    def __init__(self):
        self.mutex = threading.Lock()
        self.model = self.tr = self.codec = None

    def load(self):
        if self.model is None:
            from faster_whisper import WhisperModel
            self.model = WhisperModel("base", device="cpu", compute_type="int8", cpu_threads=4,
                                      local_files_only=True)
        if self.tr is None and (MODEL / "model/model.bin").is_file():
            if LIBS.is_dir() and str(LIBS) not in sys.path:
                sys.path.append(str(LIBS))
            import ctranslate2
            import sentencepiece
            self.codec = sentencepiece.SentencePieceProcessor(model_file=str(MODEL / "sentencepiece.model"))
            self.tr = ctranslate2.Translator(str(MODEL / "model"), device="cpu", compute_type="int8", intra_threads=2)

    def recognize(self, pcm, language="en"):
        with self.mutex:
            self.load()
            import numpy as np
            samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
            if not samples.size or np.max(np.abs(samples)) < .002:
                return {"state": "silent"}
            prompt = PT_PROMPT if language == "pt" else PROMPT
            segments, _ = self.model.transcribe(samples, language=language, beam_size=1, temperature=0,
                initial_prompt=prompt, condition_on_previous_text=False, vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 450}, max_new_tokens=96)
            line = " ".join(s.text.strip() for s in segments
                            if s.no_speech_prob < .65 and s.avg_logprob > -1.0 and s.compression_ratio < 2.4)[:450]
            if not line or NOISE.fullmatch(line.strip("[]() ")) or line.casefold() == prompt.casefold():
                return {"state": "quiet"}
            if language == "pt":
                return {"state": "speech", "pt": line}
            pt = ""
            if self.tr:
                words = self.codec.encode(line, out_type=str)
                hyp = self.tr.translate_batch([words], beam_size=2, max_decoding_length=130)[0].hypotheses[0]
                pt = translate_terms(line, "".join(hyp).replace("▁", " ").strip())
            return {"state": "speech", "en": line, "pt": pt}


engine = Engine()


class Streams:
    """Vínculo por rodada, canal, live e aba. Descarta resultados após troca ou pausa."""
    def __init__(self):
        self.slots = {}

    def prune(self, now):
        for name, slot in list(self.slots.items()):
            if not slot["busy"] and now - slot["at"] > 23:
                del self.slots[name]

    def active(self):
        self.prune(time.monotonic())
        return list(self.slots)

    def stop(self, channel, session):
        if self.slots.get(channel, {}).get("session") == session:
            self.slots.pop(channel, None)

    def reserve(self, channel, session, stream, now):
        self.prune(now)
        slot = self.slots.get(channel)
        if slot and slot["session"] != session:
            return None, "taken"
        if slot and slot["busy"]:
            return None, "busy"
        if not slot and len(self.slots) >= LIMIT:
            return None, "full"
        if not slot or slot["stream"] != stream:
            slot = self.slots[channel] = dict(session=session, stream=stream, last="", at=now)
        slot["busy"] = True
        return slot, ""


def live_id(radar, name):
    run = radar.active
    if (run and run.caption and name in run.channels and radar.state.get("status") == "live"
            and radar.state.get("online", {}).get(name) == "poe"
            and time.time() - radar.state.get("checked", 0) < 90):
        return run.stream_ids.get(name)
    return None


def transcribe(radar, name, session, pcm):
    if (not re.fullmatch("[a-z0-9_]{1,25}", name) or not re.fullmatch("[a-f0-9]{32}", session)
            or len(pcm) % 2 or not 16000 <= len(pcm) <= MAX_BYTES):
        return {"state": "invalid"}
    with radar.lock:
        run = radar.active
        stream = live_id(radar, name)
        if not stream:
            return {"state": "offline"}
        language = "pt" if radar.state.get("languages", {}).get(name) == "pt" else "en"
        slot, issue = run.voices.reserve(name, session, stream, time.monotonic())
        if issue:
            return {"state": issue}
    began = time.monotonic()
    try:
        result = engine.recognize(pcm, language)
    except (ImportError, FileNotFoundError):
        result = {"state": "install"}
    except Exception:
        result = {"state": "error"}
    with radar.lock:
        now = time.monotonic()
        slot["busy"] = False
        if (radar.active is not run or stream != live_id(radar, name)
                or run.voices.slots.get(name) is not slot):
            return {"state": "offline"}
        line = result.get("en") or result.get("pt", "")
        if line and now - began <= 18:
            previous = slot["last"] if now - slot["at"] < 10 and slot.get("language") == language else ""
            # Só juntar frases incompletas para evitar atribuir preços de uma compra a outra.
            snippet = (previous + " " + line).strip()[-540:] if not previous.endswith((".", "!", "?")) else line
            run.loop.call_soon_threadsafe(run.caption, name, snippet, "voice", stream)
        slot.update(at=now, last=line, language=language)
        result["ms"] = round((now - began) * 1000)
        return result
