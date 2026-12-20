import i18n from "@/translations/i18n"

export type DateInput = Date | string

export type DateFormat =
	"YYYY-MM-DD" | "DD-MM-YYYY" | "MM-DD-YYYY" | "YYYY.MM.DD" | "DD.MM.YYYY" | "MM.DD.YYYY"

export interface FormattedDateBadge {
	day: string
	month: string
	accessibilityLabel: string
}

export interface FormatHourOptions {
	hour: number
	minute: number
}

const pad2 = (value: number) => String(value).padStart(2, "0")

const toDate = (value: DateInput) => (value instanceof Date ? value : new Date(value))

const resolveDate = (value: DateInput | null | undefined): Date | null => {
	if (value === null || value === undefined) return null
	const date = toDate(value)
	return Number.isNaN(date.getTime()) ? null : date
}

const getStartOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())

const toTimeOfDay = (value: DateInput | FormatHourOptions): FormatHourOptions => {
	if (typeof value === "object" && "hour" in value) return value

	const date = toDate(value)
	return { hour: date.getHours(), minute: date.getMinutes() }
}

const markIfToday = (text: string, date: Date) =>
	date.toDateString() === new Date().toDateString() ? `${text} (${i18n.t("common.today")})` : text

export const formatHour = (value: DateInput | FormatHourOptions = new Date()): string => {
	const { hour, minute } = toTimeOfDay(value)
	return `${pad2(hour)}:${pad2(minute)}`
}

export const formatDaysAgo = (
	value: DateInput | null | undefined,
	referenceDate: Date = new Date()
): string => {
	const date = resolveDate(value)
	if (!date) return "-"

	const diffDays = Math.round(
		(getStartOfDay(referenceDate).getTime() - getStartOfDay(date).getTime()) / (1000 * 60 * 60 * 24)
	)

	if (diffDays === 0) return `${i18n.t("common.today")}, ${formatHour(date)}`
	if (diffDays === 1) return `${i18n.t("time.yesterday")}, ${formatHour(date)}`
	return `${diffDays} ${i18n.t("time.daysAgo")}`
}

//TODO - rozróżnić 2 formaty danych do wyświetlenia 1. WallTime - przedstawiany zawsze tak jak zapisano oraz 2. UTC - biorący poprawkę na strefy czasowe, liczący wartość w EPOCH
// Dodać funkcję standaryzującą daty do zapisu w db według tych 2 formatów i dostosować backend, by rozróżniał te 2 formaty.
export const formatDate = (
	value: DateInput | null | undefined,
	format: DateFormat = "YYYY-MM-DD",
	markToday: boolean = true
): string => {
	const date = resolveDate(value)
	if (!date) return "-"

	const y = date.getFullYear()
	const m = pad2(date.getMonth() + 1)
	const d = pad2(date.getDate())

	const formatters: Record<DateFormat, string> = {
		"YYYY-MM-DD": `${y}-${m}-${d}`,
		"DD-MM-YYYY": `${d}-${m}-${y}`,
		"MM-DD-YYYY": `${m}-${d}-${y}`,
		"YYYY.MM.DD": `${y}.${m}.${d}`,
		"DD.MM.YYYY": `${d}.${m}.${y}`,
		"MM.DD.YYYY": `${m}.${d}.${y}`,
	}

	return markToday ? markIfToday(formatters[format], date) : formatters[format]
}

export const formatDateBadge = (
	date: Date = new Date(),
	locale: string = "pl"
): FormattedDateBadge => {
	const day = date.toLocaleDateString(locale, { day: "2-digit" })
	const month = date.toLocaleDateString(locale, { month: "short" }).replace(".", "").toUpperCase()
	const accessibilityLabel = date.toLocaleDateString(locale, {
		dateStyle: "full",
	})

	return {
		day,
		month,
		accessibilityLabel,
	}
}

export const combineDateAndTime = (date: Date, { hour, minute }: FormatHourOptions): Date => {
	const result = new Date(date)
	result.setHours(hour, minute, 0, 0)
	return result
}

export const splitMeasuredAt = (value: DateInput): { date: Date; time: FormatHourOptions } => {
	const date = toDate(value)
	return {
		date,
		time: { hour: date.getHours(), minute: date.getMinutes() },
	}
}
