from dataclasses import dataclass
from math import tau
from zlib import crc32

import numpy as np

SR = 48_000


@dataclass(frozen=True)
class Tone:
    title: str
    technique: str
    harmonics: tuple[float, ...]
    attack: float = 0.015
    decay: float = 0.48
    sustain: float = 0.45
    breath: float = 0.0
    vibrato: float = 0.0
    tremolo: float = 0.0
    color: float = 1.0
    bend: float = 0.0


TONES = {
    "bass": {
        "soft-sub": Tone("Sub halus", "additive", (1, .12, .035), .018, .60, .83),
        "picked-bass": Tone("Bass petik", "pluck", (1, .43, .26, .18, .11, .06), .003, .34, .30, .06),
        "bowed-bass": Tone("Bass gesek", "ensemble", (1, .42, .28, .12, .15, .07), .085, .48, .73, .042, 12, .11, 0.9),
        "pitched-kick-bass": Tone("Bass drum bernada", "additive", (1, .13, .055), .002, .23, .19, .10, bend=650),
        "hollow-wood-bass": Tone("Bass rongga kayu", "pluck", (1, .08, .36, .06, .13), .004, .40, .41, .050, color=.76),
        "humming-bass": Tone("Bass berdengung", "formant", (1, .36, .26, .26, .17, .14), .042, .52, .77, .025, 9, color=.85),
        "fm-bass": Tone("Bass FM", "fm", (1, .21, .10), .004, .42, .50, color=1.52),
        "pulsing-bass": Tone("Bass berdenyut", "additive", (1, .22, .56, .15, .23, .08), .013, .51, .68, tremolo=.56),
    },
    "lead": {
        "breathy-flute": Tone("Flute berembus", "additive", (1, .19, .11, .031), .036, .42, .67, .13, 14),
        "reed-organ": Tone("Organ buluh", "formant", (1, .54, .34, .28, .22, .15, .11), .024, .43, .77, .06, 0, .07),
        "celesta": Tone("Celesta", "mallet", (1, .30, .16, .08), .004, .54, .08, color=.41),
        "whistle": Tone("Siulan", "additive", (1, .07, .017), .062, .47, .73, .045, 25, bend=-28),
        "whisper-choir": Tone("Koor bisik", "formant", (1, .42, .31, .27, .22, .20), .092, .46, .75, .23, 11, .15, 1.23),
        "thin-violin": Tone("Biola tipis", "ensemble", (1, .39, .39, .28, .24, .19, .16, .12), .068, .47, .72, .052, 23, .10, 1.6),
        "soft-synth": Tone("Synth lembut", "fm", (1, .22, .09), .031, .60, .62, color=.65),
        "glass-bell": Tone("Lonceng kaca", "mallet", (1, .30, .21, .18, .08), .004, .65, .05, color=1.0),
    },
    "arpeggio": {
        "harp": Tone("Harpa", "pluck", (1, .56, .22, .18, .09, .06), .005, .54, .09, .018, color=.75),
        "pizzicato": Tone("Pizzicato", "pluck", (1, .52, .32, .23, .15, .07), .003, .26, .06, .035, color=1.12),
        "kalimba": Tone("Kalimba", "mallet", (1, .22, .19, .09), .003, .48, .07, color=.78),
        "wire-pluck": Tone("Petikan kawat", "pluck", (1, .73, .58, .41, .32, .22, .16, .13), .002, .43, .09, .052, color=1.44),
        "prepared-piano": Tone("Piano preparasi", "mallet", (1, .53, .25, .19, .11), .004, .45, .16, .10, color=.54),
        "wood-mallet": Tone("Palu kayu", "mallet", (1, .085, .17, .04), .003, .28, .04, .085, color=.25),
        "glass-pluck": Tone("Petikan kaca", "mallet", (1, .18, .34, .23), .003, .41, .08, .015, color=1.33),
        "synthetic-pluck": Tone("Pluck sintetis", "fm", (1, .32, .11), .002, .33, .115, color=2.12),
    },
    "harmony": {
        "organ": Tone("Organ", "additive", (1, .38, .31, .16, .11, .09), .031, .68, .91, tremolo=.09),
        "choir-pad": Tone("Pad koor", "formant", (1, .61, .33, .26, .22, .17, .12, .11), .145, .90, .84, .087, 9, .08, 1.08),
        "tremolo-strings": Tone("String tremolo", "ensemble", (1, .44, .34, .29, .22, .14, .11), .105, .72, .84, .061, 10, .47, 1.62),
        "harmonium": Tone("Harmonium", "formant", (1, .36, .47, .19, .24, .13, .08), .062, .74, .87, .069, 4, .18, .65),
        "granular-pad": Tone("Pad granular", "grains", (1, .31, .19, .085), .120, .88, .83, .12, 12),
        "glass-pad": Tone("Pad kaca", "ensemble", (1, .12, .28, .08, .16, .05), .133, .95, .79, 0., 6, .12, .94),
        "analog-pad": Tone("Pad analog", "ensemble", (1, .54, .28, .22, .16, .13, .12, .11), .128, .80, .86, .014, 3, .11, .55),
        "metal-pad": Tone("Pad logam", "fm", (1, .23, .18, .09), .168, .83, .80, .016, 6, .11, 1.87),
    },
}

ROOTS = {"bass": (33, 45, 57), "lead": (57, 69, 81),
         "arpeggio": (48, 60, 72), "harmony": (48, 60, 72)}
