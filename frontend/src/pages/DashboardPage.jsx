import { useEffect, useMemo, useRef, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { apiError, http, initializeCsrf } from "../api/http.js"
import { AppHeader } from "../components/AppHeader.jsx"
import { DashboardIcon } from "../components/DashboardIcon.jsx"
import { PatientImport } from "../components/PatientImport.jsx"
import { Modal } from "../components/Modal.jsx"
import { Notice } from "../components/Notice.jsx"
import { formatUpdatedAt, prosthesisLabel } from "../utils/patientDisplay.js"
import "./dashboard.css"

export function DashboardPage() {
	const { t } = useTranslation()
	const navigate = useNavigate()
	const [searchParams, setSearchParams] = useSearchParams()
	const query = useMemo(() => {
		const requestedPage = Number(searchParams.get("page"))
		return {
			q: (searchParams.get("q") || "").slice(0, 100),
			filter: searchParams.get("filter") === "attention" ? "attention" : "all",
			page: Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1,
		}
	}, [searchParams])
	const [result, setResult] = useState(null)
	const [loading, setLoading] = useState(true)
	const [error, setError] = useState("")
	const [reload, setReload] = useState(0)
	const [selected, setSelected] = useState(null)
	const [removing, setRemoving] = useState(false)
	const [removeError, setRemoveError] = useState("")
	const [notice, setNotice] = useState("")
	const pending = useRef(false)
	const pendingOpen = useRef(false)
	const [openingId, setOpeningId] = useState(null)
	const [openError, setOpenError] = useState("")
	useEffect(() => {
		let active = true
		const controller = new window.AbortController()
		const timer = window.setTimeout(
			async () => {
				setLoading(true)
				setError("")
				try {
					const { data } = await http.get("/api/shared-patients", {
						params: query,
						signal: controller.signal,
					})
					if (active) {
						setResult(data)
						setLoading(false)
					}
				} catch (failure) {
					if (active && !controller.signal.aborted) {
						setError(apiError(failure).message)
						setLoading(false)
					}
				}
			},
			query.q ? 250 : 0
		)
		return () => {
			active = false
			controller.abort()
			window.clearTimeout(timer)
		}
	}, [query, reload])
	const change = (patch) => {
		setLoading(true)
		setSearchParams({ ...query, ...patch }, { replace: true })
	}
	const openCard = async (patient) => {
		if (pendingOpen.current) return
		pendingOpen.current = true
		setOpeningId(patient.id)
		setOpenError("")
		try {
			if (patient.can_read_incidents) {
				await initializeCsrf()
				await http.post(`/api/shared-patients/${encodeURIComponent(patient.id)}/incidents/read`, {
					incident_ids: patient.unread_incident_ids,
				})
			}
			navigate(`/patients/${encodeURIComponent(patient.id)}`, {
				state: { returnTo: `/dashboard?${searchParams.toString()}` },
			})
		} catch (failure) {
			setOpenError(
				`Nie udało się otworzyć karty i zapisać odczytu. ${t(apiError(failure).message)} Spróbuj ponownie, wybierając „Otwórz Kartę”.`
			)
		} finally {
			pendingOpen.current = false
			setOpeningId(null)
		}
	}
	const remove = async () => {
		if (pending.current) return
		pending.current = true
		setRemoving(true)
		setRemoveError("")
		try {
			await initializeCsrf()
			await http.delete(`/api/shared-patients/${encodeURIComponent(selected.id)}`)
			setNotice(`Usunięto udostępnienie: ${selected.name}.`)
			setSelected(null)
			setLoading(true)
			setReload((value) => value + 1)
		} catch (failure) {
			setRemoveError(apiError(failure).message)
		} finally {
			pending.current = false
			setRemoving(false)
		}
	}
	const meta = result?.meta
	return (
		<div className="dashboard-shell">
			<AppHeader />
			<main className="dashboard-main">
				<div className="dashboard-heading">
					<span className="dashboard-home">
						<DashboardIcon name="home" />
					</span>
					<div>
						<h1>PANEL ZARZĄDZANIA PACJENTAMI</h1>
						<p>
							Przegląd udostępnionych dzienników incydentów, kart miarowych oraz konfiguracji
							sprzętowych
						</p>
					</div>
				</div>
				<div className="dashboard-toolbar">
					<div className="patient-search">
						<DashboardIcon name="search" />
						<input
							aria-label="Szukaj pacjenta"
							placeholder="Szukaj pacjenta (Imię, Nazwisko, ID...)"
							type="search"
							maxLength={100}
							value={query.q}
							onChange={(event) => change({ q: event.target.value, page: 1 })}
						/>
					</div>
					<div className="patient-filters" role="group" aria-label="Filtr pacjentów">
						<button
							type="button"
							className={`filter-button ${query.filter === "all" ? "selected" : ""}`}
							aria-pressed={query.filter === "all"}
							onClick={() => change({ filter: "all", page: 1 })}
						>
							Wszyscy ({result?.counts.all ?? "—"})
						</button>
						<button
							type="button"
							className={`filter-button attention-filter ${query.filter === "attention" ? "selected" : ""}`}
							aria-pressed={query.filter === "attention"}
							onClick={() => change({ filter: "attention", page: 1 })}
						>
							Wymagają uwagi ({result?.counts.attention ?? "—"})
						</button>
					</div>
					<PatientImport />
				</div>
				<Notice error>{openError}</Notice>
				{notice && (
					<p role="status" className="dashboard-feedback">
						{notice}
					</p>
				)}
				<div
					className="patient-table-wrap"
					tabIndex={0}
					role="region"
					aria-label="Lista udostępnionych pacjentów"
					aria-busy={loading}
				>
					<table className="patient-table">
						<caption className="visually-hidden">
							Pacjenci, którzy udostępnili Ci dokumentację
						</caption>
						<colgroup>
							<col className="patient-col" />
							<col className="updated-col" />
							<col className="prosthesis-col" />
							<col className="status-col" />
							<col className="action-col" />
							<col className="delete-col" />
						</colgroup>
						<thead>
							<tr>
								{["Pacjent", "Ostatnia aktualizacja", "Proteza", "Status", "Akcja"].map(
									(heading) => (
										<th key={heading} scope="col">
											{heading}
										</th>
									)
								)}
								<th scope="col" className="delete-heading">
									<span className="visually-hidden">Usuń udostępnienie</span>
								</th>
							</tr>
						</thead>
						<tbody>
							{loading ? (
								<tr>
									<td colSpan={6} className="table-state">
										<p role="status">
											{result
												? "Aktualizowanie listy pacjentów…"
												: "Ładowanie udostępnionych pacjentów…"}
										</p>
									</td>
								</tr>
							) : error ? (
								<tr>
									<td colSpan={6} className="table-state">
										<Notice error>{error}</Notice>
										<button className="app-button" onClick={() => setReload((value) => value + 1)}>
											Spróbuj ponownie
										</button>
									</td>
								</tr>
							) : !result?.data.length ? (
								<tr>
									<td colSpan={6} className="table-state">
										<h2>
											{result?.counts.all === 0 ? "Brak udostępnionych pacjentów" : "Brak wyników"}
										</h2>
										<p>
											{result?.counts.all === 0
												? "Gdy pacjent udostępni Ci dokumentację, pojawi się na tej liście. Możesz także otworzyć lokalny podgląd karty z pliku."
												: "Żaden pacjent nie pasuje do wyszukiwania lub wybranego filtra."}
										</p>
										{result?.counts.all > 0 && (
											<button
												className="app-button"
												onClick={() => change({ q: "", filter: "all", page: 1 })}
											>
												Wyczyść wyszukiwanie i filtr
											</button>
										)}
									</td>
								</tr>
							) : (
								result.data.map((patient) => (
									<tr key={patient.id}>
										<th scope="row">
											<span className="patient-name">{patient.name}</span>
											<span className="patient-id">ID: {patient.display_id}</span>
										</th>
										<td>
											<time dateTime={patient.last_updated_at || undefined}>
												{formatUpdatedAt(patient.last_updated_at)}
											</time>
										</td>
										<td>
											{patient.prostheses.length
												? patient.prostheses.map((prosthesis) => (
														<div key={prosthesis.id}>{prosthesisLabel(prosthesis)}</div>
													))
												: "Brak udostępnionej protezy"}
										</td>
										<td>
											<span
												className={`patient-status ${patient.has_new_incident ? "new" : "stable"}`}
											>
												<span className="status-dot" />
												{patient.has_new_incident ? "Nowy incydent" : "Stan stabilny"}
											</span>
										</td>
										<td>
											<button
												type="button"
												className="open-patient"
												disabled={openingId !== null}
												onClick={() => openCard(patient)}
												aria-label={`Otwórz Kartę: ${patient.name}`}
											>
												{openingId === patient.id ? "Otwieranie…" : "Otwórz Kartę"}
											</button>
										</td>
										<td className="delete-cell">
											<button
												className="icon-button delete-share"
												type="button"
												aria-label={`Usuń udostępnienie: ${patient.name}`}
												onClick={() => {
													setSelected(patient)
													setRemoveError("")
												}}
											>
												<DashboardIcon name="trash" />
											</button>
										</td>
									</tr>
								))
							)}
						</tbody>
					</table>
				</div>
				<div className="patient-pagination">
					<p aria-live="polite">
						{!loading && !error && meta
							? `Pozycje: ${meta.from ?? 0}–${meta.to ?? 0} z ${meta.total} wszystkich pacjentów`
							: ""}
					</p>
					<nav aria-label="Strony listy pacjentów">
						<button
							className="icon-button"
							aria-label="Poprzednia strona"
							disabled={loading || !!error || !meta || meta.current_page <= 1}
							onClick={() => change({ page: meta.current_page - 1 })}
						>
							<DashboardIcon name="previous" />
						</button>
						<button
							className="icon-button"
							aria-label="Następna strona"
							disabled={loading || !!error || !meta || meta.current_page >= meta.last_page}
							onClick={() => change({ page: meta.current_page + 1 })}
						>
							<DashboardIcon name="next" />
						</button>
					</nav>
				</div>
			</main>
			{selected && (
				<Modal title="Usuń udostępnienie" busy={removing} onClose={() => setSelected(null)}>
					<p>
						Czy usunąć udostępnienie dokumentacji pacjenta <strong>{selected.name}</strong>?
					</p>
					<p>
						Utracisz dostęp do dokumentacji. Konto pacjenta i jego udostępnienia innym specjalistom
						zostaną zachowane.
					</p>
					<Notice error>{removeError}</Notice>
					<div className="modal-actions">
						<button className="import-button" disabled={removing} onClick={() => setSelected(null)}>
							Anuluj
						</button>
						<button className="app-button danger-button" disabled={removing} onClick={remove}>
							{removing ? "Usuwanie…" : "Usuń udostępnienie"}
						</button>
					</div>
				</Modal>
			)}
		</div>
	)
}
