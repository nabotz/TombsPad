// Injected stylesheet for TombsPad's Spooky Smoked Glass HUD over the full-screen 3D canvas.
// Guided by MengTo's design-glass-game-hud ("text outward" contrast, non-blocking overlay),
// taste-skill (high visual density, clean tabular typography), and Uizze (distinct states).

const STYLE_ID = 'tp-toolbar-style';

const CSS = `
*, *::before, *::after {
  box-sizing: border-box;
}
.tp-root {
  margin: 0;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  background: #090614;
  color: #f3ecff;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace;
  font-size: 12px;
  -webkit-font-smoothing: antialiased;
}
/* Full-viewport 3D stage */
.tp-stage {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #090614;
}
/* Non-blocking HUD overlay wrapper: clicks pass through empty areas straight to Three.js */
.tp-hud-overlay {
  position: fixed;
  inset: 0;
  z-index: 20;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 12px 14px;
  gap: 8px;
}
.tp-glass {
  pointer-events: auto;
  background: rgba(13, 9, 25, 0.78);
  backdrop-filter: blur(16px) saturate(135%);
  -webkit-backdrop-filter: blur(16px) saturate(135%);
  border: 1px solid rgba(176, 136, 255, 0.24);
  box-shadow:
    inset 0 1px 0 rgba(255, 152, 68, 0.22),
    0 14px 36px rgba(0, 0, 0, 0.65);
  border-radius: 10px;
}
/* Top floating header & transport bar */
.tp-top-row {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.tp-top-hud {
  width: min(100%, 1240px);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 12px;
  padding: 6px 11px;
}
.tp-brand-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}
.tp-brand {
  margin: 0;
  font-family: 'Palatino Linotype', 'Book Antiqua', Georgia, serif;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: #fff2de;
  text-shadow: 0 0 14px rgba(255, 107, 0, 0.45);
}
.tp-beat-led {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #3e3461;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.14);
  transition: transform 80ms ease-out, background 80ms ease-out, box-shadow 80ms ease-out;
}
.tp-beat-led[data-pulse='on'] {
  background: #00ff41;
  transform: scale(1.28);
  box-shadow: 0 0 10px #00ff41;
}
.tp-state-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 10px;
  letter-spacing: 0.03em;
  background: rgba(27, 20, 48, 0.88);
  border: 1px solid rgba(176, 136, 255, 0.25);
  color: #c8bde6;
}
.tp-state-pill[data-tone='loading'] {
  color: #ffd166;
  border-color: rgba(255, 209, 102, 0.45);
}
.tp-state-pill[data-tone='ready'] {
  color: #7dff9c;
  border-color: rgba(0, 255, 65, 0.42);
}
.tp-state-pill[data-tone='fallback'] {
  color: #82e3ff;
  border-color: rgba(0, 207, 255, 0.42);
}
/* Interactive controls inside glass HUD */
.tp-hud-overlay button,
.tp-hud-overlay select,
.tp-start-card button {
  font: inherit;
  color: #f3ecff;
  background: rgba(28, 22, 50, 0.86);
  border: 1px solid rgba(154, 132, 220, 0.28);
  border-radius: 6px;
  padding: 4px 8px;
  cursor: pointer;
  transition: border-color 120ms ease, background 120ms ease, transform 80ms ease;
}
.tp-hud-overlay button:hover,
.tp-hud-overlay select:hover,
.tp-start-card button:hover {
  border-color: rgba(255, 148, 64, 0.65);
  background: rgba(39, 30, 68, 0.95);
}
.tp-hud-overlay button:active,
.tp-start-card button:active {
  transform: translateY(1px);
}
.tp-hud-overlay button[aria-pressed='true'] {
  background: #ff6b00;
  border-color: #ff8c38;
  color: #100918;
  font-weight: 700;
  box-shadow: 0 0 12px rgba(255, 107, 0, 0.35);
}
.tp-hud-overlay button:focus-visible,
.tp-hud-overlay select:focus-visible,
.tp-hud-overlay input:focus-visible,
.tp-start-card button:focus-visible {
  outline: 2px solid #00cfff;
  outline-offset: 2px;
}
.tp-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}
.tp-label {
  color: #a699cc;
  font-size: 11px;
  margin-right: 2px;
}
.tp-range-wrap {
  display: flex;
  align-items: center;
  gap: 5px;
  color: #dcd3f6;
}
.tp-range-wrap input[type='range'] {
  width: 72px;
  accent-color: #ff6b00;
  cursor: pointer;
}
.tp-bpm-val {
  min-width: 54px;
  color: #ffad66;
  font-variant-numeric: tabular-nums;
}
.tp-play-btn[aria-pressed='true'] {
  background: #00e63c;
  border-color: #54ff80;
  color: #09140c;
  box-shadow: 0 0 14px rgba(0, 255, 65, 0.35);
}
.tp-primary-cta {
  background: #ff6b00 !important;
  border-color: #ff9442 !important;
  color: #12091d !important;
  font-weight: 700;
  box-shadow: 0 0 16px rgba(255, 107, 0, 0.36);
}
/* Status / Error / Empty / Success glass toast pill */
.tp-toast {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: min(92vw, 680px);
  padding: 5px 11px;
  border-radius: 999px;
  font-size: 11px;
  background: rgba(14, 10, 26, 0.84);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(176, 136, 255, 0.28);
  color: #dfd6f8;
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.5);
}
.tp-toast[hidden] {
  display: none;
}
.tp-toast[data-tone='error'] {
  border-color: rgba(255, 45, 95, 0.65);
  color: #ff9cb4;
}
.tp-toast[data-tone='success'] {
  border-color: rgba(0, 255, 65, 0.5);
  color: #9effb8;
}
.tp-toast[data-tone='empty'] {
  border-color: rgba(255, 148, 64, 0.48);
  color: #ffcf9e;
}
/* Bottom floating tool dock & collapsible 4-channel mixer */
.tp-bottom-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.tp-dock {
  width: min(100%, 1240px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.tp-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px 8px;
  padding: 6px 10px;
}
.tp-toolbar button {
  padding: 3px 6px;
}
.tp-divider {
  width: 1px;
  height: 18px;
  background: rgba(176, 136, 255, 0.2);
}
.tp-toolbar .tp-swatch {
  width: 19px;
  height: 19px;
  padding: 0;
  border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.35);
}
.tp-toolbar .tp-swatch[aria-pressed='true'] {
  box-shadow:
    0 0 0 2px #0d0919,
    0 0 0 4px #ffffff,
    0 0 12px rgba(255, 255, 255, 0.45);
}
.tp-mixer {
  display: grid;
  grid-template-columns: repeat(4, minmax(180px, 1fr));
  gap: 8px;
  padding: 8px 12px 10px;
  border-top: 1px solid rgba(176, 136, 255, 0.16);
  background: rgba(9, 6, 18, 0.62);
}
.tp-mixer[hidden] {
  display: none;
}
.tp-ch-card {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 6px 8px;
  background: rgba(22, 16, 40, 0.85);
  border: 1px solid rgba(164, 134, 232, 0.2);
  border-left: 3px solid var(--tp-ch-accent, #ff6b00);
  border-radius: 7px;
}
.tp-ch-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.tp-ch-title-wrap {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}
.tp-ch-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--tp-ch-accent, #ff6b00);
  box-shadow: 0 0 8px var(--tp-ch-accent, #ff6b00);
  flex: none;
}
.tp-ch-title {
  font-weight: 700;
  color: #f6f1ff;
}
.tp-ch-badge {
  font-size: 9px;
  padding: 1px 4px;
  border-radius: 3px;
  background: rgba(38, 30, 66, 0.9);
  color: #b8addb;
  border: 1px solid rgba(164, 134, 232, 0.28);
}
.tp-ch-badge[data-kind='sample'] { color: #5ce1ff; border-color: rgba(0, 207, 255, 0.45); }
.tp-ch-badge[data-kind='kit'] { color: #ff8bc9; border-color: rgba(255, 105, 180, 0.45); }
.tp-ch-badge[data-kind='synth'] { color: #67ff8e; border-color: rgba(0, 255, 65, 0.45); }
.tp-ch-actions { display: flex; align-items: center; gap: 3px; }
.tp-ch-btn { padding: 1px 6px; font-size: 11px; line-height: 1.3; }
.tp-ch-mute[aria-pressed='true'] { background: #ff0040; border-color: #ff4573; color: #fff; }
.tp-ch-solo[aria-pressed='true'] { background: #ffdf2b; border-color: #ffe96b; color: #12091d; }
.tp-ch-select-row { display: flex; align-items: center; gap: 4px; }
.tp-ch-select { flex: 1 1 auto; min-width: 0; font-size: 11px; padding: 2px 5px; }
.tp-ch-oct { flex: none; width: 46px; font-size: 11px; padding: 2px 4px; }
.tp-ch-kittag {
  flex: none;
  font-size: 10px;
  padding: 2px 5px;
  border-radius: 4px;
  background: rgba(58, 22, 54, 0.85);
  color: #ffa6d6;
  border: 1px solid rgba(255, 105, 180, 0.45);
}
.tp-ch-sliders { display: flex; align-items: center; gap: 8px; }
.tp-ch-slider {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1 1 0;
  color: #a99ed1;
  font-size: 10px;
}
.tp-ch-slider input[type='range'] {
  width: 100%;
  min-width: 40px;
  accent-color: var(--tp-ch-accent, #ff6b00);
  cursor: pointer;
}
/* World-anchored 3D critter inspector popover */
.tp-popover {
  position: fixed;
  z-index: 25;
  width: 244px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tp-popover[hidden] {
  display: none;
}
.tp-popover-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.tp-popover-title {
  font-weight: 700;
  color: #fff2de;
}
.tp-popover-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.tp-popover-dirs {
  display: flex;
  gap: 3px;
}
.tp-popover-dirs button {
  padding: 2px 6px;
}
/* Start card welcome overlay over live 3D graveyard */
.tp-start-backdrop {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: radial-gradient(circle at center, rgba(16, 10, 32, 0.42), rgba(7, 4, 14, 0.78));
  pointer-events: auto;
}
.tp-start-backdrop[hidden] {
  display: none;
}
.tp-start-card {
  width: min(100%, 460px);
  padding: 22px 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  text-align: left;
}
.tp-start-card h1 {
  margin: 0;
  font-family: 'Palatino Linotype', 'Book Antiqua', Georgia, serif;
  font-size: 26px;
  letter-spacing: 0.06em;
  color: #fff2de;
  text-shadow: 0 0 18px rgba(255, 107, 0, 0.45);
}
.tp-start-sub {
  margin: 0;
  line-height: 1.5;
  color: #d6ccf0;
}
.tp-steps-strip {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.tp-step-chip {
  padding: 8px 9px;
  border-radius: 7px;
  background: rgba(24, 18, 44, 0.88);
  border: 1px solid rgba(176, 136, 255, 0.22);
  color: #e6ddff;
  font-size: 11px;
  line-height: 1.35;
}
.tp-step-num {
  display: block;
  color: #ffad66;
  font-size: 10px;
  font-weight: 700;
  margin-bottom: 2px;
}
.tp-start-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.tp-start-actions button {
  padding: 8px 14px;
  font-size: 12px;
}
@media (max-width: 980px) {
  .tp-mixer { grid-template-columns: repeat(2, minmax(150px, 1fr)); }
}
@media (max-width: 640px) {
  .tp-hud-overlay { padding: 8px; }
  .tp-top-hud { padding: 6px 8px; gap: 6px; }
  .tp-range-wrap input[type='range'] { width: 54px; }
  .tp-mixer { grid-template-columns: 1fr; max-height: 28vh; overflow-y: auto; }
  .tp-steps-strip { grid-template-columns: 1fr; }
  .tp-divider { display: none; }
}
`;

export function injectSpookyHudStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}
