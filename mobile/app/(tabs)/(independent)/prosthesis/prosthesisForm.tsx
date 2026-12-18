import { ActivityIndicator, StyleSheet, View } from "react-native"
import { useState } from "react"
import { useLocalSearchParams } from "expo-router"
import { useTranslation } from "react-i18next"

import { useTheme } from "@/context/ThemeContext"
import { DatePickerModal } from "@/src/components/DatePicker"
import { ThemedText } from "@/src/components/ThemedText"
import { ThemedView } from "@/src/components/ThemedView"
import { ThemedHeader } from "@/src/components/ThemedHeader"
import { Carousel } from "@/src/components/Carousel"
import { useDateFormatter } from "@/src/hooks/useDateFormatter"
import { AmputationLevelSelector } from "@/src/components/prosthesis/AmputationLevelSelector"
import { ThemedInput } from "@/src/components/ThemedInput"
import { LONG_TEXT_MAX_LENGTH, SHORT_TEXT_MAX_LENGTH } from "@/src/constants/textLimits"
import ThemedSelectiveSwitch from "@/src/components/ThemedSelectiveSwitch"
import { useProsthesisForm, type FormMode } from "@/src/hooks/useProsthesisForm"
import { ProsthesisImage } from "@/src/components/prosthesis/ProsthesisImage"
import { FileSheet, FileSheetButton } from "@/src/components/files/FileSheet"
import { useFilePicker } from "@/src/hooks/useFilePicker"
import { pickProfilePhoto } from "@/src/services/filePickerService"
import {
	parseProsthesisImage,
	prosthesisIcons,
	type ProsthesisIconKey,
} from "@/src/utils/prosthesisImage"

import IconPlus from "@/assets/icons/plus.svg"
import IconFile from "@/assets/icons/file.svg"
import IconTrash from "@/assets/icons/trash-bin.svg"
import { PendingFileAttachments } from "@/src/components/files/PendingFileAttachments"
import { KeyboardAwareScreen } from "@/src/components/KeyboardAwareScreen"

const prosthesisIconKeys = Object.keys(prosthesisIcons) as ProsthesisIconKey[]

