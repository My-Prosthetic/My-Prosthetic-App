import { getDatabaseSession, type DatabaseSession } from "@/db/client"
import { saveRecommendationPage } from "@/db/repositories/specialistRepository"
import { apiClient } from "./apiClient"
import { getLocalAccountToken } from "./localAccountService"

interface RecommendationPage {
	data: {
		id: string
		content: string
		created_at: string
		author: { id: string; name: string } | null
	}[]
	meta: { next_cursor: string | null }
}

const pending = new WeakMap<DatabaseSession, Promise<void>>()

export function syncRecommendations(accountKey: string): Promise<void> {
	const session = getDatabaseSession()
	if (!session || session.key === "guest" || session.key !== accountKey) return Promise.resolve()
	const existing = pending.get(session)
	if (existing) return existing
	const sync = fetchRecommendations(session).finally(() => pending.delete(session))
	pending.set(session, sync)
	return sync
}

async function fetchRecommendations(session: DatabaseSession): Promise<void> {
	const token = await getLocalAccountToken(session.key)
	if (getDatabaseSession() !== session) return
	if (!token) throw new Error("Missing recommendation session credentials.")

	const patientId = session.key.slice("user_".length)
	const path = "/patients/" + encodeURIComponent(patientId) + "/notes"
	const requestedCursors = new Set<string>()
	let cursor: string | null = null
	do {
		if (getDatabaseSession() !== session) return
		const page: RecommendationPage = (
			await apiClient.get<RecommendationPage>(path, {
				headers: { Authorization: "Bearer " + token },
				params: { type: "recommendation", cursor },
				timeout: 30_000,
			})
		).data
		if (getDatabaseSession() !== session) return

		saveRecommendationPage(
			session.database.db,
			page.data.map((entry) => {
				const specialist = entry.author ?? { id: "unavailable-recommendation-author", name: "" }
				return {
					specialist,
					message: {
						id: entry.id,
						specialistId: specialist.id,
						content: entry.content,
						createdAt: entry.created_at,
					},
				}
			})
		)

		cursor = page.meta.next_cursor
		if (cursor && requestedCursors.has(cursor)) throw new Error("Repeated recommendation cursor.")
		if (cursor) requestedCursors.add(cursor)
	} while (cursor)
}
