import { computed, signal, untracked } from "@angular/core";
import type { WidgetPreferences } from "../../shared/ui/widget-preferences";
import type { LayoutTemplate } from "./layout-templates";
import { type PanelStyle, panelStyle, readPanelStyle } from "./panel-style";

/** Stable widget type names used by existing displays. */
export const dashboardPanels = [
	"Import preview",
	"Calendar",
	"Chores today",
	"Reward points",
	"Groceries left",
	"Tonight's dinner",
	"Device states",
	"Device favorites",
	"House & weather",
	"Cameras",
] as const;
/** An available kind of Overview widget. */
export type Panel = (typeof dashboardPanels)[number];
type PanelWidth = "full" | "compact";
type PanelHeight = "auto" | "short" | "tall";

/** Display zoom presets. */
export const scaleOptions = ["90", "100", "110", "125"];
/** Dashboard gap presets. */
export const spacingOptions = ["compact", "comfortable", "spacious"];
const historyLimit = 20;
const maxDashboards = 12;
const maxWidgets = 24;
const key = "dashboards";

/** The only browser preferences each feature may save per widget. */
export type FeatureKeys = Partial<Record<Panel, readonly string[]>>;

type Tile = {
	type: Panel;
	copy: number;
	width: PanelWidth;
	height: PanelHeight;
	visible: boolean;
	style: PanelStyle;
	preferences: Record<string, string>;
};

type Dashboard = {
	id: number;
	name: string;
	tiles: Tile[];
	spacing: string;
};

/** Portable widget presentation, without feature settings or device access. */
export type SharedBoards = Array<
	Omit<Dashboard, "tiles"> & { tiles: Omit<Tile, "preferences">[] }
>;
type Library = { active: number; boards: Dashboard[] };
type EditOptions = {
	scale?: string | undefined;
	typing?: symbol | undefined;
	requireSave?: boolean;
};
type LayoutEdit = EditOptions & { previous: Library; action: string };

/** Stable control names remain available even after a custom heading changes. */
export function panelName(tile: Pick<Tile, "type" | "copy">) {
	return tile.copy ? `${tile.type} copy ${tile.copy}` : tile.type;
}

function defaultTile(type: Panel): Tile {
	return {
		type,
		copy: 0,
		width: "full",
		height: "auto",
		visible: type !== "Import preview",
		style: panelStyle(null),
		preferences: {},
	};
}

function emptyLayout(template?: LayoutTemplate) {
	if (!template) return dashboardPanels.map(defaultTile);
	const shown = new Set(template.tiles.map((tile) => tile.type));
	return [
		...template.tiles.map(({ type, width, height }) => ({
			...defaultTile(type),
			width,
			height,
			visible: true,
		})),
		...dashboardPanels
			.filter((type) => !shown.has(type))
			.map((type) => ({ ...defaultTile(type), visible: false })),
	];
}

function validName(value: unknown) {
	return (
		typeof value === "string" &&
		value.trim().length > 0 &&
		value.length <= 40 &&
		!/[\r\n\t]/.test(value)
	);
}

function restoreTile(raw: Tile, allowedKeys: FeatureKeys): Tile {
	return {
		type: raw.type,
		copy: raw.copy,
		width: raw.width === "compact" ? "compact" : "full",
		height:
			raw.height === "short" || raw.height === "tall" ? raw.height : "auto",
		visible:
			typeof raw.visible === "boolean"
				? raw.visible
				: defaultTile(raw.type).visible,
		style: panelStyle(raw.style),
		preferences: Object.fromEntries(
			(allowedKeys[raw.type] ?? []).flatMap((name) => {
				const value = raw.preferences?.[name];
				return typeof value === "string" && value.length <= 2048
					? [[name, value]]
					: [];
			}),
		),
	};
}

function restoreBoard(board: Dashboard, allowedKeys: FeatureKeys): Dashboard {
	if (
		!Number.isSafeInteger(board.id) ||
		board.id < 0 ||
		!validName(board.name) ||
		!Array.isArray(board.tiles) ||
		board.tiles.length > maxWidgets
	)
		throw Error("Invalid dashboard");
	const widgets = new Map<string, Tile>();
	for (const raw of board.tiles) {
		if (
			!dashboardPanels.includes(raw.type) ||
			!Number.isSafeInteger(raw.copy) ||
			raw.copy < 0 ||
			raw.copy > maxWidgets
		)
			throw Error("Invalid widget");
		const tile = restoreTile(raw, allowedKeys);
		if (widgets.has(panelName(tile))) throw Error("Duplicate widget identity");
		widgets.set(panelName(tile), tile);
	}
	for (const type of dashboardPanels) {
		if (!widgets.has(type)) widgets.set(type, defaultTile(type));
	}
	if (widgets.size > maxWidgets) throw Error("Too many widgets");
	return {
		id: board.id,
		name: board.name.trim(),
		tiles: [...widgets.values()],
		spacing: spacingOptions.includes(board.spacing)
			? board.spacing
			: "comfortable",
	};
}

