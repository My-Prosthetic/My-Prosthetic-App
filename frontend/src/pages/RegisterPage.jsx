import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link, useNavigate } from "react-router-dom"
import { apiError, http, initializeCsrf } from "../api/http.js"
import { Button, FormField, PasswordField } from "../components/Form.jsx"
import { Notice } from "../components/Notice.jsx"
import { getPasswordRequirements, isValidEmail, isValidNip } from "../utils/passwordRequirements.js"

const fields = [
	["first_name", "signup.firstName", "signup.firstName", "given-name"],
	["last_name", "signup.lastName", "signup.lastName", "family-name"],
	["email", "login.email", "signup.emailPlaceholder", "email"],
	["medical_specialization", "signup.specialization", "signup.specializationPlaceholder", "off"],
	["nip", "signup.nip", "signup.nipPlaceholder", "off"],
]
export function RegisterPage() {
	const { t } = useTranslation()
	const [step, setStep] = useState(1)
	const [values, setValues] = useState({
		first_name: "",
		last_name: "",
		email: "",
		medical_specialization: "",
		nip: "",
		password: "",
		password_confirmation: "",
	})
	const [failure, setFailure] = useState(null)
	const [busy, setBusy] = useState(false)
	const submitting = useRef(false)
	const title = useRef(null)
	const navigate = useNavigate()
	const requirements = getPasswordRequirements(values.password, values.password_confirmation).sort(
		(a, b) => Number(a.valid) - Number(b.valid)
	)
	const validPassword = requirements.every((rule) => rule.valid)
	const passwordsMatch = requirements.find((rule) => rule.id === "match").valid
	const change = (event) => {
		const { name, value } = event.target
		setValues((previous) => ({ ...previous, [name]: value }))
		setFailure(null)
	}
	const goToStep = (next) => {
		setStep(next)
		window.setTimeout(() => title.current?.focus(), 0)
	}
	const validateDetails = () => {
		const errors = {}
		for (const [name] of fields) if (!values[name].trim()) errors[name] = "validation.required"
		if (!isValidEmail(values.email.trim()) || values.email.trim().length > 255)
			errors.email = "auth.errors.invalidEmail"
		if (!isValidNip(values.nip)) errors.nip = "signup.validation.invalidNip"
		for (const name of ["first_name", "last_name", "medical_specialization"])
			if (Array.from(values[name].trim()).length > (name === "medical_specialization" ? 255 : 127))
				errors[name] = "validation.tooLong"
		return errors
	}
	const submit = async (event) => {
		event.preventDefault()
		if (submitting.current) return
		const errors = validateDetails()
		if (Object.keys(errors).length) {
			setFailure({ fields: errors, message: "auth.errors.validationFailed" })
			goToStep(1)
			return
		}
		if (step === 1) {
			goToStep(2)
			return
		}
		if (!validPassword) return
		submitting.current = true
		setBusy(true)
		setFailure(null)
		try {
			await initializeCsrf()
			await http.post("/api/web/register", values)
			navigate("/login", {
				replace: true,
				state: { email: values.email.trim(), notice: "created" },
			})
		} catch (error) {
			const result = apiError(error)
			if (error.response?.data?.code === "account_exists") {
				navigate("/login", {
					replace: true,
					state: { email: values.email.trim(), notice: "existing" },
				})
				return
			}
			setFailure(result)
			if (fields.some(([name]) => result.fields[name])) goToStep(1)
		} finally {
			submitting.current = false
			setBusy(false)
		}
	}
	return (
		<section className="auth-card form-card registration-card">
			<h1 ref={title} tabIndex={-1}>
				{t("login.createAccount").toUpperCase()}
			</h1>
			<p className="visually-hidden" role="status">
				{t("signup.step", { step })}
			</p>
			<form onSubmit={submit} noValidate className="auth-form">
				{step === 1 ? (
					<div className="form-fields registration-fields">
						{fields.map(([name, label, placeholder, autoComplete]) => (
							<FormField
								key={name}
								label={t(label)}
								name={name}
								type={name === "email" ? "email" : "text"}
								inputMode={name === "nip" ? "numeric" : undefined}
								autoComplete={autoComplete}
								placeholder={t(placeholder)}
								value={values[name]}
								onChange={change}
								maxLength={name === "nip" ? 20 : name.includes("name") ? 127 : 255}
								error={failure?.fields?.[name]}
								required
								disabled={busy}
							/>
						))}
					</div>
				) : (
					<div className="form-fields">
						<PasswordField
							label={t("login.password")}
							name="password"
							autoComplete="new-password"
							value={values.password}
							onChange={change}
							error={failure?.fields?.password}
							required
							disabled={busy}
						/>
						<PasswordField
							label={t("signup.repeatPassword")}
							name="password_confirmation"
							autoComplete="new-password"
							value={values.password_confirmation}
							onChange={change}
							matched={passwordsMatch}
							error={
								failure?.fields?.password_confirmation ||
								(values.password_confirmation && !passwordsMatch
									? "signup.validation.passwordMismatch"
									: undefined)
							}
							required
							disabled={busy}
						/>
						<section
							className="password-requirements"
							aria-label={t("signup.passwordRequirements")}
						>
							<p>{t("signup.passwordRequirements")}</p>
							<ul>
								{requirements.map((rule) => (
									<li
										key={rule.id}
										className={rule.valid ? "requirement-valid" : "requirement-invalid"}
									>
										<span
											className={`requirement-icon ${rule.valid ? "valid" : "invalid"}`}
											aria-hidden="true"
										/>
										<span className="visually-hidden">
											{t(rule.valid ? "signup.fulfilled" : "signup.unfulfilled")}
										</span>
										{t(rule.label)}
									</li>
								))}
							</ul>
						</section>
					</div>
				)}
				<Notice error>{failure?.message}</Notice>
				<div className="form-actions">
					{step === 2 && (
						<button
							className="text-link back-link"
							type="button"
							onClick={() => goToStep(1)}
							disabled={busy}
						>
							{t("common.back")}
						</button>
					)}
					<Button type="submit" busy={busy} disabled={step === 2 && !validPassword}>
						{step === 1 ? t("common.next") : t("login.createAccount").toUpperCase()}
					</Button>
					<p className="navigation-row">
						{t("login.alreadyHaveAccount")} <Link to="/login">{t("login.logIn2")}</Link>
					</p>
				</div>
			</form>
		</section>
	)
}
