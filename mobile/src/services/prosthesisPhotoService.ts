import * as Crypto from "expo-crypto"
import { ImageManipulator, SaveFormat } from "expo-image-manipulator"
import { Directory, File, Paths } from "expo-file-system"

import { getDatabaseSession } from "@/db/client"
import { safeId } from "@/src/utils/fileMetadata"

export async function saveProsthesisPhoto(
	prosthesisId: string,
	sourceUri: string
): Promise<string> {
	const session = getDatabaseSession()
	if (!session) throw new Error("No active database session for prosthesis photo")

	const safeProsthesisId = safeId(prosthesisId)
	const filename = `${Crypto.randomUUID()}.jpg`
	const relativePath = `${session.storagePrefix}prosthesis-photos/${safeProsthesisId}/${filename}`

	const processedImage = await ImageManipulator.manipulate(sourceUri)
		.resize({ width: 800 })
		.renderAsync()
	const processedResult = await processedImage.saveAsync({
		format: SaveFormat.JPEG,
		compress: 0.8,
	})
	const directory = new Directory(
		Paths.document,
		session.storagePrefix,
		"prosthesis-photos",
		safeProsthesisId
	)
	directory.create({ intermediates: true, idempotent: true })

	const target = new File(Paths.document, relativePath)

	try {
		await new File(processedResult.uri).copy(target)
		if (!target.exists) throw new Error("Failed to save prosthesis photo")
	} catch (error) {
		try {
			if (target.exists) target.delete()
		} catch (cleanupError) {
			console.warn("Could not remove incomplete prosthesis photo:", cleanupError)
		}
		throw error
	}

	return relativePath
}

export async function deleteProsthesisPhoto(path: string | null): Promise<void> {
	if (!path) return

	try {
		const session = getDatabaseSession()
		if (!session) throw new Error("No active database session for prosthesis photo")

		const prefix = `${session.storagePrefix}prosthesis-photos/`
		if (!path.startsWith(prefix)) throw new Error("Invalid prosthesis photo path")

		const segments = path.slice(prefix.length).split("/")
		if (segments.length !== 2 || !segments[1].endsWith(".jpg"))
			throw new Error("Invalid prosthesis photo path")

		const prosthesisId = safeId(segments[0])
		const filename = `${safeId(segments[1].slice(0, -4))}.jpg`
		const file = new File(
			Paths.document,
			session.storagePrefix,
			"prosthesis-photos",
			prosthesisId,
			filename
		)
		if (file.exists) file.delete()
	} catch (error) {
		console.warn("Could not delete prosthesis photo:", error)
	}
}
