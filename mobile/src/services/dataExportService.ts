import * as FileSystem from "expo-file-system/legacy"
import * as Print from "expo-print"
import * as Sharing from "expo-sharing"
import { Platform } from "react-native"

import type { StructuredDataExport } from "@/db/repositories/exportRepository"
import {
	buildExportReport,
	type ExportRecord,
	type ExportReport,
	type ExportReportSection,
	type FormatContext,
} from "@/src/services/exportReport"

export type ExportFileFormat = "pdf" | "json"

interface GenerateExportFileOptions {
	format: ExportFileFormat
	exportData: StructuredDataExport
	locale: string
	t: FormatContext["t"]
}

export interface GeneratedExportFile {
	uri: string
	fileName: string
	mimeType: "application/pdf" | "application/json"
	uti: "com.adobe.pdf" | "public.json"
	base64?: string
	textContent?: string
}

export interface DownloadExportResult {
	saved: boolean
	cancelled: boolean
	uri?: string
}

function escapeHtml(value: unknown) {
	const normalized =
		value === null || value === undefined
			? ""
			: typeof value === "object"
				? JSON.stringify(value)
				: String(value)

	return normalized
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#039;")
}

function renderObjectTable(row: ExportRecord, noRowsLabel: string) {
	if (row.length === 0) {
		return `<p class="empty">${escapeHtml(noRowsLabel)}</p>`
	}

	return `
		<table class="kv-table">
			<tbody>
				${row
					.map(
						(field) => `
							<tr>
								<th>${escapeHtml(field.label)}</th>
								<td>${escapeHtml(field.value)}</td>
							</tr>
						`
					)
					.join("")}
			</tbody>
		</table>
	`
}

function renderRowsTable(rows: ExportRecord[], noRowsLabel: string) {
	if (rows.length === 0) {
		return `<p class="empty">${escapeHtml(noRowsLabel)}</p>`
	}

	const columns = Array.from(
		new Map(rows.flatMap((row) => row.map((field) => [field.key, field.label]))).entries()
	)

	return `
		<div class="table-wrap">
			<table>
				<thead>
					<tr>
						${columns.map(([, label]) => `<th>${escapeHtml(label)}</th>`).join("")}
					</tr>
				</thead>
				<tbody>
					${rows
						.map(
							(row) => `
								<tr>
									${columns
										.map(([key]) => {
											const field = row.find((item) => item.key === key)
											return `<td>${escapeHtml(field?.value)}</td>`
										})
										.join("")}
								</tr>
							`
						)
						.join("")}
				</tbody>
			</table>
		</div>
	`
}

function renderSection(section: ExportReportSection, depth = 0): string {
	const heading = depth === 0 ? "h2" : "h3"
	const hasChildren = (section.sections?.length ?? 0) > 0
	const rows =
		section.records.length > 0
			? renderRowsTable(section.records, section.noRows)
			: hasChildren
				? ""
				: `<p class="empty">${escapeHtml(section.noRows)}</p>`
	const children = section.sections?.map((child) => renderSection(child, depth + 1)).join("") ?? ""

	return `
		<section${section.key === "prosthesis" ? ' class="prosthesis"' : ""}>
			<${heading}>${escapeHtml(section.label)}</${heading}>
			${rows}
			${children}
		</section>
	`
}

function buildPdfHtml(report: ExportReport) {
	return `<!DOCTYPE html>
<html>
<head>
	<meta charset="utf-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1" />
	<style>
		@page { margin: 24px; }
		body {
			font-family: Arial, sans-serif;
			color: #2B3A51;
			font-size: 11px;
		}
		h1 {
			color: #065A8E;
			font-size: 22px;
			margin: 0 0 12px;
		}
		h2 {
			color: #065A8E;
			font-size: 16px;
			margin: 24px 0 8px;
		}
		h3 {
			color: #065A8E;
			font-size: 13px;
			margin: 15px 0 6px;
		}
		.meta {
			margin-bottom: 18px;
			color: #526274;
		}
		.meta p {
			margin: 3px 0;
		}
		.prosthesis {
			page-break-inside: avoid;
		}
		.table-wrap {
			width: 100%;
			overflow: hidden;
		}
		table {
			border-collapse: collapse;
			width: 100%;
			table-layout: fixed;
		}
		th, td {
			border: 1px solid #D3EEFF;
			padding: 6px;
			vertical-align: top;
			word-break: break-word;
			font-size: 9px;
		}
		th {
			background: #F1F6FB;
			color: #065A8E;
		}
		.kv-table th {
			width: 32%;
			text-align: left;
		}
		.empty {
			color: #526274;
		}
	</style>
</head>
<body>
	<h1>${escapeHtml(report.title)}</h1>

	<div class="meta">
		${report.patient.length > 0 ? renderObjectTable(report.patient, "") : ""}
		${renderObjectTable(report.metadata, "")}
	</div>

	${report.sections.map((section) => renderSection(section)).join("")}
</body>
</html>`
}

