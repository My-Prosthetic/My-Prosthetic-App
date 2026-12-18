import { useState } from "react"
import { Image, View } from "react-native"

import {
	parseProsthesisImage,
	prosthesisIcons,
	resolvePhotoUri,
	type ProsthesisIconKey,
} from "@/src/utils/prosthesisImage"

type ProsthesisImageProps = {
	imageRef: string | null
	size: number
	uri?: string
	iconColor?: string
	borderRadius?: number
}

export function ProsthesisImage({
	imageRef,
	size,
	uri,
	iconColor,
	borderRadius = 12,
}: ProsthesisImageProps) {
	const parsed = parseProsthesisImage(imageRef)
	const photoUri = uri ?? (parsed.kind === "photo" ? resolvePhotoUri(parsed.path) : null)
	const [failedUri, setFailedUri] = useState<string | null>(null)

	const iconKey: ProsthesisIconKey = parsed.kind === "icon" ? parsed.key : "icon1"
	const Icon = prosthesisIcons[iconKey]

	return (
		<View
			style={{
				width: size,
				height: size,
				borderRadius,
				overflow: "hidden",
				alignItems: "center",
				justifyContent: "center",
			}}
		>
			{photoUri && failedUri !== photoUri ? (
				<Image
					source={{ uri: photoUri }}
					style={{ width: size, height: size }}
					resizeMode="cover"
					onError={() => setFailedUri(photoUri)}
				/>
			) : (
				<Icon color={iconColor} width={size} height={size} />
			)}
		</View>
	)
}
