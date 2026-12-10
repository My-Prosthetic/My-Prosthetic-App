import type {
	MedicalProfileExport,
	ProsthesisExport,
	StructuredDataExport,
} from "@/db/repositories/exportRepository"
import { COMPONENT_TYPES } from "@/src/constants/componentTypes"

export type FieldValue = string | number | boolean | null | undefined

export interface FormatContext {
	t: (key: string, options?: Record<string, unknown>) => string
	locale: string
	formatDate: (iso: string) => string
	formatDateTime: (iso: string) => string
}

export interface FieldSpec<Row> {
	key: string
	labelKey: string
	value: (row: Row, ctx: FormatContext) => FieldValue
}

export interface ExportReportField {
	key: string
	label: string
	value: string | number | boolean
}

export type ExportRecord = ExportReportField[]

export interface ExportReportSection {
	key: string
	label: string
	noRows: string
	records: ExportRecord[]
	sections?: ExportReportSection[]
}

export interface ExportReport {
	schemaVersion: 1
	source: "my-prosthetic-app"
	title: string
	patient: ExportRecord
	metadata: ExportRecord
	sections: ExportReportSection[]
}

type PatientRow = { name: string | null }
type ProfileRow = Pick<MedicalProfileExport, "kLevel">
type ConditionRow = MedicalProfileExport["conditions"][number]
type MedicationRow = MedicalProfileExport["medications"][number]
type ProsthesisRow = ProsthesisExport["prosthesis"]
type ComponentRow = NonNullable<ProsthesisExport["components"]>[number]
type IncidentRow = NonNullable<ProsthesisExport["incidents"]>[number]

export const EXPORT_VALUE_TRANSLATION_KEYS: Record<string, Record<string, string>> = {
	boolean: {
		true: "settings.export.values.boolean.yes",
		false: "settings.export.values.boolean.no",
	},
	kLevel: {
		K0: "profile.kLevels.K0.label",
		K1: "profile.kLevels.K1.label",
		K2: "profile.kLevels.K2.label",
		K3: "profile.kLevels.K3.label",
		K4: "profile.kLevels.K4.label",
	},
	side: {
		left: "newProsthesis.left",
		right: "newProsthesis.right",
	},
	limbType: {
		upper: "newProsthesis.upper",
		lower: "newProsthesis.lower",
	},
	amputationLevel: {
		hemipelvectomy: "newProsthesis.amputationLevels.lower.hemipelvectomy",
		hip_disarticulation: "newProsthesis.amputationLevels.lower.hipDisarticulation",
		short_thigh: "newProsthesis.amputationLevels.lower.shortThigh",
		medium_thigh: "newProsthesis.amputationLevels.lower.mediumThigh",
		long_thigh: "newProsthesis.amputationLevels.lower.longThigh",
		knee_disarticulation: "newProsthesis.amputationLevels.lower.kneeDisarticulation",
		short_lower_leg: "newProsthesis.amputationLevels.lower.shortLowerLeg",
		medium_lower_leg: "newProsthesis.amputationLevels.lower.mediumLowerLeg",
		long_lower_leg: "newProsthesis.amputationLevels.lower.longLowerLeg",
		syme: "newProsthesis.amputationLevels.lower.syme",
		partial_foot: "newProsthesis.amputationLevels.lower.partialFoot",
		forequarter: "newProsthesis.amputationLevels.upper.forequarter",
		shoulder_disarticulation: "newProsthesis.amputationLevels.upper.shoulderDisarticulation",
		short_upper_arm: "newProsthesis.amputationLevels.upper.shortUpperArm",
		medium_upper_arm: "newProsthesis.amputationLevels.upper.mediumUpperArm",
		long_upper_arm: "newProsthesis.amputationLevels.upper.longUpperArm",
		elbow_disarticulation: "newProsthesis.amputationLevels.upper.elbowDisarticulation",
		short_forearm: "newProsthesis.amputationLevels.upper.shortForearm",
		medium_forearm: "newProsthesis.amputationLevels.upper.mediumForearm",
		long_forearm: "newProsthesis.amputationLevels.upper.longForearm",
		wrist_disarticulation: "newProsthesis.amputationLevels.upper.wristDisarticulation",
		partial_hand: "newProsthesis.amputationLevels.upper.partialHand",
	},
	componentType: Object.fromEntries(
		COMPONENT_TYPES.map((type) => [type, `newComponent.categories.${type}`])
	),
	socketType: {
		true: "newComponent.switches.final",
		false: "newComponent.switches.test",
	},
	componentStatus: {
		true: "newComponent.switches.historical",
		false: "newComponent.switches.active",
	},
	incidentType: {
		pain: "newIncident.types.pain",
		abrasion: "newIncident.types.abrasion",
		poor_fit: "newIncident.types.poorFit",
		phantom_pain: "newIncident.types.phantomPain",
		mechanical_failure: "newIncident.types.mechanicalFailure",
	},
	activity: {
		walking: "newIncident.activities.walking",
		running: "newIncident.activities.running",
		sitting: "newIncident.activities.sitting",
		standing: "newIncident.activities.standing",
		sport: "newIncident.activities.sport",
	},
}

