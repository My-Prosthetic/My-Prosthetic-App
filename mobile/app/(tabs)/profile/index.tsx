import { useCallback, useEffect, useState } from "react"
import { ScrollView, StyleSheet, View } from "react-native"
import { useFocusEffect, useRouter } from "expo-router"
import { useTranslation } from "react-i18next"

import { useAuth } from "@/context/AuthContext"
import { useTheme } from "@/context/ThemeContext"
import {
	addMedicalCondition,
	addMedicalMedication,
	deleteMedicalCondition,
	deleteMedicalMedication,
	getMedicalProfileData,
	updateMedicalKLevel,
} from "@/db/repositories/medicalProfileRepository"
import { getUnreadSpecialistMessageCount } from "@/db/repositories/specialistRepository"
import { ConditionsSection } from "@/src/components/profile/ConditionsSection"
import { KLevelSelector } from "@/src/components/profile/KLevelSelector"
import { MedicationsSection } from "@/src/components/profile/MedicationsSection"
import type { AddMode, Condition, KLevelId, Medication } from "@/src/components/profile/types"
import { ThemedDialog } from "@/src/components/ThemedDialog"
import { ThemedText } from "@/src/components/ThemedText"
import { ThemedView } from "@/src/components/ThemedView"
import { ThemedHeader } from "@/src/components/ThemedHeader"
import { requestSharedMedicalHistorySync } from "@/src/services/sharedRecordsSync"

import IconChevronRight from "@/assets/icons/chevron-right.svg"
import IconMeasure from "@/assets/icons/measure-filled.svg"
import IconFile from "@/assets/icons/file.svg"
import IconMedicalReport from "@/assets/icons/medical-report-clipboard.svg"

const CONDITION_NAME_MAX_LENGTH = 100
const MEDICATION_NAME_MAX_LENGTH = 100
const MEDICATION_USAGE_MAX_LENGTH = 160

const normalizeEntry = (value: string) => value.trim().toLocaleLowerCase()

