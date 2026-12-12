import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link, useLocation } from "react-router-dom"
import { apiError, http, initializeCsrf } from "../api/http.js"
import { useAuth } from "../auth/AuthProvider.jsx"
import { Button, FormField, PasswordField } from "../components/Form.jsx"
import { Notice } from "../components/Notice.jsx"
import { isValidEmail } from "../utils/passwordRequirements.js"

export function LoginPage() {
	const { t } = useTranslation()
	const location = useLocation()
	const { refresh } = useAuth()
	const [email, setEmail] = useState(location.state?.email || "")
	const [password, setPassword] = useState("")
	const [busy, setBusy] = useState(false)
	const [failure, setFailure] = useState(null)
	const [resetInfo, setResetInfo] = useState(false)
	const submitting = useRef(false)
	const submit = async (event) => {
		event.preventDefault()
		if (submitting.current) return
		const fields = {}
		if (!isValidEmail(email.trim()) || email.trim().length > 255)
			fields.email = "auth.errors.invalidEmail"
		if (!password.trim()) fields.password = "login.validation.passwordRequired"
		if (Object.keys(fields).length) {
			setFailure({ message: "auth.errors.validationFailed", fields })
			return
		}
		submitting.current = true
		setBusy(true)
		setFailure(null)
		try {
			await initializeCsrf()
			await http.post("/api/web/login", { email: email.trim(), password })
			setPassword("")
			await refresh()
		} catch (error) {
			setFailure(apiError(error))
		} finally {
			submitting.current = false
			setBusy(false)
		}
	}
	return (
		<section className="auth-card form-card">
			<h1>{t("login.logIn").toUpperCase()}</h1>
			<form onSubmit={submit} noValidate className="auth-form">
				{location.state?.notice === "expired" && <Notice>{t("login.expired")}</Notice>}
				{location.state?.notice === "existing" && (
					<Notice>
						<p>{t("login.existing")}</p>
						<p>{t("login.existingAction")}</p>
					</Notice>
				)}
				{location.state?.notice === "created" && <Notice>{t("login.created")}</Notice>}
				<div className="form-fields">
					<FormField
						label={t("login.email")}
						name="email"
						type="email"
						autoComplete="username"
						maxLength={255}
						required
						value={email}
						onChange={(event) => setEmail(event.target.value)}
						placeholder={t("signup.emailPlaceholder")}
						error={failure?.fields?.email}
						disabled={busy}
					/>
					<PasswordField
						label={t("login.password")}
						name="password"
						autoComplete="current-password"
						required
						value={password}
						onChange={(event) => setPassword(event.target.value)}
						error={failure?.fields?.password}
						disabled={busy}
					/>
				</div>
				<p className="reset-row">
					{t("login.forgotPassword").toUpperCase()}{" "}
					<button
						type="button"
						className="text-link"
						onClick={() => setResetInfo(!resetInfo)}
						aria-expanded={resetInfo}
					>
						{t("login.reset").toUpperCase()}
					</button>
				</p>
				{resetInfo && <Notice>{t("login.resetUnavailable")}</Notice>}
				<Notice error>{failure?.message}</Notice>
				<div className="form-actions">
					<Button type="submit" busy={busy}>
						{t("login.logIn").toUpperCase()}
					</Button>
					<p className="navigation-row">
						{t("login.noAccount")} <Link to="/register">{t("login.signUpLink")}</Link>
					</p>
				</div>
			</form>
		</section>
	)
}