export const PATIENT_FIELDS: FieldSpec<PatientRow>[] = [
	{
		key: "name",
		labelKey: "settings.export.fields.patient.name",
		value: (row) => row.name,
	},
]

export const PROFILE_FIELDS: FieldSpec<ProfileRow>[] = [
	{
		key: "kLevel",
		labelKey: "settings.export.fields.profile.kLevel",
		value: (row, ctx) => enumValue("kLevel", row.kLevel, ctx),
	},
]

export const CONDITION_FIELDS: FieldSpec<ConditionRow>[] = [
	{
		key: "name",
		labelKey: "settings.export.fields.condition.name",
		value: (row) => row.name,
	},
]

export const MEDICATION_FIELDS: FieldSpec<MedicationRow>[] = [
	{
		key: "name",
		labelKey: "settings.export.fields.medication.name",
		value: (row) => row.name,
	},
	{
		key: "usage",
		labelKey: "settings.export.fields.medication.usage",
		value: (row) => row.usage,
	},
]

export const PROSTHESIS_FIELDS: FieldSpec<ProsthesisRow>[] = [
	{
		key: "name",
		labelKey: "settings.export.fields.prosthesis.name",
		value: (row) => row.name,
	},
	{
		key: "side",
		labelKey: "settings.export.fields.prosthesis.side",
		value: (row, ctx) => enumValue("side", row.side, ctx),
	},
	{
		key: "limbType",
		labelKey: "settings.export.fields.prosthesis.limbType",
		value: (row, ctx) => enumValue("limbType", row.limbType, ctx),
	},
	{
		key: "amputationLevel",
		labelKey: "settings.export.fields.prosthesis.amputationLevel",
		value: (row, ctx) => enumValue("amputationLevel", row.amputationLevel, ctx),
	},
	{
		key: "description",
		labelKey: "settings.export.fields.prosthesis.description",
		value: (row) => row.description,
	},
	{
		key: "startedAt",
		labelKey: "settings.export.fields.prosthesis.startedAt",
		value: (row, ctx) => (row.startedAt ? ctx.formatDate(row.startedAt) : undefined),
	},
	{
		key: "replacementDate",
		labelKey: "settings.export.fields.prosthesis.replacementDate",
		value: (row, ctx) => (row.replacementDate ? ctx.formatDate(row.replacementDate) : undefined),
	},
]

