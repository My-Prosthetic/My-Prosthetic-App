import { useEffect, useState } from "react"
import { ScrollView, StyleSheet, View } from "react-native"
import { Ionicons } from "@expo/vector-icons"
import { useRouter } from "expo-router"
import type { ParseKeys } from "i18next"
import { useAuth } from "@/context/AuthContext"
import { useTheme } from "@/context/ThemeContext"
import { getLatestUser } from "@/db/repositories/userRepository"
import { ThemedHeader } from "@/src/components/ThemedHeader"
import { ThemedText } from "@/src/components/ThemedText"
import { ThemedView } from "@/src/components/ThemedView"

import IconTorso from "@/assets/icons/torso.svg"
import IconCloud from "@/assets/icons/settings-cloud-check.svg"

interface SettingsRowProps {
	tx: ParseKeys
	onPress?: () => void
}

function SettingsRow({ tx, onPress }: SettingsRowProps) {
	const { colors } = useTheme()

	return (
		<ThemedView
			variant="wide"
			onPress={onPress}
			style={[styles.row, { borderBottomColor: colors.blue0 }]}
			childrenContainerStyle={styles.rowContent}
			centerChild={<ThemedText tx={tx} variant="H2" colorName="blue2" style={styles.rowLabel} />}
			rightChild={<Ionicons name="chevron-forward" size={30} color={colors.blue1} />}
			accessibilityRole={onPress ? "button" : undefined}
		/>
	)
}

export default function SettingsScreen() {
	const router = useRouter()
	const { colors } = useTheme()
	const { status, logout } = useAuth()
	const [userName, setUserName] = useState("")

	const isGuest = status === "GUEST"
	const isAuthenticated = status === "AUTHENTICATED"

	useEffect(() => {
		if (status !== "AUTHENTICATED") {
			return
		}

		let cancelled = false

		const loadUser = async () => {
			try {
				const user = await getLatestUser()

				if (!cancelled) {
					setUserName(user?.name ?? "")
				}
			} catch (error) {
				console.error("Failed to load user in settings:", error)
			}
		}

		void loadUser()

		return () => {
			cancelled = true
		}
	}, [status])

	if (!isGuest && !isAuthenticated) return null

	return (
		<ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
			<ThemedView colorName="bg_1" variant="background" style={{ paddingBottom: 20 }}>
				<ThemedView colorName="bg_0" shadow style={styles.headerSection}>
					<ThemedHeader tx="settings.title" style={{ width: "100%" }} />
					<ThemedView
						variant="background"
						colorName="bg_0"
						style={styles.userCard}
						onPress={
							isGuest ? undefined : () => router.push("/(tabs)/(independent)/(settings)/account")
						}
					>
						<View style={[styles.avatar, { backgroundColor: colors.blue1 }]}>
							<IconTorso color={colors.bg_0} />
						</View>

						<View style={styles.userInfo}>
							{isGuest ? (
								<ThemedText
									tx="settings.guest.title"
									variant="H0"
									colorName="blue2"
									numberOfLines={1}
									adjustsFontSizeToFit
									minimumFontScale={0.78}
								/>
							) : userName ? (
								<ThemedText
									variant="H0"
									colorName="blue2"
									numberOfLines={1}
									adjustsFontSizeToFit
									minimumFontScale={0.78}
								>
									{userName}
								</ThemedText>
							) : (
								<ThemedText
									tx="settings.account.userFallback"
									variant="H0"
									colorName="blue2"
									numberOfLines={1}
									adjustsFontSizeToFit
									minimumFontScale={0.78}
								/>
							)}

							{isGuest ? (
								<>
									<ThemedText tx="settings.guest.noBackup" variant="H4" colorName="blue2" />
									<ThemedText
										tx="settings.guest.limitedSharing"
										variant="H4"
										colorName="blue2"
										style={styles.guestDescription}
									/>
								</>
							) : (
								<View style={styles.syncRow}>
									<ThemedText tx="settings.account.synced" variant="H4" colorName="blue2" />
									<IconCloud color={colors.blue2} width={18} height={18} />
								</View>
							)}
						</View>
					</ThemedView>
				</ThemedView>

				<View>
					<View style={styles.section}>
						<ThemedText
							tx="settings.sections.sharing"
							variant="H1"
							colorName="blue2"
							style={styles.sectionTitle}
						/>

						{isAuthenticated && <SettingsRow tx="settings.rows.specialists" />}

						<SettingsRow
							tx="settings.rows.export"
							onPress={() => router.push("/(tabs)/(independent)/(settings)/export")}
						/>

						<SettingsRow
							tx="settings.rows.specialists"
							onPress={() => router.push("/settings/specialists")}
						/>
					</View>

					<View style={styles.section}>
						<ThemedText
							tx="settings.sections.settings"
							variant="H1"
							colorName="blue2"
							style={styles.sectionTitle}
						/>

						{isAuthenticated && (
							<SettingsRow
								tx="settings.rows.accountSync"
								onPress={() => router.push("/(tabs)/(independent)/(settings)/account")}
							/>
						)}

						<SettingsRow
							tx="settings.rows.appearanceLanguage"
							onPress={() => router.push("/(tabs)/(independent)/(settings)/display")}
						/>
						<SettingsRow
							tx="settings.rows.notifications"
							onPress={() => router.push("/(tabs)/(independent)/(settings)/notifications")}
						/>
					</View>

					<View style={styles.section}>
						<ThemedText
							tx="settings.sections.information"
							variant="H1"
							colorName="blue2"
							style={styles.sectionTitle}
						/>

						<SettingsRow
							tx="settings.rows.about"
							onPress={() => router.push("/(tabs)/(independent)/(settings)/about")}
						/>
					</View>

					<View style={styles.actionWrapper}>
						<ThemedView
							variant="wide"
							colorName="blue2"
							onPress={logout}
							style={styles.actionButton}
							centerChild={
								<ThemedText
									tx={isGuest ? "settings.loginOrCreate" : "settings.logout"}
									variant="H2"
									colorName="bg_0"
									style={styles.actionLabel}
								/>
							}
						/>
					</View>
				</View>
			</ThemedView>
		</ScrollView>
	)
}

const styles = StyleSheet.create({
	scroll: {
		flex: 1,
	},
	headerSection: {
		alignSelf: "center",
		width: "119%",
		paddingBottom: 16,
		borderBottomLeftRadius: 15,
		borderBottomRightRadius: 15,
		flex: 0,
	},
	userCard: {
		width: "100%",
		paddingVertical: 10,
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "flex-start",
		gap: 26,
	},
	avatar: {
		width: 54,
		height: 54,
		borderRadius: 27,
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
	},
	userInfo: {
		flex: 1,
		gap: 7,
	},
	guestDescription: {
		maxWidth: 270,
	},
	syncRow: {
		flexDirection: "row",
		alignItems: "center",
		gap: 8,
		flexWrap: "wrap",
	},
	section: {
		marginTop: 28,
	},
	sectionTitle: {
		marginBottom: 13,
	},
	row: {
		minHeight: 44,
		width: "100%",
		borderRadius: 0,
		borderBottomWidth: 1,
		justifyContent: "center",
		alignItems: "stretch",
	},
	rowContent: {
		paddingHorizontal: 0,
		gap: 8,
	},
	rowLabel: {
		width: "100%",
	},
	actionWrapper: {
		marginTop: 46,
		marginBottom: 8,
	},
	actionButton: {
		width: "100%",
		minHeight: 50,
		borderRadius: 20,
	},
	actionLabel: {
		textTransform: "uppercase",
		textAlign: "center",
	},
})
