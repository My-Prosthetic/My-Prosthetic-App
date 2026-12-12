import PropTypes from "prop-types"
import { Navigate, Outlet } from "react-router-dom"
import { useAuth } from "./AuthProvider.jsx"
import { Notice } from "../components/Notice.jsx"
import { Button } from "../components/Form.jsx"

export function AuthRoute({ stage }) {
	const { status, error, refresh, notice } = useAuth()
	if (status === "loading")
		return (
			<section className="auth-card status-card" aria-busy={!error}>
				{error ? (
					<>
						<Notice error>{error}</Notice>
						<Button onClick={refresh}>Spróbuj ponownie</Button>
					</>
				) : (
					<p role="status">Sprawdzanie sesji…</p>
				)}
			</section>
		)
	return status === stage ? (
		<Outlet />
	) : (
		<Navigate
			to={status === "authenticated" ? "/dashboard" : "/login"}
			state={notice ? { notice } : undefined}
			replace
		/>
	)
}

AuthRoute.propTypes = { stage: PropTypes.string.isRequired }
