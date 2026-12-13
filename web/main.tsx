import { useState } from "react";
import { createRoot } from "react-dom/client";
import { formatDay, range } from "./contract";
import "./style.css";

function Preview() {
	const [message, setMessage] = useState(
		"Choose a date to see the import range.",
	);
	const [busy, setBusy] = useState(false);
	return (
		<>
			<strong>HOMEOS / CALENDAR</strong>
			<h1>Import preview</h1>
			<p>
				See the 7 days before and 92 days after a date. This preview does not
				connect to your calendar.
			</p>
			<form
				onSubmit={async (event) => {
					event.preventDefault();
					const day = String(new FormData(event.currentTarget).get("day"));
					setBusy(true);
					setMessage("Checking dates…");
					try {
						const response = await fetch(
							"/api/v1/calendar/window?" + new URLSearchParams({ day }),
							{ signal: AbortSignal.timeout(5000) },
						);
						if (!response.ok) throw new Error();
						const data = range.parse(await response.json());
						setMessage(formatDay(data.start) + " – " + formatDay(data.end));
					} catch {
						setMessage(
							"Could not load the preview. Check the date and try again.",
						);
					} finally {
						setBusy(false);
					}
				}}
			>
				<label>
					Reference date
					<input name="day" required type="date" disabled={busy} />
				</label>
				<button type="submit" disabled={busy}>
					Preview dates
				</button>
			</form>
			<output aria-live="polite">{message}</output>
		</>
	);
}
const root = document.getElementById("root");
if (!root) throw new Error("Missing root");
createRoot(root).render(<Preview />);
