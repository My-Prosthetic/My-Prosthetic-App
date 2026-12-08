import { useEffect, useRef, useState } from "react"
import { ActivityIndicator, Alert, StyleSheet, View } from "react-native"
import { useTranslation } from "react-i18next"
import { useRouter } from "expo-router"
import type { ParseKeys } from "i18next"

import type { Prosthesis } from "@/db/repositories/prosthesisRepository"
import { createUser, getLatestUser } from "@/db/repositories/userRepository"
import { useAuth } from "@/context/AuthContext"
import { useTheme } from "@/context/ThemeContext"
import { useSettings } from "@/context/SettingsContext"
import { ThemedHeader } from "@/src/components/ThemedHeader"
import { ThemedInput } from "@/src/components/ThemedInput"
import { ThemedText } from "@/src/components/ThemedText"
import { ThemedView } from "@/src/components/ThemedView"
import { formatDate } from "@/src/utils/dateTimeUtils"
import { formatFileDate } from "@/src/utils/fileDate"
import {
	formatFileSize,
	ManagedFileError,
	validFileName,
	type PickedFile,
} from "@/src/utils/fileMetadata"
import { useFilePicker } from "@/src/hooks/useFilePicker"
import { pickManagedFile, type FileSource } from "@/src/services/filePickerService"
import { captureFileAccess, saveManagedEntry } from "@/src/services/fileStorageService"
import { FileSheet, FileSheetButton } from "@/src/components/files/FileSheet"
import { ProsthesisImage } from "@/src/components/prosthesis/ProsthesisImage"

import IconChevronUp from "@/assets/icons/chevron-up.svg"
import IconChevronDown from "@/assets/icons/chevron-down.svg"
import IconPencil from "@/assets/icons/pencil.svg"
import IconFile from "@/assets/icons/file.svg"
import IconChevronRight from "@/assets/icons/chevron-right.svg"
import IconPlus from "@/assets/icons/plus.svg"

const toAmputationLevelKey = (level: string) =>
	level.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase())

type ProsthesisOverviewProps = {
	prosthesis: Prosthesis
	onEdit: () => void
}

