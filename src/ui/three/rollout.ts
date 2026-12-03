// rollout.ts — Rollout_Step flags for HUD_3D (Requirements 1.2, 1.6, 1.7, 1.11, 1.12).
//
// While a flag is false, that viewport starts in DOM_HUD and opens HUD_3D only with `?hud=3d`.
// Only the separate Desktop_Rollout_Step PR (task 17) flips DESKTOP_ROLLOUT_MERGED, and only the
// Mobile_Rollout_Step PR (task 19) flips MOBILE_ROLLOUT_MERGED. No other change edits these.

/** True once the Desktop_Rollout_Step has merged (task 17). */
export const DESKTOP_ROLLOUT_MERGED = false;

/** True once the Mobile_Rollout_Step has merged (task 19). */
export const MOBILE_ROLLOUT_MERGED = false;
