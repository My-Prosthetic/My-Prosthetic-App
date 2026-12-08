import { useState, useEffect, useCallback, useMemo, useRef } from "react"
import { View, StyleSheet, ScrollView, Dimensions } from "react-native"
import { useTranslation } from "react-i18next"
import { useTheme, ThemeColors } from "@/context/ThemeContext"
import { useFocusEffect, useRouter } from "expo-router"
import { ThemedText } from "@/src/components/ThemedText"
import { ThemedView } from "@/src/components/ThemedView"

import { useAuth } from "@/context/AuthContext"
import { Carousel } from "@/src/components/Carousel"
import { ProsthesisImage } from "@/src/components/prosthesis/ProsthesisImage"
import { formatDate, formatDateBadge } from "@/src/utils/dateTimeUtils"

import IconPlus from "@/assets/icons/plus.svg"
import IconChevronRight from "@/assets/icons/chevron-right.svg"
import IconEventLive from "@/assets/icons/event-live-outline-thin.svg"
import IconMeasure from "@/assets/icons/measure-filled.svg"
import IconMagnifyingGlass from "@/assets/icons/magnifying_glass_dolar.svg"
import IconFile from "@/assets/icons/file.svg"

import { getLatestUser } from "@/db/repositories/userRepository"
import { getAllProstheses, Prosthesis } from "@/db/repositories/prosthesisRepository"
import { getLatestIncident } from "@/db/repositories/incidentRepository"
import { getLatestMeasure } from "@/db/repositories/measuresRepository"
import { useProsthesis } from "@/context/SelectedProsthesisContext"

interface Activity {
	name: string
	when: Date | null
}

type LastActivities = [Activity, Activity]

