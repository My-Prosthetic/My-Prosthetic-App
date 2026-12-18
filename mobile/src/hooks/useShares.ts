import { useCallback, useState } from "react"
import { useFocusEffect } from "expo-router"
import { useAuth } from "@/context/AuthContext"
import { getLocalShares } from "@/db/repositories/shareRepository"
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

	const refreshShares = useCallback(() => {
		if (status !== "AUTHENTICATED" || !sessionKey) return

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
	}, [status, sessionKey])

	useFocusEffect(
		useCallback(() => {
			if (status !== "AUTHENTICATED" || !sessionKey) return

			let active = true

			refreshShares()

			if (isOnline) {
				void syncPendingShares(sessionKey)
					.then(() => {
						if (active) {
							refreshShares()
						}
					})
					.catch((error) => {
						console.warn("Share synchronization failed:", error)
					})
			}

			return () => {
				active = false
			}
		}, [status, sessionKey, isOnline, refreshShares])
	)

	const isAuthenticated = status === "AUTHENTICATED" && sessionKey !== null
	const isCurrentAccount = isAuthenticated && state.sessionKey === sessionKey

	return {
		shares: isCurrentAccount ? state.shares : [],
		isLoading:
			status === "INITIALIZING" || (isAuthenticated && (!isCurrentAccount || state.isLoading)),
		error: isCurrentAccount ? state.error : null,
		refreshShares,
	}
}
