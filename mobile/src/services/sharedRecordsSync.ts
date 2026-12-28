import { eq, inArray, isNull, or } from "drizzle-orm"
import { getDatabaseSession, type DatabaseSession } from "@/db/client"
import { incidents } from "@/db/schema/incidents"
import { prostheses } from "@/db/schema/prostheses/prostheses"
import { conditions, medicalProfiles, medications } from "@/db/schema"
import { shareSyncQueue } from "@/db/schema/shareSyncQueue"
import type { SharePermissions } from "@/db/schema/shares"
import { apiClient } from "./apiClient"
import { getLocalAccountToken } from "./localAccountService"
import { getShares } from "./sharesApi"

const MEDICAL_HISTORY_REQUEST_TIMEOUT_MS = 30_000

type SharedSyncState = {
	published?: { snapshot: string; cursor: number }
	medicalHistory?: Promise<void>
	queue?: Promise<void>
	rerun: boolean
}

const syncStates = new WeakMap<DatabaseSession, SharedSyncState>()

function syncState(session: DatabaseSession): SharedSyncState {
	const state = syncStates.get(session) ?? { rerun: false }
	syncStates.set(session, state)
	return state
}

function queueSharedRecords<T>(session: DatabaseSession, publish: () => Promise<T>): Promise<T> {
	const state = syncState(session)
	const pending = (state.queue ?? Promise.resolve()).then(() => {
		if (getDatabaseSession() !== session) throw new Error("The active account has changed.")
		return publish()
	})
	state.queue = pending.then(
		() => undefined,
		() => undefined
	)
	return pending
}

function moments(row: { createdAt: string; updatedAt: string; deletedAt: string | null }) {
	return {
		created_at: new Date(row.createdAt).toISOString(),
		updated_at: new Date(row.updatedAt).toISOString(),
		deleted_at: row.deletedAt ? new Date(row.deletedAt).toISOString() : null,
	}
}

function medicalHistoryChanges(session: DatabaseSession) {
	const database = session.database.db
	const profile = database
		.select()
		.from(medicalProfiles)
		.where(isNull(medicalProfiles.deletedAt))
		.orderBy(medicalProfiles.createdAt, medicalProfiles.id)
		.get()
	if (!profile) return null

	const rows = database
		.select()
		.from(conditions)
		.where(eq(conditions.medicalProfileId, profile.id))
		.orderBy(conditions.id)
		.all()
	const treatment = database
		.select()
		.from(medications)
		.where(eq(medications.medicalProfileId, profile.id))
		.orderBy(medications.id)
		.all()
	const { created_at, updated_at } = moments(profile)
	return {
		medical_profile: {
			id: profile.id,
			k_level: profile.kLevel,
			created_at,
			updated_at,
		},
		conditions: rows.map((row) => ({
			id: row.id,
			medical_profile_id: profile.id,
			name: row.name,
			...moments(row),
		})),
		medications: treatment.map((row) => ({
			id: row.id,
			medical_profile_id: profile.id,
			name: row.name,
			usage: row.usage,
			...moments(row),
		})),
	}
}

async function postChanges(
	session: DatabaseSession,
	token: string,
	cursor: number | null,
	changes: object,
	timeout?: number
) {
	if (getDatabaseSession() !== session) throw new Error("The active account has changed.")
	const { data } = await apiClient.post<{ data: { cursor: number } }>(
		"/sync",
		{ cursor, changes },
		{ headers: { Authorization: `Bearer ${token}` }, timeout }
	)
	return data.data.cursor
}

async function pushMedicalHistory(
	session: DatabaseSession,
	token: string,
	changes: NonNullable<ReturnType<typeof medicalHistoryChanges>>
) {
	const state = syncState(session)
	const snapshot = JSON.stringify(changes)
	if (snapshot === state.published?.snapshot) return state.published.cursor

	const { medical_profile, conditions, medications } = changes
	if (conditions.length + medications.length <= 999) {
		const cursor = await postChanges(
			session,
			token,
			null,
			changes,
			MEDICAL_HISTORY_REQUEST_TIMEOUT_MS
		)
		state.published = { snapshot, cursor }
		return cursor
	}

	let cursor = await postChanges(
		session,
		token,
		null,
		{ medical_profile },
		MEDICAL_HISTORY_REQUEST_TIMEOUT_MS
	)
	for (const [collection, rows] of [
		["conditions", conditions],
		["medications", medications],
	] as const) {
		for (let offset = 0; offset < rows.length; offset += 500) {
			cursor = await postChanges(
				session,
				token,
				cursor,
				{ [collection]: rows.slice(offset, offset + 500) },
				MEDICAL_HISTORY_REQUEST_TIMEOUT_MS
			)
		}
	}
	state.published = { snapshot, cursor }
	return cursor
}