export function ProsthesisOverview({ prosthesis, onEdit }: ProsthesisOverviewProps) {
	const { colors } = useTheme()
	const { t, i18n } = useTranslation()
	const { dateFormat } = useSettings()
	const { status } = useAuth()
	const { pickFile, onSourceDismiss } = useFilePicker()
	const [descriptionExpanded, setDescriptionExpanded] = useState(false)
	const [sheet, setSheet] = useState<"source" | "rename" | null>(null)
	const [picked, setPicked] = useState<PickedFile | null>(null)
	const [fileName, setFileName] = useState("")
	const [busy, setBusy] = useState(false)
	const [error, setError] = useState<ParseKeys | null>(null)
	const mounted = useRef(true)
	const operation = useRef(false)
	const router = useRouter()

	useEffect(() => {
		mounted.current = true
		return () => {
			mounted.current = false
		}
	}, [])

	const errorKey = (cause: unknown, fallback: ParseKeys): ParseKeys =>
		cause instanceof ManagedFileError ? `files.errors.${cause.code}` : fallback

	const addFiles = () => {
		if (operation.current) return
		setPicked(null)
		setFileName("")
		setError(null)
		setSheet("source")
	}

	const closeSheet = () => {
		if (operation.current) return
		setSheet(null)
		setPicked(null)
		setError(null)
	}

	const selectSource = async (source: FileSource) => {
		if (operation.current) return
		operation.current = true
		setBusy(true)
		try {
			const result = await pickFile(
				() => pickManagedFile(source),
				() => {
					if (mounted.current) setSheet(null)
				}
			)
			if (!mounted.current || !result) return
			setPicked(result)
			setFileName(result.name)
			setError(null)
			setSheet("rename")
		} finally {
			operation.current = false
			if (mounted.current) setBusy(false)
		}
	}

	const saveFile = async () => {
		if (operation.current || !picked) return
		if (!validFileName(fileName)) {
			setError("files.errors.invalidName")
			return
		}
		operation.current = true
		setBusy(true)
		setError(null)
		try {
			let user = await getLatestUser()
			if (!mounted.current) return
			if (!user && status === "GUEST") {
				user = await createUser({ name: "" })
				if (!mounted.current) return
			}
			if (!user) throw new ManagedFileError("context")

			await saveManagedEntry(
				captureFileAccess(user.id),
				{ type: "prosthesis", prosthesisId: prosthesis.id, resourceId: null },
				null,
				fileName,
				picked
			)
			if (!mounted.current) return
			setSheet(null)
			setPicked(null)
			setFileName("")
			Alert.alert(t("files.savedToProsthesis"))
		} catch (cause) {
			console.error("File save failed:", cause)
			if (mounted.current) setError(errorKey(cause, "files.errors.save"))
		} finally {
			operation.current = false
			if (mounted.current) setBusy(false)
		}
	}

	const limbLabel = t(
		prosthesis.limbType === "upper" ? "newProsthesis.upper" : "newProsthesis.lower"
	)
	const sideLabel = t(prosthesis.side === "left" ? "newProsthesis.left" : "newProsthesis.right")
	const levelKey = toAmputationLevelKey(prosthesis.amputationLevel)
	const levelLabel = t(`newProsthesis.amputationLevels.${prosthesis.limbType}.${levelKey}` as any, {
		defaultValue: prosthesis.amputationLevel,
	})
	const startedAt = prosthesis.startedAt ?? prosthesis.createdAt

	return (
		<>
			<ThemedView shadow colorName="bg_0" variant="background" style={styles.headerContainer}>
				<ThemedHeader tx="prosthesisDetails.title" />

				<View style={styles.headerCard}>
					<ThemedView colorName="blue2" style={styles.prosthesisIconContainer}>
						<ProsthesisImage imageRef={prosthesis.imageRef} size={64} iconColor={colors.blue0} />
					</ThemedView>
					<View style={styles.headerTextContainer}>
						<ThemedText variant="H0" colorName="blue2" numberOfLines={2}>
							{prosthesis.name}
						</ThemedText>
						<ThemedText variant="H4" colorName="blue2">
							{t("prosthesisDetails.limb")} {sideLabel} {limbLabel}
						</ThemedText>
					</View>
					<ThemedView
						onPress={onEdit}
						hitSlop={9}
						accessibilityRole="button"
						accessibilityLabel={t("prosthesisDetails.editProsthesis")}
					>
						<IconPencil width={22} height={22} color={colors.magenta0} />
					</ThemedView>
				</View>
			</ThemedView>

			<View style={styles.detailsContainer}>
				<DetailRow label={t("prosthesisDetails.amputationLevel")} value={levelLabel} />
				<ThemedView variant="divider" colorName="blue1" />
				<DetailRow label={t("newProsthesis.startOfUsageDate")} value={formatDate(startedAt)} />
				<ThemedView variant="divider" colorName="blue1" />
				<DetailRow
					label={t("newProsthesis.replacementDate")}
					value={prosthesis.replacementDate ? formatDate(prosthesis.replacementDate) : "-"}
				/>

				<ThemedView variant="divider" colorName="blue1" />

				<ThemedView
					onPress={() => setDescriptionExpanded((expanded) => !expanded)}
					style={styles.noteHeaderRow}
				>
					<ThemedText tx="prosthesisDetails.description" variant="H4" colorName="blue2" />
					{descriptionExpanded ? (
						<IconChevronUp color={colors.blue1} width={20} height={20} />
					) : (
						<IconChevronDown color={colors.blue1} width={20} height={20} />
					)}
				</ThemedView>
				{descriptionExpanded && (
					<View style={styles.noteContent}>
						<ThemedText variant="H2" colorName="blue2">
							{prosthesis.description?.trim() || t("prosthesisDetails.noDescription")}
						</ThemedText>
					</View>
				)}
				<ThemedView variant="divider" colorName="blue1" />
				<ThemedView
					variant="wide"
					colorName="blue2"
					onPress={addFiles}
					disabled={busy}
					style={{ marginTop: 20 }}
					centerChild={<ThemedText tx="files.addFile" variant="H1" colorName="bg_0" />}
					rightChild={<IconPlus color={colors.bg_0} width={20} height={20} />}
				/>
				{busy && <ActivityIndicator color={colors.blue2} style={styles.progress} />}
				<FileSheet
					title="files.sourceTitle"
					visible={sheet === "source"}
					onClose={closeSheet}
					onDismiss={onSourceDismiss}
					busy={busy}
				>
					<FileSheetButton
						tx="files.camera"
						onPress={() => selectSource("camera")}
						disabled={busy}
					/>
					<FileSheetButton
						tx="files.gallery"
						onPress={() => selectSource("gallery")}
						disabled={busy}
					/>
					<FileSheetButton
						tx="files.documents"
						onPress={() => selectSource("documents")}
						disabled={busy}
					/>
					<FileSheetButton tx="common.cancel" onPress={closeSheet} secondary disabled={busy} />
				</FileSheet>
				<FileSheet
					title="files.renameTitle"
					visible={sheet === "rename"}
					onClose={closeSheet}
					busy={busy}
				>
					<View style={styles.editor}>
						<View style={styles.nameRow}>
							<ThemedInput
								variant="regular"
								value={fileName}
								onChangeText={(value) => {
									setFileName(value)
									setError(null)
								}}
								accessibilityLabel={t("files.fileName")}
								placeholder={t("files.fileName")}
								editable={!busy}
								maxLength={120}
								autoCorrect={false}
								viewStyle={styles.nameInput}
								returnKeyType="done"
								onSubmitEditing={() => void saveFile()}
							/>
							{picked?.extension ? (
								<ThemedText variant="H3" colorName="blue1">
									{picked.extension}
								</ThemedText>
							) : null}
						</View>
						{picked && (
							<View style={styles.pickedMeta}>
								<ThemedText variant="H4" colorName="blue2" style={styles.metaLeft}>
									{t(`files.types.${picked.category}`)} ·{" "}
									{formatFileDate(picked.createdAt, dateFormat)}
								</ThemedText>
								<ThemedText variant="H4" colorName="blue2">
									{formatFileSize(picked.size, i18n.language) ?? t("files.unknownSize")}
								</ThemedText>
							</View>
						)}
						{error && (
							<ThemedText tx={error} variant="H4" colorName="false" accessibilityRole="alert" />
						)}
					</View>
					<FileSheetButton
						tx="files.add"
						onPress={saveFile}
						disabled={busy || !validFileName(fileName)}
					/>
					<FileSheetButton tx="common.cancel" onPress={closeSheet} secondary disabled={busy} />
				</FileSheet>
				<ThemedView
					onPress={() =>
						router.push({
							pathname: "/files",
							params: { context: "prosthesis", prosthesisId: prosthesis.id },
						})
					}
					variant="wide"
					colorName="blue0"
					leftChild={<IconFile color={colors.graphite0} width={20} height={20} />}
					centerChild={<ThemedText tx="files.checkImages" variant="H1" colorName="graphite0" />}
					rightChild={<IconChevronRight color={colors.graphite0} />}
					style={{ marginTop: 20 }}
				/>
			</View>
		</>
	)
}