export default function ProsthesisFormScreen() {
	const { colors } = useTheme()
	const { formatDate } = useDateFormatter()
	const { t } = useTranslation()
	const { pickFile, onSourceDismiss } = useFilePicker()
	const [photoSheetVisible, setPhotoSheetVisible] = useState(false)
	const [isPickingPhoto, setIsPickingPhoto] = useState(false)
	const params = useLocalSearchParams<{ mode?: string; prosthesisId?: string }>()
	const formMode: FormMode = params.mode === "Edit" ? "Edit" : "Create"
	const {
		screenLoadState,
		name,
		side,
		limb,
		amputationLevel,
		startOfUsageDate,
		replacementDate,
		activeDatePicker,
		notes,
		savedImageRef,
		pendingPhotoUri,
		displayedImageRef,
		hasPhoto,
		isSaving,
		canSave,
		handleDateSave,
		handleLimbChange,
		handleSave,
		handleLeave,
		handleDelete,
		retryLoad,
		setName,
		setSide,
		setAmputationLevel,
		setActiveDatePicker,
		setNotes,
		setSelectedIcon,
		setPendingPhotoUri,
		savingRef,
		filesRef,
	} = useProsthesisForm(formMode, params.prosthesisId)

	const selectIcon = (key: ProsthesisIconKey) => {
		setSelectedIcon(key)
		setPendingPhotoUri(null)
	}

	const selectPhotoSource = async (source: "camera" | "gallery") => {
		if (isPickingPhoto || isSaving) return
		setIsPickingPhoto(true)
		try {
			const uri = await pickFile(
				() => pickProfilePhoto(source),
				() => setPhotoSheetVisible(false)
			)
			if (uri) {
				setPendingPhotoUri(uri)
				setSelectedIcon(null)
			}
		} finally {
			setIsPickingPhoto(false)
		}
	}

	if (screenLoadState === "loading") {
		return (
			<ThemedView colorName="bg_1" style={styles.centered}>
				<ActivityIndicator size="large" color={colors.blue2} />
			</ThemedView>
		)
	}

	if (screenLoadState === "notFound" || screenLoadState === "error") {
		return (
			<ThemedView colorName="bg_1" style={styles.centered}>
				<ThemedText
					tx={
						screenLoadState === "notFound"
							? "prosthesisDetails.notFound"
							: "prosthesisDetails.loadError"
					}
					variant="H2"
					colorName="blue2"
				/>
				{screenLoadState === "error" && (
					<ThemedView colorName="blue2" onPress={retryLoad} style={styles.retryButton}>
						<ThemedText tx="prosthesisDetails.retry" variant="H2" colorName="bg_0" />
					</ThemedView>
				)}
			</ThemedView>
		)
	}

	const renderIconCard = (key: ProsthesisIconKey) => (
		<ThemedView colorName="blue2" style={styles.prosthesisIconCard} onPress={() => selectIcon(key)}>
			<ProsthesisImage imageRef={`icon:${key}`} size={100} iconColor={colors.blue0} />
		</ThemedView>
	)

	const renderPlusCard = () => (
		<ThemedView
			colorName="blue2"
			style={styles.prosthesisIconCard}
			onPress={() => setPhotoSheetVisible(true)}
			disabled={isSaving || isPickingPhoto}
		>
			{hasPhoto ? (
				<ProsthesisImage
					imageRef={displayedImageRef}
					uri={pendingPhotoUri ?? undefined}
					size={112}
					iconColor={colors.blue0}
				/>
			) : (
				<IconPlus color={colors.blue0} width={36} height={36} />
			)}
		</ThemedView>
	)
	const savedImage = parseProsthesisImage(savedImageRef)
	const initialIconIndex =
		savedImage.kind === "photo"
			? prosthesisIconKeys.length
			: savedImage.kind === "icon"
				? Math.max(0, prosthesisIconKeys.indexOf(savedImage.key))
				: 0

	return (
		<KeyboardAwareScreen>
			<ThemedView colorName="bg_1" variant="background" style={styles.content}>
				<ThemedHeader
					tx={formMode === "Create" ? "newProsthesis.title" : "prosthesisDetails.editProsthesis"}
					onBack={handleLeave}
				/>

				<View style={styles.section}>
					<ThemedText
						tx="newProsthesis.icon"
						variant="H1"
						colorName="blue2"
						style={styles.sectionLabel}
					/>
					<Carousel
						renderItem={renderIconCard}
						renderPlus={renderPlusCard}
						items={prosthesisIconKeys}
						chevronScale={0.75}
						initialIndex={initialIconIndex}
						setExternalIndex={(index) => {
							const key = prosthesisIconKeys[index]
							if (key) selectIcon(key)
						}}
					/>
				</View>
				<FileSheet
					title="newProsthesis.photoTitle"
					visible={photoSheetVisible}
					onClose={() => setPhotoSheetVisible(false)}
					onDismiss={onSourceDismiss}
					busy={isPickingPhoto}
				>
					<FileSheetButton
						tx="files.camera"
						onPress={() => selectPhotoSource("camera")}
						disabled={isPickingPhoto}
					/>
					<FileSheetButton
						tx="files.gallery"
						onPress={() => selectPhotoSource("gallery")}
						disabled={isPickingPhoto}
					/>
					{hasPhoto && (
						<FileSheetButton
							tx="newProsthesis.removePhoto"
							onPress={() => {
								setPendingPhotoUri(null)
								setSelectedIcon("icon1")
								setPhotoSheetVisible(false)
							}}
							disabled={isPickingPhoto}
						/>
					)}
					<FileSheetButton
						tx="common.cancel"
						onPress={() => setPhotoSheetVisible(false)}
						secondary
						disabled={isPickingPhoto}
					/>
				</FileSheet>

				<View style={styles.section}>
					<ThemedText
						tx="newProsthesis.name"
						variant="H1"
						colorName="blue2"
						style={styles.sectionLabel}
					/>
					<ThemedInput
						variant="regular"
						viewStyle={{ backgroundColor: colors.bg_0 }}
						value={name}
						onChangeText={setName}
						placeholder={t("newProsthesis.namePlaceholder")}
						maxLength={SHORT_TEXT_MAX_LENGTH}
					/>
				</View>

				<View
					style={[
						styles.section,
						{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" },
					]}
				>
					<ThemedText
						tx="newProsthesis.selectLimb"
						variant="H1"
						colorName="blue2"
						style={styles.sectionLabel}
					/>
					<View style={styles.switches}>
						<ThemedSelectiveSwitch
							leftTx="newProsthesis.left"
							rightTx="newProsthesis.right"
							key={`side-${formMode}-${side}`}
							initialState={side === "left" ? "left" : "right"}
							selectLeft={() => setSide("left")}
							selectRight={() => setSide("right")}
						/>
						<ThemedSelectiveSwitch
							leftTx="newProsthesis.upper"
							rightTx="newProsthesis.lower"
							key={`limb-${formMode}-${limb}`}
							initialState={limb === "upper" ? "left" : "right"}
							selectLeft={() => handleLimbChange("upper")}
							selectRight={() => handleLimbChange("lower")}
						/>
					</View>
				</View>

				<View style={styles.section}>
					<ThemedText
						tx="newProsthesis.amputationLevel"
						variant="H1"
						colorName="blue2"
						style={styles.sectionLabel}
					/>
					<AmputationLevelSelector
						limb={limb}
						value={amputationLevel}
						onChange={setAmputationLevel}
					/>
				</View>

				<View style={styles.section}>
					<ThemedText
						tx="newProsthesis.startOfUsageDate"
						variant="H1"
						colorName="blue2"
						style={styles.sectionLabel}
					/>
					<ThemedView
						variant="wide"
						colorName="bg_0"
						borderColor="blue1"
						onPress={() => setActiveDatePicker("start")}
						leftChild={
							<ThemedText variant="H3" colorName="graphite0">
								{startOfUsageDate
									? formatDate(startOfUsageDate)
									: t("newProsthesis.datePlaceholder")}
							</ThemedText>
						}
					/>
				</View>

				<View style={styles.section}>
					<ThemedText
						tx="newProsthesis.replacementDate"
						variant="H1"
						colorName="blue2"
						style={styles.sectionLabel}
					/>
					<ThemedView
						variant="wide"
						colorName="bg_0"
						borderColor="blue1"
						onPress={() => setActiveDatePicker("replacement")}
						leftChild={
							<ThemedText variant="H3" colorName="graphite0">
								{replacementDate ? formatDate(replacementDate) : t("newProsthesis.datePlaceholder")}
							</ThemedText>
						}
					/>
				</View>

				<View style={styles.section}>
					<ThemedText
						tx="newProsthesis.notes"
						variant="H1"
						colorName="blue2"
						style={styles.sectionLabel}
					/>
					<ThemedInput
						variant="note"
						value={notes}
						onChangeText={setNotes}
						placeholder={t("newProsthesis.notesPlaceholder")}
						viewStyle={{ backgroundColor: colors.bg_0 }}
						maxLength={LONG_TEXT_MAX_LENGTH}
					/>
				</View>

				{formMode === "Create" && (
					<View style={styles.section}>
						<ThemedView
							colorName="blue0"
							variant="wide"
							onPress={() => {
								if (!savingRef.current) filesRef.current?.open()
							}}
							leftChild={<IconFile color={colors.graphite0} />}
							centerChild={
								<ThemedText tx="newProsthesis.addFiles" variant="H1" colorName="graphite0" />
							}
							rightChild={<IconPlus color={colors.graphite0} />}
						/>
						<PendingFileAttachments ref={filesRef} />
					</View>
				)}

				<View style={[styles.section, styles.actions]}>
					<ThemedView
						variant="wide"
						colorName={canSave ? "blue2" : "blue1"}
						style={!canSave && styles.saveButtonDisabled}
						onPress={canSave ? handleSave : undefined}
						accessibilityState={{ disabled: !canSave }}
						centerChild={
							<ThemedText
								tx={formMode === "Create" ? "newProsthesis.save" : "prosthesisDetails.saveChanges"}
								variant="H1"
								colorName="bg_0"
							/>
						}
					/>
					{formMode === "Edit" && (
						<ThemedView
							variant="wide"
							colorName="false"
							onPress={!isSaving ? handleDelete : undefined}
							centerChild={
								<ThemedText tx="prosthesisDetails.deleteProsthesis" variant="H1" colorName="bg_0" />
							}
						/>
					)}
					<ThemedView onPress={handleLeave} style={styles.cancelButton}>
						<IconTrash color={colors.false} />
						<ThemedText tx="common.cancel" variant="H1" colorName="false" />
					</ThemedView>
				</View>

				<DatePickerModal
					visible={activeDatePicker !== null}
					onClose={() => setActiveDatePicker(null)}
					onSave={handleDateSave}
					initialDate={
						activeDatePicker === "start"
							? (startOfUsageDate ?? new Date())
							: (replacementDate ?? new Date())
					}
				/>
			</ThemedView>
		</KeyboardAwareScreen>
	)
}

const styles = StyleSheet.create({
	centered: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		padding: 24,
	},
	retryButton: {
		marginTop: 16,
		paddingHorizontal: 20,
		paddingVertical: 10,
		borderRadius: 16,
	},
	content: {
		paddingBottom: 28,
	},
	section: {
		width: "100%",
		marginTop: 18,
	},
	sectionLabel: {
		marginBottom: 8,
	},
	switches: {
		flexDirection: "column",
		alignItems: "flex-end",
		justifyContent: "flex-start",
		gap: 16,
	},
	prosthesisIconCard: {
		width: 145,
		height: 145,
		borderRadius: 22,
		justifyContent: "center",
		alignItems: "center",
	},
	actions: {
		gap: 16,
		marginTop: 40,
	},
	cancelButton: {
		flexDirection: "row",
		gap: 10,
	},
	saveButtonDisabled: {
		opacity: 0.65,
	},
})
