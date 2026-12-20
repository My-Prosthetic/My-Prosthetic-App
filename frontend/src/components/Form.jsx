import PropTypes from "prop-types"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import validIcon from "../assets/icons/password-valid.svg"
import eyeIcon from "../assets/icons/eye.svg"
import eyeOffIcon from "../assets/icons/eye-off.svg"

export function Button({ children, busy = false, disabled = false, ...props }) {
	const { t } = useTranslation()
	return (
		<button className="btn app-button" disabled={disabled || busy} aria-busy={busy} {...props}>
			{busy ? t("common.busy") : children}
		</button>
	)
}
export function FormField({ label, name, error, ...props }) {
	const { t, i18n } = useTranslation()
	return (
		<div className="field">
			<label htmlFor={name}>{label.toLocaleUpperCase(i18n.resolvedLanguage)}</label>
			<input
				id={name}
				name={name}
				className="form-control"
				aria-invalid={Boolean(error)}
				aria-describedby={error ? `${name}-error` : undefined}
				{...props}
			/>
			{error && (
				<span className="field-error" id={`${name}-error`}>
					{Array.isArray(error) ? error.map((key) => t(key)).join(" ") : t(error)}
				</span>
			)}
		</div>
	)
}
export function PasswordField({ label, name, error, matched = false, ...props }) {
	const { t, i18n } = useTranslation()
	const [visible, setVisible] = useState(false)
	return (
		<div className="password-field">
			<FormField
				label={label}
				name={name}
				error={error}
				type={visible ? "text" : "password"}
				{...props}
			/>
			<div className="password-tools">
				{matched && (
					<span className="match-icon" role="img" aria-label={t("signup.passwordRules.match")}>
						<img src={validIcon} alt="" />
					</span>
				)}
				<button
					type="button"
					className="visibility-toggle"
					onClick={() => setVisible(!visible)}
					aria-label={t(visible ? "common.hidePassword" : "common.showPassword", {
						field: label.toLocaleLowerCase(i18n.resolvedLanguage),
					})}
					aria-pressed={visible}
				>
					<img src={visible ? eyeOffIcon : eyeIcon} alt="" />
				</button>
			</div>
		</div>
	)
}

Button.propTypes = {
	children: PropTypes.node,
	busy: PropTypes.bool,
	disabled: PropTypes.bool,
}
FormField.propTypes = {
	label: PropTypes.string.isRequired,
	name: PropTypes.string.isRequired,
	error: PropTypes.oneOfType([PropTypes.string, PropTypes.arrayOf(PropTypes.string)]),
}
PasswordField.propTypes = { ...FormField.propTypes, matched: PropTypes.bool }
