import { File, Paths } from "expo-file-system"

import Icon1 from "@/assets/icons/prosthesis/icon_1.svg"
import Icon2 from "@/assets/icons/prosthesis/icon_2.svg"
import Icon3 from "@/assets/icons/prosthesis/icon_3.svg"
import Icon4 from "@/assets/icons/prosthesis/icon_4.svg"
import Icon5 from "@/assets/icons/prosthesis/icon_5.svg"
import Icon6 from "@/assets/icons/prosthesis/icon_6.svg"
import Icon7 from "@/assets/icons/prosthesis/icon_7.svg"

export const prosthesisIcons = {
	icon1: Icon1,
	icon2: Icon2,
	icon3: Icon3,
	icon4: Icon4,
	icon5: Icon5,
	icon6: Icon6,
	icon7: Icon7,
}

export type ProsthesisIconKey = keyof typeof prosthesisIcons

export type ProsthesisImage =
	{ kind: "icon"; key: ProsthesisIconKey } | { kind: "photo"; path: string }

const defaultIcon: ProsthesisImage = { kind: "icon", key: "icon1" }

export function parseProsthesisImage(imageRef: string | null): ProsthesisImage {
	if (!imageRef) return defaultIcon

	if (imageRef.startsWith("icon:")) {
		const key = imageRef.slice("icon:".length)
		return key in prosthesisIcons ? { kind: "icon", key: key as ProsthesisIconKey } : defaultIcon
	}

	if (imageRef.startsWith("photo:")) {
		const path = imageRef.slice("photo:".length)
		return path ? { kind: "photo", path } : defaultIcon
	}

	return defaultIcon
}

export function buildIconRef(key: ProsthesisIconKey): string {
	return `icon:${key}`
}

export function buildPhotoRef(path: string): string {
	return `photo:${path}`
}

export function resolvePhotoUri(path: string): string {
	return new File(Paths.document, path).uri
}