export default function HomeScreen() {
	const { t, i18n } = useTranslation()
	const [currentDate, setCurrentDate] = useState(() => new Date())
	const [userName, setUserName] = useState<string>("")
	const [lastActivities, setLastActivities] = useState<LastActivities>(() => [
		{ name: t("home.lastMeasurement"), when: null },
		{ name: t("home.lastIncident"), when: null },
	])
	const { selectedProsthesis, setSelectedProsthesis } = useProsthesis()
	const [prostheses, setProstheses] = useState<Prosthesis[]>([])
	const selectedRef = useRef(selectedProsthesis)
	const { status } = useAuth()

	const router = useRouter()
	const { colors } = useTheme()
	const styles = getStyles(colors)

	useEffect(() => {
		selectedRef.current = selectedProsthesis
	}, [selectedProsthesis])

	useFocusEffect(
		useCallback(() => {
			let isActive = true

			setLastActivities([
				{ name: t("home.lastMeasurement"), when: null },
				{ name: t("home.lastIncident"), when: null },
			])

			const fetchProstheses = async () => {
				try {
					const data = await getAllProstheses()
					if (!isActive) return

					setProstheses(data)

					if (data.length === 0) {
						setSelectedProsthesis(null)
						return
					}

					const current = selectedRef.current
					const exists = current && data.some((p) => p.id === current.id)

					if (!exists) {
						setSelectedProsthesis(data[0])
					}
				} catch (error) {
					console.error("Błąd odczytu protez:", error)
				}
			}

			const fetchLastActivities = async () => {
				try {
					const [measurement, incident] = await Promise.all([
						getLatestMeasure(),
						getLatestIncident(),
					])
					if (!isActive) return

					setLastActivities([
						{
							name: t("home.lastMeasurement"),
							when: measurement ? new Date(measurement.measuredAt) : null,
						},
						{
							name: t("home.lastIncident"),
							when: incident ? new Date(incident.occurredAt) : null,
						},
					])
				} catch (error) {
					console.error("Błąd odczytu ostatniej aktywności:", error)
				}
			}

			void fetchProstheses()
			void fetchLastActivities()

			return () => {
				isActive = false
			}
		}, [setSelectedProsthesis, t])
	)

	const handleCarouselChange = useCallback(
		(index: number) => {
			if (index < prostheses.length) {
				setSelectedProsthesis(prostheses[index])
			}
		},
		[prostheses, setSelectedProsthesis]
	)

	const selectedIndex = useMemo(() => {
		if (!selectedProsthesis) return 0
		const index = prostheses.findIndex((p) => p.id === selectedProsthesis.id)
		return index !== -1 ? index : 0
	}, [prostheses, selectedProsthesis])

	useEffect(() => {
		const timer = setInterval(() => setCurrentDate(new Date()), 60_000)
		return () => clearInterval(timer)
	}, [])

	const locale = i18n.resolvedLanguage ?? i18n.language
	const {
		day,
		month,
		accessibilityLabel: dateAccessibilityLabel,
	} = formatDateBadge(currentDate, locale)

	useEffect(() => {
		let isMounted = true
		void getLatestUser()
			.then((user) => {
				if (isMounted) setUserName(user?.name ?? "")
			})
			.catch((err: Error) => console.error("Błąd odczytu użytkownika:", err))

		return () => {
			isMounted = false
		}
	}, [])

	const renderAddProsthesis = () => (
		<ThemedView
			colorName="blue2"
			style={styles.prostheticCard}
			onPress={() =>
				router.push({
					pathname: "/prosthesis/prosthesisForm",
					params: { mode: "Create" },
				})
			}
		>
			<View style={styles.cardIcon}>
				<IconPlus color={colors.blue0} width={70} height={70} />
			</View>
			<ThemedText tx="home.addProsthesis" variant="H2" colorName="bg_0" />
		</ThemedView>
	)

	const renderProsthesisCard = (prosthesis: Prosthesis) => (
		<ThemedView
			colorName="blue2"
			style={styles.prostheticCard}
			onPress={() => router.push(`/prosthesis/${prosthesis.id}/`)}
		>
			<View style={styles.cardIcon}>
				<ProsthesisImage imageRef={prosthesis.imageRef} size={151} iconColor={colors.blue0} />
			</View>
			<ThemedText variant="H2" colorName="bg_0">
				{prosthesis.name}
			</ThemedText>
		</ThemedView>
	)

	const onHandleShowFullHistory = () => router.push("/measurementsHistory")
	const onHandleMyFiles = () => router.push("/files")

	const renderActivity = (activity: Activity, index: number) => {
		const isLast = index === lastActivities.length - 1

		return (
			<View key={index}>
				<ThemedView
					key={index}
					style={styles.activityRow}
					leftChild={<ThemedView colorName="blue1" style={styles.timelineDot} />}
					centerChild={
						<ThemedText variant="H2" colorName="blue2">
							{activity.name}
						</ThemedText>
					}
					rightChild={
						<ThemedText variant="H2" colorName="blue2">
							{formatDate(activity.when, "daysAgo")}
						</ThemedText>
					}
				/>
				{!isLast && <View style={styles.timelineLine} />}
			</View>
		)
	}

	return (
		<ScrollView showsVerticalScrollIndicator={false}>
			<ThemedView
				colorName="bg_1"
				variant="background"
				style={{ paddingTop: status === "GUEST" ? 10 : 50, paddingHorizontal: 0 }}
			>
				<ThemedView variant="background" colorName="bg_1">
					{/* ----------------- NAGŁÓWEK (CZEŚĆ USER!) ----------------- */}
					<ThemedView variant="wide" style={styles.headerRow}>
						<ThemedText
							variant="H0"
							tx={status === "GUEST" ? "home.greetingGuest" : "home.greetingUser"}
							txOptions={{ name: userName }}
							colorName="blue2"
							style={styles.greeting}
						/>
						<ThemedView
							colorName="blue0"
							style={styles.dateBadge}
							accessibilityLabel={dateAccessibilityLabel}
						>
							<ThemedText variant="H0" colorName="blue2">
								{day}
							</ThemedText>
							<ThemedText variant="H1" colorName="blue2">
								{month}
							</ThemedText>
						</ThemedView>
					</ThemedView>

					{/* ----------------- SEKCJA: MOJE PROTEZY ----------------- */}
					<Carousel
						key={`carousel-${prostheses.length}`}
						items={prostheses}
						initialIndex={selectedIndex}
						renderItem={renderProsthesisCard}
						renderPlus={renderAddProsthesis}
						setExternalIndex={handleCarouselChange}
					/>
				</ThemedView>

				{/*TODO shadow jest nierównomierny między górą i dołem*/}
				<ThemedView variant="background" colorName="bg_0" shadow style={styles.activitySection}>
					<ThemedText tx="home.lastActivity" variant="H1" colorName="blue2" />
					<ThemedView variant="divider" style={styles.divider} colorName="blue0" />
					{lastActivities.map(renderActivity)}
				</ThemedView>

				<View style={styles.showFullHistory}>
					<ThemedText
						tx="home.showFullHistory"
						variant="H2"
						colorName="magenta0"
						onPress={onHandleShowFullHistory}
						style={{ alignSelf: "flex-end", textAlign: "right" }}
					/>
				</View>
				<ThemedView variant="background" colorName="bg_1" style={styles.bottomSection}>
					{/* ----------------- SEKCJA: SZYBKIE PRZYCISKI AKCJI ----------------- */}
					<ThemedView
						variant="wide"
						colorName="blue2"
						onPress={() => router.push("./incident/new")}
						leftChild={<IconEventLive color={colors.bg_0} />}
						centerChild={<ThemedText tx="home.addIncident" variant="H1" colorName="bg_0" />}
						rightChild={<IconPlus color={colors.bg_0} />}
					/>

					<ThemedView
						variant="wide"
						colorName="blue2"
						onPress={() => router.push("/measurementForm")}
						leftChild={<IconMeasure color={colors.bg_0} />}
						centerChild={<ThemedText tx="home.addMeasure" variant="H1" colorName="bg_0" />}
						rightChild={<IconPlus color={colors.bg_0} />}
					/>

					<ThemedView
						variant="wide"
						colorName="blue0"
						onPress={() => router.push("./funding/accumulated_funds")}
						leftChild={<IconMagnifyingGlass color={colors.graphite0} />}
						centerChild={<ThemedText tx="home.funding" variant="H1" colorName="graphite0" />}
						rightChild={<IconChevronRight color={colors.graphite0} />}
					/>

					<ThemedView
						variant="wide"
						colorName="blue0"
						onPress={onHandleMyFiles}
						leftChild={<IconFile color={colors.graphite0} />}
						centerChild={<ThemedText tx="home.myFiles" variant="H1" colorName="graphite0" />}
						rightChild={<IconChevronRight color={colors.graphite0} />}
					/>
				</ThemedView>
			</ThemedView>
		</ScrollView>
	)
}

