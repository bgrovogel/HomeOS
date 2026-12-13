export type GroceryItem = Readonly<{ name: string; done: boolean }>;

export function pastedNames(value: string): string[] {
	return value
		.split(/\r?\n/)
		.map((line) => line.replace(/^\s*[-•*]\s+/, "").trim())
		.filter(Boolean);
}

export function addGroceries(
	items: readonly GroceryItem[],
	names: readonly string[],
): GroceryItem[] {
	const result = items.slice();
	const positions = new Map(
		result.map((item, index) => [item.name.toLowerCase(), index]),
	);
	for (const entry of names) {
		const name = entry.trim();
		if (!name) continue;
		const key = name.toLowerCase();
		const index = positions.get(key);
		if (index === undefined) {
			positions.set(key, result.length);
			result.push({ name, done: false });
			continue;
		}
		const existing = result[index];
		if (existing?.done) result[index] = { ...existing, done: false };
	}
	return result;
}
