import {
	afterNextRender,
	Component,
	computed,
	DestroyRef,
	type ElementRef,
	effect,
	inject,
	signal,
	viewChild,
} from "@angular/core";
import { SimulatedHome } from "../../shared/shell/simulated-home";
import { Button } from "../../shared/ui/button";
import { Card } from "../../shared/ui/card";
import { Field } from "../../shared/ui/field";
import { Icon } from "../../shared/ui/icon";
import { StatusMessage } from "../../shared/ui/status-message";
import {
	adjustTemperature,
	applyScene,
	clampZoom,
	guidedStops,
	type HomeScene,
	type HomeState,
	initialHomeState,
	litCount,
	type OrbitView,
	overviewView,
	planSize,
	rooms,
	roomView,
	setBrightness,
	stopFor,
	toggleFan,
	toggleGarage,
	toggleLight,
	toggleShades,
	topView,
	walkEntryStop,
} from "./house-model";
import type { HouseScene } from "./house-scene";

type Renderer = "loading" | "webgl" | "plan";
const planSetting = "homeos.preview.house.plan.v1";
/** Names too wide for their rooms on the 2D plan. The room list keeps them in full. */
const planNames: Partial<Record<string, string>> = {
	"Bedroom 2": "Bed 2",
	"Bedroom 3": "Bed 3",
	"Bedroom 4": "Bed 4",
};

function readPlanChoice(): boolean {
	try {
		return localStorage.getItem(planSetting) === "true";
	} catch {
		return false;
	}
}

function supportsWebgl(): boolean {
	try {
		const probe = document.createElement("canvas");
		return Boolean(probe.getContext("webgl2") ?? probe.getContext("webgl"));
	} catch {
		return false;
	}
}

@Component({
	selector: "homeos-house",
	imports: [Button, Card, Field, Icon, StatusMessage],
	templateUrl: "./house.html",
	styleUrl: "./house.css",
	host: { "(window:keydown)": "onKey($event)", "data-ready": "true" },
})
export class House {
	private readonly destroyRef = inject(DestroyRef);
	private readonly sharedHome = inject(SimulatedHome);
	private appliedSharedScene: "day" | "evening" | "off" | undefined;
	private readonly stage = viewChild.required<ElementRef<HTMLElement>>("stage");
	private readonly labelLayer =
		viewChild.required<ElementRef<HTMLElement>>("labelLayer");
	private scene: HouseScene | null = null;
	private planGoal: OrbitView = overviewView;

	protected readonly rooms = rooms;
	protected readonly planViewBox =
		`-1 -1 ${planSize.width + 2} ${planSize.depth + 2}`;
	protected readonly state = signal<HomeState>(initialHomeState());
	protected readonly selected = signal(5);
	protected readonly walking = signal(false);
	protected readonly stop = signal(0);
	protected readonly touring = signal(false);
	protected readonly labels = signal(true);
	protected readonly renderer = signal<Renderer>("loading");
	protected readonly planChosen = signal(readPlanChoice());
	protected readonly webglMissing = signal(false);
	protected readonly place = computed(
		() => guidedStops[this.stop()]?.name ?? "",
	);
	protected readonly level = computed(
		() => this.state().lights[this.selected()] ?? 0,
	);
	protected readonly lit = computed(() => litCount(this.state()));

	constructor() {
		afterNextRender(() => {
			requestAnimationFrame(() => {
				void this.start();
			});
		});
		this.destroyRef.onDestroy(() => this.stopScene());
		effect(() => {
			const scene = this.sharedHome.scene();
			const temperature = this.sharedHome.temperature();
			if (scene !== this.appliedSharedScene) {
				this.appliedSharedScene = scene;
				this.change(applyScene(this.state(), scene));
			}
			if (this.state().temperature !== temperature)
				this.change({ ...this.state(), temperature });
		});
	}

	private async start() {
		if (this.planChosen()) {
			this.renderer.set("plan");
			return;
		}
		if (!supportsWebgl()) {
			this.webglMissing.set(true);
			this.renderer.set("plan");
			return;
		}
		this.renderer.set("loading");
		try {
			const [sceneModule, , rendererModule] = await Promise.all([
				import("./house-scene"),
				import("./renderer-shaders"),
				import("./house-renderer"),
			]);
			if (this.planChosen()) return;
			this.scene = sceneModule.createHouseScene(
				this.stage().nativeElement,
				this.labelLayer().nativeElement,
				() =>
					new rendererModule.WebGLRenderer({ alpha: true, antialias: true }),
				{
					picked: (room) => this.chooseRoom(room),
					toured: (room) => this.selected.set(room),
					interrupted: () => this.touring.set(false),
				},
			);
			this.scene.update(this.state());
			this.followReducedMotion();
			this.renderer.set("webgl");
		} catch {
			this.stopScene();
			this.webglMissing.set(true);
			this.renderer.set("plan");
		}
	}

