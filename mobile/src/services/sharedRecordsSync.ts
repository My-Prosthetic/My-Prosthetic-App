import { and, eq, inArray, isNull, or } from "drizzle-orm"
import { getDatabaseSession, type DatabaseSession } from "@/db/client"
import { incidents } from "@/db/schema/incidents"
import { prostheses } from "@/db/schema/prostheses/prostheses"
import { conditions, medicalProfiles, medications } from "@/db/schema"
import type { SharePermissions } from "@/db/schema/shares"
import { apiClient } from "./apiClient"

export async function pushSharedRecords(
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
		.where(and(inArray(incidents.id, incidentIds), eq(incidents.isDirty, true)))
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

	const moments = (row: { createdAt: string; updatedAt: string; deletedAt: string | null }) => ({
		created_at: new Date(row.createdAt).toISOString(),
		updated_at: new Date(row.updatedAt).toISOString(),
		deleted_at: row.deletedAt ? new Date(row.deletedAt).toISOString() : null,
	})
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
			incidentRows.map((row) => {
				let painPoint: unknown = null
				if (row.coordinatesJson !== null) {
					try {
						painPoint = JSON.parse(row.coordinatesJson)
					} catch (cause) {
						throw new Error(`Invalid coordinates for incident ${row.id}`, { cause })
					}
				}

				return {
					id: row.id,
					prosthesis_id: row.prosthesisId,
					component_id: row.componentId,
					type: row.type,
					activity: row.activity,
					intensity: row.intensity,
					description: row.description,
					pain_point: painPoint,
					occurred_at: new Date(row.occurredAt).toISOString(),
					...moments(row),
				}
			}),
		],
	] as const

	// Publish only the selected records and their references. Keep local dirty flags for full sync.
	let cursor: number | null = null
	if (permissions.some((grant) => grant.medical_history)) {
		const profile = database
			.select()
			.from(medicalProfiles)
			.where(isNull(medicalProfiles.deletedAt))
			.get()
		if (profile) {
			const rows = database
				.select()
				.from(conditions)
				.where(eq(conditions.medicalProfileId, profile.id))
				.all()
			const treatment = database
				.select()
				.from(medications)
				.where(eq(medications.medicalProfileId, profile.id))
				.all()
			const profileChanges = {
				medical_profile: {
					id: profile.id,
					k_level: profile.kLevel,
					created_at: moments(profile).created_at,
					updated_at: moments(profile).updated_at,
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
			const response = await apiClient.post<{ data: { cursor: number } }>(
				"/sync",
				{ cursor, changes: profileChanges },
				{ headers: { Authorization: `Bearer ${token}` } }
			)
			cursor = response.data.data.cursor
		}
	}
	for (const [collection, rows] of collections) {
		for (let offset = 0; offset < rows.length; offset += 500) {
			if (getDatabaseSession() !== session) throw new Error("The active account has changed.")
			const { data } = await apiClient.post<{ data: { cursor: number } }>(
				"/sync",
				{ cursor, changes: { [collection]: rows.slice(offset, offset + 500) } },
				{ headers: { Authorization: `Bearer ${token}` } }
			)
			cursor = data.data.cursor
		}
	}
}
