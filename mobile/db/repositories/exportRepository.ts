import { and, asc, desc, eq, gte, inArray, isNull, lte } from "drizzle-orm"

import { db } from "@/db/client"
import { brands } from "@/db/schema/prostheses/brands"
import { components } from "@/db/schema/prostheses/components"
import { models } from "@/db/schema/prostheses/models"
import { prostheses } from "@/db/schema/prostheses/prostheses"
import { incidents } from "@/db/schema/incidents"
import { conditions } from "@/db/schema/medical/conditions"
import { medicalProfiles } from "@/db/schema/medical/medicalProfiles"
import { medications } from "@/db/schema/medical/medications"
import { users } from "@/db/schema/users"

export interface ProsthesisExportSelection {
	prosthesisId: string
	includeComponents: boolean
	includeIncidents: boolean
}

export interface BuildStructuredExportOptions {
	fromIso: string
	toIso: string
	includeMedicalProfile: boolean
	prostheses: ProsthesisExportSelection[]
}

export interface MedicalProfileExport {
	kLevel: string | null
	conditions: { name: string }[]
	medications: { name: string; usage: string }[]
}

export interface ProsthesisExport {
	prosthesis: {
		name: string
		side: string
		limbType: string
		amputationLevel: string
		description: string | null
		startedAt: string | null
		replacementDate: string | null
	}
	components?: {
		brandName: string
		modelName: string
		category: string
		isFinal: boolean | null
		isHistorical: boolean
		assemblyDate: string
		warrantyEndDate: string | null
		expectedExchangeDate: string | null
		description: string | null
	}[]
	incidents?: {
		component: { brandName: string; modelName: string; category: string } | null
		type: string
		intensity: number | null
		activity: string | null
		description: string | null
		occurredAt: string
	}[]
}

export interface StructuredDataExport {
	schemaVersion: 1
	source: "my-prosthetic-app"
	patientName: string | null
	exportedAt: string
	dateRange: {
		from: string
		to: string
	}
	data: {
		medicalProfile?: MedicalProfileExport
		prostheses: ProsthesisExport[]
	}
}

async function getMedicalProfileSnapshot(): Promise<MedicalProfileExport | undefined> {
	const [profile] = await db
		.select({ kLevel: medicalProfiles.kLevel, id: medicalProfiles.id })
		.from(medicalProfiles)
		.where(isNull(medicalProfiles.deletedAt))
		.orderBy(asc(medicalProfiles.createdAt), asc(medicalProfiles.id))
		.limit(1)

	if (!profile) return undefined

	const [profileConditions, profileMedications] = await Promise.all([
		db
			.select({ name: conditions.name })
			.from(conditions)
			.where(and(eq(conditions.medicalProfileId, profile.id), isNull(conditions.deletedAt)))
			.orderBy(asc(conditions.createdAt), asc(conditions.id)),
		db
			.select({ name: medications.name, usage: medications.usage })
			.from(medications)
			.where(and(eq(medications.medicalProfileId, profile.id), isNull(medications.deletedAt)))
			.orderBy(asc(medications.createdAt), asc(medications.id)),
	])

	return {
		kLevel: profile.kLevel,
		conditions: profileConditions,
		medications: profileMedications,
	}
}

