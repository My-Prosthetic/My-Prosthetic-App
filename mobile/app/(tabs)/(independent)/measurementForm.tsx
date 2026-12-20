import React from "react"
import { StyleSheet, useWindowDimensions, View } from "react-native"
import { useLocalSearchParams, useRouter } from "expo-router"
import { useTheme } from "@/context/ThemeContext"
import { useTranslation } from "react-i18next"

import { ThemedInput } from "@/src/components/ThemedInput"
import { ThemedDialog } from "@/src/components/ThemedDialog"
import { DatePickerModal } from "@/src/components/DatePicker"
import { HourPickerModal } from "@/src/components/HourPicker"
import ThemedSelectiveSwitch from "@/src/components/ThemedSelectiveSwitch"
import { ThemedHeader } from "@/src/components/ThemedHeader"
import { ThemedText } from "@/src/components/ThemedText"
import { ThemedView } from "@/src/components/ThemedView"
import { MeasurementCardItem } from "@/src/components/measure/MeasurementCard"
import { MeasurementDiagram } from "@/src/components/measure/MeasurementDiagram"
import { useMeasurementForm } from "@/src/hooks/useMeasurementForm"
import { useDateFormatter } from "@/src/hooks/useDateFormatter"
import { isValidMeasurementValue, MAX_MEASUREMENT_LEVELS } from "@/src/utils/measurementUtils"
import { formatHour } from "@/src/utils/dateTimeUtils"

import IconPlus from "@/assets/icons/plus.svg"
import IconTrash from "@/assets/icons/trash-bin.svg"
import { KeyboardAwareScreen } from "@/src/components/KeyboardAwareScreen"