function restore(saved: string, allowedKeys: FeatureKeys): Library {
	const value = JSON.parse(saved) as Library;
	if (
		!Array.isArray(value?.boards) ||
		!value.boards.length ||
		value.boards.length > maxDashboards
	)
		throw Error("Invalid dashboard list");
	const boards = value.boards.map((board) => restoreBoard(board, allowedKeys));
	if (
		new Set(boards.map((board) => board.id)).size !== boards.length ||
		new Set(boards.map((board) => board.name.toLowerCase())).size !==
			boards.length
	)
		throw Error("Conflicting dashboards");
	return {
		boards,
		active:
			boards.find((board) => board.id === value.active)?.id ??
			boards[0]?.id ??
			0,
	};
}

function presentation(boards: Dashboard[]): SharedBoards {
	return boards.map((board) => ({
		id: board.id,
		name: board.name,
		spacing: board.spacing,
		tiles: board.tiles.map((tile) => ({
			type: tile.type,
			copy: tile.copy,
			visible: tile.visible,
			width: tile.width,
			height: tile.height,
			style: tile.style,
		})),
	}));
}

/** Rebuild the portable view using the local limits and appearance validators. */
export function normalizeLayouts(source: string) {
	const restored = restore(source, {});
	return { active: restored.active, boards: presentation(restored.boards) };
}

function legacyLayout(read: (key: string) => string | null): Dashboard {
	const order = read("panelOrder")?.split(",") ?? [read("firstPanel")];
	const requested = new Set([...order, ...dashboardPanels]);
	const tiles = [...requested]
		.flatMap((name) => dashboardPanels.filter((type) => type === name))
		.map((type) => {
			const tile = defaultTile(type);
			const visible = read("visible." + type);
			const height = read("height." + type);
			if (visible !== null) tile.visible = visible === "true";
			tile.width = read("width." + type) === "compact" ? "compact" : "full";
			if (height === "short" || height === "tall") tile.height = height;
			tile.style = readPanelStyle(read("style." + type));
			return tile;
		});
	const spacing = read("spacing") ?? "";
	return {
		id: 0,
		name: "Overview",
		tiles,
		spacing: spacingOptions.includes(spacing) ? spacing : "comfortable",
	};
}

/** Named Overview layouts for a single display. Writes one validated snapshot per edit. */
export class Dashboards {
	private readonly state;
	// Boards and tiles are replaced on edit. Their mutable filters stay local and current.
	private readonly history = signal<LayoutEdit[]>([]);
	/** Describe the most recent reversible edit in this display session. */
	readonly undoLabel = computed(() => this.history().at(-1)?.action ?? "");
	private lastSaved: string | null;
	/** Prevent an outdated tab from replacing newer display preferences. */
	readonly conflict = signal(false);
	private readonly stores = new WeakMap<
		Tile["preferences"],
		WidgetPreferences
	>();
	/** Use session defaults if saved layouts could not be read. */
	readonly recovered = signal(false);
	/** Names and identities in creation order. */
	readonly boards;
	/** Layout currently selected for this browser. */
	readonly active;
	/** Whether an extra copy fits in the active layout. */
	readonly canDuplicate;
	/** User-facing status from the last layout operation. */
	readonly notice = signal("");

	/** Load existing UI-02 preferences until this display first saves a dashboard. */
	constructor(
		private readonly read: (key: string) => string | null,
		private readonly save: (
			key: string,
			value: string,
			broadcast: boolean,
		) => boolean,
		private readonly featureKeys: FeatureKeys,
		private readonly legacy = true,
		private readonly savedLayout?: () => void,
	) {
		const saved = read(key);
		this.lastSaved = saved;
		let library: Library | undefined;
		if (saved !== null) {
			try {
				library = restore(saved, featureKeys);
			} catch {
				this.recovered.set(true);
			}
		}
		this.state = signal(
			library ?? {
				active: 0,
				boards: [legacyLayout(this.legacy ? read : () => null)],
			},
		);
		this.boards = computed(() => this.state().boards);
		this.active = computed(() => {
			const board =
				this.boards().find((item) => item.id === this.state().active) ??
				this.boards()[0];
			if (!board) throw Error("A display requires at least one dashboard");
			return board;
		});
		this.canDuplicate = computed(() => this.active().tiles.length < maxWidgets);
	}

