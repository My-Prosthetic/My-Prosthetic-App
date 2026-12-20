import i18next from "i18next"
import { initReactI18next } from "react-i18next"
import pl from "./pl.json"
import en from "./en.json"

let language = "pl"
try {
	const saved = window.localStorage.getItem("language")
	if (["pl", "en"].includes(saved)) language = saved
} catch {
	language = "pl"
}

const i18n = i18next.createInstance()
i18n.on("languageChanged", (language) => {
	document.documentElement.lang = i18n.resolvedLanguage || language
	document.title = i18n.t("app.title")
	try {
		window.localStorage.setItem("language", i18n.resolvedLanguage || language)
	} catch {
		return
	}
})
i18n.use(initReactI18next).init({
	resources: { pl: { translation: pl }, en: { translation: en } },
	lng: language,
	supportedLngs: ["pl", "en"],
	fallbackLng: "en",
	interpolation: { escapeValue: false },
})

export default i18n
