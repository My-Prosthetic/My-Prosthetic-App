import AsyncStorage from "@react-native-async-storage/async-storage"
import React, { createContext, ReactNode, useContext, useEffect, useState } from "react"
import i18n from "@/translations/i18n"

export type DateFormat =
	"YYYY-MM-DD" | "DD-MM-YYYY" | "MM-DD-YYYY" | "YYYY.MM.DD" | "DD.MM.YYYY" | "MM.DD.YYYY"
export type Language = "pl" | "en"

interface SettingsContextType {
	isLoaded: boolean
	language: Language
	setLanguage: (language: Language) => void

	dateFormat: DateFormat
	setDateFormat: (format: DateFormat) => void

	ttsEnabled: boolean
	setTtsEnabled: (ttsEnabled: boolean) => void
}

const SettingsContext = createContext<SettingsContextType | undefined>(undefined)

const DATE_FORMAT_STORAGE_KEY = "dateFormat"
const LANGUAGE_STORAGE_KEY = "language"
const TTS_ENABLED_STORAGE_KEY = "ttsEnabled"

export function SettingsProvider({ children }: { children: ReactNode }) {
	const [isLoaded, setIsLoaded] = useState(false)
	const [language, setLanguageState] = useState<Language>("pl")
	const [dateFormat, setDateFormatState] = useState<DateFormat>("YYYY-MM-DD")
	const [ttsEnabled, setTtsEnabledState] = useState(false)

	useEffect(() => {
		const loadSettings = async () => {
			try {
				const savedDateFormat = await AsyncStorage.getItem(DATE_FORMAT_STORAGE_KEY)
				const savedLanguage = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)
				const savedTtsEnabled = await AsyncStorage.getItem(TTS_ENABLED_STORAGE_KEY)

				if (savedLanguage === "pl" || savedLanguage === "en") {
					setLanguageState(savedLanguage)
					await i18n.changeLanguage(savedLanguage)
				}

				if (
					savedDateFormat === "YYYY-MM-DD" ||
					savedDateFormat === "DD-MM-YYYY" ||
					savedDateFormat === "MM-DD-YYYY" ||
					savedDateFormat === "YYYY.MM.DD" ||
					savedDateFormat === "DD.MM.YYYY" ||
					savedDateFormat === "MM.DD.YYYY"
				) {
					setDateFormatState(savedDateFormat)
				}

				if (savedTtsEnabled !== null) {
					setTtsEnabledState(savedTtsEnabled === "true")
				}
			} catch (error) {
				console.error("Failed to load settings:", error)
			} finally {
				setIsLoaded(true)
			}
		}

		void loadSettings()
	}, [])

	const setDateFormat = (format: DateFormat) => {
		setDateFormatState(format)

		void AsyncStorage.setItem(DATE_FORMAT_STORAGE_KEY, format)
	}

	const setLanguage = (language: Language) => {
		setLanguageState(language)

		void AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, language)
		void i18n.changeLanguage(language)
	}

	const setTtsEnabled = (enabled: boolean) => {
		setTtsEnabledState(enabled)
		void AsyncStorage.setItem(TTS_ENABLED_STORAGE_KEY, String(enabled))
	}

	return (
		<SettingsContext.Provider
			value={{
				isLoaded,
				dateFormat,
				setDateFormat,
				language,
				setLanguage,
				ttsEnabled,
				setTtsEnabled,
			}}
		>
			{children}
		</SettingsContext.Provider>
	)
}

export function useSettings() {
	const context = useContext(SettingsContext)

	if (!context) {
		throw new Error("useSettings must be used inside SettingsProvider")
	}

	return context
}
