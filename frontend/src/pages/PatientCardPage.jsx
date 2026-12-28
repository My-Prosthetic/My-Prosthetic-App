import { useEffect, useRef, useState } from "react"
import PropTypes from "prop-types"
import { useOutletContext } from "react-router-dom"
import { apiError, http, initializeCsrf } from "../api/http.js"
import { DashboardIcon } from "../components/DashboardIcon.jsx"
import { Notice } from "../components/Notice.jsx"
import { PatientReportDisclosure } from "../components/PatientImport.jsx"
import { formatPatientDate } from "../utils/patientDisplay.js"

const maxContentLength = 5000

function CardLoadError({ error, retry }) {
	return (
		<div className="card-load-error">
			<Notice error>{error}</Notice>
			<button className="app-button patient-card-retry" type="button" onClick={retry}>
				Spróbuj ponownie
			</button>
		</div>
	)
}

CardLoadError.propTypes = { error: PropTypes.string.isRequired, retry: PropTypes.func.isRequired }

function CardTextForm({
	label,
	placeholder,
	initial = "",
	action,
	success,
	allowEmpty = false,
	save,
}) {
	const { handleAccessFailure } = useOutletContext()
	const [content, setContent] = useState(initial)
	const [saved, setSaved] = useState(initial)
	const [busy, setBusy] = useState(false)
	const [feedback, setFeedback] = useState(null)
	const pending = useRef(null)
	useEffect(() => () => pending.current?.abort(), [])
	const normalized = content.trim()
	const canSubmit = allowEmpty ? normalized !== saved : normalized.length > 0

	const submit = async (event) => {
		event.preventDefault()
		if (!canSubmit || pending.current) return
		const request = new window.AbortController()
		pending.current = request
		setBusy(true)
		setFeedback(null)
		try {
			await initializeCsrf()
			if (request.signal.aborted) return
			const next = await save(normalized, request.signal)
			if (request.signal.aborted) return
			setContent(next)
			setSaved(next)
			setFeedback({ text: success, error: false })
		} catch (failure) {
			if (request.signal.aborted || handleAccessFailure(failure)) return
			const error = apiError(failure)
			setFeedback({
				text:
					error.status === 422
						? "Sprawdź treść. Maksymalna długość to 5000 znaków."
						: error.message,
				error: true,
			})
		} finally {
			pending.current = null
			if (!request.signal.aborted) setBusy(false)
		}
	}

	return (
		<form onSubmit={submit} aria-label={label} aria-busy={busy}>
			<div className="card-text-field">
				<textarea
					aria-label={label}
					maxLength={maxContentLength}
					placeholder={placeholder}
					value={content}
					disabled={busy}
					onChange={(event) => {
						setContent(event.target.value)
						setFeedback(null)
					}}
				/>
				<button className="app-button card-submit" type="submit" disabled={busy || !canSubmit}>
					{busy ? "Zapisywanie…" : action}
				</button>
			</div>
			{feedback && <Notice error={feedback.error}>{feedback.text}</Notice>}
		</form>
	)
}

CardTextForm.propTypes = {
	label: PropTypes.string.isRequired,
	placeholder: PropTypes.string.isRequired,
	initial: PropTypes.string,
	action: PropTypes.string.isRequired,
	success: PropTypes.string.isRequired,
	allowEmpty: PropTypes.bool,
	save: PropTypes.func.isRequired,
}

function PrivateNote() {
	const { endpoint, handleAccessFailure } = useOutletContext()
	const [result, setResult] = useState(null)
	const [revision, setRevision] = useState(0)
	const path = endpoint + "/private-note"

	useEffect(() => {
		const request = new window.AbortController()
		http
			.get(path, { signal: request.signal })
			.then(({ data }) => {
				if (!request.signal.aborted) setResult({ content: data.data.content ?? "" })
			})
			.catch((failure) => {
				if (request.signal.aborted || handleAccessFailure(failure)) return
				setResult({ error: apiError(failure).message })
			})
		return () => request.abort()
	}, [path, handleAccessFailure, revision])

	async function save(content, signal) {
		const { data } = await http.post(path, { content }, { signal })
		return data.data.content
	}

	return (
		<section className="private-patient-note" aria-labelledby="private-note-heading">
			<h2 id="private-note-heading">Notatki prywatne:</h2>
			{!result ? (
				<p role="status">Ładowanie notatki…</p>
			) : result.error ? (
				<CardLoadError
					error={result.error}
					retry={() => {
						setResult(null)
						setRevision((value) => value + 1)
					}}
				/>
			) : (
				<CardTextForm
					label="Notatka prywatna"
					placeholder="Tekst prywatnej notatki..."
					initial={result.content}
					action="zapisz"
					success="Zapisano prywatną notatkę."
					allowEmpty
					save={save}
				/>
			)}
		</section>
	)
}

