"""Original procedural percussion and effects for the TombsPad sound bank."""

from collections.abc import Callable
import zlib

import numpy as np


SR = 48_000

PERCUSSION = {
    "kick": "Kick",
    "brush-snare": "Snare sikat",
    "rimshot": "Rimshot",
    "shaker": "Shaker",
    "bone-tap": "Ketukan tulang",
    "low-tom": "Tom rendah",
    "insect-click": "Klik serangga",
    "chain": "Rantai",
}

EFFECTS = {
    "candle-hiss": "Desis lilin",
    "portal-breath": "Embusan portal",
    "dry-leaves": "Gemerisik daun",
    "stone-step": "Langkah batu",
    "door-creak": "Derit pintu",
    "tombstone-hit": "Benturan nisan",
    "wing-flap": "Kepakan sayap",
    "reverse-whisper": "Bisikan terbalik",
}


def _time(duration: float) -> np.ndarray:
    return np.arange(round(duration * SR), dtype=np.float64) / SR


def _noise(
    t: np.ndarray,
    rng: np.random.Generator,
    low: float,
    high: float,
) -> np.ndarray:
    spectrum = np.fft.rfft(rng.standard_normal(t.size))
    freq = np.fft.rfftfreq(t.size, 1 / SR)
    low_response = np.square(freq) / (np.square(freq) + low**2)
    high_response = 1 / (1 + (freq / high) ** 4)
    band = np.fft.irfft(spectrum * low_response * high_response, n=t.size)
    return band / max(float(np.sqrt(np.mean(band * band))), 1e-9)


def _osc(freq: float, t: np.ndarray) -> np.ndarray:
    return np.sin(2 * np.pi * freq * t)


def _sweep(freq: np.ndarray) -> np.ndarray:
    return np.sin((2 * np.pi / SR) * np.cumsum(freq))


def _burst(
    t: np.ndarray,
    start: float,
    decay: float,
    attack: float = 0.001,
) -> np.ndarray:
    age = np.maximum(0, t - start)
    return -np.expm1(-age / attack) * np.exp(-age / decay)


def _bump(t: np.ndarray, center: float, width: float) -> np.ndarray:
    return np.exp(-0.5 * ((t - center) / width) ** 2)


def _modal(
    t: np.ndarray,
    start: float,
    partials: tuple[tuple[float, float, float], ...],
    tuning: float = 1.0,
) -> np.ndarray:
    age = t - start
    signal = np.zeros_like(t)
    for pitch, decay, level in partials:
        signal += level * _osc(pitch * tuning, age) * _burst(t, start, decay)
    return signal


def _kick(rng: np.random.Generator) -> np.ndarray:
    t = _time(0.52)
    pitch = rng.uniform(44, 47) + rng.uniform(118, 131) * np.exp(-t / 0.024)
    body = np.tanh(1.65 * _sweep(pitch) * np.exp(-t / 0.105))
    click = _noise(t, rng, 1700, 5400) * np.exp(-t / 0.009)
    bottom = _osc(45, t) * _burst(t, 0.017, 0.11, 0.006)
    return 0.77 * body + 0.13 * click + 0.23 * bottom


def _brush_snare(rng: np.random.Generator) -> np.ndarray:
    t = _time(0.58)
    scrape = _noise(t, rng, 680, 6200)
    brush = 0.29 * _bump(t, 0.042, 0.025) + 0.16 * _bump(t, 0.103, 0.044)
    snap = _modal(t, 0, ((181, 0.086, 0.28), (337, 0.042, 0.10), (518, 0.027, 0.05)))
    return scrape * (brush + 0.39 * _burst(t, 0.006, 0.077, 0.003)) + snap


def _rimshot(rng: np.random.Generator) -> np.ndarray:
    t = _time(0.22)
    tuning = rng.uniform(0.96, 1.04)
    shell = _modal(t, 0, ((491, 0.052, 0.43), (1008, 0.042, 0.29), (1723, 0.021, 0.15)), tuning)
    tick = _noise(t, rng, 2100, 6900) * np.exp(-t / 0.008)
    return shell + 0.27 * tick


def _shaker(rng: np.random.Generator) -> np.ndarray:
    t = _time(0.33)
    grains = np.zeros_like(t)
    for center in np.linspace(0.013, 0.145, 14):
        grains += rng.uniform(0.15, 0.9) * _bump(t, center + rng.uniform(-0.006, 0.006), 0.0035)
    grains *= np.exp(-t / 0.076)
    return 0.58 * grains * _noise(t, rng, 4000, 11500)