export async function buildStructuredExport({
	fromIso,
	toIso,
	includeMedicalProfile,
	prostheses: selectedProstheses,
}: BuildStructuredExportOptions): Promise<StructuredDataExport> {
	const selectedIds = selectedProstheses
		.filter((selection) => selection.includeComponents || selection.includeIncidents)
		.map((selection) => selection.prosthesisId)
	const uniqueSelectedIds = [...new Set(selectedIds)]

	const [patient, medicalProfile, selectedProsthesisRows] = await Promise.all([
		db.select({ name: users.name }).from(users).orderBy(desc(users.id)).limit(1),
		includeMedicalProfile ? getMedicalProfileSnapshot() : Promise.resolve(undefined),
		uniqueSelectedIds.length > 0
			? db
					.select({
						id: prostheses.id,
						name: prostheses.name,
						side: prostheses.side,
						limbType: prostheses.limbType,
						amputationLevel: prostheses.amputationLevel,
						description: prostheses.description,
						startedAt: prostheses.startedAt,
						replacementDate: prostheses.replacementDate,
					})
					.from(prostheses)
					.where(and(inArray(prostheses.id, uniqueSelectedIds), isNull(prostheses.deletedAt)))
			: Promise.resolve([]),
	])

	const componentProsthesisIds = selectedProstheses
		.filter((selection) => selection.includeComponents)
		.map((selection) => selection.prosthesisId)
	const incidentProsthesisIds = selectedProstheses
		.filter((selection) => selection.includeIncidents)
		.map((selection) => selection.prosthesisId)

	const [componentRows, incidentRows] = await Promise.all([
		componentProsthesisIds.length > 0
			? db
					.select({
						prosthesisId: components.prosthesisId,
						brandName: brands.name,
						modelName: models.name,
						category: models.type,
						isFinal: components.isFinal,
						isHistorical: components.isHistorical,
						assemblyDate: components.assemblyDate,
						warrantyEndDate: components.warrantyEndDate,
						expectedExchangeDate: components.expectedExchangeDate,
						description: components.description,
					})
					.from(components)
					.innerJoin(models, eq(components.modelId, models.id))
					.innerJoin(brands, eq(models.brandId, brands.id))
					.where(
						and(
							inArray(components.prosthesisId, componentProsthesisIds),
							isNull(components.deletedAt)
						)
					)
					.orderBy(asc(components.assemblyDate))
			: Promise.resolve([]),
		incidentProsthesisIds.length > 0
			? db
					.select({
						prosthesisId: incidents.prosthesisId,
						componentBrandName: brands.name,
						componentModelName: models.name,
						componentCategory: models.type,
						type: incidents.type,
						intensity: incidents.intensity,
						activity: incidents.activity,
						description: incidents.description,
						occurredAt: incidents.occurredAt,
					})
					.from(incidents)
					.leftJoin(
						components,
						and(eq(incidents.componentId, components.id), isNull(components.deletedAt))
					)
					.leftJoin(models, eq(components.modelId, models.id))
					.leftJoin(brands, eq(models.brandId, brands.id))
					.where(
						and(
							inArray(incidents.prosthesisId, incidentProsthesisIds),
							gte(incidents.occurredAt, fromIso),
							lte(incidents.occurredAt, toIso),
							isNull(incidents.deletedAt),
							eq(incidents.isSharingWithProsthetist, true)
						)
					)
					.orderBy(asc(incidents.occurredAt))
			: Promise.resolve([]),
	])

	const prosthesesById = new Map(
		selectedProsthesisRows.map((prosthesis) => [prosthesis.id, prosthesis])
	)
	const exportedProstheses: ProsthesisExport[] = []

	for (const selection of selectedProstheses) {
		const prosthesis = prosthesesById.get(selection.prosthesisId)
		if (!prosthesis) continue

		const entry: ProsthesisExport = {
			prosthesis: {
				name: prosthesis.name,
				side: prosthesis.side,
				limbType: prosthesis.limbType,
				amputationLevel: prosthesis.amputationLevel,
				description: prosthesis.description,
				startedAt: prosthesis.startedAt,
				replacementDate: prosthesis.replacementDate,
			},
		}

		if (selection.includeComponents) {
			entry.components = componentRows
				.filter((component) => component.prosthesisId === prosthesis.id)
				.map(({ prosthesisId: _prosthesisId, ...component }) => component)
		}

		if (selection.includeIncidents) {
			entry.incidents = incidentRows
				.filter((incident) => incident.prosthesisId === prosthesis.id)
				.map((incident) => ({
					component:
						incident.componentBrandName || incident.componentModelName
							? {
									brandName: incident.componentBrandName ?? "",
									modelName: incident.componentModelName ?? "",
									category: incident.componentCategory ?? "",
								}
							: null,
					type: incident.type,
					intensity: incident.intensity,
					activity: incident.activity,
					description: incident.description,
					occurredAt: incident.occurredAt,
				}))
		}

		exportedProstheses.push(entry)
	}

	return {
		schemaVersion: 1,
		source: "my-prosthetic-app",
		patientName: patient[0]?.name ?? null,
		exportedAt: new Date().toISOString(),
		dateRange: {
			from: fromIso,
			to: toIso,
		},
		data: {
			...(medicalProfile ? { medicalProfile } : {}),
			prostheses: exportedProstheses,
		},
	}
}

export function hasExportableData(exportData: StructuredDataExport) {
	if (exportData.data.medicalProfile) {
		return true
	}

	return exportData.data.prostheses.some((prosthesisEntry) => {
		const hasComponents = (prosthesisEntry.components?.length ?? 0) > 0
		const hasIncidents = (prosthesisEntry.incidents?.length ?? 0) > 0

		return hasComponents || hasIncidents
	})
}
