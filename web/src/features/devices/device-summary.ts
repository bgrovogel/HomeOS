import { Component, computed, DestroyRef, inject, input } from "@angular/core";
import { Icon } from "../../shared/ui/icon";
import type { IconName } from "../../shared/ui/icon-catalog";
import { ReadNotice } from "../../shared/ui/read-notice";
import type { WidgetContent } from "../../shared/ui/widget-content";
import { DeviceFeed } from "./device-feed";
import {
	type DeviceEntity,
	equipmentSummary,
	favoriteEntities,
	healthText,
	weatherSummary,
} from "./device-model";

const titles = {
	states: "Device states",
	favorites: "Device favorites",
	weather: "House & weather",
} as const;
type DeviceCard = keyof typeof titles;

/** An Overview card summarizing Home Assistant states, favorites or weather. */
@Component({
	selector: "homeos-device-summary",
	imports: [Icon, ReadNotice],
	templateUrl: "./device-summary.html",
	styleUrl: "./device-summary.css",
})
export class DeviceSummary {
	/** Optional display preferences for the Overview instance. */
	readonly widget = input<WidgetContent>();
	/** Chooses which Home Assistant summary the card displays. */
	readonly kind = input.required<DeviceCard>();
	protected readonly feed = inject(DeviceFeed);
	protected readonly title = computed(() => titles[this.kind()]);
	protected readonly icon = computed((): IconName => {
		if (this.kind() === "favorites") return "star";
		if (this.kind() === "weather") return "cloud";
		return "cpu";
	});
	protected readonly entities = computed(
		() => this.feed.snapshot()?.entities ?? [],
	);
	protected readonly phase = computed(() => {
		if (this.feed.unreachable())
			return this.feed.snapshot() ? "stale" : "unavailable";
		if (!this.feed.snapshot()) return "loading";
		return this.feed.snapshot()?.status === "stale" ? "stale" : "ready";
	});
	protected readonly health = computed(() => {
		const snapshot = this.feed.snapshot();
		return snapshot ? healthText(snapshot) : "";
	});
	protected readonly summary = computed(() =>
		this.kind() === "weather"
			? weatherSummary(this.entities())
			: equipmentSummary(this.entities()),
	);
	protected readonly favorites = computed(() =>
		favoriteEntities(this.entities(), this.feed.favorites()),
	);

	constructor() {
		this.feed.watch(inject(DestroyRef));
	}

	protected open(entity: DeviceEntity) {
		this.feed.pendingQuery.set(entity.name);
		window.location.hash = "devices";
	}
}