function MedicalSections() {
	const { patient } = useOutletContext()
	const allowed = patient.can_view_medical_history
	const conditions = patient.medical_profile?.conditions ?? []
	const medications = patient.medical_profile?.medications ?? []
	const denied = "Pacjent nie udostępnił historii medycznej."
	return (
		<>
			<section aria-labelledby="patient-conditions">
				<h2 id="patient-conditions">Schorzenia i alergie:</h2>
				<p className="patient-conditions">
					{!allowed
						? denied
						: conditions.length
							? conditions.map(({ name }) => name).join(", ")
							: "Brak schorzeń i alergii w profilu."}
				</p>
			</section>
			<section aria-labelledby="patient-medications">
				<h2 id="patient-medications">Aktywnie przyjmowane leki:</h2>
				{medications.length ? (
					<ul className="patient-medications">
						{medications.map((medication) => (
							<li key={medication.id}>
								{medication.name}
								{medication.usage && " (" + medication.usage + ")"}
							</li>
						))}
					</ul>
				) : (
					<p className="patient-conditions">
						{allowed ? "Brak aktywnie przyjmowanych leków w profilu." : denied}
					</p>
				)}
				<div className="measurement-card">
					<span role="link" aria-disabled="true">
						Karta miarowa kikuta <DashboardIcon name="next" />
					</span>
					<small>Widok pomiarów w panelu jest jeszcze niedostępny.</small>
				</div>
			</section>
		</>
	)
}

function Recommendations() {
	const { endpoint, handleAccessFailure, patient } = useOutletContext()
	const offline = patient.kind === "offline"
	const [page, setPage] = useState({ number: 1, cursor: null })
	const [result, setResult] = useState(null)
	const path = endpoint + "/notes"

	useEffect(() => {
		const request = new window.AbortController()
		http
			.get(path, {
				params: { type: "recommendation", per_page: 3, cursor: page.cursor },
				signal: request.signal,
			})
			.then(({ data }) => {
				if (!request.signal.aborted) setResult({ entries: data.data, meta: data.meta })
			})
			.catch((failure) => {
				if (request.signal.aborted || handleAccessFailure(failure)) return
				setResult({ error: apiError(failure).message })
			})
		return () => request.abort()
	}, [path, handleAccessFailure, page])

	function loadPage(cursor, number) {
		setResult(null)
		setPage({ cursor, number })
	}

	async function send(content, signal) {
		await http.post(path, { type: "recommendation", content }, { signal })
		if (!signal.aborted) loadPage(null, 1)
		return ""
	}

	return (
		<section className="patient-recommendations" aria-labelledby="patient-recommendations">
			<h2 id="patient-recommendations">Zalecenia dla pacjenta:</h2>
			{offline && (
				<p className="offline-recommendation-notice">
					Pacjent korzysta z aplikacji bez konta. Zalecenia zostaną zapisane w jego karcie, ale nie
					zostaną przesłane do aplikacji mobilnej.
				</p>
			)}
			<CardTextForm
				label="Treść zalecenia"
				placeholder="Napisz wiadomość dla pacjenta..."
				action={offline ? "Zapisz zalecenie" : "Wyślij zalecenie"}
				success={
					offline
						? "Zapisano zalecenie w karcie."
						: "Zapisano zalecenie i udostępniono je pacjentowi."
				}
				save={send}
			/>
			<div className="recommendation-history" aria-busy={!result}>
				{!result ? (
					<p role="status">Ładowanie zaleceń…</p>
				) : result.error ? (
					<CardLoadError error={result.error} retry={() => loadPage(page.cursor, page.number)} />
				) : (
					<>
						{result.entries.length ? (
							<ul className="recommendation-list">
								{result.entries.map((entry) => (
									<li key={entry.id}>
										<p>{entry.content}</p>
										<footer>
											<span>{entry.author?.name || "Autor niedostępny"}</span>
											<time dateTime={entry.created_at || undefined}>
												{formatPatientDate(entry.created_at, { withTime: true })}
											</time>
										</footer>
									</li>
								))}
							</ul>
						) : (
							<p>Brak zaleceń dla pacjenta.</p>
						)}
						{(result.entries.length > 0 || result.meta.prev_cursor) && (
							<nav className="recommendation-pagination" aria-label="Strony zaleceń">
								<button
									className="icon-button"
									type="button"
									aria-label="Poprzednia strona zaleceń"
									disabled={!result.meta.prev_cursor}
									onClick={() => loadPage(result.meta.prev_cursor, page.number - 1)}
								>
									<DashboardIcon name="previous" />
								</button>
								<span aria-live="polite" aria-label={"Strona " + page.number}>
									{page.number}
								</span>
								<button
									className="icon-button"
									type="button"
									aria-label="Następna strona zaleceń"
									disabled={!result.meta.next_cursor}
									onClick={() => loadPage(result.meta.next_cursor, page.number + 1)}
								>
									<DashboardIcon name="next" />
								</button>
							</nav>
						)}
					</>
				)}
			</div>
		</section>
	)
}

export function PatientCardPage() {
	const { patient } = useOutletContext()
	return (
		<>
			<div className="patient-card-columns">
				<div className="patient-medical-panel">
					<MedicalSections />
					<PrivateNote />
				</div>
				<Recommendations key={String(patient.can_view_medical_history)} />
			</div>
			{patient.report && (
				<PatientReportDisclosure
					className="offline-patient-report"
					report={patient.report}
					label="Dokumentacja z zaimportowanego pliku"
				/>
			)}
		</>
	)
}
