import { Component, computed, DestroyRef, inject, signal } from "@angular/core";
import * as v from "valibot";
import { hosting } from "../../core/hosting";
import { followToday, householdDay, whileVisible } from "../../core/live";
import { ReadState } from "../../core/read-state";
import { Button } from "../../shared/ui/button";
import { Card } from "../../shared/ui/card";
import { Chip } from "../../shared/ui/chip";
import { Dialog } from "../../shared/ui/dialog";
import { Field } from "../../shared/ui/field";
import { Icon } from "../../shared/ui/icon";
import { ReadNotice } from "../../shared/ui/read-notice";
import { StatusMessage } from "../../shared/ui/status-message";
import {
	type Cookbook,
	filterRecipes,
	planDinner,
	type Recipe,
	removeRecipe,
	reviewNote,
	saveRecipe,
	shiftDay,
} from "./meal-model";
import { prepareRecipePhoto } from "./recipe-photo";

const endpoint = "/api/v1/household/cookbook";
const recipeShape = v.object({
	name: v.string(),
	serves: v.number(),
	ingredients: v.string(),
	method: v.string(),
	photo: v.nullable(v.string()),
	favorite: v.boolean(),
});
const mealShape = v.object({
	day: v.string(),
	name: v.string(),
	portions: v.nullable(v.number()),
});
const cookbookShape = v.object({
	recipes: v.array(recipeShape),
	meals: v.array(mealShape),
});
const reviewShape = v.object({
	nights: v.number(),
	missing: v.array(v.string()),
	lines: v.array(
		v.object({ name: v.string(), uses: v.number(), listed: v.boolean() }),
	),
});
type Review = v.InferOutput<typeof reviewShape> & { note: string };
type Draft = { original: string | null; recipe: Recipe };

@Component({
	selector: "homeos-meals",
	imports: [ReadNotice, Button, Card, Chip, Dialog, Field, Icon, StatusMessage],
	templateUrl: "./meals.html",
	styleUrl: "./meals.css",
})
export class Meals {
	private readonly today = householdDay(
		inject(hosting)?.profile === "Development",
	);
	protected readonly cookbook = signal<Cookbook | null>(null);
	protected readonly start = signal(this.today());
	protected readonly selected = signal(this.today());
	protected readonly query = signal("");
	protected readonly favoritesOnly = signal(false);
	protected readonly planning = signal<string | null>(null);
	protected readonly planName = signal("");
	protected readonly planPortions = signal(4);
	protected readonly scaled = signal("");
	protected readonly review = signal<Review | null>(null);
	protected readonly draft = signal<Draft | null>(null);
	protected readonly removing = signal<string | null>(null);
	protected readonly busy = signal(false);
	protected readonly readStatus = new ReadState();
	// An unchanged revision cannot tell two overlapping polls apart.
	private refreshVersion = 0;
	protected readonly error = signal("");
	protected readonly days = computed(() =>
		Array.from({ length: 7 }, (_, index) => shiftDay(this.start(), index)),
	);
	protected readonly weekRange = computed(() => {
		const days = this.days();
		const first = days[0];
		const last = days[6];
		if (!first || !last) return "";
		return `${this.dayLabel(first)} – ${this.dayLabel(last)}`;
	});
	protected readonly visibleRecipes = computed(() =>
		filterRecipes(
			this.cookbook()?.recipes ?? [],
			this.query(),
			this.favoritesOnly(),
		),
	);
	private readonly revision = signal("");
	private readonly groceryRevision = signal("");
	private readonly lifecycle = new AbortController();
	private previewRequest: AbortController | undefined;

	constructor() {
		inject(DestroyRef).onDestroy(() => this.lifecycle.abort());
		void this.reload();
		followToday(this.today, this.start, this.selected);
		whileVisible(() => void this.refresh());
	}

	/** An open editor or review keeps the version it was opened from. */
	protected editingNow() {
		return Boolean(
			this.busy() ||
				this.draft() ||
				this.planning() ||
				this.review() ||
				this.removing(),
		);
	}

