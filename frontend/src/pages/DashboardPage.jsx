import { useEffect, useMemo, useRef, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { apiError, http, initializeCsrf } from "../api/http.js"
import { DashboardIcon } from "../components/DashboardIcon.jsx"
import { PatientImport } from "../components/PatientImport.jsx"
import { Modal } from "../components/Modal.jsx"
import { Notice } from "../components/Notice.jsx"
import { formatUpdatedAt, patientPath, prosthesisLabel } from "../utils/patientDisplay.js"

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
	const pending = useRef(null)
	const pendingOpen = useRef(null)
	const [openingId, setOpeningId] = useState(null)
	const [openError, setOpenError] = useState("")
	useEffect(() => {
		return () => {
			pending.current?.abort()
			pendingOpen.current?.abort()
		}
	}, [])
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
		const request = new window.AbortController()
		pendingOpen.current = request
		setOpeningId(patient.id)
		setOpenError("")
		try {
			if (patient.can_read_incidents) {
				await initializeCsrf()
				if (request.signal.aborted) return
				await http.post(
					`/api/shared-patients/${encodeURIComponent(patient.id)}/incidents/read`,
					{ incident_ids: patient.unread_incident_ids },
					{ signal: request.signal }
				)
			}
			if (request.signal.aborted) return
			navigate(patientPath(patient.id, patient.kind) + "/card", {
				state: { returnTo: `/dashboard?${searchParams.toString()}` },
			})
		} catch (failure) {
			if (request.signal.aborted) return
			setOpenError(
				`Nie udało się otworzyć karty i zapisać odczytu. ${t(apiError(failure).message)} Spróbuj ponownie, wybierając „Otwórz Kartę”.`
			)
		} finally {
			pendingOpen.current = null
			if (!request.signal.aborted) setOpeningId(null)
		}
	}
	const remove = async () => {
		if (pending.current) return
		const request = new window.AbortController()
		pending.current = request
		setRemoving(true)
		setRemoveError("")
		try {
			await initializeCsrf()
			if (request.signal.aborted) return
			const offline = selected.kind === "offline"
			const prefix = offline ? "/api/offline-patients/" : "/api/shared-patients/"
			await http.delete(prefix + encodeURIComponent(selected.id), { signal: request.signal })
			if (request.signal.aborted) return
			setNotice(`${offline ? "Zarchiwizowano kartę" : "Usunięto udostępnienie"}: ${selected.name}.`)
			setSelected(null)
			setLoading(true)
			setReload((value) => value + 1)
		} catch (failure) {
			if (!request.signal.aborted) setRemoveError(apiError(failure).message)
		} finally {
			pending.current = null
			if (!request.signal.aborted) setRemoving(false)
		}
	}
	const meta = result?.meta
	const archive = selected?.kind === "offline"
	const removeLabel = archive ? "Zarchiwizuj kartę" : "Usuń udostępnienie"
	return (
		<>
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
							placeholder="Szukaj pacjenta (Imię, Nazwisko, ID)..."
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
					<PatientImport
						onImported={({ id, created }) => {
							setNotice(
								created
									? "Dodano kartę pacjenta offline."
									: "Ten raport jest już na liście pacjentów."
							)
							setReload((value) => value + 1)
							change({ q: "#MP-" + id.toUpperCase(), filter: "all", page: 1 })
						}}
					/>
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
					aria-label="Lista pacjentów"
					aria-busy={loading}
				>
					<table className="patient-table">
						<caption className="visually-hidden">
							Udostępnieni pacjenci i pacjenci dodani z pliku
						</caption>
						<colgroup>
							<col className="patient-col" />
							<col className="updated-col" />
							<col className="prosthesis-col" />
							<col className="status-col" />
							<col className="action-col" />
						</colgroup>
						<thead>
							<tr>
								{["Pacjent", "Ostatnia aktualizacja", "Proteza", "Status", "Akcje"].map(
									(heading) => (
										<th key={heading} scope="col">
											{heading}
										</th>
									)
								)}
							</tr>
						</thead>
						<tbody>
							{loading ? (
								<tr>
									<td colSpan={5} className="table-state">
										<p role="status">
											{result ? "Aktualizowanie listy pacjentów…" : "Ładowanie pacjentów…"}
										</p>
									</td>
								</tr>
							) : error ? (
								<tr>
									<td colSpan={5} className="table-state">
										<Notice error>{error}</Notice>
										<button className="app-button" onClick={() => setReload((value) => value + 1)}>
											Spróbuj ponownie
										</button>
									</td>
								</tr>
							) : !result?.data.length ? (
								<tr>
									<td colSpan={5} className="table-state">
										<h2>{result?.counts.all === 0 ? "Brak pacjentów" : "Brak wyników"}</h2>
										<p>
											{result?.counts.all === 0
												? "Pacjenci pojawią się po udostępnieniu dokumentacji lub zaimportowaniu karty z pliku."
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
									<tr key={patient.kind + patient.id}>
										<th scope="row">
											<span className="patient-name">{patient.name}</span>
											<span className="patient-id">ID: {patient.display_id}</span>
											{patient.kind === "offline" && <span className="patient-kind">Offline</span>}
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
												: patient.kind === "offline"
													? "Brak protezy w raporcie"
													: "Brak udostępnionej protezy"}
										</td>
										<td>
											{patient.kind === "offline" ? (
												"Dane z importu"
											) : (
												<span
													className={`patient-status ${patient.has_new_incident ? "new" : "stable"}`}
												>
													<span className="status-dot" />
													{patient.has_new_incident ? "Nowy incydent" : "Stan stabilny"}
												</span>
											)}
										</td>
										<td>
											<div className="patient-actions">
												<button
													type="button"
													className="open-patient"
													disabled={openingId !== null}
													onClick={() => openCard(patient)}
													aria-label={`Otwórz Kartę: ${patient.name}`}
												>
													{openingId === patient.id ? "Otwieranie…" : "Otwórz Kartę"}
												</button>
												<button
													className="icon-button delete-share"
													type="button"
													aria-label={`${patient.kind === "offline" ? "Zarchiwizuj kartę" : "Usuń udostępnienie"}: ${patient.name}`}
													onClick={() => {
														setSelected(patient)
														setRemoveError("")
													}}
												>
													<DashboardIcon name="trash" />
												</button>
											</div>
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
				<Modal title={removeLabel} busy={removing} onClose={() => setSelected(null)}>
					<p>
						{archive
							? "Czy zarchiwizować kartę pacjenta "
							: "Czy usunąć udostępnienie dokumentacji pacjenta "}
						<strong>{selected.name}</strong>?
					</p>
					<p>
						{archive
							? "Karta zniknie z pulpitu. Raport, notatka i historia zaleceń zostaną zachowane w archiwum."
							: "Utracisz dostęp do dokumentacji. Konto pacjenta i jego udostępnienia innym specjalistom zostaną zachowane."}
					</p>
					<Notice error>{removeError}</Notice>
					<div className="modal-actions">
						<button className="import-button" disabled={removing} onClick={() => setSelected(null)}>
							Anuluj
						</button>
						<button className="app-button danger-button" disabled={removing} onClick={remove}>
							{removing ? "Zapisywanie…" : removeLabel}
						</button>
					</div>
				</Modal>
			)}
		</>
	)
}
