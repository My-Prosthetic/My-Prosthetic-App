import PropTypes from "prop-types"
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
import { apiError, http, initializeCsrf } from "../api/http.js"

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
	const [auth, setAuth] = useState({ status: "loading", user: null })
	const [error, setError] = useState("")
	const revision = useRef(0)
	const refresh = useCallback(async () => {
		const current = ++revision.current
		try {
			const { data } = await http.get("/api/profile")
			if (data.data?.role !== "prosthetist") throw new Error("Invalid role")
			if (current !== revision.current) return null
			setAuth({ status: "authenticated", user: data.data })
			setError("")
			return "authenticated"
		} catch (failure) {
			if (current !== revision.current) return null
			if ([401, 403].includes(failure.response?.status)) {
				setAuth((previous) => ({
					status: "guest",
					user: null,
					notice: previous.status === "authenticated" ? "expired" : undefined,
				}))
				setError("")
				return "guest"
			}
			setAuth({ status: "loading", user: null })
			setError(apiError(failure).message)
			return null
		}
	}, [])
	useEffect(() => {
		let active = true
		Promise.resolve().then(() => active && refresh())
		const onFocus = () => refresh()
		window.addEventListener("focus", onFocus)
		const interceptor = http.interceptors.response.use(undefined, (failure) => {
			if (
				!["/api/profile", "/api/web/login"].includes(failure.config?.url) &&
				failure.response?.status === 401
			)
				refresh()
			return Promise.reject(failure)
		})
		const requestRevision = revision
		return () => {
			active = false
			requestRevision.current++
			window.removeEventListener("focus", onFocus)
			http.interceptors.response.eject(interceptor)
		}
	}, [refresh])
	const logout = async () => {
		await initializeCsrf()
		await http.post("/api/web/logout")
		revision.current++
		setAuth({ status: "guest", user: null })
		setError("")
	}
	return (
		<AuthContext.Provider value={{ ...auth, error, refresh, logout }}>
			{children}
		</AuthContext.Provider>
	)
}
export const useAuth = () => useContext(AuthContext)

AuthProvider.propTypes = { children: PropTypes.node.isRequired }