	private async refresh() {
		if (this.editingNow()) return;
		const seen = this.revision();
		const request = ++this.refreshVersion;
		const current = () =>
			request === this.refreshVersion &&
			this.revision() === seen &&
			!this.editingNow();
		try {
			await this.read(current);
		} catch {
			if (!this.lifecycle.signal.aborted && current()) this.readStatus.fail();
		}
	}

	protected async reload() {
		if (this.editingNow()) return;
		this.refreshVersion++;
		if (!this.readStatus.hasResult()) this.readStatus.reset();
		this.busy.set(true);
		this.error.set("");
		try {
			await this.read();
		} catch {
			if (!this.lifecycle.signal.aborted) this.readStatus.fail();
		} finally {
			this.busy.set(false);
		}
	}

	protected dayLabel(day: string) {
		const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
		if (!match) return day;
		const date = new Date(
			Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
		);
		return new Intl.DateTimeFormat("en-US", {
			weekday: "short",
			month: "short",
			day: "numeric",
			timeZone: "UTC",
		}).format(date);
	}

	protected mealText(day: string) {
		const meal = this.cookbook()?.meals.find((item) => item.day === day);
		if (!meal) return "Choose dinner";
		return meal.portions ? `${meal.name} · serves ${meal.portions}` : meal.name;
	}

	protected knownRecipe(name: string) {
		return (
			this.cookbook()?.recipes.some((recipe) => recipe.name === name) ?? false
		);
	}

	protected shift(amount: number) {
		const next = shiftDay(this.start(), amount);
		this.start.set(next);
		this.selected.set(next);
		this.closePlan();
		this.review.set(null);
	}

	protected edit(recipe?: Recipe) {
		this.error.set("");
		this.removing.set(null);
		this.draft.set({
			original: recipe?.name ?? null,
			recipe: recipe ?? {
				name: "",
				serves: 4,
				ingredients: "",
				method: "",
				photo: null,
				favorite: false,
			},
		});
	}

	protected async choosePhoto(field: HTMLInputElement, form: HTMLFormElement) {
		const file = field.files?.[0];
		const current = this.capture(form);
		if (!file || !current) return;
		try {
			const photo = await prepareRecipePhoto(file);
			this.draft.set({ ...current, recipe: { ...current.recipe, photo } });
		} catch {
			this.error.set("Choose a JPEG, PNG or WebP photo.");
		}
	}

	protected clearPhoto(form: HTMLFormElement) {
		const current = this.capture(form);
		if (!current) return;
		this.draft.set({ ...current, recipe: { ...current.recipe, photo: null } });
	}

	protected async saveRecipe(form: HTMLFormElement) {
		const current = this.capture(form);
		const cookbook = this.cookbook();
		if (!current || !cookbook) return;
		const next = saveRecipe(cookbook, current.original, current.recipe);
		if (next === "duplicate") {
			this.error.set("Choose a different recipe name.");
			return;
		}
		if (await this.write(next)) this.draft.set(null);
	}

	protected toggleFavorite(recipe: Recipe) {
		const cookbook = this.cookbook();
		if (!cookbook) return;
		const next = saveRecipe(cookbook, recipe.name, {
			...recipe,
			favorite: !recipe.favorite,
		});
		if (next === "duplicate") return;
		return this.write(next);
	}

	protected remove(name: string) {
		const cookbook = this.cookbook();
		if (!cookbook) return;
		this.removing.set(null);
		if (this.draft()?.original === name) this.draft.set(null);
		return this.write(removeRecipe(cookbook, name));
	}

	protected confirmRemove() {
		const name = this.removing();
		if (!name) return;
		return this.remove(name);
	}

	protected planRecipe(recipe: Recipe) {
		return this.storeMeal(this.selected(), recipe.name, null);
	}

	protected shopRecipe(recipe: Recipe) {
		const cookbook = this.cookbook();
		if (!cookbook) return;
		return this.write(cookbook, { recipe: recipe.name, day: this.selected() });
	}

