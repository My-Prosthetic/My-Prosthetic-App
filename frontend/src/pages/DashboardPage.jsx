import { useState } from "react"
import { useAuth } from "../auth/AuthProvider.jsx"
import { apiError } from "../api/http.js"
import { Button } from "../components/Form.jsx"
import { Notice } from "../components/Notice.jsx"
export function DashboardPage() {
	const { user, logout } = useAuth()
	const [error, setError] = useState("")
	const [busy, setBusy] = useState(false)
	const signOut = async () => {
		setBusy(true)
		try {
			await logout()
		} catch (failure) {
			setError(apiError(failure).message)
		} finally {
			setBusy(false)
		}
	}
	return (
		<section className="auth-card status-card">
			<h1>PANEL PROTETYKA</h1>
			<p>Witaj, {user?.name}.</p>
			<Notice error>{error}</Notice>
			<Button busy={busy} onClick={signOut}>
				WYLOGUJ
			</Button>
		</section>
	)
}
