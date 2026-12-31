/** Per-instance settings for widgets that also have a standalone page. */
export interface WidgetPreferences {
	/** Load one feature-owned browser preference. */
	getItem(key: string): string | null;
	/** Save a preference without changing any other widget. */
	setItem(key: string, value: string): void;
}

/** Original widgets and dedicated pages retain their pre-dashboard preferences. */
export const browserPreferences: WidgetPreferences = {
	getItem: (key) => localStorage.getItem(key),
	setItem: (key, value) => localStorage.setItem(key, value),
};
