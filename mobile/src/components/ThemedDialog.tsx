import React, { useState } from "react"
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import { ParseKeys } from "i18next"

import { useTheme, ThemeColors } from "@/context/ThemeContext"
import { ThemedText } from "@/src/components/ThemedText"
import { ThemedView } from "@/src/components/ThemedView"
import { ThemedInput, ThemedInputVariant } from "@/src/components/ThemedInput"

import IconX from "@/assets/icons/x.svg"
import IconCheck from "@/assets/icons/check.svg"
import { KeyboardAvoidingView, KeyboardProvider } from "react-native-keyboard-controller"

export interface ThemedDialogProps {
	visible: boolean
	titleTx?: ParseKeys
	title?: string
	descriptionTx?: ParseKeys
	description?: string
	inputs: ThemedDialogInput[]
	validate?: (values: string[]) => ParseKeys | null
	saveErrorTx?: ParseKeys
	onSave: (values: string[]) => void | ParseKeys | null | Promise<void | ParseKeys | null>
	onCancel: () => void
}

export interface ThemedDialogInput {
	variant: ThemedInputVariant
	currency?: string
	initialValue?: string
	placeholder?: string
	maxLength?: number
}

interface DialogCardProps {
	titleTx?: ParseKeys
	title?: string
	descriptionTx?: ParseKeys
	description?: string
	inputs: ThemedDialogInput[]
	inputValues: string[]
	errorTx: ParseKeys | null
	isSubmitting: boolean
	onChangeText: (index: number, text: string) => void
	onCancel: () => void
	onConfirm: () => void
}

function DialogCard({
	titleTx,
	title,
	descriptionTx,
	description,
	inputs,
	inputValues,
	errorTx,
	isSubmitting,
	onChangeText,
	onCancel,
	onConfirm,
}: DialogCardProps) {
	const { colors } = useTheme()
	const styles = getStyles(colors)

	return (
		<ThemedView colorName="bg_1" borderColor="blue1" style={styles.card}>
			{/* Tytuł modala */}
			<ThemedText tx={titleTx} variant="H0" colorName="blue2" style={styles.title}>
				{title}
			</ThemedText>
			{(description || descriptionTx) && (
				<ThemedText tx={descriptionTx} variant="H3" colorName="blue2" style={styles.description}>
					{description}
				</ThemedText>
			)}

			{/* Kontener pola input wraz z walidacją */}
			<View style={styles.inputContainer}>
				{inputs.map((input, index) => (
					<ThemedInput
						key={index}
						variant={input.variant}
						currency={input.currency ?? "PLN"}
						value={inputValues[index] ?? ""}
						onChangeText={(text) => onChangeText(index, text)}
						placeholder={input.placeholder}
						maxLength={input.maxLength}
						viewStyle={styles.inputOverride}
					/>
				))}
				{errorTx && (
					<ThemedText tx={errorTx} variant="H4" colorName="false" style={styles.errorText} />
				)}
			</View>

			{/* Przyciski akcji */}
			<View style={styles.actionsContainer}>
				<ThemedView
					colorName="bg_0"
					borderColor="blue2"
					style={[styles.actionButton, isSubmitting && styles.disabledButton]}
					onPress={isSubmitting ? undefined : onCancel}
				>
					<View style={styles.buttonContent}>
						<IconX color={colors.blue2} width={16} height={16} />
						<ThemedText tx="common.cancel" variant="H2" colorName="blue2" />
					</View>
				</ThemedView>

				<ThemedView
					colorName="blue2"
					style={[styles.actionButton, isSubmitting && styles.disabledButton]}
					onPress={isSubmitting ? undefined : onConfirm}
				>
					<View style={styles.buttonContent}>
						<IconCheck color={colors.bg_0} width={16} height={16} />
						<ThemedText tx="common.confirm" variant="H2" colorName="bg_0" />
					</View>
				</ThemedView>
			</View>
		</ThemedView>
	)
}

