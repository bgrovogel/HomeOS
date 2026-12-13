const supported = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function prepareRecipePhoto(file: File): Promise<string> {
	if (!supported.has(file.type) || file.size > 12 * 1024 * 1024) {
		throw new Error("Choose a JPEG, PNG or WebP photo.");
	}

	const bitmap = await createImageBitmap(file);
	try {
		const canvas = document.createElement("canvas");
		const scale = Math.min(1, 220 / Math.max(bitmap.width, bitmap.height));
		canvas.width = Math.max(1, bitmap.width * scale);
		canvas.height = Math.max(1, bitmap.height * scale);
		const context = canvas.getContext("2d");
		if (!context) throw new Error("Photo processing is unavailable.");
		context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		return canvas.toDataURL("image/jpeg", 0.68);
	} finally {
		bitmap.close();
	}
}
