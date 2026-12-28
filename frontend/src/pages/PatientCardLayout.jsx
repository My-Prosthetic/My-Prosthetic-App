import { useCallback, useEffect, useRef, useState } from "react"
import PropTypes from "prop-types"
import { Link, Navigate, NavLink, Outlet, useLocation, useParams } from "react-router-dom"
import { apiError, http } from "../api/http.js"
import { DashboardIcon } from "../components/DashboardIcon.jsx"
import { Notice } from "../components/Notice.jsx"
import { amputationLabel, formatPatientDate, patientPath } from "../utils/patientDisplay.js"
import "./patient-card.css"

const tabs = [
	["incidents", "Oś czasu incydentów"],
	["prostheses", "Ewidencja Protezy"],
	["card", "Karta Pacjenta"],
	["files", "Pliki Pacjenta"],
]

const accessErrors = {
	401: "Sesja wygasła. Zaloguj się ponownie.",
	403: "Nie masz dostępu do tej karty. Pacjent mógł cofnąć udostępnienie.",
	404: "Nieprawidłowy identyfikator pacjenta.",
}

function PatientSummary({ patient }) {
	const offline = patient.kind === "offline"
	const profile = patient.medical_profile
	const amputations = [...new Set(patient.amputations.map(amputationLabel).filter(Boolean))]
	const denied = "Brak udostępnienia"
	const unavailable = "Brak danych"
	return (
		<header className={"patient-summary" + (offline ? " offline-patient-summary" : "")}>
			<div className="patient-summary-identity">
				<span className="patient-avatar">
					<DashboardIcon name="person" />
				</span>
				<div>
					<h1>{patient.name}</h1>
					{offline && patient.name !== "Pacjent offline" && (
						<span className="patient-kind">Pacjent offline</span>
					)}
				</div>
			</div>
			<dl>
				<div>
					<dt>Poziom K-Levels:</dt>
					<dd>{patient.can_view_medical_history ? (profile?.k_level ?? unavailable) : denied}</dd>
				</div>
				<div>
					<dt>Amputacja:</dt>
					<dd>{patient.can_view_amputations ? amputations.join(", ") || unavailable : denied}</dd>
				</div>
			</dl>
			{!offline && (
				<dl>
					<div>
						<dt className="visually-hidden">E-mail:</dt>
						<dd>
							{patient.can_view_medical_history
								? patient.email || "Brak adresu e-mail"
								: "E-mail nieudostępniony"}
						</dd>
					</div>
				</dl>
			)}
			<dl>
				<div>
					<dt>ID pacjenta:</dt>
					<dd className="patient-summary-id">{patient.display_id}</dd>
				</div>
				<div>
					<dt>{offline ? "Zaimportowano:" : "Dostęp od:"}</dt>
					<dd>
						<time dateTime={patient.access_since || undefined}>
							{formatPatientDate(patient.access_since)}
						</time>
					</dd>
				</div>
			</dl>
		</header>
	)
}

PatientSummary.propTypes = { patient: PropTypes.object.isRequired }

function PatientCard({ id, kind }) {
	const { state } = useLocation()
	const returnTo = state?.returnTo
	const dashboard =
		typeof returnTo === "string" && returnTo.startsWith("/dashboard?") ? returnTo : "/dashboard"
	const endpoint = "/api" + patientPath(id, kind)
	const [result, setResult] = useState(null)
	const [revision, setRevision] = useState(0)
	const pending = useRef(null)
	const handleAccessFailure = useCallback(
		(failure) => {
			const status = failure.response?.status
			if (!accessErrors[status]) return false
			pending.current?.abort()
			const error =
				status === 403 && kind === "offline"
					? "Nie masz dostępu do tej karty offline. Karta mogła zostać zarchiwizowana."
					: accessErrors[status]
			setResult({ error, retry: false })
			return true
		},
		[kind]
	)

	useEffect(() => {
		const load = async () => {
			pending.current?.abort()
			const request = new window.AbortController()
			pending.current = request
			try {
				const { data } = await http.get(endpoint + "/card", { signal: request.signal })
				if (!request.signal.aborted) setResult({ patient: data.data })
			} catch (failure) {
				if (request.signal.aborted || handleAccessFailure(failure)) return
				setResult({ error: apiError(failure).message, retry: true })
			}
		}
		load()
		window.addEventListener("focus", load)
		return () => {
			window.removeEventListener("focus", load)
			pending.current?.abort()
		}
	}, [endpoint, handleAccessFailure, revision])

	return (
		<main className="dashboard-main patient-card">
			<Link className="patient-card-back" to={dashboard}>
				<DashboardIcon name="previous" />
				Wróć do pulpitu pacjentów
			</Link>
			{!result && <p role="status">Ładowanie karty pacjenta…</p>}
			{result?.error && (
				<div className="patient-card-state">
					<Notice error>{result.error}</Notice>
					{result.retry && (
						<button
							className="app-button patient-card-retry"
							type="button"
							onClick={() => {
								setResult(null)
								setRevision((value) => value + 1)
							}}
						>
							Spróbuj ponownie
						</button>
					)}
				</div>
			)}
			{result?.patient && (
				<>
					<PatientSummary patient={result.patient} />
					<div className="patient-card-panel">
						<nav className="patient-card-tabs" aria-label="Zakładki karty pacjenta">
							{tabs.map(([path, label]) => (
								<NavLink key={path} to={path} state={state} end>
									{label}
								</NavLink>
							))}
						</nav>
						<Outlet context={{ patient: result.patient, endpoint, handleAccessFailure }} />
					</div>
				</>
			)}
		</main>
	)
}

const patientKind = PropTypes.oneOf(["online", "offline"])

PatientCard.propTypes = { id: PropTypes.string.isRequired, kind: patientKind.isRequired }

export function PatientCardLayout({ kind }) {
	const { id } = useParams()
	return <PatientCard key={kind + id} id={id} kind={kind} />
}

PatientCardLayout.propTypes = { kind: patientKind.isRequired }

export function PatientCardIndex({ kind }) {
	const { id } = useParams()
	const { state } = useLocation()
	return <Navigate to={patientPath(id, kind) + "/card"} state={state} replace />
}

PatientCardIndex.propTypes = { kind: patientKind.isRequired }

export function PatientTabPending({ title }) {
	return (
		<section className="patient-card-state">
			<h2>{title}</h2>
			<p>Ta zakładka nie jest jeszcze dostępna.</p>
		</section>
	)
}

PatientTabPending.propTypes = { title: PropTypes.string.isRequired }