const windowWidth = Dimensions.get("window").width

const getStyles = (colors: ThemeColors) => {
	{
		const styles = StyleSheet.create({
			headerRow: {
				flexDirection: "row",
				justifyContent: "space-between",
				alignItems: "center",
				marginBottom: 24,
			},
			greeting: {
				fontSize: 32,
				lineHeight: 38,
			},
			dateBadge: {
				width: 60,
				height: 60,
				borderRadius: 10,
				flexDirection: "column",
				alignItems: "center",
				justifyContent: "center",
				gap: 2,
			},
			prostheticCard: {
				width: windowWidth * 0.6,
				height: windowWidth * 0.6,
				borderRadius: 30,
				flexDirection: "column",
				justifyContent: "center",
				alignItems: "center",
				gap: 20,
				paddingBottom: 15,
			},
			cardIcon: {
				flex: 1,
				justifyContent: "center",
				marginTop: 50,
			},
			showFullHistory: {
				alignSelf: "flex-end",
				paddingRight: 40,
				marginBottom: 15,
			},
			activityRow: {
				width: "100%",
				minHeight: 44,
				backgroundColor: "transparent",
			},
			timelineDot: {
				width: 12,
				height: 12,
				borderRadius: 6,
				zIndex: 2,
			},
			timelineLine: {
				borderRadius: 1000,
				width: 2,
				height: 25,
				marginLeft: 23,
				overflow: "visible",
				marginVertical: -10,
				backgroundColor: colors.blue1,
			},
			divider: {
				width: "75%",
				marginTop: 5,
			},
			activitySection: {
				borderRadius: 0,
				marginTop: 20,
				paddingTop: 15,
				paddingBottom: 10,
				alignItems: "center",
			},
			bottomSection: {
				gap: 20,
				paddingBottom: 30,
			},
		})
		return styles
	}
}