export function syncSharedMedicalHistory(accountKey: string): Promise<void> {
	const session = getDatabaseSession()
	if (!session || session.key === "guest" || session.key !== accountKey) return Promise.resolve()
	const state = syncState(session)
	if (state.medicalHistory) {
		state.rerun = true
		return state.medicalHistory
	}

	async function publish() {
		if (!session || getDatabaseSession() !== session) return
		const changes = medicalHistoryChanges(session)
		if (!changes) return
		if (JSON.stringify(changes) === state.published?.snapshot) return
		const token = await getLocalAccountToken(accountKey)
		if (!token || getDatabaseSession() !== session) return

		const grants = await getShares(token, MEDICAL_HISTORY_REQUEST_TIMEOUT_MS)
		if (getDatabaseSession() !== session) return
		const recipients = new Set(
			grants
				.filter((grant) => grant.permissions.medical_history)
				.map((grant) => grant.specialist.id.toLowerCase())
		)
		if (!recipients.size) return
		const queued = session.database.db
			.select()
			.from(shareSyncQueue)
			.where(eq(shareSyncQueue.patientId, accountKey.slice("user_".length)))
			.all()
		if (
			queued.some(
				(item) =>
					recipients.has(item.specialistId) &&
					(item.operation === "delete" || item.permissions?.medical_history === false)
			)
		) {
			return
		}

		await pushMedicalHistory(session, token, changes)
	}

	state.medicalHistory = (async () => {
		do {
			state.rerun = false
			try {
				await queueSharedRecords(session, publish)
			} catch (error) {
				if (!state.rerun || getDatabaseSession() !== session) throw error
			}
		} while (state.rerun && getDatabaseSession() === session)
	})().finally(() => {
		state.medicalHistory = undefined
	})
	return state.medicalHistory
}

export function requestSharedMedicalHistorySync(accountKey: string) {
	void syncSharedMedicalHistory(accountKey).catch(() => {
		console.warn("Shared medical history synchronization failed.")
	})
}

export function pushSharedRecords(
	session: DatabaseSession,
	token: string,
	permissions: SharePermissions[]
) {
	return queueSharedRecords(session, () => publishSharedRecords(session, token, permissions))
}

async function publishSharedRecords(
	session: DatabaseSession,
	token: string,
	permissions: SharePermissions[]
) {
	const database = session.database.db
	const incidentIds = [...new Set(permissions.flatMap((grant) => grant.incidents))]
	const sharedProsthesisIds = [...new Set(permissions.flatMap((grant) => grant.prostheses))]
	const prosthesisIds = new Set(sharedProsthesisIds)
	const incidentRows = database
		.select()
		.from(incidents)
		.where(inArray(incidents.id, incidentIds))
		.all()
	const componentIds = new Set<string>()
	for (const incident of incidentRows) {
		prosthesisIds.add(incident.prosthesisId)
		if (incident.componentId) componentIds.add(incident.componentId)
	}

	const prosthesisRows = database
		.select()
		.from(prostheses)
		.where(inArray(prostheses.id, [...prosthesisIds]))
		.all()
	const componentRows = database.query.components
		.findMany({
			where: (fields) =>
				or(
					inArray(fields.id, [...componentIds]),
					inArray(fields.prosthesisId, sharedProsthesisIds)
				),
			with: { model: { with: { brand: true } } },
		})
		.sync()

	const collections = [
		[
			"prostheses",
			prosthesisRows.map((row) => ({
				id: row.id,
				name: row.name,
				side: row.side,
				limb_type: row.limbType,
				amputation_level: row.amputationLevel,
				description: row.description,
				image_ref: row.imageRef,
				start_date: row.startedAt?.slice(0, 10) ?? null,
				replacement_date: row.replacementDate?.slice(0, 10) ?? null,
				...moments(row),
			})),
		],
		[
			"components",
			componentRows.map((row) => ({
				id: row.id,
				prosthesis_id: row.prosthesisId,
				type: row.model.type,
				manufacturer: row.model.brand.name,
				model: row.model.name,
				is_test_socket: row.model.type === "socket" && row.isFinal !== null ? !row.isFinal : null,
				is_historical: row.isHistorical,
				installed_at: new Date(row.assemblyDate).toISOString(),
				replacement_at: row.expectedExchangeDate
					? new Date(row.expectedExchangeDate).toISOString()
					: null,
				warranty_until: row.warrantyEndDate ? new Date(row.warrantyEndDate).toISOString() : null,
				description: row.description,
				remind_exchange_email: row.remindExchangeEmail,
				remind_exchange_app: row.remindExchangeApp,
				remind_exchange_push: row.remindExchangePush,
				remind_warranty_email: row.remindWarrantyEmail,
				remind_warranty_app: row.remindWarrantyApp,
				remind_warranty_push: row.remindWarrantyPush,
				...moments(row),
			})),
		],
		[
			"incidents",
			incidentRows.map((row) => ({
				id: row.id,
				prosthesis_id: row.prosthesisId,
				component_id: row.componentId,
				type: row.type,
				activity: row.activity,
				intensity: row.intensity,
				description: row.description,
				pain_point: row.coordinatesJson ? JSON.parse(row.coordinatesJson) : null,
				occurred_at: new Date(row.occurredAt).toISOString(),
				...moments(row),
			})),
		],
	] as const

	// Publish only the selected records and their references. Keep local dirty flags for full sync.
	let cursor: number | null = null
	if (permissions.some((grant) => grant.medical_history)) {
		const changes = medicalHistoryChanges(session)
		if (changes) cursor = await pushMedicalHistory(session, token, changes)
	}
	for (const [collection, rows] of collections) {
		for (let offset = 0; offset < rows.length; offset += 500) {
			cursor = await postChanges(session, token, cursor, {
				[collection]: rows.slice(offset, offset + 500),
			})
		}
	}
}