HOLDS = {"bass": (0.51, 1.75), "lead": (0.65, 2.12),
         "arpeggio": (0.56, 1.46), "harmony": (0.83, 2.74)}


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12.0)


def band_noise(t, rng, low, high):
    spectrum = np.fft.rfft(rng.normal(size=len(t)))
    freqs = np.fft.rfftfreq(len(t), 1 / SR)
    band = (freqs / (freqs + low)) ** 3 / (1 + (freqs / high) ** 6)
    noise = np.fft.irfft(spectrum * band, n=len(t))
    return noise / max(float(np.sqrt(np.mean(noise ** 2))), 1e-8)


def additive(t, phase, fundamental, harmonics, short):
    signal = np.zeros_like(t)
    for harmonic, weight in enumerate(harmonics, 1):
        if fundamental * harmonic >= SR / 2:
            break
        tilt = .19 if short else .41
        brightness = tilt + (1 - tilt) * np.exp(-t * (harmonic - 1) * 1.2)
        signal += weight * brightness * np.sin(harmonic * phase)
    return signal


def oscillator(voice, t, phase, fundamental, rng, short):
    base = additive(t, phase, fundamental, voice.harmonics, short)
    if voice.technique == "pluck":
        damping = np.exp(-t * (12.0 if short else 5.0))
        body = np.sin(phase * 2) * .14 * np.exp(-t * 3.5)
        pick = voice.color * .12 * np.sin(phase * 6) * damping
        return .77 * base + body + pick
    if voice.technique == "mallet":
        signal = .8 * np.sin(phase) + .125 * np.sin(2 * phase) * np.exp(-t * 2)
        ratios = (2.01, 3.01 + .08 * voice.color, 4.12 + .21 * voice.color, 6.27)
        for ix, (ratio, level) in enumerate(zip(ratios, voice.harmonics[1:]), 1):
            signal += level * np.sin(phase * ratio) * np.exp(-t * (3 + ix * 3))
        return signal
    if voice.technique == "fm":
        index = voice.color * (.35 + .65 * np.exp(-t * (4 if short else 2)))
        return .57 * np.sin(phase + index * np.sin(2 * phase)) + .43 * base
    if voice.technique == "formant":
        f_center = (560 + 390 * voice.color) * (1.0 + .06 * np.sin(tau * .5 * t))
        color = np.zeros_like(t)
        for harmonic in range(2, min(20, int((SR / 2) // fundamental))):
            dist = (fundamental * harmonic - f_center) / 240
            color += np.exp(-.5 * dist * dist) * np.sin(harmonic * phase + harmonic * .12) / harmonic ** .48
        return .7 * base + .32 * color
    if voice.technique == "ensemble":
        signal = .64 * base
        for cents, gain, angle in ((-4, .16, .3), (5, .14, -1.1), (-9, .06, 2.2)):
            shifted = phase * 2 ** (cents * voice.color / 1200) + angle
            signal += gain * additive(t, shifted, fundamental, voice.harmonics[:6], short)
        return signal
    if voice.technique == "grains":
        signal = .64 * base
        for rate, offset, cents in ((4.1, .22, 7), (6.3, 1.08, -7), (9.1, 2.33, 10)):
            gate = (.5 + .5 * np.sin(tau * rate * t + offset)) ** 2
            jittered = phase * 2 ** (cents / 1200) + float(rng.uniform(0, tau))
            signal += .14 * gate * additive(t, jittered, fundamental, voice.harmonics, short)
        return signal
    return base


def render_tone(family, slug, midi, articulation):
    voice = TONES[family][slug]
    short = articulation == "short"
    hold = HOLDS[family][0 if short else 1]
    release = (.10 if family == "bass" else .15) if short else (.19 if family == "bass" else .31)
    t = np.arange(round(SR * (hold + release)), dtype=np.float64) / SR
    fundamental = hz(midi)
    seed = crc32(f"{slug}.{midi}.{articulation}".encode())
    rng = np.random.default_rng(seed)
    vibrato = voice.vibrato * (1 - np.exp(-t / .17)) * np.sin(tau * (4.65 + .6 * voice.color) * t)
    ramp = voice.bend * np.exp(-t / .022) if voice.bend else 0
    phase = tau * np.cumsum(fundamental * 2 ** ((vibrato + ramp) / 1200)) / SR
    signal = oscillator(voice, t, phase, fundamental, rng, short)

    attack = np.sin(np.pi / 2 * np.minimum(t / max(.003, voice.attack * (.75 if short else 1)), 1))
    if voice.technique in ("pluck", "mallet"):
        sustain = voice.sustain * (.5 if short else 1)
        decay = voice.decay * (.62 if short else 1.04)
    else:
        sustain = voice.sustain
        decay = voice.decay * (.68 if short else 1)
    envelope = attack * (sustain + (1 - sustain) * np.exp(-t / decay))
    if voice.breath:
        air = band_noise(t, rng, 280, 4300 if voice.technique == "formant" else 6200)
        if voice.technique in ("pluck", "mallet") or slug == "pitched-kick-bass":
            air *= np.exp(-t / .037)
        signal += voice.breath * air
    if voice.tremolo:
        rate = 5.8 if slug == "pulsing-bass" else 6.4 if slug == "tremolo-strings" else 3.1
        signal *= 1 - voice.tremolo * (.5 + .5 * np.sin(tau * rate * t))
    tail = np.cos(np.pi / 2 * np.clip((t - hold) / release, 0, 1)) ** 2
    return signal * envelope * tail

