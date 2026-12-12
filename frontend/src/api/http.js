import axios from "axios"

export const http = axios.create({
	baseURL: import.meta.env.VITE_API_URL || "http://localhost:8080",
	withCredentials: true,
	withXSRFToken: true,
	headers: { Accept: "application/json" },
	timeout: 15000,
})
export const initializeCsrf = () => http.get("/sanctum/csrf-cookie")

export function apiError(error) {
	const status = error.response?.status
	const messages = {
		401: "Dane logowania są nieprawidłowe lub sesja wygasła. Zaloguj się ponownie.",
		403: "Nie masz uprawnień do wykonania tej operacji.",
		409: "Ten etap autoryzacji jest już zakończony. Sprawdź bieżący stan sesji.",
		419: "Sesja formularza wygasła. Odśwież stronę i spróbuj ponownie.",
		422: "Sprawdź dane w formularzu.",
		429: "Zbyt wiele prób. Spróbuj ponownie później.",
	}
	return {
		status,
		message: status
			? messages[status] || "Nie udało się wykonać operacji. Spróbuj ponownie."
			: "Nie udało się połączyć z serwerem. Sprawdź połączenie.",
		fields:
			status === 401 && error.response?.data?.errors?.email
				? { email: ["Adres email lub hasło są nieprawidłowe."] }
				: error.response?.data?.errors || {},
	}
}
