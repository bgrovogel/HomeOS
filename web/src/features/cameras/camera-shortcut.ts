import {
	browserPreferences,
	type WidgetPreferences,
} from "../../shared/ui/widget-preferences";
export type CameraOpenMode = "live" | "snapshot";

export type CameraShortcut = Readonly<{ key: string; mode: CameraOpenMode }>;

export const openModeKey = "homeos.cameraPilot.openMode";

export function readCameraOpenMode(
	storage: WidgetPreferences = browserPreferences,
): CameraOpenMode {
	try {
		if (storage.getItem(openModeKey) === "snapshot") return "snapshot";
	} catch {
		// Default to the original behavior if browser storage is unavailable.
	}
	return "live";
}
