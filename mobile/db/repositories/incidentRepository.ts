import * as Crypto from "expo-crypto"
import { and, eq, isNull } from "drizzle-orm"

import { db, getDatabaseSession } from "../client"
import { getLocalShares, updateLocalShare } from "./shareRepository"
import { incidents } from "../schema/incidents"
import { components } from "../schema/prostheses/components"
import { prostheses } from "../schema/prostheses/prostheses"

export type Incident = typeof incidents.$inferSelect

export type IncidentCoordinates = {
	x: number
	y: number
	view: "side" | "top_inside" | "front_back"
}

export type CreateIncidentInput = {
	id?: string
	prosthesisId: string
	componentId?: string
	type: string
	coordinates?: IncidentCoordinates
	intensity?: number
	activity?: string
	description?: string
	occurredAt: string
	photoUris?: string[]
	audioUri?: string
	isSharingWithProsthetist?: boolean
}

export async function createIncident(
	input: CreateIncidentInput,
	sharing?: { accountKey: string; recipientIds: string[] }
) {
	const now = new Date().toISOString()

	const [prosthesis] = await db
		.select({ id: prostheses.id })
		.from(prostheses)
		.where(and(eq(prostheses.id, input.prosthesisId), isNull(prostheses.deletedAt)))

	if (!prosthesis) {
		throw new Error("Active prosthesis not found")
	}

	if (input.componentId) {
		const [component] = await db
			.select({ id: components.id })
			.from(components)
			.where(
				and(
					eq(components.id, input.componentId),
					eq(components.prosthesisId, input.prosthesisId),
					isNull(components.deletedAt)
				)
			)

		if (!component) {
			throw new Error("Component does not belong to the selected prosthesis")
		}
	}

	if (sharing && getDatabaseSession()?.key !== sharing.accountKey) {
		throw new Error("The active account has changed")
	}
	return db.transaction((tx) => {
		const incident = tx
			.insert(incidents)
			.values({
				id: input.id ?? Crypto.randomUUID(),
				prosthesisId: input.prosthesisId,
				componentId: input.componentId ?? null,
				type: input.type,
				coordinatesJson: input.coordinates ? JSON.stringify(input.coordinates) : null,
				intensity: input.intensity ?? null,
				activity: input.activity || null,
				description: input.description?.trim() || null,
				occurredAt: input.occurredAt,
				photoUrisJson: JSON.stringify(input.photoUris ?? []),
				audioUri: input.audioUri ?? null,
				createdAt: now,
				updatedAt: now,
				isSharingWithProsthetist: input.isSharingWithProsthetist ?? false,
				isDirty: true,
			})
			.returning()
			.get()

		if (!incident) {
			throw new Error("Failed to create incident")
		}

		if (sharing) {
			for (const share of getLocalShares(sharing.accountKey)) {
				if (
					!sharing.recipientIds.includes(share.specialistId) ||
					!share.permissions.prostheses.includes(incident.prosthesisId)
				)
					continue
				updateLocalShare(
					sharing.accountKey,
					share.specialistId,
					{
						...share.permissions,
						incidents: [...new Set([...share.permissions.incidents, incident.id])],
					},
					tx
				)
			}
		}
		return incident
	})
}

export async function getIncidentCustomValues() {
	const rows = await db
		.select({ type: incidents.type, activity: incidents.activity })
		.from(incidents)
		.where(isNull(incidents.deletedAt))

	return {
		types: [...new Set(rows.map((row) => row.type).filter(Boolean))],
		activities: [
			...new Set(rows.map((row) => row.activity).filter((value): value is string => !!value)),
		],
	}
}

export async function getIncidentById(id: string): Promise<Incident | null> {
	const [incident] = await db
		.select()
		.from(incidents)
		.where(and(eq(incidents.id, id), isNull(incidents.deletedAt)))
	return incident ?? null
}

export async function getLatestIncident(): Promise<Incident | null> {
	const incident = await db.query.incidents.findFirst({
		where: (fields, { isNull }) => isNull(fields.deletedAt),
		orderBy: (fields, { desc }) => [desc(fields.occurredAt), desc(fields.id)],
	})

	return incident ?? null
}

export async function updateIncident(
	id: string,
	input: CreateIncidentInput
): Promise<Incident | null> {
	return db.transaction(async (tx) => {
		const [existing] = await tx
			.select()
			.from(incidents)
			.where(and(eq(incidents.id, id), isNull(incidents.deletedAt)))
		if (!existing) return null

		const [prosthesis] = await tx
			.select({ id: prostheses.id })
			.from(prostheses)
			.where(and(eq(prostheses.id, input.prosthesisId), isNull(prostheses.deletedAt)))
		if (!prosthesis) throw new Error("Active prosthesis not found")
		if (input.componentId) {
			const [component] = await tx
				.select({ id: components.id })
				.from(components)
				.where(
					and(
						eq(components.id, input.componentId),
						eq(components.prosthesisId, input.prosthesisId),
						isNull(components.deletedAt)
					)
				)
			if (!component) throw new Error("Component does not belong to the selected prosthesis")
		}

		const [updated] = await tx
			.update(incidents)
			.set({
				prosthesisId: input.prosthesisId,
				componentId: input.componentId ?? null,
				type: input.type,
				coordinatesJson: input.coordinates ? JSON.stringify(input.coordinates) : null,
				intensity: input.intensity ?? null,
				activity: input.activity || null,
				description: input.description?.trim() || null,
				occurredAt: input.occurredAt,
				photoUrisJson: JSON.stringify(input.photoUris ?? []),
				audioUri: input.audioUri ?? null,
				isSharingWithProsthetist: input.isSharingWithProsthetist ?? false,
				updatedAt: new Date().toISOString(),
				isDirty: true,
			})
			.where(and(eq(incidents.id, id), isNull(incidents.deletedAt)))
			.returning()
		return updated ?? null
	})
}