	private commit(
		boards: Dashboard[],
		action: string,
		active = this.active().id,
		options: EditOptions = {},
	) {
		const previous = this.state();
		this.state.set({ active, boards });
		this.persist(true);
		// Do not report creation or restore as complete after a failed or conflicting save.
		if (options.requireSave && (this.conflict() || this.recovered())) {
			this.state.set(previous);
			return false;
		}
		// Continue publishing live previews, but keep a single entry for one focused heading.
		if (!options.typing || this.history().at(-1)?.typing !== options.typing) {
			const edit = { previous, action, ...options };
			this.history.update((history) => [
				...history.slice(1 - historyLimit),
				edit,
			]);
		}
		return true;
	}

	/** Restore one layout edit and return the display zoom captured by a reset, if any. */
	undo() {
		const history = this.history();
		const edit = history.at(-1);
		if (!edit || !this.writable()) return;
		this.history.set(history.slice(0, -1));
		this.state.set(edit.previous);
		this.persist(true);
		this.notice.set(`Undid ${edit.action}.`);
		return edit.scale;
	}

	/** Publish layout and appearance only. Never serialize a widget's browser preferences. */
	share(): SharedBoards {
		return presentation(this.boards());
	}

	/** Record sync progress without sending another edit. */
	checkpoint() {
		this.persist(false, true);
	}

	/** Validate incoming layouts and retain matching local filters before changing any state. */
	prepare(boards: unknown, active = this.active().id) {
		const incoming = restore(JSON.stringify({ boards, active }), {});
		for (const board of incoming.boards) {
			const local = this.boards().find(
				(candidate) => candidate.id === board.id,
			);
			for (const tile of board.tiles) {
				const same = local?.tiles.find(
					(item) => item.type === tile.type && item.copy === tile.copy,
				);
				if (same) tile.preferences = same.preferences;
			}
		}
		return incoming;
	}

	/** Install a validated revision with the display's original settings. */
	receive(incoming: Library) {
		this.history.set([]);
		this.state.set(incoming);
		this.persist(false, true);
	}

	/** Restore a reviewed dashboard collection as one undoable layout edit. */
	restoreBackup(input: { boards: SharedBoards; active: number }) {
		const next = this.prepare(input.boards, input.active);
		const saved = this.commit(next.boards, "restore", next.active, {
			requireSave: true,
		});
		if (!saved)
			return "Restore failed. Review browser storage and reload before retrying.";
		this.notice.set(
			"Restored " +
				next.boards.length +
				(next.boards.length === 1 ? " dashboard." : " dashboards."),
		);
		return "";
	}

	private writable() {
		if (this.recovered() || this.conflict()) return false;
		if (this.read(key) === this.lastSaved) return true;
		this.conflict.set(true);
		return false;
	}

	private persist(broadcast = false, metadata = false) {
		if (!this.writable()) return;
		const snapshot = JSON.stringify(this.state());
		if (!metadata && snapshot === this.lastSaved) return;
		if (!this.save(key, snapshot, broadcast)) {
			this.conflict.set(true);
			return;
		}
		this.lastSaved = snapshot;
		if (broadcast && this.savedLayout) untracked(() => this.savedLayout?.());
	}

	private replace(board: Dashboard, action: string, options: EditOptions = {}) {
		if (
			!options.scale &&
			JSON.stringify(board) === JSON.stringify(this.active())
		)
			return;
		this.commit(
			this.boards().map((item) => (item.id === board.id ? board : item)),
			action,
			board.id,
			options,
		);
	}

	/** Switch without changing navigation, household data or camera authorization. */
	select(id: number) {
		if (!this.boards().some((board) => board.id === id)) return;
		if (id === this.active().id) return;
		this.history.set([]);
		this.state.set({ active: id, boards: this.boards() });
		this.persist();
		this.notice.set("");
	}

	/** Create from defaults or a preset, copy the current dashboard, or change its name. */
	name(
		operation: "create" | "copy" | "rename" | LayoutTemplate,
		value: string,
	) {
		const name = value.trim();
		const current = this.active();
		if (!validName(name))
			return "Enter a dashboard name of 1 to 40 characters.";
		if (
			this.boards().some(
				(board) =>
					(operation !== "rename" || board.id !== current.id) &&
					board.name.toLowerCase() === name.toLowerCase(),
			)
		)
			return "Choose a different dashboard name.";
		if (operation === "rename") {
			this.replace({ ...current, name }, "rename");
		} else {
			if (this.boards().length >= maxDashboards)
				return "This display has reached its limit of 12 dashboards.";
			let id = 1;
			while (this.boards().some((board) => board.id === id)) id++;
			const copy = operation === "copy";
			const tiles = copy
				? current.tiles.map((tile) => this.clone(tile))
				: emptyLayout(typeof operation === "object" ? operation : undefined);
			const saved = this.commit(
				[
					...this.boards(),
					{ id, name, tiles, spacing: copy ? current.spacing : "comfortable" },
				],
				copy ? "dashboard copy" : "new dashboard",
				id,
				{ requireSave: typeof operation === "object" },
			);
			if (!saved)
				return "Could not save this dashboard. Keep the name, check browser storage and reload.";
		}
		this.notice.set(name + " selected.");
		return "";
	}

