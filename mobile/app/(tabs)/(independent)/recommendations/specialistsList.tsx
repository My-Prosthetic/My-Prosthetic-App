import { ScrollView, StyleSheet, View } from "react-native"
import { useMemo, useState } from "react"
import { useRouter } from "expo-router"
import { useAuth } from "@/context/AuthContext"
import { useTheme } from "@/context/ThemeContext"
import { useTranslation } from "react-i18next"

import {
	getSpecialistsWithSummary,
	type SpecialistListItem,
} from "@/db/repositories/specialistRepository"
import { Initials } from "@/src/components/SpecialistAvatar"
import {
	formatLastMessageTime,
	getSpecialistDisplayName,
	getSpecialistInitials,
} from "@/src/utils/recommendationsUtils"

import { ThemedView } from "@/src/components/ThemedView"
import { ThemedHeader } from "@/src/components/ThemedHeader"
import ThemedSearch from "@/src/components/ThemedSearch"
import { ThemedText } from "@/src/components/ThemedText"

import IconChevronRight from "@/assets/icons/chevron-right.svg"
import IconPersonGear from "@/assets/icons/person-gear.svg"
import { useDateFormatter } from "@/src/hooks/useDateFormatter"
import { useRecommendationInbox } from "@/src/hooks/useRecommendationInbox"

//TODO
const handleEditSpecialists = () => {}

export default function SpecialistsListScreen() {
	const { status, sessionKey } = useAuth()
	if (status !== "AUTHENTICATED" && status !== "GUEST") return null
	return <SpecialistsList key={sessionKey} />
}

function SpecialistsList() {
	const { colors } = useTheme()
	const { t } = useTranslation()
	const router = useRouter()

	const {
		data,
		loading: isLoading,
		loadError,
		syncError,
	} = useRecommendationInbox(getSpecialistsWithSummary)
	const [searchQuery, setSearchQuery] = useState("")

	const hasSpecialists = (data?.length ?? 0) > 0

	const normalizedQuery = searchQuery.trim().toLocaleLowerCase()
	const filteredSpecialists = useMemo(
		() =>
			(data ?? [])
				.filter((specialist) =>
					[
						specialist.name || t("recommendations.unknownAuthor"),
						specialist.surname,
						specialist.email,
						specialist.phone,
					]
						.filter((value): value is string => Boolean(value))
						.some((value) => value.toLocaleLowerCase().includes(normalizedQuery))
				)
				.sort((a, b) => {
					const aTimestamp = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0
					const bTimestamp = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0
					const aTime = Number.isNaN(aTimestamp) ? 0 : aTimestamp
					const bTime = Number.isNaN(bTimestamp) ? 0 : bTimestamp
					return bTime - aTime
				}),
		[data, normalizedQuery, t]
	)

	const handleOnSpecialistPress = (_specialistId: string) => {
		router.push({
			pathname: "/recommendations/[specialistId]",
			params: { specialistId: _specialistId },
		})
	}

	return (
		<ThemedView colorName="bg_1" variant="background">
			<ThemedHeader tx="recommendations.title" />
			<ThemedSearch
				style={listStyles.searchbar}
				placeholder={t("common.search")}
				value={searchQuery}
				onChangeText={setSearchQuery}
			/>
			<ScrollView contentContainerStyle={listStyles.listContainer}>
				{syncError && <ThemedText variant="H4" colorName="blue2" tx="recommendations.syncError" />}
				{isLoading && !hasSpecialists ? (
					<ThemedText variant="H4" colorName="blue2">
						{t("recommendations.loading")}
					</ThemedText>
				) : loadError && !hasSpecialists ? (
					<ThemedText variant="H4" colorName="blue2">
						{t("recommendations.loadError")}
					</ThemedText>
				) : filteredSpecialists.length === 0 ? (
					<ThemedText variant="H4" colorName="blue2">
						{t(normalizedQuery ? "recommendations.noResults" : "recommendations.empty")}
					</ThemedText>
				) : (
					filteredSpecialists.map((specialist) => (
						<SpecialistRow
							key={specialist.id}
							specialist={specialist}
							onPress={handleOnSpecialistPress}
							yesterdayLabel={t("time.yesterday")}
						/>
					))
				)}
			</ScrollView>
			<ThemedView
				variant="wide"
				colorName="blue2"
				style={listStyles.editButton}
				onPress={handleEditSpecialists}
				leftChild={<IconPersonGear color={colors.bg_0} />}
				centerChild={
					<ThemedText variant="H1" colorName="bg_0" tx="recommendations.editSpecialists" />
				}
				rightChild={<IconChevronRight color={colors.bg_0} />}
			/>
		</ThemedView>
	)
}

interface SpecialistRowProps {
	specialist: SpecialistListItem
	onPress: (specialistId: string) => void
	yesterdayLabel: string
}

const SpecialistRow = ({ specialist, onPress, yesterdayLabel }: SpecialistRowProps) => {
	const styles = useMemo(() => getStyles(), [])
	const { dateFormat } = useDateFormatter()
	const { t } = useTranslation()

	const displayName = getSpecialistDisplayName(specialist) || t("recommendations.unknownAuthor")
	const initials = getSpecialistInitials(displayName)
	const { lastMessage, unreadCount } = specialist

	return (
		<>
			<ThemedView
				variant="wide"
				onPress={() => onPress(specialist.id)}
				style={styles.rowContainer}
				childrenContainerStyle={styles.rowChildrenContainer}
				leftChild={<Initials initials={initials} />}
				centerChild={
					<View style={styles.centerContent}>
						<ThemedText variant="H3" colorName="blue2" numberOfLines={1}>
							{displayName}
						</ThemedText>
						{lastMessage && (
							<ThemedText
								variant={lastMessage.isUnread ? "H5" : "H4"}
								colorName="blue2"
								numberOfLines={1}
								ellipsizeMode="tail"
							>
								{lastMessage.content}
							</ThemedText>
						)}
					</View>
				}
				rightChild={
					<View style={styles.rightContent}>
						{unreadCount > 0 && (
							<ThemedView colorName="true" style={styles.unreadBadge}>
								<ThemedText variant="H2" colorName="bg_0">
									{unreadCount}
								</ThemedText>
							</ThemedView>
						)}
						{lastMessage && (
							<ThemedText variant="H5" colorName="blue2">
								{formatLastMessageTime(lastMessage.createdAt, yesterdayLabel, dateFormat)}
							</ThemedText>
						)}
					</View>
				}
			/>
			<ThemedView variant="divider" colorName="blue0" />
		</>
	)
}

const listStyles = StyleSheet.create({
	listContainer: {
		paddingTop: 12,
		paddingBottom: 24,
		gap: 12,
	},
	searchbar: {
		marginVertical: 10,
	},
	editButton: {
		marginVertical: 10,
	},
})

const getStyles = () => {
	const styles = StyleSheet.create({
		rowContainer: {
			paddingVertical: 4,
		},
		rowChildrenContainer: {
			paddingHorizontal: 0,
		},
		centerContent: {
			flex: 1,
			justifyContent: "center",
			gap: 4,
		},
		rightContent: {
			alignItems: "flex-end",
			justifyContent: "center",
			gap: 6,
		},
		unreadBadge: {
			width: 24,
			height: 24,
			borderRadius: 12,
			justifyContent: "center",
			alignItems: "center",
		},
	})
	return styles
}
