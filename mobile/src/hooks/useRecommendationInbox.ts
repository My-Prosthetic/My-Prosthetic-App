import { useCallback, useState } from "react"
import { AppState } from "react-native"
import { useFocusEffect } from "expo-router"
import { addNetworkStateListener } from "expo-network"
import { useAuth } from "@/context/AuthContext"
import { getDatabaseSession } from "@/db/client"
import { syncRecommendations } from "@/src/services/recommendationsSync"

export function useRecommendationInbox<T>(read: () => Promise<T>) {
	const { sessionKey, status } = useAuth()
	const [data, setData] = useState<T | null>(null)
	const [loading, setLoading] = useState(true)
	const [loadError, setLoadError] = useState(false)
	const [syncError, setSyncError] = useState(false)
	useFocusEffect(
		useCallback(() => {
			const session = getDatabaseSession()
			if (!session || session.key !== sessionKey) return
			const accountKey = session.key
			let focused = true
			let syncing = false
			let retryRequested = false
			let online: boolean | undefined
			let revision = 0
			const current = () => focused && getDatabaseSession() === session

			async function reload() {
				if (!current()) return
				const request = ++revision
				try {
					const cached = await read()
					if (current() && request === revision) {
						setData(cached)
						setLoadError(false)
					}
				} catch {
					if (current() && request === revision) setLoadError(true)
				} finally {
					if (current() && request === revision) setLoading(false)
				}
			}

			async function synchronize() {
				if (!current()) return
				if (syncing) {
					retryRequested = true
					return
				}
				syncing = true
				do {
					retryRequested = false
					try {
						await syncRecommendations(accountKey)
						if (current()) setSyncError(false)
						break
					} catch {
						if (current() && !retryRequested) setSyncError(true)
					}
				} while (retryRequested && current())
				syncing = false
				await reload()
			}

			void reload()
			if (status !== "AUTHENTICATED")
				return () => {
					focused = false
				}

			void synchronize()
			const connection = addNetworkStateListener((state) => {
				const connected = state.isConnected === true && state.isInternetReachable !== false
				const recovered = connected && online !== true
				online = connected
				if (recovered && AppState.currentState === "active") void synchronize()
			})
			const foreground = AppState.addEventListener("change", (state) => {
				if (state === "active") void synchronize()
			})
			return () => {
				focused = false
				connection.remove()
				foreground.remove()
			}
		}, [read, sessionKey, status])
	)
	return { data, loading, loadError, syncError }
}
