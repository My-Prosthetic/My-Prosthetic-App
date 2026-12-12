import { Link } from "react-router-dom"
export function LandingPage() {
	return (
		<section className="auth-card landing-card" aria-label="Panel protetyka">
			<Link className="btn app-button landing-button" to="/login">
				ZALOGUJ
			</Link>
			<Link className="btn app-button landing-button" to="/register">
				UTWÓRZ KONTO
			</Link>
			<button
				className="btn app-button outline-button landing-button"
				disabled
				aria-describedby="about-unavailable"
			>
				O NAS
			</button>
			<span id="about-unavailable" className="visually-hidden">
				Informacje o projekcie nie zostały jeszcze udostępnione.
			</span>
		</section>
	)
}
