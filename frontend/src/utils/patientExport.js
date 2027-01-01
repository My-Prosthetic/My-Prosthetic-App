const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value)
const text = (value) => typeof value === "string" && value.length <= 50000
const fields = (value) =>
	Array.isArray(value) &&
	value.length <= 100 &&
	value.every(
		(field) =>
			object(field) &&
			text(field.key) &&
			text(field.label) &&
			(text(field.value) ||
				typeof field.value === "boolean" ||
				(typeof field.value === "number" && Number.isFinite(field.value)))
	)
const sections = (value, depth = 0) =>
	depth <= 8 &&
	Array.isArray(value) &&
	value.length <= 100 &&
	value.every(
		(section) =>
			object(section) &&
			text(section.key) &&
			text(section.label) &&
			text(section.noRows) &&
			Array.isArray(section.records) &&
			section.records.length <= 10000 &&
			section.records.every(fields) &&
			(section.sections === undefined || sections(section.sections, depth + 1))
	)

export function parsePatientExport(source) {
	let report
	try {
		report = JSON.parse(source.replace(/^\uFEFF/, ""))
	} catch {
		throw new Error("Plik zawiera niepoprawny JSON.")
	}
	if (
		!object(report) ||
		report.schemaVersion !== 1 ||
		report.source !== "my-prosthetic-app" ||
		!text(report.title) ||
		!fields(report.patient) ||
		!fields(report.metadata) ||
		!sections(report.sections)
	) {
		throw new Error(
			"Nieobsługiwana struktura pliku. Wybierz eksport JSON raportu My Prosthetic App (wersja 1)."
		)
	}
	return report
}

export function readPatientFile(file) {
	return new Promise((resolve, reject) => {
		if (file.size > 5 * 1024 * 1024) {
			reject(new Error("Plik jest zbyt duży. Maksymalny rozmiar to 5 MB."))
			return
		}
		const reader = new window.FileReader()
		reader.onerror = () => reject(new Error("Nie udało się odczytać pliku. Wybierz go ponownie."))
		reader.onabort = () => reject(new Error("Odczyt pliku został przerwany. Wybierz go ponownie."))
		reader.onload = () => {
			try {
				resolve(parsePatientExport(String(reader.result)))
			} catch (failure) {
				reject(failure)
			}
		}
		reader.readAsText(file, "UTF-8")
	})
}
