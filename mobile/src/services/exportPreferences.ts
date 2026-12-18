import Storage from "expo-sqlite/kv-store"

import type { ExportFileFormat } from "./dataExportService"

export interface ProsthesisExportPreference {
	incidents: boolean
	components: boolean
}

export interface ExportPreferences {
	format: ExportFileFormat
	fromDate: string
	toDate: string
	medicalProfile: boolean
	prosthesisSelections: Record<string, ProsthesisExportPreference>
}

const STORAGE_KEY_PREFIX = "myprosthetic.export.preferences.v1"

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isDateKey(value: unknown): value is string {
	if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false

	const parsed = new Date(`${value}T00:00:00.000Z`)
	return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function isProsthesisPreference(value: unknown): value is ProsthesisExportPreference {
	return (
		isRecord(value) && typeof value.incidents === "boolean" && typeof value.components === "boolean"
	)
}

export function serializeCalendarDate(date: Date): string {
	const year = String(date.getFullYear()).padStart(4, "0")
	const month = String(date.getMonth() + 1).padStart(2, "0")
	const day = String(date.getDate()).padStart(2, "0")
	return `${year}-${month}-${day}`
}

export function parseCalendarDate(value: string): Date | null {
	if (!isDateKey(value)) return null

	const [year, month, day] = value.split("-").map(Number)
	const date = new Date(year, month - 1, day)
	return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
		? date
		: null
}

export function parseExportPreferences(
	raw: string | null,
	prosthesisIds: readonly string[]
): ExportPreferences | null {
	if (!raw) return null

	let parsed: unknown
	try {
		parsed = JSON.parse(raw)
	} catch (error) {
		console.warn("Could not parse saved export preferences", error)
		return null
	}

	if (
		!isRecord(parsed) ||
		parsed.version !== 1 ||
		(parsed.format !== "pdf" && parsed.format !== "json") ||
		!isDateKey(parsed.fromDate) ||
		!isDateKey(parsed.toDate) ||
		parsed.fromDate >= parsed.toDate ||
		typeof parsed.medicalProfile !== "boolean" ||
		!isRecord(parsed.prosthesisSelections)
	) {
		console.warn("Saved export preferences have an invalid format")
		return null
	}

	const prosthesisSelections: Record<string, ProsthesisExportPreference> = {}
	for (const prosthesisId of prosthesisIds) {
		const selection = parsed.prosthesisSelections[prosthesisId]
		prosthesisSelections[prosthesisId] = isProsthesisPreference(selection)
			? {
					incidents: selection.incidents,
					components: selection.components,
				}
			: { incidents: false, components: false }
	}

	return {
		format: parsed.format,
		fromDate: parsed.fromDate,
		toDate: parsed.toDate,
		medicalProfile: parsed.medicalProfile,
		prosthesisSelections,
	}
}

function getStorageKey(sessionKey: string): string {
	return `${STORAGE_KEY_PREFIX}.${sessionKey}`
}

export async function loadExportPreferences(
	sessionKey: string,
	prosthesisIds: readonly string[]
): Promise<ExportPreferences | null> {
	let raw: string | null
	try {
		raw = await Storage.getItem(getStorageKey(sessionKey))
	} catch (error) {
		console.warn("Could not read saved export preferences", error)
		return null
	}

	return parseExportPreferences(raw, prosthesisIds)
}

export async function saveExportPreferences(
	sessionKey: string,
	preferences: ExportPreferences
): Promise<void> {
	await Storage.setItem(getStorageKey(sessionKey), JSON.stringify({ version: 1, ...preferences }))
}