def _bone_tap(rng: np.random.Generator) -> np.ndarray:
    t = _time(0.28)
    tuning = rng.uniform(0.91, 1.09)
    partials = ((826, 0.081, 0.48), (1416, 0.053, 0.27), (2530, 0.029, 0.19), (3141, 0.014, 0.09))
    tap = _modal(t, 0, partials, tuning)
    tap += 0.23 * _modal(t, 0.031, partials, tuning * 1.055)
    return tap + 0.12 * _noise(t, rng, 2400, 8600) * np.exp(-t / 0.006)


def _low_tom(rng: np.random.Generator) -> np.ndarray:
    t = _time(0.72)
    base = rng.uniform(62, 66)
    body = _sweep(base + 45 * np.exp(-t / 0.058)) * _burst(t, 0, 0.18)
    overtones = _modal(t, 0, ((137, 0.153, 0.20), (238, 0.070, 0.15), (351, 0.034, 0.09)))
    knock = 0.09 * _noise(t, rng, 380, 2100) * np.exp(-t / 0.024)
    return 0.76 * body + overtones + knock


def _insect_click(rng: np.random.Generator) -> np.ndarray:
    t = _time(0.245)
    tone = _sweep(2050 + 730 * np.exp(-t / 0.018) + 120 * _osc(63, t))
    cadence = _burst(t, 0, 0.013) + 0.55 * _burst(t, rng.uniform(0.027, 0.038), 0.010)
    cadence += 0.23 * _burst(t, 0.069, 0.012)
    return cadence * (0.44 * tone + 0.28 * _noise(t, rng, 2100, 8700))


def _chain(rng: np.random.Generator) -> np.ndarray:
    t = _time(0.79)
    rattle = np.zeros_like(t)
    partials = ((1181, 0.074, 0.26), (2923, 0.063, 0.25), (4537, 0.041, 0.19), (7280, 0.019, 0.11))
    scrape = _noise(t, rng, 1000, 8400)
    for index, hit in enumerate((0.0, 0.031, 0.071, 0.126, 0.195, 0.291, 0.417)):
        start = max(0, hit + rng.uniform(-0.008, 0.008))
        strength = np.exp(-index / 4.3) * rng.uniform(0.65, 1.15)
        rattle += strength * _modal(t, start, partials, rng.uniform(0.77, 1.18))
        rattle += strength * scrape * 0.15 * _burst(t, start, 0.017)
    return rattle


def _candle_hiss(rng: np.random.Generator) -> np.ndarray:
    t = _time(0.84)
    shutter = 0.74 + 0.18 * _osc(24, t) + 0.08 * _osc(39, t)
    air = _noise(t, rng, 2400, 11300) * _burst(t, 0, 0.12, 0.027) * shutter
    pops = np.zeros_like(t)
    crackle = _noise(t, rng, 620, 4300)
    for start in rng.uniform(0.025, 0.39, 8):
        pops += rng.uniform(0.05, 0.20) * _burst(t, start, 0.009) * crackle
    return 0.51 * air + pops


def _portal_breath(rng: np.random.Generator) -> np.ndarray:
    t = _time(1.55)
    swell = _bump(t, 0.69, 0.30)
    rumble = _noise(t, rng, 65, 520)
    haze = _noise(t, rng, 450, 3900)
    descending = _sweep(380 - 278 * np.minimum(t / 1.25, 1) + 17 * _osc(7, t))
    vortex = 0.22 * descending * _bump(t, 0.82, 0.25)
    exit_pop = _modal(t, 1.01, ((105, 0.21, 0.24), (177, 0.092, 0.11), (436, 0.048, 0.07)))
    return swell * (0.39 * rumble + 0.29 * haze) + vortex + exit_pop


def _dry_leaves(rng: np.random.Generator) -> np.ndarray:
    t = _time(1.1)
    crinkle = _noise(t, rng, 1010, 7600)
    detail = _noise(t, rng, 2800, 11800)
    amount = np.zeros_like(t)
    for start in rng.uniform(0.03, 0.72, 28):
        amount += rng.uniform(0.025, 0.22) * _burst(t, start, rng.uniform(0.009, 0.037))
    shuffles = _bump(t, 0.19, 0.058) + 0.77 * _bump(t, 0.51, 0.078)
    return crinkle * amount + 0.15 * shuffles * detail


def _stone_step(rng: np.random.Generator) -> np.ndarray:
    t = _time(0.65)
    friction = _noise(t, rng, 280, 3300)
    heel = _modal(t, 0.021, ((92, 0.076, 0.46), (168, 0.049, 0.23), (379, 0.029, 0.14)))
    toe = _modal(t, 0.117, ((139, 0.057, 0.24), (293, 0.024, 0.11), (521, 0.018, 0.07)))
    return heel + toe + friction * (0.33 * _burst(t, 0.01, 0.033) + 0.16 * _burst(t, 0.103, 0.088))


