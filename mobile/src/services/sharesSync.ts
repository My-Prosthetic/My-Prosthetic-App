import { and, asc, eq, inArray } from "drizzle-orm"

import type { LocalDatabase } from "@/db/client"
import { shareSyncQueue } from "@/db/schema/shareSyncQueue"
import { getDatabaseSession } from "@/db/client"
import { createShare, updateShare, deleteShare, getShares } from "./sharesApi"
import type { SharePermissions } from "@/db/schema/shares"
const activeSyncAccounts = new Set<string>()

export async function syncPendingShares(expectedAccountKey: string): Promise<void> {
	console.log("SYNC CALLED:", expectedAccountKey)
	if (activeSyncAccounts.has(expectedAccountKey)) {
		console.log("SYNC SKIPPED: already active")
		return
	}

	activeSyncAccounts.add(expectedAccountKey)

	try {
		await runSync(expectedAccountKey)
	} finally {
		activeSyncAccounts.delete(expectedAccountKey)
	}
}

function samePermissions(a: SharePermissions, b: SharePermissions): boolean {
	const sameIds = (first: string[], second: string[]) => {
		if (first.length !== second.length) return false

		const sortedFirst = [...first].sort()
		const sortedSecond = [...second].sort()

		return sortedFirst.every((id, index) => id === sortedSecond[index])
	}

	return (
		a.medical_history === b.medical_history &&
		sameIds(a.prostheses, b.prostheses) &&
		sameIds(a.incidents, b.incidents)
	)
}

async function recoverInterruptedOperations(
	expectedAccountKey: string,
	database: LocalDatabase["db"],
	patientId: string
): Promise<void> {
	const interrupted = database
		.select()
		.from(shareSyncQueue)
		.where(
			and(
				eq(shareSyncQueue.patientId, patientId),
				inArray(shareSyncQueue.status, ["processing", "failed"])
			)
		)
		.orderBy(asc(shareSyncQueue.createdAt), asc(shareSyncQueue.id))
		.all()

	if (interrupted.length === 0) return

	// Ask the backend for the actual current state.
	const serverShares = await getShares()

	const currentSession = getDatabaseSession()
	if (!currentSession || currentSession.key !== expectedAccountKey) return

	for (const item of interrupted) {
		const serverShare = serverShares.find(
			(share) => share.specialist.id.toLowerCase() === item.specialistId.toLowerCase()
		)

		let operationSucceeded = false

		switch (item.operation) {
			case "create":
				if (serverShare && item.permissions) {
					if (samePermissions(serverShare.permissions, item.permissions)) {
						operationSucceeded = true
					} else {
						// The share exists, but its permissions differ.
						// Convert CREATE into UPDATE.
						database
							.update(shareSyncQueue)
							.set({
								operation: "update",
								status: "pending",
							})
							.where(eq(shareSyncQueue.id, item.id))
							.run()

						continue
					}
				}
				break

			case "update":
				operationSucceeded =
					serverShare !== undefined &&
					item.permissions !== null &&
					samePermissions(serverShare.permissions, item.permissions)
				break

			case "delete":
				operationSucceeded = serverShare === undefined
				break
		}

		if (operationSucceeded) {
			database.delete(shareSyncQueue).where(eq(shareSyncQueue.id, item.id)).run()
		} else {
			// The server does not reflect this operation.
			// Return it to the queue so the normal worker can retry it.
			database
				.update(shareSyncQueue)
				.set({ status: "pending" })
				.where(eq(shareSyncQueue.id, item.id))
				.run()
		}
	}
}

async function runSync(expectedAccountKey: string): Promise<void> {
	console.log("RUN SYNC:", expectedAccountKey)
	const session = getDatabaseSession()

	console.log("SHARE SYNC SESSION:", {
		expectedAccountKey,
		actualSessionKey: session?.key,
	})

	if (!session || session.key === "guest" || session.key !== expectedAccountKey) {
		return
	}

	const patientId = session.key.slice("user_".length)
	const database = session.database.db

	try {
		await recoverInterruptedOperations(expectedAccountKey, database, patientId)
	} catch (error) {
		console.error("Failed to recover interrupted share operations:", error)
		return
	}

	const queue = database
		.select()
		.from(shareSyncQueue)
		.where(
			and(
				eq(shareSyncQueue.patientId, patientId),
				inArray(shareSyncQueue.status, ["pending", "failed"])
			)
		)
		.orderBy(asc(shareSyncQueue.createdAt))
		.all()
	console.log("SHARE SYNC QUEUE:", queue)

	// Process operations one at a time.
	for (const item of queue) {
		// Check that the account hasn't changed.
		const currentSession = getDatabaseSession()

		if (!currentSession || currentSession.key !== expectedAccountKey) {
			return
		}

		// Claim this operation before sending the request.
		const claim = database
			.update(shareSyncQueue)
			.set({ status: "processing" })
			.where(
				and(eq(shareSyncQueue.id, item.id), inArray(shareSyncQueue.status, ["pending", "failed"]))
			)
			.run()

		// Another worker may already have claimed it.
		if (claim.changes === 0) {
			continue
		}

		try {
			switch (item.operation) {
				case "create":
					if (!item.permissions) {
						throw new Error("Missing permissions for CREATE operation.")
					}

					await createShare(item.specialistId, item.permissions)
					break

				case "update":
					if (!item.permissions) {
						throw new Error("Missing permissions for UPDATE operation.")
					}

					await updateShare(item.specialistId, item.permissions)
					break

				case "delete":
					await deleteShare(item.specialistId)
					break
			}

			// The API request succeeded. Remove this queue entry.
			database.delete(shareSyncQueue).where(eq(shareSyncQueue.id, item.id)).run()
		} catch (error) {
			const apiError = error as {
				response?: {
					status?: number
					data?: unknown
				}
			}

			console.log("SHARE SYNC API ERROR:", {
				status: apiError.response?.status,
				data: JSON.stringify(apiError.response?.data, null, 2),
			})
			// Keep the operation for a later retry.
			database
				.update(shareSyncQueue)
				.set({
					status: "failed",
					attempts: item.attempts + 1,
					lastError: error instanceof Error ? error.message : "Unknown synchronization error",
				})
				.where(eq(shareSyncQueue.id, item.id))
				.run()

			// Don't process later operations (CREATE -> DELETE if create fails delete will cause an error)
			return
		}
	}
}
