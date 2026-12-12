import { Link, Outlet } from "react-router-dom"
import { Trans, useTranslation } from "react-i18next"
import logo from "../assets/logo.svg"

export function AuthLayout() {
	const { t, i18n } = useTranslation()
	return (
		<div className="auth-shell">
			<aside className="brand-panel">
				<div className="brand-content">
					<Link to="/" className="brand-link" aria-label={t("branding.home")}>
						<img src={logo} className="brand-logo" alt="" />
						<span className="brand-name">MY PROSTHETIC</span>
					</Link>
					<div className="brand-description">
						<p>{t("branding.specialist")}</p>
						<p>
							<Trans
								i18nKey="branding.mobile"
								components={{ br: <br className="desktop-break" /> }}
							/>
						</p>
						<p>{t("branding.stores")}</p>
					</div>
				</div>
			</aside>
			<main className="auth-stage" id="main-content">
				<select
					className="language-select"
					aria-label={t("display.language.label")}
					value={i18n.resolvedLanguage}
					onChange={(event) => i18n.changeLanguage(event.target.value)}
				>
					<option value="pl">Polski</option>
					<option value="en">English</option>
				</select>
				<Outlet />
			</main>
		</div>
	)
}
