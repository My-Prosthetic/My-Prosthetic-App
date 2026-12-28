export function formatUpdatedAt(value, now = new Date()) {
	const date = new Date(value)
	if (!value || Number.isNaN(date.getTime())) return "Brak daty aktualizacji"
	const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
	const yesterday = new Date(start)
	yesterday.setDate(yesterday.getDate() - 1)
	const time = date.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })
	if (date >= start && date <= now) return `Dzisiaj, ${time}`
	if (date >= yesterday && date < start) return `Wczoraj, ${time}`
	return formatPatientDate(value, { withTime: true })
}

export function formatPatientDate(value, { withTime = false } = {}) {
	const date = new Date(value)
	if (!value || Number.isNaN(date.getTime())) return "Brak danych"
	return date.toLocaleString("pl-PL", {
		day: "2-digit",
		month: "2-digit",
		year: "numeric",
		...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
	})
}

export function amputationLabel(prosthesis) {
	if (prosthesis.amputation_label !== undefined) return prosthesis.amputation_label
	const side = { left: "Lewa", right: "Prawa" }[prosthesis.side]
	const limb = { upper: "ręka", lower: "noga" }[prosthesis.limb_type]
	return [[side, limb].filter(Boolean).join(" "), prosthesis.amputation_level]
		.filter(Boolean)
		.join(" — ")
}

export function patientPath(id, kind) {
	return (kind === "offline" ? "/offline-patients/" : "/patients/") + encodeURIComponent(id)
}

export function prosthesisLabel(prosthesis) {
	const details = amputationLabel(prosthesis)
	return `${prosthesis.name || "Proteza bez nazwy"}${details ? ` (${details})` : ""}`
}
