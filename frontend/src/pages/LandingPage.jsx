import { Link } from "react-router-dom"
import { useTranslation } from "react-i18next"
export function LandingPage() {
	const { t } = useTranslation()
	return (
		<section className="auth-card landing-card" aria-label={t("landing.label")}>
			<Link className="btn app-button landing-button" to="/login">
				{t("login.logIn").toUpperCase()}
			</Link>
			<Link className="btn app-button landing-button" to="/register">
				{t("login.createAccount").toUpperCase()}
			</Link>
			<button
				className="btn app-button outline-button landing-button"
				disabled
				aria-describedby="about-unavailable"
			>
				{t("landing.about")}
			</button>
			<span id="about-unavailable" className="visually-hidden">
				{t("landing.aboutUnavailable")}
			</span>
		</section>
	)
}
