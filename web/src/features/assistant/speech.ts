/** Options for checking or installing on-device recognition for US English. */
const localEnglish = { langs: ["en-US"], processLocally: true } as const;
const listenLimit = 12000;

/** The parts of a Web Speech API recognizer HomeOS uses. */
export interface Recognizer {
	lang: string;
	interimResults: boolean;
	maxAlternatives: number;
	continuous: boolean;
	processLocally?: boolean;
	onresult:
		| ((event: {
				results: ArrayLike<ArrayLike<{ transcript: string }>>;
		  }) => void)
		| null;
	onerror: ((event: { error: string }) => void) | null;
	onend: (() => void) | null;
	start(): void;
	stop(): void;
	abort(): void;
}

/** A Web Speech API recognizer constructor, including the on-device availability methods when present. */
export interface RecognizerClass {
	new (): Recognizer;
	available?: (options: typeof localEnglish) => Promise<string>;
	install?: (options: typeof localEnglish) => Promise<boolean>;
}

/** The outcome of one listening session. */
export type ListenOutcome =
	| { kind: "heard"; transcript: string }
	| { kind: "denied" }
	| { kind: "unheard" };

/** Finds the browser recognizer without assuming the Web Speech API exists. */
export function findRecognizer(scope: object): RecognizerClass | null {
	const candidate =
		(scope as { SpeechRecognition?: unknown }).SpeechRecognition ??
		(scope as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
	return typeof candidate === "function"
		? (candidate as RecognizerClass)
		: null;
}

/**
 * Confirms recognition can run on this device, installing the free language pack when the browser offers it.
 * Browsers without on-device recognition are refused so audio never leaves the device.
 */
export async function prepareLocalSpeech(recognizer: RecognizerClass) {
	if (typeof recognizer.available !== "function") return false;
	try {
		const state = await recognizer.available(localEnglish);
		if (state === "available") return true;
		if (
			(state === "downloadable" || state === "downloading") &&
			typeof recognizer.install === "function"
		)
			return await recognizer.install(localEnglish);
	} catch {
		/* A blocked permissions policy or failed install means no local speech. */
	}
	return false;
}

/** Listens for one phrase on the device and returns a function that stops listening early. */
export function listenOnce(
	recognizer: RecognizerClass,
	finish: (outcome: ListenOutcome) => void,
): (discard?: boolean) => void {
	const session = new recognizer();
	let outcome: ListenOutcome = { kind: "unheard" };
	let discarded = false;
	let finished = false;
	session.lang = localEnglish.langs[0];
	session.interimResults = false;
	session.maxAlternatives = 1;
	session.continuous = false;
	session.processLocally = true;
	session.onresult = (event) => {
		const transcript = event.results[0]?.[0]?.transcript.trim() ?? "";
		if (transcript) outcome = { kind: "heard", transcript };
	};
	session.onerror = (event) => {
		if (event.error === "not-allowed" || event.error === "service-not-allowed")
			outcome = { kind: "denied" };
	};
	const limit = setTimeout(() => session.stop(), listenLimit);
	session.onend = () => {
		clearTimeout(limit);
		if (discarded || finished) return;
		finished = true;
		finish(outcome);
	};
	try {
		session.start();
	} catch {
		clearTimeout(limit);
		finish({ kind: "denied" });
		return () => undefined;
	}
	return (discard = false) => {
		discarded = discard;
		if (discard) session.abort();
		else session.stop();
	};
}
