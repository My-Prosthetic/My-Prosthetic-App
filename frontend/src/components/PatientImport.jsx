import { useEffect, useRef, useState } from "react"
import PropTypes from "prop-types"
import { apiError, http, initializeCsrf } from "../api/http.js"
import { Modal } from "./Modal.jsx"
import { Notice } from "./Notice.jsx"
import { readPatientFile } from "../utils/patientExport.js"

function Records({ records }) {
	return records.map((record, index) => (
		<dl className="import-record" key={index}>
			{record.map((field, position) => (
				<div key={position}>
					<dt>{field.label}</dt>
					<dd>
						{typeof field.value === "boolean" ? (field.value ? "Tak" : "Nie") : String(field.value)}
					</dd>
				</div>
			))}
		</dl>
	))
}
Records.propTypes = { records: PropTypes.array.isRequired }
function Sections({ sections }) {
	return sections.map((section, index) => (
		<section className="import-section" key={index}>
			<h3>{section.label}</h3>
			<Records records={section.records} />
			{section.sections?.length ? (
				<Sections sections={section.sections} />
			) : (
				!section.records.length && <p>{section.noRows}</p>
			)}
		</section>
	))
}
Sections.propTypes = { sections: PropTypes.array.isRequired }

function PatientReport({ report }) {
	return (
		<div className="patient-report">
			<h3>{report.title}</h3>
			<Records records={[report.patient, report.metadata].filter((record) => record.length)} />
			<Sections sections={report.sections} />
		</div>
	)
}

PatientReport.propTypes = { report: PropTypes.object.isRequired }

export function PatientReportDisclosure({ report, label, className }) {
	const [open, setOpen] = useState(false)
	return (
		<details className={className} onToggle={(event) => setOpen(event.currentTarget.open)}>
			<summary>{label}</summary>
			{open && <PatientReport report={report} />}
		</details>
	)
}

PatientReportDisclosure.propTypes = {
	report: PropTypes.object.isRequired,
	label: PropTypes.string.isRequired,
	className: PropTypes.string,
}

export function PatientImport({ onImported }) {
	const input = useRef(null)
	const revision = useRef(0)
	const pending = useRef(null)
	const [preview, setPreview] = useState(null)
	const [error, setError] = useState("")
	const [busy, setBusy] = useState(false)
	const [confirmed, setConfirmed] = useState(false)
	const [saving, setSaving] = useState(false)
	const [saveError, setSaveError] = useState("")
	useEffect(() => {
		const current = revision
		return () => {
			current.current++
			pending.current?.abort()
		}
	}, [])
	const importFile = async (event) => {
		const file = event.target.files?.[0]
		event.target.value = ""
		if (!file) return
		const current = ++revision.current
		setError("")
		setPreview(null)
		setConfirmed(false)
		setSaveError("")
		setBusy(true)
		try {
			const report = await readPatientFile(file)
			if (current === revision.current) setPreview({ report, file })
		} catch (failure) {
			if (current === revision.current) setError(failure.message)
		} finally {
			if (current === revision.current) setBusy(false)
		}
	}
	const save = async (event) => {
		event.preventDefault()
		if (!confirmed || !preview || pending.current) return
		const current = revision.current
		const request = new window.AbortController()
		pending.current = request
		setSaving(true)
		setSaveError("")
		try {
			await initializeCsrf()
			if (request.signal.aborted || current !== revision.current) return
			const body = new window.FormData()
			body.append("file", preview.file)
			body.append("offline_confirmed", "1")
			const { data } = await http.post("/api/offline-patients/import", body, {
				signal: request.signal,
			})
			if (current !== revision.current) return
			setPreview(null)
			onImported(data.data)
		} catch (failure) {
			if (current !== revision.current) return
			const error = apiError(failure)
			const messages = {
				409: "Ten raport jest już w archiwum.",
				413: "Plik jest zbyt duży. Maksymalny rozmiar to 5 MB.",
				422: "Sprawdź, czy plik jest kompletnym raportem JSON My Prosthetic App w wersji 1.",
			}
			setSaveError(messages[error.status] || error.message)
		} finally {
			pending.current = null
			if (current === revision.current) setSaving(false)
		}
	}
	return (
		<div className="patient-import">
			<button
				className="import-button"
				type="button"
				disabled={busy}
				onClick={() => input.current.click()}
			>
				{busy ? "Odczytywanie pliku…" : "Importuj kartę pacjenta z pliku"}
			</button>
			<input
				ref={input}
				type="file"
				accept=".json,application/json"
				className="visually-hidden"
				tabIndex={-1}
				aria-label="Plik karty pacjenta"
				onChange={importFile}
			/>
			{error && (
				<p className="import-error" role="alert">
					{error}
				</p>
			)}
			{preview && (
				<Modal title="Import karty pacjenta offline" busy={saving} onClose={() => setPreview(null)}>
					<p className="local-preview-notice">
						Plik: {preview.file.name}. Zmieniony raport można zapisać jako osobną kartę. Identyczny
						raport wskaże kartę zapisaną na liście.
					</p>
					<PatientReportDisclosure report={preview.report} label="Podgląd dokumentacji z pliku" />
					<form className="patient-import-form" onSubmit={save} aria-busy={saving}>
						<label>
							<input
								type="checkbox"
								checked={confirmed}
								disabled={saving}
								onChange={(event) => setConfirmed(event.target.checked)}
							/>
							Potwierdzam, że pacjent korzysta z aplikacji bez konta i przekazał mi plik.
						</label>
						<Notice error>{saveError}</Notice>
						<div className="modal-actions">
							<button
								className="import-button"
								type="button"
								disabled={saving}
								onClick={() => setPreview(null)}
							>
								Anuluj
							</button>
							<button className="app-button" type="submit" disabled={!confirmed || saving}>
								{saving ? "Zapisywanie…" : "Dodaj osobną kartę"}
							</button>
						</div>
					</form>
				</Modal>
			)}
		</div>
	)
}

PatientImport.propTypes = { onImported: PropTypes.func.isRequired }
