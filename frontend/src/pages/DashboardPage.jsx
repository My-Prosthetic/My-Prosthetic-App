import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useAuth } from "../auth/AuthProvider.jsx"
import { apiError } from "../api/http.js"
import { Button } from "../components/Form.jsx"
import { Notice } from "../components/Notice.jsx"
export function DashboardPage() {
	const { t } = useTranslation()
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
			<h1>{t("dashboard.title")}</h1>
			<p>{t("dashboard.welcome", { name: user?.name })}</p>
			<Notice error>{error}</Notice>
			<Button busy={busy} onClick={signOut}>
				{t("dashboard.logout")}
			</Button>
		</section>
	)
}
