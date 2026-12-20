import { useCallback } from "react"
import { useSettings } from "@/context/SettingsContext"
import { formatDate as formatDateUtil, type DateInput } from "../utils/dateTimeUtils"

export function useDateFormatter() {
	const { dateFormat } = useSettings()

	const formatDate = useCallback(
		(date: DateInput | null | undefined, markIfToday: boolean = true) =>
			formatDateUtil(date, dateFormat, markIfToday),
		[dateFormat]
	)

	return {
		formatDate,
		dateFormat,
	}
}