function DetailRow({ label, value }: { label: string; value: string }) {
	return (
		<View style={styles.detailRow}>
			<ThemedText variant="H4" colorName="blue2">
				{label}:
			</ThemedText>
			<ThemedText variant="H2" colorName="blue2">
				{value}
			</ThemedText>
		</View>
	)
}

const styles = StyleSheet.create({
	progress: { marginTop: 10 },
	editor: { gap: 12 },
	nameRow: { flexDirection: "row", alignItems: "center", gap: 10 },
	nameInput: { flex: 1 },
	pickedMeta: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
	metaLeft: { flex: 1 },
	headerContainer: {
		flexDirection: "column",
		width: "119%",
		borderBottomLeftRadius: 15,
		borderBottomRightRadius: 15,
	},
	headerCard: {
		flexDirection: "row",
		alignItems: "center",
		marginTop: 10,
		marginBottom: 20,
		paddingHorizontal: 8,
	},
	prosthesisIconContainer: {
		width: 80,
		height: 80,
		alignItems: "center",
		justifyContent: "center",
	},
	headerTextContainer: {
		flex: 1,
		marginLeft: 15,
	},
	detailsContainer: {
		marginVertical: 25,
		width: "100%",
	},
	detailRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		paddingVertical: 8,
	},
	noteHeaderRow: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		paddingVertical: 10,
	},
	noteContent: {
		paddingBottom: 10,
	},
})
