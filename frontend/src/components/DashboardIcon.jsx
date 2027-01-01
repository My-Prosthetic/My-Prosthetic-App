import PropTypes from "prop-types"
import "./dashboard-icons.css"

export function DashboardIcon({ name }) {
	return <span className={`dashboard-icon icon-${name}`} aria-hidden="true" />
}
DashboardIcon.propTypes = { name: PropTypes.string.isRequired }
