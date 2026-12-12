import axios from "axios"
import i18n from "../translations/i18n.js"

export const http = axios.create({
	baseURL: import.meta.env.VITE_API_URL || "http://localhost:8080",
	withCredentials: true,
	withXSRFToken: true,
	headers: { Accept: "application/json" },
	timeout: 15000,
})
http.interceptors.request.use((config) => {
	config.headers.set("Accept-Language", i18n.resolvedLanguage || "pl")
	return config
})

export const initializeCsrf = () => http.get("/sanctum/csrf-cookie")

export function apiError(error) {
	const status = error.response?.status
	const messages = {
		401: "auth.errors.unauthorized",
		403: "auth.errors.forbidden",
		419: "auth.errors.csrfExpired",
		422: "auth.errors.validationFailed",
		429: "auth.errors.tooManyRequests",
	}
	const fields = {
		email:
			status === 401
				? "auth.errors.invalidCredentials"
				: error.response?.data?.code === "account_exists"
					? "auth.errors.emailTaken"
					: "auth.errors.invalidEmail",
		nip: "signup.validation.invalidNip",
		password: "auth.errors.passwordInvalid",
		password_confirmation: "signup.validation.passwordMismatch",
	}
	return {
		status,
		message: status ? messages[status] || "auth.errors.requestFailed" : "auth.errors.network",
		fields: Object.fromEntries(
			Object.keys(error.response?.data?.errors || {}).map((name) => [
				name,
				fields[name] || "validation.invalid",
			])
		),
	}
}