	/** Delete only the selected layout after confirmation. Keep at least one. */
	remove() {
		const boards = this.boards().filter((board) => board !== this.active());
		const first = boards[0];
		if (!first) return;
		this.commit(boards, "deletion", first.id);
		this.notice.set("Dashboard deleted.");
	}

	/** Keep the display's existing widget settings for its original instances. */
	private usesLegacy(tile: Tile) {
		return this.legacy && this.active().id === 0 && tile.copy === 0;
	}

	private clone(tile: Tile) {
		const preferences = { ...tile.preferences };
		if (this.usesLegacy(tile)) {
			for (const name of this.featureKeys[tile.type] ?? []) {
				try {
					const raw = localStorage.getItem(name);
					if (raw !== null && raw.length <= 2048) preferences[name] = raw;
				} catch {
					// Display-only settings remain usable with storage turned off.
				}
			}
		}
		return { ...tile, style: { ...tile.style }, preferences };
	}

	/** Bind copied filters and camera pins to this exact instance. */
	preferences(tile: Tile): WidgetPreferences | undefined {
		if (this.usesLegacy(tile)) return undefined;
		const existing = this.stores.get(tile.preferences);
		if (existing) return existing;
		const store: WidgetPreferences = {
			getItem: (name) => tile.preferences[name] ?? null,
			setItem: (name, value) => {
				if (
					!this.featureKeys[tile.type]?.includes(name) ||
					tile.preferences[name] === value
				)
					return;
				tile.preferences[name] = value;
				this.persist();
			},
		};
		this.stores.set(tile.preferences, store);
		return store;
	}

	/** Insert a visible independent copy immediately after its source. */
	duplicate(name: string) {
		const board = this.active();
		const source = board.tiles.find((tile) => panelName(tile) === name);
		if (!source || !this.canDuplicate()) return;
		let copy = 1;
		while (
			board.tiles.some(
				(tile) => tile.type === source.type && tile.copy === copy,
			)
		)
			copy++;
		const twin = { ...this.clone(source), copy, visible: true };
		const tiles = [...board.tiles];
		tiles.splice(board.tiles.indexOf(source) + 1, 0, twin);
		this.replace({ ...board, tiles }, "duplication");
		this.notice.set(panelName(twin) + " added.");
		return panelName(twin);
	}

	/** Remove a copy while preserving the original and its source data. */
	discard(name: string) {
		const board = this.active();
		const tiles = board.tiles.filter(
			(tile) => !tile.copy || panelName(tile) !== name,
		);
		if (tiles.length === board.tiles.length) return;
		this.replace({ ...board, tiles }, "removal");
		this.notice.set(name + " removed.");
	}

	/** Update only the matching instance, preserving panel order. */
	update(
		name: string,
		patch: Partial<Pick<Tile, "visible" | "width" | "height" | "style">>,
		typing?: symbol,
	) {
		const board = this.active();
		this.replace(
			{
				...board,
				tiles: board.tiles.map((tile) =>
					panelName(tile) === name ? { ...tile, ...patch } : tile,
				),
			},
			patch.style
				? "appearance"
				: patch.visible !== undefined
					? "visibility"
					: "resize",
			{ typing },
		);
	}

	/** Reveal all hidden widgets as a single reversible action. */
	revealAll(hidden: readonly string[]) {
		const board = this.active();
		this.replace(
			{
				...board,
				tiles: board.tiles.map((tile) =>
					hidden.includes(panelName(tile)) ? { ...tile, visible: true } : tile,
				),
			},
			"show all",
		);
	}

	/** Restore the active board without modifying other dashboards. */
	reset(scale?: string) {
		this.replace(
			{
				...this.active(),
				tiles: emptyLayout(),
				spacing: "comfortable",
			},
			"reset",
			{ scale: scale === "100" ? undefined : scale },
		);
		this.notice.set("Dashboard layout reset.");
	}

	/** Apply spacing to this layout only. */
	space(value: string) {
		if (spacingOptions.includes(value))
			this.replace({ ...this.active(), spacing: value }, "spacing");
	}

	/** Move a widget to its one-based position in this dashboard. */
	move(name: string, position: number, available: readonly string[]) {
		const target = available[position - 1];
		if (!target || target === name) return;
		const tiles = [...this.active().tiles];
		const destination = tiles.findIndex((tile) => panelName(tile) === target);
		const index = tiles.findIndex((tile) => panelName(tile) === name);
		if (index < 0 || destination < 0) return;
		const [tile] = tiles.splice(index, 1);
		if (!tile) return;
		tiles.splice(destination, 0, tile);
		this.replace({ ...this.active(), tiles }, "move");
	}
}
