import { Link, Outlet } from "react-router-dom"
import logo from "../assets/logo.svg"

export function AuthLayout() {
	return (
		<div className="auth-shell">
			<aside className="brand-panel">
				<div className="brand-content">
					<Link to="/" className="brand-link" aria-label="My Prosthetic — strona główna">
						<img src={logo} className="brand-logo" alt="" />
						<span className="brand-name">MY PROSTHETIC</span>
					</Link>
					<div className="brand-description">
						<p>Wersja dla lekarza specjalisty.</p>
						<p>
							Wersja dla użytkownika jest dostępna w formie
							<br className="desktop-break" /> aplikacji mobilnej możliwej do pobrania w:
						</p>
						<p>Sklep Play oraz Apple Store</p>
					</div>
				</div>
			</aside>
			<main className="auth-stage" id="main-content">
				<Outlet />
			</main>
		</div>
	)
}