export const COMPONENT_FIELDS: FieldSpec<ComponentRow>[] = [
	{
		key: "brandModel",
		labelKey: "settings.export.fields.component.brandModel",
		value: (row) => joinParts(row.brandName, row.modelName),
	},
	{
		key: "category",
		labelKey: "settings.export.fields.component.category",
		value: (row, ctx) => enumValue("componentType", row.category, ctx),
	},
	{
		key: "isFinal",
		labelKey: "settings.export.fields.component.isFinal",
		value: (row, ctx) =>
			row.category === "socket" && row.isFinal !== null
				? enumValue("socketType", String(row.isFinal), ctx)
				: undefined,
	},
	{
		key: "isHistorical",
		labelKey: "settings.export.fields.component.isHistorical",
		value: (row, ctx) => enumValue("componentStatus", String(row.isHistorical), ctx),
	},
	{
		key: "assemblyDate",
		labelKey: "settings.export.fields.component.assemblyDate",
		value: (row, ctx) => ctx.formatDate(row.assemblyDate),
	},
	{
		key: "warrantyEndDate",
		labelKey: "settings.export.fields.component.warrantyEndDate",
		value: (row, ctx) => (row.warrantyEndDate ? ctx.formatDate(row.warrantyEndDate) : undefined),
	},
	{
		key: "expectedExchangeDate",
		labelKey: "settings.export.fields.component.expectedExchangeDate",
		value: (row, ctx) =>
			row.expectedExchangeDate ? ctx.formatDate(row.expectedExchangeDate) : undefined,
	},
	{
		key: "description",
		labelKey: "settings.export.fields.component.description",
		value: (row) => row.description,
	},
]

export const INCIDENT_FIELDS: FieldSpec<IncidentRow>[] = [
	{
		key: "component",
		labelKey: "settings.export.fields.incident.component",
		value: (row) =>
			row.component ? joinParts(row.component.brandName, row.component.modelName) : undefined,
	},
	{
		key: "type",
		labelKey: "settings.export.fields.incident.type",
		value: (row, ctx) => enumValue("incidentType", row.type, ctx),
	},
	{
		key: "intensity",
		labelKey: "settings.export.fields.incident.intensity",
		value: (row, ctx) =>
			row.intensity != null ? `${row.intensity}/10` : ctx.t("settings.export.values.notGiven"),
	},
	{
		key: "activity",
		labelKey: "settings.export.fields.incident.activity",
		value: (row, ctx) => (row.activity ? enumValue("activity", row.activity, ctx) : undefined),
	},
	{
		key: "description",
		labelKey: "settings.export.fields.incident.description",
		value: (row) => row.description,
	},
	{
		key: "occurredAt",
		labelKey: "settings.export.fields.incident.occurredAt",
		value: (row, ctx) => ctx.formatDateTime(row.occurredAt),
	},
]

export const EXPORT_FIELD_SPECS = [
	PATIENT_FIELDS,
	PROFILE_FIELDS,
	CONDITION_FIELDS,
	MEDICATION_FIELDS,
	PROSTHESIS_FIELDS,
	COMPONENT_FIELDS,
	INCIDENT_FIELDS,
]

export const EXPORT_STATIC_TRANSLATION_KEYS = [
	"settings.export.reportTitle",
	"settings.export.generatedAt",
	"settings.export.dateRange",
	"settings.export.medicalProfile",
	"settings.export.profile",
	"settings.export.conditions",
	"settings.export.medications",
	"settings.export.prostheses",
	"settings.export.prosthesis",
	"settings.export.components",
	"settings.export.incidents",
	"settings.export.noRowsInSection",
	"settings.export.values.boolean.yes",
	"settings.export.values.boolean.no",
]

export function joinParts(...parts: (string | null | undefined)[]): string {
	return parts
		.map((part) => part?.trim())
		.filter(Boolean)
		.join(" | ")
}

function warnMissingTranslation(key: string) {
	if (typeof __DEV__ !== "undefined" && __DEV__) {
		console.warn(`[Export] Missing translation for "${key}".`)
	}
}

function translate(key: string, ctx: FormatContext): string {
	const value = ctx.t(key, { defaultValue: key })
	if (value === key) warnMissingTranslation(key)
	return value
}