export default function ProfileScreen() {
	const { colors } = useTheme()
	const { sessionKey, status } = useAuth()
	const router = useRouter()
	const { t } = useTranslation()

	const [selectedKLevel, setSelectedKLevel] = useState<KLevelId | null>(null)
	const [isKLevelOpen, setIsKLevelOpen] = useState(false)
	const [conditions, setConditions] = useState<Condition[]>([])
	const [selectedConditionId, setSelectedConditionId] = useState<string | null>(null)
	const [areConditionsExpanded, setAreConditionsExpanded] = useState(false)
	const [medications, setMedications] = useState<Medication[]>([])
	const [addMode, setAddMode] = useState<AddMode>(null)
	const [numberOfNewEntries, setNumberOfNewEntries] = useState<number | null>(null)

	useFocusEffect(
		useCallback(() => {
			let mounted = true

			const loadNewEntriesCount = async () => {
				try {
					const count = await getUnreadSpecialistMessageCount()
					if (mounted) setNumberOfNewEntries(count)
				} catch (error) {
					console.error("Failed to load unread specialist message count:", error)
				}
			}

			void loadNewEntriesCount()
			return () => {
				mounted = false
			}
		}, [])
	)

	const syncMedicalHistory = useCallback(() => {
		if (status === "AUTHENTICATED" && sessionKey) requestSharedMedicalHistorySync(sessionKey)
	}, [sessionKey, status])
	useFocusEffect(syncMedicalHistory)

	useEffect(() => {
		let mounted = true

		const loadMedicalProfile = async () => {
			try {
				const result = await getMedicalProfileData()

				if (!mounted) {
					return
				}

				setSelectedKLevel(result.profile?.kLevel ?? null)
				setConditions(
					result.conditions.map((condition) => ({
						id: condition.id,
						name: condition.name,
					}))
				)
				setMedications(
					result.medications.map((medication) => ({
						id: medication.id,
						name: medication.name,
						usage: medication.usage,
					}))
				)
			} catch (error) {
				console.error("Failed to load medical profile:", error)
			}
		}

		void loadMedicalProfile()

		return () => {
			mounted = false
		}
	}, [])

	const closeExpandableSections = () => {
		setIsKLevelOpen(false)
		setAreConditionsExpanded(false)
	}

	const handleKLevelSelect = async (level: KLevelId) => {
		await updateMedicalKLevel(level)
		setSelectedKLevel(level)
		syncMedicalHistory()
	}

	const handleAddCondition = async (input: { name: string }) => {
		const savedCondition = await addMedicalCondition(input)

		setConditions((current) => [
			...current,
			{
				id: savedCondition.id,
				name: savedCondition.name,
			},
		])
		syncMedicalHistory()
	}

	const handleAddMedication = async (input: { name: string; usage: string }) => {
		const savedMedication = await addMedicalMedication(input)

		setMedications((current) => [
			...current,
			{
				id: savedMedication.id,
				name: savedMedication.name,
				usage: savedMedication.usage,
			},
		])
		syncMedicalHistory()
	}

	const handleSaveCondition = async (name: string) => {
		await handleAddCondition({ name: name.trim() })
		setAddMode(null)
	}

	const handleSaveMedication = async (name: string, usage: string) => {
		await handleAddMedication({ name: name.trim(), usage: usage.trim() })
		setAddMode(null)
	}

	const handleDeleteCondition = async (id: string) => {
		const deletedCondition = await deleteMedicalCondition(id)

		if (deletedCondition) {
			setConditions((current) => current.filter((condition) => condition.id !== id))
			syncMedicalHistory()
		}
	}

	const handleDeleteMedication = async (id: string) => {
		const deletedMedication = await deleteMedicalMedication(id)

		if (deletedMedication) {
			setMedications((current) => current.filter((medication) => medication.id !== id))
			syncMedicalHistory()
		}
	}

	const onHandleMyFiles = () => {
		router.push("/files")
	}
	const onHandleRecommendations = () => {
		router.push("/recommendations/specialistsList")
	}

	return (
		<>
			<ScrollView
				style={styles.scrollView}
				showsVerticalScrollIndicator={false}
				nestedScrollEnabled
				onTouchStart={() => setSelectedConditionId(null)}
				onScrollBeginDrag={closeExpandableSections}
			>
				<ThemedView colorName="bg_1" variant="background" style={styles.scrollContent}>
					<View>
						<ThemedHeader tx="profile.title" />
						{/* K-Levels */}
						<View style={[styles.section, styles.firstSection]}>
							<ThemedText
								tx="profile.activity"
								variant="H1"
								colorName="blue2"
								accessibilityRole="header"
								style={styles.sectionTitle}
							/>

							<KLevelSelector
								selectedKLevel={selectedKLevel}
								isOpen={isKLevelOpen}
								onOpenChange={(isOpen) => {
									setIsKLevelOpen(isOpen)

									if (isOpen) {
										setAreConditionsExpanded(false)
									}
								}}
								onSelect={handleKLevelSelect}
							/>
						</View>

						{/* Schorzenia i alergie */}
						<View style={styles.section}>
							<ThemedText
								tx="profile.diseases"
								variant="H1"
								colorName="blue2"
								accessibilityRole="header"
								style={[styles.sectionTitle, { marginBottom: 7 }]}
							/>

							<ConditionsSection
								conditions={conditions}
								selectedConditionId={selectedConditionId}
								onSelectCondition={setSelectedConditionId}
								isExpanded={areConditionsExpanded}
								onExpandedChange={(expanded) => {
									setAreConditionsExpanded(expanded)

									if (expanded) {
										setIsKLevelOpen(false)
									}
								}}
								onAddPress={() => {
									closeExpandableSections()
									setAddMode("condition")
								}}
								onDelete={handleDeleteCondition}
							/>
						</View>

						{/* Stale przyjmowane leki */}
						<View style={[styles.section, { marginBottom: 0 }]}>
							<ThemedText
								tx="profile.medications"
								variant="H1"
								colorName="blue2"
								accessibilityRole="header"
								style={styles.sectionTitle}
							/>

							<MedicationsSection
								medications={medications}
								onAddPress={() => {
									closeExpandableSections()
									setAddMode("medication")
								}}
								onDelete={handleDeleteMedication}
							/>
						</View>

						{/* Akcje profilu */}
						<View style={styles.utilitiesContainer}>
							<ThemedView
								style={styles.actionButton}
								variant="wide"
								colorName="blue2"
								onPress={() => router.push("/measurementsHistory")}
								leftChild={<IconMeasure color={colors.bg_0} />}
								centerChild={
									<ThemedText tx="profile.addMeasurement" variant="H1" colorName="bg_0" />
								}
								rightChild={<IconChevronRight color={colors.bg_0} />}
							/>

							<ThemedView
								style={styles.actionButton}
								variant="wide"
								colorName="blue0"
								onPress={onHandleMyFiles}
								leftChild={<IconFile color={colors.graphite0} />}
								centerChild={<ThemedText tx="home.myFiles" variant="H1" colorName="graphite0" />}
								rightChild={<IconChevronRight color={colors.graphite0} />}
							/>

							<ThemedView
								style={styles.actionButton}
								variant="wide"
								colorName="blue0"
								onPress={onHandleRecommendations}
								leftChild={<IconMedicalReport color={colors.graphite0} height={22} />}
								centerChild={
									<ThemedText tx="profile.recommendations" variant="H1" colorName="graphite0" />
								}
								rightChild={<IconChevronRight color={colors.graphite0} />}
							/>
							{numberOfNewEntries !== null && numberOfNewEntries > 0 && (
								<View style={styles.newEntry}>
									<View style={[styles.newEntryDot, { backgroundColor: colors.true }]} />
									<ThemedText variant="H4" colorName="blue2">
										{t("profile.newEntries", { count: numberOfNewEntries })}
									</ThemedText>
								</View>
							)}
						</View>
					</View>
				</ThemedView>
			</ScrollView>
			<ThemedDialog
				visible={addMode === "condition"}
				titleTx="profile.addConditionTitle"
				inputs={[
					{
						variant: "regular",
						placeholder: t("profile.conditionNamePlaceholder"),
						maxLength: CONDITION_NAME_MAX_LENGTH,
					},
				]}
				validate={(values) => {
					const name = values[0] ?? ""
					const normalizedName = normalizeEntry(name)
					if (normalizedName.length === 0) return "profile.fillAllFields"
					if (conditions.some((condition) => normalizeEntry(condition.name) === normalizedName)) {
						return "profile.duplicateCondition"
					}
					return null
				}}
				onSave={(values) => handleSaveCondition(values[0] ?? "")}
				onCancel={() => setAddMode(null)}
			/>
			<ThemedDialog
				visible={addMode === "medication"}
				titleTx="profile.addMedicationTitle"
				inputs={[
					{
						variant: "regular",
						placeholder: t("profile.medicationNamePlaceholder"),
						maxLength: MEDICATION_NAME_MAX_LENGTH,
					},
					{
						variant: "regular",
						placeholder: t("profile.medicationUsagePlaceholder"),
						maxLength: MEDICATION_USAGE_MAX_LENGTH,
					},
				]}
				validate={(values) => {
					const name = values[0] ?? ""
					const normalizedName = normalizeEntry(name)
					const normalizedUsage = normalizeEntry(values[1] ?? "")
					if (normalizedName.length === 0 || normalizedUsage.length === 0) {
						return "profile.fillAllFields"
					}
					if (
						medications.some(
							(medication) =>
								normalizeEntry(medication.name) === normalizedName &&
								normalizeEntry(medication.usage) === normalizedUsage
						)
					) {
						return "profile.duplicateMedication"
					}
					return null
				}}
				onSave={(values) => handleSaveMedication(values[0] ?? "", values[1] ?? "")}
				onCancel={() => setAddMode(null)}
			/>
		</>
	)
}

const styles = StyleSheet.create({
	scrollView: {
		flex: 1,
		width: "100%",
	},
	scrollContent: {
		paddingBottom: 40,
	},
	section: {
		width: "100%",
		marginBottom: 14,
	},
	firstSection: {
		marginTop: 20,
	},
	sectionTitle: {
		marginBottom: 14,
	},
	utilitiesContainer: {
		width: "100%",
		flexDirection: "column",
		justifyContent: "flex-start",
	},
	newEntryDot: {
		width: 7,
		height: 7,
		borderRadius: 7,
		marginRight: 6,
		marginTop: 4,
	},
	actionButton: {
		marginVertical: 10,
	},
	newEntry: {
		width: "100%",
		paddingRight: 20,
		flexDirection: "row",
		alignContent: "center",
		justifyContent: "flex-end",
	},
})