	protected openPlan(day: string) {
		const cookbook = this.cookbook();
		if (!cookbook) return;
		const meal = cookbook.meals.find((item) => item.day === day);
		const recipe = cookbook.recipes.find((item) => item.name === meal?.name);
		const portions =
			meal && recipe && meal.portions ? meal.portions : (recipe?.serves ?? 4);
		this.selected.set(day);
		this.planning.set(day);
		this.planName.set(meal?.name ?? "");
		this.planPortions.set(portions);
		this.error.set("");
		void this.preview(meal?.name ?? "", String(portions));
	}

	protected async suggest(
		field: HTMLInputElement,
		portionsField: HTMLInputElement,
	) {
		try {
			const response = await fetch(
				`${endpoint}/suggestions?${new URLSearchParams({ start: this.start(), current: field.value.trim() })}`,
				{ cache: "no-store", signal: this.deadline() },
			);
			if (!response.ok) throw new Error();
			const body = v.parse(
				v.object({ choices: v.array(v.string()) }),
				await response.json(),
			);
			const choice =
				body.choices[Math.floor(Math.random() * body.choices.length)];
			if (!choice) {
				this.error.set("Add more recipes for suggestions.");
				return;
			}
			field.value = choice;
			this.planName.set(choice);
			await this.preview(choice, portionsField.value);
		} catch {
			if (!this.lifecycle.signal.aborted)
				this.error.set("Could not suggest a dinner.");
		}
	}

	protected preview(name: string, portions: string) {
		this.cancelPreview();
		const recipe = this.cookbook()?.recipes.find(
			(item) => item.name === name.trim(),
		);
		const count = Number(portions);
		if (!recipe || !Number.isInteger(count) || count < 1 || count > 100) return;

		const request = new AbortController();
		this.previewRequest = request;
		return this.loadPreview(recipe, count, request.signal);
	}

	protected closePlan() {
		this.cancelPreview();
		this.planning.set(null);
	}

	private cancelPreview() {
		this.previewRequest?.abort();
		this.previewRequest = undefined;
		this.scaled.set("");
	}

	protected async savePlan(
		nameField: HTMLInputElement,
		portionsField: HTMLInputElement,
		shop: boolean,
	) {
		const cookbook = this.cookbook();
		const day = this.planning();
		const name = nameField.value.trim();
		if (!cookbook || !day || !name) return;
		const recipe = cookbook.recipes.find((item) => item.name === name);
		const portions = recipe ? Number(portionsField.value) : null;
		const next = {
			...cookbook,
			meals: planDinner(cookbook.meals, day, name, portions),
		};
		const saved = await this.write(
			next,
			shop && recipe ? { recipe: recipe.name, day } : undefined,
		);
		if (saved) this.closePlan();
	}

	protected async removeDinner(day: string) {
		if (await this.storeMeal(day, "", null)) this.closePlan();
	}

	protected async openReview() {
		this.busy.set(true);
		this.error.set("");
		try {
			const response = await fetch(
				`${endpoint}/shopping?${new URLSearchParams({ start: this.start() })}`,
				{ cache: "no-store", signal: this.deadline() },
			);
			if (!response.ok) throw new Error();
			this.remember(response);
			const body = v.parse(reviewShape, await response.json());
			this.review.set({ ...body, note: reviewNote(body.nights, body.missing) });
		} catch {
			if (!this.lifecycle.signal.aborted)
				this.error.set("Could not review the shopping list.");
		} finally {
			this.busy.set(false);
		}
	}

	protected async accept(container: HTMLElement) {
		const cookbook = this.cookbook();
		if (!cookbook) return;
		const names = [...container.querySelectorAll("input:checked")].flatMap(
			(input) =>
				input instanceof HTMLInputElement && !input.disabled
					? [input.value]
					: [],
		);
		if (!names.length) {
			this.error.set("Select at least one ingredient.");
			return;
		}
		if (await this.write(cookbook, { names })) this.review.set(null);
	}