function enumValue(namespace: string, value: string | null, ctx: FormatContext): FieldValue {
	if (value === null) return undefined

	const key = EXPORT_VALUE_TRANSLATION_KEYS[namespace]?.[value]
	if (!key) {
		warnMissingTranslation(`settings.export.values.${namespace}.${value}`)
		return value
	}

	const translated = ctx.t(key, { defaultValue: key })
	if (translated === key) {
		warnMissingTranslation(key)
		return value
	}
	return translated
}

function buildFields<Row>(row: Row, specs: FieldSpec<Row>[], ctx: FormatContext): ExportRecord {
	return specs.flatMap((spec) => {
		const value = spec.value(row, ctx)
		if (
			value === null ||
			value === undefined ||
			(typeof value === "string" && value.trim() === "")
		) {
			return []
		}

		return [{ key: spec.key, label: translate(spec.labelKey, ctx), value }]
	})
}

function buildRows<Row>(rows: Row[], specs: FieldSpec<Row>[], ctx: FormatContext): ExportRecord[] {
	return rows.map((row) => buildFields(row, specs, ctx)).filter((fields) => fields.length > 0)
}

function section(
	key: string,
	labelKey: string,
	records: ExportRecord[],
	ctx: FormatContext,
	sections?: ExportReportSection[]
): ExportReportSection {
	return {
		key,
		label: translate(labelKey, ctx),
		noRows: translate("settings.export.noRowsInSection", ctx),
		records,
		...(sections ? { sections } : {}),
	}
}

export function buildExportReport(
	exportData: StructuredDataExport,
	ctx: FormatContext
): ExportReport {
	const patient = exportData.patientName
		? buildFields({ name: exportData.patientName }, PATIENT_FIELDS, ctx)
		: []

	const metadata: ExportRecord = [
		{
			key: "generatedAt",
			label: translate("settings.export.generatedAt", ctx),
			value: ctx.formatDateTime(exportData.exportedAt),
		},
		{
			key: "dateRange",
			label: translate("settings.export.dateRange", ctx),
			value: `${ctx.formatDate(exportData.dateRange.from)} – ${ctx.formatDate(exportData.dateRange.to)}`,
		},
	]

	const sections: ExportReportSection[] = []
	const medicalProfile = exportData.data.medicalProfile

	if (medicalProfile) {
		const conditions = section(
			"conditions",
			"settings.export.conditions",
			buildRows(medicalProfile.conditions, CONDITION_FIELDS, ctx),
			ctx
		)
		const medications = section(
			"medications",
			"settings.export.medications",
			buildRows(medicalProfile.medications, MEDICATION_FIELDS, ctx),
			ctx
		)

		sections.push(
			section("medicalProfile", "settings.export.medicalProfile", [], ctx, [
				section(
					"profile",
					"settings.export.profile",
					buildRows([medicalProfile], PROFILE_FIELDS, ctx),
					ctx
				),
				conditions,
				medications,
			])
		)
	}

	if (exportData.data.prostheses.length > 0) {
		const prosthesisSections = exportData.data.prostheses.map((entry) => {
			const children: ExportReportSection[] = []
			if (entry.components) {
				children.push(
					section(
						"components",
						"settings.export.components",
						buildRows(entry.components, COMPONENT_FIELDS, ctx),
						ctx
					)
				)
			}
			if (entry.incidents) {
				children.push(
					section(
						"incidents",
						"settings.export.incidents",
						buildRows(entry.incidents, INCIDENT_FIELDS, ctx),
						ctx
					)
				)
			}

			return section(
				"prosthesis",
				"settings.export.prosthesis",
				buildRows([entry.prosthesis], PROSTHESIS_FIELDS, ctx),
				ctx,
				children
			)
		})
		sections.push(section("prostheses", "settings.export.prostheses", [], ctx, prosthesisSections))
	}

	return {
		schemaVersion: exportData.schemaVersion,
		source: exportData.source,
		title: translate("settings.export.reportTitle", ctx),
		patient,
		metadata,
		sections,
	}
}
