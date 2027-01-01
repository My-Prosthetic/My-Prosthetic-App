import { and, asc, eq, inArray } from "drizzle-orm"

import { getDatabaseSession, type DatabaseSession, type LocalDatabase } from "@/db/client"
import { shareSyncQueue } from "@/db/schema/shareSyncQueue"
import { createShare, updateShare, deleteShare, getShares } from "./sharesApi"
import type { SharePermissions } from "@/db/schema/shares"
import { getLocalAccountToken } from "./localAccountService"
import { pushSharedRecords } from "./sharedRecordsSync"

const activeSyncAccounts = new Map<string, Promise<void>>()
const queuedReruns = new Set<string>()

export function syncPendingShares(expectedAccountKey: string): Promise<void> {
	const existing = activeSyncAccounts.get(expectedAccountKey)
	if (existing) {
		queuedReruns.add(expectedAccountKey)
		return existing
	}

	const pending = (async () => {
		do {
			queuedReruns.delete(expectedAccountKey)
			await runSync(expectedAccountKey)
		} while (queuedReruns.has(expectedAccountKey))
	})().finally(() => {
		activeSyncAccounts.delete(expectedAccountKey)
		queuedReruns.delete(expectedAccountKey)
	})
	activeSyncAccounts.set(expectedAccountKey, pending)
	return pending
}

async function getSyncSession(expectedAccountKey: string) {
	const session = getDatabaseSession()
	if (!session || session.key === "guest" || session.key !== expectedAccountKey) return null
	const token = await getLocalAccountToken(expectedAccountKey)
	return token && getDatabaseSession() === session ? { session, token } : null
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
	session: DatabaseSession,
	token: string,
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
	const serverShares = await getShares(token)

	const currentSession = getDatabaseSession()
	if (currentSession !== session) return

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
	const context = await getSyncSession(expectedAccountKey)
	if (!context) return
	const { session, token } = context

	const patientId = session.key.slice("user_".length)
	const database = session.database.db

	try {
		await recoverInterruptedOperations(session, token, database, patientId)
	} catch (error) {
		console.error("Failed to recover interrupted share operations:", error)
		return
	}
	if (getDatabaseSession() !== session) return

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

	// Process operations one at a time.
	for (const item of queue) {
		// Check that the account hasn't changed.
		const currentSession = getDatabaseSession()

		if (currentSession !== session) {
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
			if (item.operation !== "delete" && item.permissions) {
				await pushSharedRecords(session, token, [item.permissions])
				if (getDatabaseSession() !== session) return
			}
			switch (item.operation) {
				case "create":
					if (!item.permissions) {
						throw new Error("Missing permissions for CREATE operation.")
					}

					await createShare(item.specialistId, item.permissions, token)
					break

				case "update":
					if (!item.permissions) {
						throw new Error("Missing permissions for UPDATE operation.")
					}

					await updateShare(item.specialistId, item.permissions, token)
					break

				case "delete":
					await deleteShare(item.specialistId, token)
					break
			}

			// The API request succeeded. Remove this queue entry.
			if (getDatabaseSession() !== session) return
			database.delete(shareSyncQueue).where(eq(shareSyncQueue.id, item.id)).run()
		} catch (error) {
			if (getDatabaseSession() !== session) return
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