	private followReducedMotion() {
		const preference = matchMedia("(prefers-reduced-motion: reduce)");
		const apply = () => this.scene?.reduceMotion(preference.matches);
		apply();
		preference.addEventListener("change", apply);
		this.destroyRef.onDestroy(() =>
			preference.removeEventListener("change", apply),
		);
	}

	private stopScene() {
		this.scene?.dispose();
		this.scene = null;
	}

	private change(next: HomeState) {
		this.state.set(next);
		this.scene?.update(next);
	}

	private leaveWalk() {
		this.walking.set(false);
		this.scene?.leave();
	}

	private stopTour() {
		this.touring.set(false);
		this.scene?.tour(false);
	}

	private frame(view: OrbitView) {
		this.planGoal = view;
		this.scene?.frame(view);
	}

	protected chooseRoom(room: number) {
		this.leaveWalk();
		this.stopTour();
		this.selected.set(room);
		this.frame(roomView(room));
	}

	protected chooseRoomValue(value: string) {
		this.chooseRoom(Number(value));
	}

	protected overview() {
		this.leaveWalk();
		this.stopTour();
		this.frame(overviewView);
	}

	protected top() {
		this.leaveWalk();
		this.stopTour();
		this.frame(topView);
	}

	protected visit(index: number) {
		this.stopTour();
		const stop = stopFor(index);
		this.stop.set(stop.index);
		this.selected.set(stop.room);
		this.walking.set(true);
		this.scene?.walk(stop.index);
	}

	protected toggleWalk() {
		if (this.walking()) this.leaveWalk();
		else this.visit(walkEntryStop(this.selected()));
	}

	protected toggleTour() {
		this.leaveWalk();
		if (this.touring()) {
			this.stopTour();
			return;
		}
		this.touring.set(true);
		this.selected.set(5);
		this.scene?.tour(true);
	}

	protected rotate(direction: number) {
		this.stopTour();
		this.scene?.rotate(direction);
	}

	protected zoom(factor: number) {
		this.stopTour();
		this.planGoal = {
			...this.planGoal,
			size: clampZoom(this.planGoal.size * factor),
		};
		this.scene?.zoom(factor);
	}

	protected toggleLabels() {
		this.labels.update((visible) => !visible);
		this.scene?.labels(this.labels());
	}

	protected toggleLight() {
		this.change(toggleLight(this.state(), this.selected()));
	}

	protected dim(value: string) {
		this.change(setBrightness(this.state(), this.selected(), Number(value)));
	}

	protected scenePreset(scene: HomeScene) {
		this.appliedSharedScene = scene;
		this.sharedHome.applyScene(scene);
		this.change(applyScene(this.state(), scene));
	}

	protected shades() {
		this.change(toggleShades(this.state()));
		if (!this.walking()) this.visit(0);
		this.scene?.faceShades();
	}

	protected fan() {
		this.change(toggleFan(this.state()));
	}

	protected garage() {
		this.change(toggleGarage(this.state()));
	}

	protected temperature(delta: number) {
		const next = adjustTemperature(this.state(), delta);
		this.sharedHome.setTemperature(next.temperature);
		this.change(next);
	}

	protected usePlan(plan: boolean) {
		this.planChosen.set(plan);
		try {
			localStorage.setItem(planSetting, String(plan));
		} catch {
			// Storage can be blocked; the choice then lasts until reload.
		}
		this.leaveWalk();
		this.stopTour();
		if (plan) {
			this.stopScene();
			this.renderer.set("plan");
			return;
		}
		this.webglMissing.set(false);
		void this.start();
	}

	protected planName(name: string) {
		return planNames[name] ?? name;
	}

	protected planFill(room: number): string {
		const level = this.state().lights[room] ?? 0;
		return level ? "var(--hos-accent-soft)" : "var(--hos-surface-raised)";
	}

	protected planOpacity(room: number): number {
		const level = this.state().lights[room] ?? 0;
		return level ? 0.75 + level / 400 : 1;
	}

	protected onKey(event: KeyboardEvent) {
		const target = event.target;
		if (
			!this.walking() ||
			(target instanceof HTMLElement &&
				["SELECT", "INPUT", "TEXTAREA"].includes(target.tagName))
		)
			return;
		if (event.key === "Escape") this.leaveWalk();
		if (event.key === "ArrowRight") this.visit(this.stop() + 1);
		if (event.key === "ArrowLeft") this.visit(this.stop() - 1);
	}
}
