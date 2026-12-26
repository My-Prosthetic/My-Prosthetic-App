import { useRef, useState } from "react"
import { Link } from "react-router-dom"
import { useAuth } from "../auth/AuthProvider.jsx"
import { apiError } from "../api/http.js"
import { Notice } from "./Notice.jsx"
import { DashboardIcon } from "./DashboardIcon.jsx"
import logo from "../assets/logo.svg"

export function AppHeader() {
	const { user, logout } = useAuth()
	const [error, setError] = useState("")
	const [busy, setBusy] = useState(false)
	const pending = useRef(false)
	const signOut = async () => {
		if (pending.current) return
		pending.current = true
		setBusy(true)
		setError("")
		try {
			await logout()
		} catch (failure) {
			setError(apiError(failure).message)
		} finally {
			pending.current = false
			setBusy(false)
		}
	}
	return (
		<>
			<header className="app-header">
				<Link to="/dashboard" aria-label="My Prosthetic App — ekran główny">
					<img className="header-logo" src={logo} alt="MP" />
				</Link>
				<div className="header-account">
					<div className="specialist-identity">
						<span>{user?.name}</span>
						<small>{user?.role === "prosthetist" ? "Specjalista Protetyk" : ""}</small>
					</div>
					<button
						className="icon-button profile-unavailable"
						type="button"
						aria-label="Profil — ekran jeszcze niedostępny"
						aria-disabled="true"
						title="Ekran profilu specjalisty nie jest jeszcze dostępny"
					>
						<DashboardIcon name="profile" />
					</button>
					<Link className="icon-button" to="/dashboard" aria-label="Ekran główny">
						<DashboardIcon name="home" />
					</Link>
					<button
						className="app-button logout-button"
						type="button"
						disabled={busy}
						onClick={signOut}
					>
						<svg
							aria-hidden="true"
							width="26"
							height="26"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth="2"
						>
							<path d="M14 4H4v16h10M10 12h12m-5-5 5 5-5 5" />
						</svg>
						{busy ? "WYLOGOWYWANIE…" : "WYLOGUJ"}
					</button>
				</div>
			</header>
			{error && (
				<div className="header-error">
					<Notice error>{error}</Notice>
				</div>
			)}
		</>
	)
}
