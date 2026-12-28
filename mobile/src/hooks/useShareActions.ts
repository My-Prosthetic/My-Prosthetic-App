import { useAuthenticatedAction } from "@/src/hooks/useAuthenticatedAction"
import { updateLocalShare, deleteLocalShare } from "@/db/repositories/shareRepository"
import type { SharePermissions } from "@/db/schema/shares"
import { syncPendingShares } from "@/src/services/sharesSync"

export function useShareActions() {
	const { withAuth } = useAuthenticatedAction()

	const saveShare = (specialistId: string, permissions: SharePermissions) =>
		withAuth(async (key) => {
			updateLocalShare(key, specialistId, permissions)
			await syncPendingShares(key)
		})

	const revokeShare = (specialistId: string) =>
		withAuth(async (key) => {
			deleteLocalShare(key, specialistId)
			await syncPendingShares(key)
		})

	return { saveShare, revokeShare }
}
