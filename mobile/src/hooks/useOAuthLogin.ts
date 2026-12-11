import { useState } from "react"
import { useTranslation } from "react-i18next"
import {
	GoogleSignin,
	isErrorWithCode,
	statusCodes,
} from "@react-native-google-signin/google-signin"
import { AccessToken, LoginManager } from "react-native-fbsdk-next"
import * as AppleAuthentication from "expo-apple-authentication"
import { useAuth } from "@/context/AuthContext"
import { AuthApiError, authService, AuthenticatedUser } from "@/src/services/authService"
import { createUser } from "@/db/repositories/userRepository"
import { Platform } from "react-native"
import { requestTrackingPermissionsAsync } from "expo-tracking-transparency"

GoogleSignin.configure({
	webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
})

export const useOAuthLogin = () => {
	const { t } = useTranslation()
	const { loginWithToken } = useAuth()

	const [isOAuthLoading, setIsOAuthLoading] = useState(false)
	const [oauthError, setOAuthError] = useState("")
	const isAppleLoginAvailable = Platform.OS === "ios"

	const completeOAuthLogin = async (token: string, user: AuthenticatedUser) => {
		const loggedWithToken = await loginWithToken(token, user)

		if (!loggedWithToken) {
			setOAuthError(t("auth.errors.unexpected"))
			return
		}

		try {
			const firstName = (user.name ?? "").trim().split(/\s+/)[0] ?? ""
			await createUser({ name: firstName })
		} catch (error) {
			console.warn("createUser failed after OAuth login", error)
		}
	}

	const handleGoogleLogin = async () => {
		if (isOAuthLoading) return

		setOAuthError("")
		setIsOAuthLoading(true)

		try {
			await GoogleSignin.hasPlayServices({
				showPlayServicesUpdateDialog: true,
			})
			const response = await GoogleSignin.signIn()

			if (response.type === "cancelled") return

			const idToken = response.data.idToken

			if (!idToken) {
				throw new Error("Google did not return an ID token")
			}

			const result = await authService.oauthLogin({
				provider: "google",
				id_token: idToken,
			})

			await completeOAuthLogin(result.token, result.data)
		} catch (error) {
			if (isErrorWithCode(error) && error.code === statusCodes.SIGN_IN_CANCELLED) {
				return
			}

			setOAuthError(
				t(error instanceof AuthApiError ? error.translationKey : "auth.errors.unexpected")
			)
		} finally {
			setIsOAuthLoading(false)
		}
	}

	const handleFacebookLogin = async () => {
		if (isOAuthLoading) return

		setOAuthError("")
		setIsOAuthLoading(true)

		try {
			if (Platform.OS === "ios") {
				await requestTrackingPermissionsAsync()
			}

			const loginResult = await LoginManager.logInWithPermissions(["public_profile", "email"])

			if (loginResult.isCancelled) return

			const tokenData = await AccessToken.getCurrentAccessToken()
			const accessToken = tokenData?.accessToken

			if (!accessToken) {
				setOAuthError(t("auth.errors.facebookLimitedLogin"))
				return
			}

			const result = await authService.oauthLogin({
				provider: "facebook",
				access_token: accessToken,
			})

			await completeOAuthLogin(result.token, result.data)
		} catch (error) {
			setOAuthError(
				t(error instanceof AuthApiError ? error.translationKey : "auth.errors.unexpected")
			)
		} finally {
			setIsOAuthLoading(false)
		}
	}

	const handleAppleLogin = async () => {
		if (isOAuthLoading) return

		setOAuthError("")
		setIsOAuthLoading(true)

		try {
			const credential = await AppleAuthentication.signInAsync({
				requestedScopes: [
					AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
					AppleAuthentication.AppleAuthenticationScope.EMAIL,
				],
			})

			if (!credential.identityToken) {
				throw new Error("Apple did not return an identity token")
			}

			const name = [credential.fullName?.givenName, credential.fullName?.familyName]
				.filter(Boolean)
				.join(" ")

			const result = await authService.oauthLogin({
				provider: "apple",
				id_token: credential.identityToken,
				name: name || undefined,
			})

			await completeOAuthLogin(result.token, result.data)
		} catch (error) {
			if ((error as { code?: string }).code === "ERR_REQUEST_CANCELED") return

			setOAuthError(
				t(error instanceof AuthApiError ? error.translationKey : "auth.errors.unexpected")
			)
		} finally {
			setIsOAuthLoading(false)
		}
	}

	return {
		handleGoogleLogin,
		handleFacebookLogin,
		handleAppleLogin,
		isAppleLoginAvailable,
		isOAuthLoading,
		oauthError,
	}
}
