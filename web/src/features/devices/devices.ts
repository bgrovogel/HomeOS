import { Component, computed, DestroyRef, inject, signal } from "@angular/core";
import { DeviceFeed } from "./device-feed";
import {
	categoryOptions,
	connectionText,
	type DeviceEntity,
	favoriteKey,
	filterEntities,
	healthText,
} from "./device-model";

const pageSize = 36;

/** The Devices page: searchable Home Assistant states with browser favorites. */
@Component({
	selector: "homeos-devices",
	templateUrl: "./devices.html",
	styleUrl: "./devices.css",
})
export class Devices {
	protected readonly feed = inject(DeviceFeed);
	protected readonly query = signal(this.feed.pendingQuery());
	protected readonly group = signal("");
	protected readonly favoritesOnly = signal(false);
	protected readonly unavailableOnly = signal(false);
	protected readonly limit = signal(pageSize);
	protected readonly entities = computed(
		() => this.feed.snapshot()?.entities ?? [],
	);
	protected readonly connection = computed(() => {
		const snapshot = this.feed.snapshot();
		return snapshot ? connectionText(snapshot) : "";
	});
	protected readonly health = computed(() => {
		const snapshot = this.feed.snapshot();
		return snapshot ? healthText(snapshot) : "Checking…";
	});
	protected readonly options = computed(() => categoryOptions(this.entities()));
	protected readonly chips = computed(() => this.options().slice(0, 6));
	protected readonly matches = computed(() =>
		filterEntities(
			this.entities(),
			{
				query: this.query(),
				group: this.group(),
				favoritesOnly: this.favoritesOnly(),
				unavailableOnly: this.unavailableOnly(),
			},
			this.feed.favorites(),
		),
	);
	protected readonly shown = computed(() =>
		this.matches().slice(0, this.limit()),
	);
	protected readonly starred = computed(() => new Set(this.feed.favorites()));

	constructor() {
		this.feed.pendingQuery.set("");
		this.feed.watch(inject(DestroyRef));
	}

	protected key(entity: DeviceEntity) {
		return favoriteKey(entity);
	}

	protected search(value: string) {
		this.query.set(value);
		this.limit.set(pageSize);
	}

	protected choose(group: string) {
		this.group.set(group);
		this.limit.set(pageSize);
	}

	protected showMore() {
		this.limit.update((limit) => limit + pageSize);
	}
}
