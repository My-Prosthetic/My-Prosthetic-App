import { useCallback, useState, useEffect } from "react"
import { useFocusEffect } from "expo-router"
import { useAuth } from "@/context/AuthContext"
import { getLocalShares } from "@/db/repositories/shares"
import type { Share } from "../services/sharesApi"
import { useNetworkStatus } from "./useNetworkStatus"
import { syncPendingShares } from "../services/sharesSync"

type SharesState = {
	sessionKey: string | null
	shares: Share[]
	isLoading: boolean
	error: "specialists.loadError" | null
}

export function useShares() {
	const { status, sessionKey } = useAuth()
	const { isOnline } = useNetworkStatus()
	const [state, setState] = useState<SharesState>({
		sessionKey: null,
		shares: [],
		isLoading: true,
		error: null,
	})

	const [refreshVersion, setRefreshVersion] = useState(0)

	const refresh = useCallback(() => {
		setRefreshVersion((version) => version + 1)
	}, [])

	useEffect(() => {
		if (status !== "AUTHENTICATED" || !sessionKey || !isOnline) {
			return
		}

		let active = true

		async function sync() {
			await syncPendingShares(sessionKey!)

			if (active) {
				refresh()
			}
		}

		void sync()
		return () => {
			active = false
		}
	}, [status, sessionKey, isOnline, refresh])

	useFocusEffect(
		useCallback(() => {
			if (status !== "AUTHENTICATED" || !sessionKey) return

			let active = true

			const loadLocalShares = () => {
				if (!active) return

				try {
					const rows = getLocalShares(sessionKey)

					const shares: Share[] = rows.map((row) => ({
						specialist: {
							id: row.specialistId,
							name: row.specialistName,
						},
						permissions: row.permissions,
						created_at: row.createdAt,
						updated_at: row.updatedAt,
					}))

					setState({
						sessionKey,
						shares,
						isLoading: false,
						error: null,
					})
				} catch {
					setState({
						sessionKey,
						shares: [],
						isLoading: false,
						error: "specialists.loadError",
					})
				}
			}

			const timer = setTimeout(() => {
				loadLocalShares()

				if (isOnline) {
					void syncPendingShares(sessionKey)
						.then(() => {
							// Reload after synchronization finishes.
							loadLocalShares()
						})
						.catch((error) => {
							console.warn("Share synchronization failed:", error)
						})
				}
			}, 0)

			return () => {
				active = false
				clearTimeout(timer)
			}
		}, [status, sessionKey, isOnline, refreshVersion])
	)

	const isAuthenticated = status === "AUTHENTICATED" && sessionKey !== null
	const isCurrentAccount = isAuthenticated && state.sessionKey === sessionKey

	return {
		shares: isCurrentAccount ? state.shares : [],
		isLoading:
			status === "INITIALIZING" || (isAuthenticated && (!isCurrentAccount || state.isLoading)),
		error: isCurrentAccount ? state.error : null,
		refresh,
	}
}
