import { Component, computed, DestroyRef, inject, signal } from "@angular/core";
import { Button } from "../../shared/ui/button";
import { Card } from "../../shared/ui/card";
import { Chip } from "../../shared/ui/chip";
import { Field } from "../../shared/ui/field";
import { Icon } from "../../shared/ui/icon";
import { StatusMessage } from "../../shared/ui/status-message";
import { DeviceFeed } from "./device-feed";
import {
	categoryOptions,
	connectionText,
	type DeviceEntity,
	equipmentSummary,
	favoriteKey,
	filterEntities,
	healthText,
	isUnavailable,
} from "./device-model";

const pageSize = 36;

/** The Devices page: searchable Home Assistant states with browser favorites. */
@Component({
	selector: "homeos-devices",
	imports: [Button, Card, Chip, Field, Icon, StatusMessage],
	templateUrl: "./devices.html",
	styleUrl: "./devices.css",
})
export class Devices {
	protected readonly feed = inject(DeviceFeed);
	private readonly shortcut = this.feed.takeShortcut();
	protected readonly query = signal(this.shortcut.query ?? "");
	protected readonly group = signal("");
	protected readonly favoritesOnly = signal(false);
	protected readonly unavailableOnly = signal(
		this.shortcut.unavailableOnly ?? false,
	);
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
	protected readonly inventory = computed(() =>
		equipmentSummary(this.entities()),
	);
	protected readonly headerSummary = computed(() => {
		const snapshot = this.feed.snapshot();
		if (!snapshot) return "";
		const inventory = this.inventory();
		if (
			!this.feed.unreachable() &&
			snapshot.status === "updated" &&
			snapshot.updatedAt
		)
			return `${inventory.total} · ${inventory.detail} · refreshed ${healthText(snapshot).replace(/^Synced /, "")}`;
		return `${inventory.total} · ${inventory.detail}`;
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
	protected readonly loading = computed(
		() => this.feed.snapshot() === null && !this.feed.unreachable(),
	);
	protected readonly relink = computed(
		() => this.feed.snapshot()?.status === "relink",
	);
	protected readonly stale = computed(
		() => this.feed.snapshot()?.status === "stale",
	);
	protected readonly showHealth = computed(() => {
		const status = this.feed.snapshot()?.status;
		return (
			!this.feed.unreachable() &&
			(!status || status === "connecting" || status === "disconnected")
		);
	});

	constructor() {
		this.feed.watch(inject(DestroyRef));
	}

	protected key(entity: DeviceEntity) {
		return favoriteKey(entity);
	}

	protected readonly unavailable = isUnavailable;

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
