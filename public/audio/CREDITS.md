# TombsPad Audio Assets Provenance

All compressed `.ogg` files under `public/audio/` (`bass/`, `lead/`, `arpeggio/`, `harmony/`, `percussion/`, `effects/`) are original procedural audio renders from TombsPad's local synthesis bank (`TombsPad-sound-bank.zip` / `source/`).

- **Origin & License:** Original procedural synthesis generated for TombsPad (`source/tones.py`, `source/percussion.py`, `source/build_bank.py`), MIT / hackathon-original. (`whisper-choir`, `breathy-flute`, and `tremolo-strings` were re-rendered from the same `tones.py` generator with `breath=0.0` to eliminate sustained breath hiss.)
- **Format:** Converted from the 48 kHz mono 16-bit PCM WAV renders into Vorbis `.ogg` (`libvorbis -q:a 5`/`6`) for lightweight web delivery.
- **Originality Note:** All audio files in this directory were generated specifically for TombsPad from original procedural synthesis scripts; zero third-party sample packs or copyrighted assets were used.
