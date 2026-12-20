import PropTypes from "prop-types"
import { useTranslation } from "react-i18next"
import infoIcon from "../assets/icons/info.svg"
export function Notice({ children, error = false }) {
	const { t } = useTranslation()
	if (!children) return null
	return (
		<div
			className={`app-notice ${error ? "error-notice" : "info-notice"}`}
			role={error ? "alert" : "status"}
		>
			{!error && (
				<span className="notice-icon">
					<img src={infoIcon} alt="" />
				</span>
			)}
			<div>{error && typeof children === "string" ? t(children) : children}</div>
		</div>
	)
}

Notice.propTypes = { children: PropTypes.node, error: PropTypes.bool }