export function ThemedDialog({
	visible,
	titleTx,
	title,
	descriptionTx,
	description,
	inputs,
	validate,
	saveErrorTx = "common.unexpectedError" as ParseKeys,
	onSave,
	onCancel,
}: ThemedDialogProps) {
	const insets = useSafeAreaInsets()
	const [errorTx, setErrorTx] = useState<ParseKeys | null>(null)
	const [isSubmitting, setIsSubmitting] = useState(false)
	const [inputValues, setInputValues] = useState<string[]>(() =>
		inputs.map((input) => input.initialValue ?? "")
	)

	const { colors } = useTheme()
	const styles = getStyles(colors)

	const handleOpen = () => {
		setInputValues(inputs.map((input) => input.initialValue ?? ""))
		setErrorTx(null)
		setIsSubmitting(false)
	}

	const handleTextChange = (index: number, text: string) => {
		setInputValues((values) =>
			values.map((value, valueIndex) => (valueIndex === index ? text : value))
		)
		setErrorTx(null)
	}

	const handleConfirm = async () => {
		if (isSubmitting) return

		const validationError = validate?.(inputValues) ?? null
		setErrorTx(validationError)
		if (validationError !== null) {
			return
		}

		try {
			setIsSubmitting(true)
			const saveError = (await onSave(inputValues)) ?? null
			if (saveError !== null) {
				setErrorTx(saveError)
			}
		} catch (error) {
			console.error("Failed to save dialog values:", error)
			setErrorTx(saveErrorTx)
		} finally {
			setIsSubmitting(false)
		}
	}

	const handleCancel = () => {
		if (isSubmitting) return
		onCancel()
	}

	return (
		<Modal
			visible={visible}
			transparent
			animationType="fade"
			statusBarTranslucent
			navigationBarTranslucent={Platform.OS === "android"}
			onRequestClose={handleCancel}
			onShow={handleOpen}
		>
			<KeyboardProvider>
				<View
					style={[
						styles.overlay,
						{
							paddingTop: insets.top,
							paddingBottom: insets.bottom,
						},
					]}
				>
					<Pressable style={styles.backdrop} onPress={handleCancel} />
					<KeyboardAvoidingView
						behavior="padding"
						style={styles.keyboard}
						keyboardVerticalOffset={32}
					>
						<DialogCard
							titleTx={titleTx}
							title={title}
							descriptionTx={descriptionTx}
							description={description}
							inputs={inputs}
							inputValues={inputValues}
							errorTx={errorTx}
							isSubmitting={isSubmitting}
							onChangeText={handleTextChange}
							onCancel={handleCancel}
							onConfirm={handleConfirm}
						/>
					</KeyboardAvoidingView>
				</View>
			</KeyboardProvider>
		</Modal>
	)
}

const getStyles = (colors: ThemeColors) => {
	const styles = StyleSheet.create({
		overlay: {
			flex: 1,
			justifyContent: "center",
			alignItems: "center",
			paddingHorizontal: 24,
			backgroundColor: "rgba(0, 0, 0, 0.4)",
		},
		backdrop: {
			position: "absolute",
			top: 0,
			right: 0,
			bottom: 0,
			left: 0,
		},
		card: {
			width: "100%",
			maxWidth: 340,
			paddingHorizontal: 20,
			paddingVertical: 24,
			borderRadius: 24,
			alignItems: "center",
			gap: 20,
		},
		title: {
			textAlign: "center",
			lineHeight: 28,
		},
		description: {
			textAlign: "left",
		},
		inputContainer: {
			width: "100%",
			gap: 6,
		},
		inputOverride: {
			backgroundColor: colors.bg_0,
		},
		errorText: {
			paddingLeft: 4,
		},
		actionsContainer: {
			width: "100%",
			flexDirection: "row",
			justifyContent: "space-between",
			alignItems: "center",
			gap: 12,
		},
		actionButton: {
			flex: 1,
			minHeight: 44,
			alignItems: "center",
			justifyContent: "center",
			borderRadius: 22,
			paddingHorizontal: 12,
		},
		disabledButton: {
			opacity: 0.6,
		},
		buttonContent: {
			flexDirection: "row",
			alignItems: "center",
			justifyContent: "center",
			gap: 8,
		},
		keyboard: {
			width: "100%",
			flex: 1,
			justifyContent: "center",
			alignItems: "center",
		},
	})
	return styles
}