def _door_creak(rng: np.random.Generator) -> np.ndarray:
    t = _time(1.65)
    rise = 168 + 286 * _bump(t, 0.56, 0.23) + 97 * _bump(t, 1.02, 0.29)
    stick = 23 * _osc(7, t) + 13 * _osc(19, t)
    freq = rise + stick + rng.uniform(-14, 14)
    squeal = _sweep(freq) + 0.29 * _sweep(freq * 2.06) + 0.13 * _sweep(freq * 3.38)
    pressure = _bump(t, 0.49, 0.19) + 0.53 * _bump(t, 0.91, 0.12)
    grind = _noise(t, rng, 210, 2400) * (0.48 + 0.38 * _osc(23, t))
    latch = _modal(t, 1.32, ((238, 0.072, 0.26), (572, 0.045, 0.12), (1470, 0.027, 0.08)))
    return pressure * (0.39 * squeal + 0.19 * grind) + latch


def _tombstone_hit(rng: np.random.Generator) -> np.ndarray:
    t = _time(1.48)
    slab = _modal(t, 0, ((66, 0.37, 0.61), (127, 0.25, 0.27), (233, 0.17, 0.15), (712, 0.071, 0.12)))
    crack = _noise(t, rng, 155, 6250)
    debris = np.zeros_like(t)
    for hit in (0.054, 0.109, 0.185, 0.292):
        start = hit + rng.uniform(-0.012, 0.012)
        debris += (0.23 - 0.32 * hit) * crack * _burst(t, start, 0.035)
    return slab + debris + 0.39 * crack * _burst(t, 0, 0.031)


def _wing_flap(rng: np.random.Generator) -> np.ndarray:
    t = _time(0.93)
    broad = _noise(t, rng, 68, 1170)
    flutter = _noise(t, rng, 730, 4800)
    movement = np.zeros_like(t)
    edge = np.zeros_like(t)
    for index, start in enumerate((0.07, 0.309, 0.517)):
        center = start + rng.uniform(-0.015, 0.015)
        weight = 1 - 0.21 * index
        movement += weight * _bump(t, center, 0.044)
        edge += weight * _bump(t, center + 0.039, 0.025)
    return 0.63 * movement * broad + 0.30 * edge * flutter


def _reverse_whisper(rng: np.random.Generator) -> np.ndarray:
    t = _time(1.38)
    near = _noise(t, rng, 460, 1250)
    far = _noise(t, rng, 1420, 3120)
    sibilant = _noise(t, rng, 4200, 9500)
    shape = _burst(t, 0.01, 0.31, 0.031)
    breaths = 0.65 + 0.35 * _osc(10, t)
    consonant = sibilant * _burst(t, 0.005, 0.091)
    throat = near * _bump(t, 0.22, 0.135) + far * _bump(t, 0.46, 0.14)
    whisper = 0.31 * consonant + breaths * 0.47 * shape * throat
    return whisper[::-1].copy()


_SOUNDS: dict[str, Callable[[np.random.Generator], np.ndarray]] = {
    "kick": _kick,
    "brush-snare": _brush_snare,
    "rimshot": _rimshot,
    "shaker": _shaker,
    "bone-tap": _bone_tap,
    "low-tom": _low_tom,
    "insect-click": _insect_click,
    "chain": _chain,
    "candle-hiss": _candle_hiss,
    "portal-breath": _portal_breath,
    "dry-leaves": _dry_leaves,
    "stone-step": _stone_step,
    "door-creak": _door_creak,
    "tombstone-hit": _tombstone_hit,
    "wing-flap": _wing_flap,
    "reverse-whisper": _reverse_whisper,
}


def render_one_shot(slug: str, variant: int) -> np.ndarray:
    """Render a deterministic alternate with clean endpoints and no normalization."""
    if variant not in (1, 2):
        raise ValueError("variant must be 1 or 2")
    rng = np.random.default_rng(zlib.crc32(slug.encode("ascii")) + variant * 1009)
    signal = _SOUNDS[slug](rng)
    signal -= np.mean(signal)
    start_samples = round(0.0015 * SR)
    end_samples = round(0.014 * SR)
    signal[:start_samples] *= np.linspace(0, 1, start_samples)
    signal[-end_samples:] *= np.linspace(1, 0, end_samples)
    return signal
