"""Render all TombsPad presets and a stereo audition from the resulting WAV data."""

import argparse
from collections import Counter
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import wave
from zipfile import ZIP_DEFLATED, ZipFile

import numpy as np

from percussion import EFFECTS, PERCUSSION, render_one_shot
from preview import PROGRESSION, render_preview
from tones import ROOTS, SR, TONES, hz, render_tone

ARTICULATIONS = ("short", "held")


def prepare(samples, rms_target):
    data = np.array(samples, dtype=np.float64, copy=True)
    if data.ndim != 1 or len(data) < 2 or not np.all(np.isfinite(data)):
        raise ValueError("Expected finite nonempty mono audio")

    data -= np.mean(data)
    for offset, seconds in ((0, .0025), (1, .010)):
        fade_frames = min(len(data) // 2, round(SR * seconds))
        fade = np.sin(np.linspace(0, np.pi / 2, fade_frames)) ** 2
        if offset:
            data[-fade_frames:] *= fade[::-1]
        else:
            data[:fade_frames] *= fade

    window = SR // 24
    power = np.cumsum(np.r_[0., data ** 2])
    rms = np.sqrt(max(float(np.max((power[window:] - power[:-window]) / window)), 1e-10))
    peak = float(np.max(np.abs(data)))
    if not peak:
        raise ValueError("Silent sample")

    data *= min(rms_target / rms, .83 / peak)
    pcm = np.round(data * 32767).astype("<i2")
    if max(np.abs(pcm.astype(np.int32))) >= 32767 or pcm[0] != 0 or pcm[-1] != 0:
        raise ValueError("Invalid headroom or endpoints")
    return pcm


def wav_bytes(pcm):
    channels = 1 if pcm.ndim == 1 else pcm.shape[1]
    stream = BytesIO()
    with wave.open(stream, "wb") as wav:
        wav.setparams((channels, 2, SR, len(pcm), "NONE", "not compressed"))
        wav.writeframes(pcm.tobytes())
    return stream.getvalue()


def check_pitch(pcm, midi):
    reference = hz(midi)
    window = pcm[round(.11 * SR):round(.46 * SR)].astype(np.float64)
    spectrum = np.abs(np.fft.rfft(window * np.hanning(len(window)), n=262144))
    resolution = SR / 262144
    lo = round(.966 * reference / resolution)
    hi = round(1.034 * reference / resolution) + 1
    peak = lo + int(np.argmax(spectrum[lo:hi]))
    left, center, right = np.log(spectrum[peak - 1:peak + 2] + 1e-15)
    delta = .5 * (left - right) / (left - 2 * center + right)
    estimate = (peak + delta) * resolution
    cents = 1200 * np.log2(estimate / reference)
    if not np.isfinite(cents) or abs(cents) > 32:
        raise ValueError(f"MIDI {midi} is out of tune: {cents:.1f} cents")
    return float(cents)


def sample_entry(path, pcm, **extra):
    peak = np.max(np.abs(pcm.astype(np.float64))) / 32767
    return {
        "file": path,
        "frames": len(pcm),
        "durationMs": round(len(pcm) / SR * 1000, 2),
        "peakDbfs": round(float(20 * np.log10(peak)), 2),
        **extra,
    }


def readme():
    return """# TombsPad · Bank Instrumen

48 preset orisinal dalam enam keluarga. Setiap WAV menggunakan PCM mono 16-bit pada 48 kHz.

- 32 preset bernada. Masing-masing punya tiga nada acuan MIDI dan dua artikulasi, \x60short\x60 dan \x60held\x60.
- 16 preset perkusi dan efek. Masing-masing punya dua variasi one-shot.
- Total 224 sampel. Semua file mengikuti nama dan metadata di \x60manifest.json\x60.

## Pakai sebagai instrumen grid

Untuk preset bernada, ambil sampel dengan \x60rootMidi\x60 terdekat dari MIDI hasil grid. Atur \x60playbackRate\x60 Web Audio ke \x602 ** ((midiTarget - rootMidi) / 12)\x60. Pakai \x60short\x60 untuk aksen dan \x60held\x60 untuk not panjang. Sampel \x60held\x60 berdurasi terbatas dengan tail. Untuk perkusi, ganti antara variasi 1 dan 2 dan atur aksen melalui gain.

Bunyikan sampel pada waktu beat dari jam \x60AudioContext\x60. Biarkan grid menentukan urutan not. Mode skala dapat memberi pitch tetap berdasarkan warna, dan mode akor dapat menghitung pitch dari akor aktif. Untuk mengingat preset dan progresi pada tautan berbagi, persist pengenal preset dan data progresi saat fitur itu disambungkan ke state permainan.

## Aransemen contoh

A minor dengan dominan dari harmonic minor. Delapan birama 4/4 pada 120 BPM.

\x60Am(add9) → Dm/F → Fmaj7 → E7(♭9) → Am(add9) → Bm7(♭5) → E7(♭9) → Am\x60

Dengarkan resolusi tiga suara D4 → C4, G♯4 → A4, dan F5 → E5 setelah E7(♭9). Aksen shaker dan petikan berulang setiap enam dan delapan langkah not seperenambelas dan bertemu setiap 24 langkah. Demo dibuat dari WAV di bank ini.

## Asal bunyi

Semua sampel dibuat dengan sintesis prosedural lokal. \x60source/\x60 berisi sumber Python dan NumPy untuk menghasilkan ulang WAV serta demo. Dari folder hasil ekstrak, jalankan \x60python source/build_bank.py ./rendered\x60 untuk merender ke folder baru.
"""


def build(output):
    output.mkdir(parents=True, exist_ok=True)
    archive_path = output / "TombsPad-sound-bank.zip"
    preview_path = output / "TombsPad-audio-preview.wav"
    if archive_path.exists() or preview_path.exists():
        raise FileExistsError("Choose an output directory without these two filenames")

    presets = []
    tones = {}
    shots = {}
    checksums = set()
    errors_cents = []

    with ZipFile(archive_path, "x", compression=ZIP_DEFLATED, compresslevel=5) as archive:
        def write_sample(path, pcm):
            payload = wav_bytes(pcm)
            digest = sha256(payload).digest()
            if digest in checksums:
                raise ValueError(f"Duplicate WAV: {path}")
            checksums.add(digest)
            archive.writestr(path, payload)

        for family, voices in TONES.items():
            for slug, voice in voices.items():
                samples = []
                for root in ROOTS[family]:
                    for articulation in ARTICULATIONS:
                        pcm = prepare(render_tone(family, slug, root, articulation),
                                      .26 if family != "harmony" else .22)
                        path = f"samples/{family}/{slug}/midi-{root}-{articulation}.wav"
                        cents = check_pitch(pcm, root)
                        errors_cents.append(cents)
                        samples.append(sample_entry(path, pcm, rootMidi=root,
                                                    articulation=articulation))
                        write_sample(path, pcm)
                        tones[(slug, root, articulation)] = pcm
                presets.append({"id": slug, "label": voice.title, "family": family,
                                "pitched": True, "samples": samples})

        for family, voices in (("percussion", PERCUSSION), ("effects", EFFECTS)):
            for slug, title in voices.items():
                samples = []
                for variant in (1, 2):
                    pcm = prepare(render_one_shot(slug, variant),
                                  .25 if family == "percussion" else .18)
                    path = f"samples/{family}/{slug}/take-{variant}.wav"
                    samples.append(sample_entry(path, pcm, variant=variant))
                    write_sample(path, pcm)
                    shots[(slug, variant)] = pcm
                presets.append({"id": slug, "label": title, "family": family,
                                "pitched": False, "samples": samples})

        def play_pitched(slug, midi, duration, articulation):
            roots = [root for key, root, _ in tones if key == slug]
            root = min(roots, key=lambda note: abs(note - midi))
            pcm = tones[(slug, root, articulation)]
            rate = 2 ** ((midi - root) / 12)
            intended = round(SR * duration)
            frames = min(round(SR * (duration + .105)), int((len(pcm) - 1) / rate))
            audio = np.interp(np.arange(frames) * rate, np.arange(len(pcm)), pcm) / 32767
            release_start = min(intended, frames - min(frames, round(.025 * SR)))
            tail = np.linspace(1., 0., frames - release_start)
            audio[release_start:] *= tail ** 2
            return audio

        def play_unpitched(slug, index):
            return shots[(slug, index + 1)].astype(np.float64) / 32767

        mix = render_preview(play_pitched, play_unpitched)
        if not np.all(np.isfinite(mix)) or mix.shape != (835200, 2):
            raise ValueError("Invalid demo output")
        if np.max(np.abs(mix)) > .91 or np.allclose(mix[:, 0], mix[:, 1]):
            raise ValueError("Invalid demo headroom or stereo")
        preview_pcm = np.round(mix * 32767).astype("<i2")
        preview_data = wav_bytes(preview_pcm)

        counts = Counter(preset["family"] for preset in presets)
        if len(presets) != 48 or len(tones) != 192 or len(shots) != 32:
            raise ValueError("Incorrect preset or WAV count")
        if sorted(counts.values()) != [8] * 6:
            raise ValueError("Expected eight presets in every family")

        manifest = {
            "schemaVersion": 1,
            "title": "TombsPad Sound Bank",
            "source": "original-procedural-synthesis",
            "sampleRateHz": SR,
            "pcmBits": 16,
            "sampleChannels": 1,
            "presetCount": len(presets),
            "sampleCount": len(checksums),
            "demo": {"file": "TombsPad-audio-preview.wav", "bpm": 120,
                     "meter": "4/4", "key": "A minor", "bars": 8,
                     "durationSeconds": len(mix) / SR,
                     "chords": list(PROGRESSION)},
            "presets": presets,
        }
        archive.writestr("manifest.json", json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
        archive.writestr("README.md", readme().replace("\\x60", chr(96)))
        archive.writestr(preview_path.name, preview_data)
        for source in ("build_bank.py", "tones.py", "percussion.py", "preview.py"):
            archive.write(Path(__file__).resolve().parent / source, f"source/{source}")

    with ZipFile(archive_path) as archive:
        if archive.testzip() is not None:
            raise ValueError("ZIP integrity check failed")

    with preview_path.open("xb") as preview_file:
        preview_file.write(preview_data)

    print(json.dumps({
        "presetCount": len(presets), "sampleCount": len(checksums), "families": counts,
        "worstPitchErrorCents": round(max(abs(error) for error in errors_cents), 2),
        "previewSeconds": len(mix) / SR, "previewPeak": float(np.max(np.abs(mix))),
        "archiveBytes": archive_path.stat().st_size,
    }))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    build(parser.parse_args().output)