export default function AddMeasurementScreen() {
	const { id: measureIdParam } = useLocalSearchParams<{ id?: string | string[] }>()
	const measureId = Array.isArray(measureIdParam) ? measureIdParam[0] : measureIdParam
	const form = useMeasurementForm(measureId)
	const { colors } = useTheme()
	const { t } = useTranslation()
	const { width: windowWidth } = useWindowDimensions()
	const router = useRouter()
	const { formatDate } = useDateFormatter()

	return (
		<KeyboardAwareScreen style={styles.scrollView}>
			<ThemedView variant="background" colorName="bg_1" style={styles.scrollContent}>
				<ThemedHeader
					tx={form.isEditing ? "measurements.editTitle" : "measurements.title"}
					onBack={form.isEditing ? router.back : form.handleForefitMeasurement}
				/>
				<View style={styles.selectorsSection}>
					<ThemedText tx="measurements.selectLimb" variant="H1" colorName="blue2" />

					<View style={styles.switchesGroup}>
						<ThemedSelectiveSwitch
							key={`side-${form.side}`}
							leftTx="newProsthesis.left"
							rightTx="newProsthesis.right"
							selectLeft={() => form.handleSideChange("left")}
							selectRight={() => form.handleSideChange("right")}
							initialState={form.side}
						/>
						<ThemedSelectiveSwitch
							key={`limb-${form.limbType}`}
							leftTx="newProsthesis.upper"
							rightTx="newProsthesis.lower"
							selectLeft={() => form.handleLimbTypeChange("upper")}
							selectRight={() => form.handleLimbTypeChange("lower")}
							initialState={form.limbType === "upper" ? "left" : "right"}
						/>
					</View>
				</View>

				<View style={styles.dateTimeSection}>
					<View style={styles.dateTimeField}>
						<ThemedText
							tx="measurements.date"
							variant="H1"
							colorName="blue2"
							style={styles.fieldLabel}
						/>
						<ThemedView
							colorName="bg_0"
							borderColor="blue1"
							style={styles.inputBox}
							onPress={() => form.setIsDateModalVisible(true)}
						>
							<ThemedText variant="H3" colorName="blue2">
								{formatDate(form.measurementDate)}
							</ThemedText>
						</ThemedView>
					</View>

					<View style={styles.dateTimeField}>
						<ThemedText
							tx="measurements.time"
							variant="H1"
							colorName="blue2"
							style={styles.fieldLabel}
						/>
						<ThemedView
							colorName="bg_0"
							borderColor="blue1"
							style={styles.inputBox}
							onPress={() => form.setIsHourModalVisible(true)}
						>
							<ThemedText variant="H3" colorName="blue2">
								{formatHour(form.measurementTime)}
							</ThemedText>
						</ThemedView>
					</View>
				</View>

				<View style={styles.schemaSection}>
					<ThemedText
						tx="measurements.schema"
						variant="H1"
						colorName="blue2"
						style={[styles.sectionTitle, { alignSelf: "flex-start" }]}
					/>
					<MeasurementDiagram
						levels={form.measurementLevels}
						style={{ height: 0.525 * windowWidth }}
					/>
				</View>

				<View style={styles.valuesSection}>
					<ThemedText
						tx="measurements.circumferenceValues"
						variant="H1"
						colorName="blue2"
						style={styles.sectionTitle}
					/>

					<View style={styles.measurementsList}>
						{form.measurementLevels.map((item, index) => (
							<MeasurementCardItem
								key={item.level}
								item={item}
								levelNumber={index + 1}
								hasInvalidValue={Boolean(item.value.trim()) && !isValidMeasurementValue(item.value)}
								onValueChange={form.handleMeasurementValueChange}
								onDistancePress={() => form.handleOpenDistanceDialog(item.level)}
								onDeletePress={() => form.handleRemoveLevel(item.level)}
								canDelete={form.measurementLevels.length > 1}
							/>
						))}
					</View>

					<ThemedView
						borderColor="blue1"
						variant="wide"
						onPress={form.handleOnAddLevel}
						disabled={form.measurementLevels.length >= MAX_MEASUREMENT_LEVELS}
						style={[
							styles.addLevelButton,
							form.measurementLevels.length >= MAX_MEASUREMENT_LEVELS && styles.disabledAction,
						]}
						leftChild={<IconPlus color={colors.blue2} width={18} height={18} />}
						centerChild={<ThemedText tx="measurements.addLevel" variant="H2" colorName="blue2" />}
					/>
				</View>

				<View style={{ flexDirection: "column", gap: 12, width: "100%" }}>
					<ThemedText
						tx="measurements.description"
						variant="H1"
						colorName="blue2"
						style={[styles.sectionTitle, { alignSelf: "flex-start" }]}
					/>
					<ThemedInput
						variant="note"
						value={form.note}
						onChangeText={form.setNote}
						viewStyle={{ backgroundColor: colors.bg_0 }}
						placeholder={t("newProsthesis.notesPlaceholder")}
					/>
				</View>

				<ThemedView
					colorName="blue2"
					variant="wide"
					onPress={form.handleSaveMeasurement}
					disabled={form.isSubmitting || form.isLoadingConfig}
					style={styles.saveButton}
					centerChild={
						<ThemedText
							tx={form.isEditing ? "measurements.saveChanges" : "measurements.save"}
							variant="H1"
							colorName="bg_0"
						/>
					}
				/>
				<ThemedView
					onPress={form.isEditing ? form.handleDeleteMeasurement : form.handleForefitMeasurement}
					variant="narrow"
					style={styles.delete}
					centerChild={
						<View style={{ flexDirection: "row", gap: 10 }}>
							<IconTrash color={colors.false} width={26} height={26} />
							<ThemedText
								variant="H1"
								colorName="false"
								tx={form.isEditing ? "common.delete" : "common.cancel"}
							/>
						</View>
					}
				/>
			</ThemedView>
			<DatePickerModal
				visible={form.isDateModalVisible}
				onClose={() => form.setIsDateModalVisible(false)}
				onSave={(selectedDate) => {
					form.handleDateSave(selectedDate)
					form.setIsDateModalVisible(false)
				}}
				initialDate={form.measurementDate}
			/>

			<HourPickerModal
				visible={form.isHourModalVisible}
				onClose={() => form.setIsHourModalVisible(false)}
				onSave={(hour, minute) => {
					form.handleHourSave(hour, minute)
					form.setIsHourModalVisible(false)
				}}
				initialHour={form.measurementTime.hour}
				initialMinute={form.measurementTime.minute}
			/>
			<ThemedDialog
				visible={form.distanceDialogTarget !== null}
				title={form.distanceDialogTitle}
				inputs={[{ variant: "float", initialValue: form.distanceDialogInitialValue }]}
				validate={(values) =>
					form.validateDistance(values[0] ?? "") ? null : "measurements.invalidDistance"
				}
				onSave={(values) => form.handleDistanceSave(values[0])}
				onCancel={() => form.setDistanceDialogTarget(null)}
			/>
		</KeyboardAwareScreen>
	)
}

const styles = StyleSheet.create({
	scrollView: {
		flex: 1,
		width: "100%",
	},
	scrollContent: {
		paddingBottom: 10,
		gap: 20,
		alignItems: "center",
	},
	selectorsSection: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "flex-start",
		width: "100%",
	},
	switchesGroup: {
		gap: 16,
		alignItems: "flex-end",
	},
	dateTimeSection: {
		flexDirection: "row",
		gap: 16,
	},
	dateTimeField: {
		flex: 1,
		gap: 8,
	},
	fieldLabel: {
		paddingLeft: 4,
	},
	inputBox: {
		minHeight: 44,
		borderRadius: 15,
		justifyContent: "center",
		alignItems: "center",
		paddingHorizontal: 12,
	},
	schemaSection: {
		gap: 12,
		marginTop: 8,
		alignItems: "center",
		width: "100%",
	},
	sectionTitle: {
		paddingLeft: 4,
	},
	valuesSection: {
		gap: 12,
	},
	measurementsList: {
		gap: 12,
	},
	addLevelButton: {
		borderStyle: "dashed",
		borderWidth: 1.5,
	},
	disabledAction: {
		opacity: 0.5,
	},
	saveButton: {
		marginTop: 10,
	},
	delete: {
		marginTop: -10,
		width: 150,
	},
})
