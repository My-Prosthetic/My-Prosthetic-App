import { useEffect, useState } from "react"
import * as Network from "expo-network"

export function useNetworkStatus() {
    const [isConnected, setIsConnected] = useState<boolean | null>(null)

    useEffect(() => {
        let mounted = true


        async function checkConnection() {
            try {
                const state = await Network.getNetworkStateAsync()

                if (mounted) {
                    setIsConnected(
                        state.isConnected === true &&
                        state.isInternetReachable !== false
                    )
                }
            } catch {
                if (mounted) {
                    setIsConnected(false)
                }
            }
        }

        void checkConnection()

        const subscription = Network.addNetworkStateListener((state) => {
            setIsConnected(
                state.isConnected === true &&
                state.isInternetReachable !== false
            )
        })

        return () => {
            mounted = false
            subscription.remove()
        }
    }, [])

    return {
        isConnected,
        isOnline: isConnected === true
    }
}