	private capture(form: HTMLFormElement): Draft | null {
		const current = this.draft();
		if (!current) return null;
		const fields = new FormData(form);
		const serves = Number(fields.get("serves"));
		return {
			original: current.original,
			recipe: {
				name: String(fields.get("name") ?? "").trim(),
				serves: Number.isInteger(serves) ? serves : current.recipe.serves,
				ingredients: String(fields.get("ingredients") ?? "").trim(),
				method: String(fields.get("method") ?? "").trim(),
				photo: current.recipe.photo,
				favorite: current.recipe.favorite,
			},
		};
	}

	private storeMeal(day: string, name: string, portions: number | null) {
		const cookbook = this.cookbook();
		if (!cookbook) return Promise.resolve(false);
		return this.write({
			...cookbook,
			meals: planDinner(cookbook.meals, day, name, portions),
		});
	}

	private async loadPreview(
		recipe: Recipe,
		portions: number,
		signal: AbortSignal,
	) {
		try {
			const response = await fetch(`${endpoint}/scale`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					ingredients: recipe.ingredients,
					serves: recipe.serves,
					portions,
				}),
				signal: AbortSignal.any([signal, this.deadline()]),
			});
			if (!response.ok) throw new Error();
			const body = v.parse(
				v.object({ lines: v.array(v.string()) }),
				await response.json(),
			);
			if (!signal.aborted && !this.lifecycle.signal.aborted)
				this.scaled.set(body.lines.join("\n"));
		} catch {
			// Keep the preview empty if the latest scale request fails.
		}
	}

	private async write(
		cookbook: Cookbook,
		addition?: { recipe?: string; day?: string; names?: string[] },
	) {
		const revision = this.revision();
		if (!revision || this.busy()) return false;
		this.refreshVersion++;
		this.busy.set(true);
		this.error.set("");
		try {
			const response = await fetch(endpoint, {
				method: "PUT",
				headers: { "Content-Type": "application/json", "If-Match": revision },
				body: JSON.stringify({
					recipes: cookbook.recipes,
					meals: cookbook.meals,
					addToGroceries: addition
						? { revision: this.groceryRevision(), ...addition }
						: null,
				}),
				signal: this.deadline(),
			});
			if (response.status === 412) {
				this.readStatus.fail();
				await this.read();
				this.error.set(this.conflictMessage());
				return false;
			}
			if (response.status === 400) {
				this.error.set(await this.problemTitle(response));
				return false;
			}
			const next = response.headers.get("etag");
			if (!response.ok || !next) throw new Error();
			this.remember(response);
			this.cookbook.set(cookbook);
			this.revision.set(next);
			this.readStatus.succeed();
			return true;
		} catch {
			if (!this.lifecycle.signal.aborted)
				this.error.set("Could not confirm the change. Reload meals to check.");
			return false;
		} finally {
			this.busy.set(false);
		}
	}

	private conflictMessage() {
		if (this.review()) return "List changed. Reopen the review to refresh it.";
		if (this.draft())
			return "Household changed in another window. Close the recipe editor and reopen it before saving.";
		return "Plans changed. Close and reopen this dinner.";
	}

	private async problemTitle(response: Response) {
		try {
			const parsed = v.safeParse(
				v.object({ title: v.string() }),
				await response.json(),
			);
			if (parsed.success && parsed.output.title) return parsed.output.title;
		} catch {
			/* The status already shows that the cookbook was not saved. */
		}
		return "Check the recipe name, servings, ingredients and photo.";
	}

	private async read(stillWanted = () => true) {
		const response = await fetch(endpoint, {
			cache: "no-store",
			signal: this.deadline(),
		});
		const revision = response.headers.get("etag");
		if (!response.ok || !revision) throw new Error();
		const cookbook = v.parse(cookbookShape, await response.json());
		if (!stillWanted()) return;
		this.readStatus.succeed();
		this.remember(response);
		if (revision === this.revision()) return;
		this.cookbook.set({ recipes: cookbook.recipes, meals: cookbook.meals });
		this.revision.set(revision);
	}

	private remember(response: Response) {
		const groceries = response.headers.get("x-grocery-revision");
		if (groceries) this.groceryRevision.set(groceries);
	}

	private deadline() {
		return AbortSignal.any([this.lifecycle.signal, AbortSignal.timeout(5000)]);
	}
}
