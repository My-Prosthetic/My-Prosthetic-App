import type { ComponentProps } from "react"
import { KeyboardAwareScrollView } from "react-native-keyboard-controller"

export function KeyboardAwareScreen(props: ComponentProps<typeof KeyboardAwareScrollView>) {
	return (
		<KeyboardAwareScrollView
			keyboardShouldPersistTaps="handled"
			showsVerticalScrollIndicator={false}
			bottomOffset={24}
			{...props}
		/>
	)
}