function buildFileName(extension: "pdf" | "json") {
	const timestamp = new Date()
		.toISOString()
		.replace(/[:.]/g, "-")
		.replace("T", "_")
		.replace("Z", "")

	return `my-prosthetic-export_${timestamp}.${extension}`
}

async function generateJsonFile(report: ExportReport): Promise<GeneratedExportFile> {
	if (!FileSystem.cacheDirectory) {
		throw new Error("Cache directory is unavailable")
	}

	const fileName = buildFileName("json")
	const uri = `${FileSystem.cacheDirectory}${fileName}`
	const textContent = JSON.stringify(report, null, 2)

	await FileSystem.writeAsStringAsync(uri, textContent, {
		encoding: FileSystem.EncodingType.UTF8,
	})

	return {
		uri,
		fileName,
		mimeType: "application/json",
		uti: "public.json",
		textContent,
	}
}

async function generatePdfFile(report: ExportReport): Promise<GeneratedExportFile> {
	if (!FileSystem.cacheDirectory) {
		throw new Error("Cache directory is unavailable")
	}

	const html = buildPdfHtml(report)
	const fileName = buildFileName("pdf")

	const result = await Print.printToFileAsync({
		html,
		base64: true,
	})

	if (!result.base64) {
		throw new Error("expo-print did not return PDF Base64 data")
	}

	// result.uri points to expo-print's private Print cache on Android.
	// Recreate the PDF in our own cache so expo-sharing can read it.
	const uri = `${FileSystem.cacheDirectory}${fileName}`

	await FileSystem.writeAsStringAsync(uri, result.base64, {
		encoding: FileSystem.EncodingType.Base64,
	})

	return {
		uri,
		fileName,
		mimeType: "application/pdf",
		uti: "com.adobe.pdf",
		base64: result.base64,
	}
}

export async function generateExportFile({
	format,
	exportData,
	locale,
	t,
}: GenerateExportFileOptions): Promise<GeneratedExportFile> {
	const dateFormatter = new Intl.DateTimeFormat(locale, {
		day: "2-digit",
		month: "2-digit",
		year: "numeric",
	})
	const dateTimeFormatter = new Intl.DateTimeFormat(locale, {
		day: "2-digit",
		month: "2-digit",
		year: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	})
	const report = buildExportReport(exportData, {
		t,
		locale,
		formatDate: (iso) => dateFormatter.format(new Date(iso)),
		formatDateTime: (iso) => dateTimeFormatter.format(new Date(iso)),
	})

	if (format === "json") {
		return generateJsonFile(report)
	}

	return generatePdfFile(report)
}

export async function downloadExportFile(file: GeneratedExportFile): Promise<DownloadExportResult> {
	if (Platform.OS === "android") {
		const permission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync()

		if (!permission.granted) {
			return {
				saved: false,
				cancelled: true,
			}
		}

		const destinationUri = await FileSystem.StorageAccessFramework.createFileAsync(
			permission.directoryUri,
			file.fileName,
			file.mimeType
		)

		if (file.mimeType === "application/pdf") {
			if (!file.base64) {
				throw new Error("Generated PDF has no Base64 content")
			}

			await FileSystem.writeAsStringAsync(destinationUri, file.base64, {
				encoding: FileSystem.EncodingType.Base64,
			})
		} else {
			if (file.textContent === undefined) {
				throw new Error("Generated JSON has no text content")
			}

			await FileSystem.writeAsStringAsync(destinationUri, file.textContent, {
				encoding: FileSystem.EncodingType.UTF8,
			})
		}

		return {
			saved: true,
			cancelled: false,
			uri: destinationUri,
		}
	}

	if (!FileSystem.documentDirectory) {
		throw new Error("Document directory is unavailable")
	}

	const destinationUri = `${FileSystem.documentDirectory}${file.fileName}`

	if (file.mimeType === "application/pdf") {
		if (!file.base64) {
			throw new Error("Generated PDF has no Base64 content")
		}

		await FileSystem.writeAsStringAsync(destinationUri, file.base64, {
			encoding: FileSystem.EncodingType.Base64,
		})
	} else {
		if (file.textContent === undefined) {
			throw new Error("Generated JSON has no text content")
		}

		await FileSystem.writeAsStringAsync(destinationUri, file.textContent, {
			encoding: FileSystem.EncodingType.UTF8,
		})
	}

	return {
		saved: true,
		cancelled: false,
		uri: destinationUri,
	}
}

export async function shareExportFile(file: GeneratedExportFile, options: { dialogTitle: string }) {
	const sharingAvailable = await Sharing.isAvailableAsync()

	if (!sharingAvailable) {
		return false
	}

	await Sharing.shareAsync(file.uri, {
		dialogTitle: options.dialogTitle,
		mimeType: file.mimeType,
		UTI: file.uti,
	})

	return true
}
