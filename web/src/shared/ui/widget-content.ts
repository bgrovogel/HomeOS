import type { IconName } from "./icon-catalog";

/** Presentation overrides passed to the Overview version of a feature. */
export interface WidgetContent {
	/** Plain text heading, with a blank value restoring the feature title. */
	readonly heading: string;
	/** Empty uses the widget's built-in mark. */
	readonly icon: IconName | "";
	/** Controls only the primary action on the summary. */
	readonly action: string;
}
