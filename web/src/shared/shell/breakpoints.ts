/** Phone layout is used below 900 CSS pixels, including 430×932. */
export const PHONE_MAX_PX = 899;
/** Wall layout starts at 900 CSS pixels and is tested at 1280×800. */
export const WALL_MIN_PX = 900;
/** Wall layout ends at 1399 CSS pixels. */
export const WALL_MAX_PX = 1399;
/** Desktop layout starts at 1400 CSS pixels and is tested at 1600×1000. */
export const DESKTOP_MIN_PX = 1400;

/** Documented Direction D breakpoint set used by the shell and its tests. */
export const SHELL_BREAKPOINTS = {
	phone: { maxPx: PHONE_MAX_PX },
	wall: { minPx: WALL_MIN_PX, maxPx: WALL_MAX_PX },
	desktop: { minPx: DESKTOP_MIN_PX },
} as const;

/** The three Direction D shell layouts. */
export type ShellLayout = "phone" | "wall" | "desktop";

/** Maps a viewport width onto the documented phone, wall or desktop layout. */
export function layoutForWidth(width: number): ShellLayout {
	if (width <= PHONE_MAX_PX) return "phone";
	if (width <= WALL_MAX_PX) return "wall";
	return "desktop";
}
