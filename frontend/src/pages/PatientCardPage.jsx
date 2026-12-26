import { Link, useLocation, useParams } from "react-router-dom"
import { AppHeader } from "../components/AppHeader.jsx"
import "./dashboard.css"

export function PatientCardPage() {
	const { id } = useParams()
	const { state } = useLocation()
	return (
		<div className="dashboard-shell">
			<AppHeader />
			<main className="dashboard-main patient-card-pending">
				<h1>KARTA PACJENTA</h1>
				<p>ID pacjenta: {id}</p>
				<p>Widok dokumentacji pacjenta nie jest jeszcze dostępny.</p>
				<Link to={state?.returnTo || "/dashboard"}>Wróć do listy pacjentów</Link>
			</main>
		</div>
	)
}
