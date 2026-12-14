import { File, Paths } from "expo-file-system"

import IconLeg from "@/assets/icons/leg_logo.svg"

export const prosthesisIcons = {
	leg: IconLeg,
}

export type ProsthesisIconKey = keyof typeof prosthesisIcons

export type ProsthesisImage =
	{ kind: "icon"; key: ProsthesisIconKey } | { kind: "photo"; path: string }

const defaultIcon: ProsthesisImage = { kind: "icon", key: "leg" }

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
