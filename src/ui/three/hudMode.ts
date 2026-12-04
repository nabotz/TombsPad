// hudMode.ts — startup choice between DOM_HUD and HUD_3D.
// Pure functions only: no DOM globals (`location`, `window`), no Three.js. The caller passes the
// query string and the viewport width (Requirement 22.1).
//
// The development preview defaults to HUD_3D and accepts ?hud=dom for comparison.
// Production uses the viewport's rollout state (Requirements 1.2, 1.3, 1.9, 1.12, 1.14):
// - While the Rollout_Step for the current viewport is unmerged, HUD_3D opens only when the query
//   string carries `hud=3d`. The opt-out flag does not apply yet: the design defines opt-out only
//   "after the Rollout_Step", so `?hud=3d` wins over `optedOut` here.
// - Once that viewport's Rollout_Step is merged, HUD_3D is the default unless the user opted out;
//   opt-out wins over both the rollout default and `?hud=3d`.
// - Desktop and mobile are gated separately, so a merged desktop step never changes the mobile
//   default (Requirement 1.12).
//
// Choices the design leaves open, fixed here:
// - Production ignores `hud` values other than `3d`.
// - The match is exact and case-sensitive after URLSearchParams decoding (`hud=3D` does not count,
//   `hud=%33d` does). If `hud` appears several times, any `hud=3d` entry counts.
// - Only the query string is read. Anything from the first `#` on (the `#v1` Share hash) is
//   dropped, so `#hud=3d` never opts in (Requirement 1.13).

export type ViewportClass = 'mobile' | 'desktop';

export interface RolloutState {
  readonly desktopMerged: boolean;
  readonly mobileMerged: boolean;
  readonly optedOut: boolean;
}

/** Viewports at or above this CSS width use the desktop layout; matches `toolbar.ts` (850px). */
export const DESKTOP_MIN_WIDTH = 850;

/** `>= 850` CSS px is desktop; anything else, including a non-finite width, is mobile. */
export function viewportClass(widthCssPx: number): ViewportClass {
  return Number.isFinite(widthCssPx) && widthCssPx >= DESKTOP_MIN_WIDTH ? 'desktop' : 'mobile';
}

function hudParams(search: string): string[] {
  const hashAt = search.indexOf('#');
  const query = hashAt === -1 ? search : search.slice(0, hashAt);
  return new URLSearchParams(query).getAll('hud');
}

/** True when the query string (with or without a leading `?`) carries `hud=3d`. */
export function hasHudParam(search: string): boolean {
  return hudParams(search).includes('3d');
}

/**
 * Resolve the startup view. ?hud=3d forces HUD_3D while a Rollout_Step is unmerged; otherwise the
 * viewport's Rollout_Step default decides, and an opt-out after rollout starts DOM_HUD.
 * (Requirements 1.2, 1.3, 1.9, 1.12, 1.14)
 */
export function resolveHudView(
  search: string,
  viewport: ViewportClass,
  rollout: RolloutState,
  developmentPreview = false,
): 'dom' | '3d' {
  if (developmentPreview) return hudParams(search).includes('dom') ? 'dom' : '3d';
  const merged = viewport === 'desktop' ? rollout.desktopMerged : rollout.mobileMerged;
  if (!merged) return hasHudParam(search) ? '3d' : 'dom';
  return rollout.optedOut ? 'dom' : '3d';
}
