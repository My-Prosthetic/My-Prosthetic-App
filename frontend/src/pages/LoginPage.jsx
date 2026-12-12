import { useRef, useState } from "react"
import { Link, useLocation } from "react-router-dom"
import { apiError, http, initializeCsrf } from "../api/http.js"
import { useAuth } from "../auth/AuthProvider.jsx"
import { Button, FormField, PasswordField } from "../components/Form.jsx"
import { Notice } from "../components/Notice.jsx"
import { isValidEmail } from "../utils/passwordRequirements.js"

export function LoginPage() {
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
			fields.email = "Podaj prawidłowy adres email."
		if (!password.trim()) fields.password = "Wpisz hasło."
		if (Object.keys(fields).length) {
			setFailure({ message: "Sprawdź dane w formularzu.", fields })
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
			<h1>ZALOGUJ</h1>
			<form onSubmit={submit} noValidate className="auth-form">
				{location.state?.notice === "expired" && (
					<Notice>Sesja wygasła. Zaloguj się ponownie.</Notice>
				)}
				{location.state?.notice === "existing" && (
					<Notice>
						<p>Do podanego adresu email istnieje już przypisane konto MyProsthetic.</p>
						<p>Zaloguj się lub resetuj hasło.</p>
					</Notice>
				)}
				{location.state?.notice === "created" && (
					<Notice>Konto zostało utworzone. Zaloguj się, aby przejść do panelu protetyka.</Notice>
				)}
				<div className="form-fields">
					<FormField
						label="EMAIL"
						name="email"
						type="email"
						autoComplete="username"
						maxLength={255}
						required
						value={email}
						onChange={(event) => setEmail(event.target.value)}
						placeholder="adresmailowy@email.com"
						error={failure?.fields?.email}
						disabled={busy}
					/>
					<PasswordField
						label="HASŁO"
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
					NIE PAMIĘTASZ HASŁA?{" "}
					<button
						type="button"
						className="text-link"
						onClick={() => setResetInfo(!resetInfo)}
						aria-expanded={resetInfo}
					>
						RESETUJ
					</button>
				</p>
				{resetInfo && (
					<Notice>
						Resetowanie hasła jest dostępne w aplikacji mobilnej My Prosthetic. Widok resetowania w
						panelu webowym nie jest jeszcze dostępny.
					</Notice>
				)}
				<Notice error>{failure?.message}</Notice>
				<div className="form-actions">
					<Button type="submit" busy={busy}>
						ZALOGUJ
					</Button>
					<p className="navigation-row">
						Nie masz konta? <Link to="/register">Stwórz konto</Link>
					</p>
				</div>
			</form>
		</section>
	)
}
