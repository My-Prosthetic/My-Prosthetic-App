import PropTypes from "prop-types"
import { useTranslation } from "react-i18next"
import { Navigate, Outlet } from "react-router-dom"
import { useAuth } from "./AuthProvider.jsx"
import { Notice } from "../components/Notice.jsx"
import { Button } from "../components/Form.jsx"

export function AuthRoute({ stage }) {
	const { t } = useTranslation()
	const { status, error, refresh, notice } = useAuth()
	if (status === "loading")
		return (
			<section className="auth-card status-card" aria-busy={!error}>
				{error ? (
					<>
						<Notice error>{error}</Notice>
						<Button onClick={refresh}>{t("common.retry")}</Button>
					</>
				) : (
					<p role="status">{t("auth.loading")}</p>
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
