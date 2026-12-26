import { useEffect, useRef, useState } from "react"
import PropTypes from "prop-types"
import { Modal } from "./Modal.jsx"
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

export function PatientImport() {
	const input = useRef(null)
	const revision = useRef(0)
	const [preview, setPreview] = useState(null)
	const [error, setError] = useState("")
	const [busy, setBusy] = useState(false)
	useEffect(() => {
		const current = revision
		return () => {
			current.current++
		}
	}, [])
	const importFile = async (event) => {
		const file = event.target.files?.[0]
		event.target.value = ""
		if (!file) return
		const current = ++revision.current
		setError("")
		setPreview(null)
		setBusy(true)
		try {
			const report = await readPatientFile(file)
			if (current === revision.current) setPreview({ report, fileName: file.name })
		} catch (failure) {
			if (current === revision.current) setError(failure.message)
		} finally {
			if (current === revision.current) setBusy(false)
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
				<Modal title="Lokalny podgląd karty pacjenta" onClose={() => setPreview(null)}>
					<p className="local-preview-notice">
						Plik: {preview.fileName}. Podgląd lokalny — dane nie są zapisywane ani wysyłane.
					</p>
					<h2>{preview.report.title}</h2>
					<Records records={[preview.report.patient, preview.report.metadata]} />
					<Sections sections={preview.report.sections} />
					<button className="app-button" onClick={() => setPreview(null)}>
						Zamknij podgląd
					</button>
				</Modal>
			)}
		</div>
	)
}
