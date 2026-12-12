import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react"
import { StrictMode } from "react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { AppRoutes } from "../App.jsx"
import { AuthProvider, useAuth } from "../auth/AuthProvider.jsx"
import { apiError, http } from "../api/http.js"
import i18n from "../translations/i18n.js"
import { getPasswordRequirements } from "../utils/passwordRequirements.js"

afterEach(async () => {
	vi.restoreAllMocks()
	await i18n.changeLanguage("pl")
	window.localStorage.clear()
})
const renderApp = (path) =>
	render(
		<MemoryRouter initialEntries={[path]}>
			<StrictMode>
				<AuthProvider>
					<AppRoutes />
				</AuthProvider>
			</StrictMode>
		</MemoryRouter>
	)
const guest = () =>
	vi
		.spyOn(http, "get")
		.mockImplementation((url) =>
			url === "/api/profile"
				? Promise.reject({ response: { status: 401 } })
				: Promise.resolve({ data: {} })
		)

describe("password requirements adapted from mobile", () => {
	it("preserves order, text and Unicode symbol handling", () => {
		const rules = getPasswordRequirements("Password123€", "Password123€")
		expect(rules.map((rule) => rule.id)).toEqual([
			"minLength",
			"uppercase",
			"lowercase",
			"number",
			"symbol",
			"match",
		])
		expect(rules.every((rule) => rule.valid)).toBe(true)
		expect(rules.map((rule) => rule.label)).toEqual(
			rules.map((rule) => `signup.passwordRules.${rule.id}`)
		)
		expect(
			getPasswordRequirements("lowercaseonly", "different")
				.filter((rule) => rule.valid)
				.map((rule) => rule.id)
		).toEqual(["minLength", "lowercase"])
		expect(getPasswordRequirements("aaaaaaaaaaa😀", "")[0].valid).toBe(true)
	})
})

describe("session routing", () => {
	it("redirects a guest away from the dashboard", async () => {
		guest()
		renderApp("/dashboard")
		expect(screen.queryByText("PANEL PROTETYKA")).not.toBeInTheDocument()
		expect(await screen.findByRole("heading", { name: "ZALOGUJ" })).toBeVisible()
	})
	it("restores the authenticated session from the specialist profile", async () => {
		vi.spyOn(http, "get").mockResolvedValue({
			data: { data: { name: "Anna", role: "prosthetist" } },
		})
		renderApp("/dashboard")
		expect(await screen.findByText("Witaj, Anna.")).toBeVisible()
	})
	it("does not reveal protected content when session checks fail", async () => {
		vi.spyOn(http, "get").mockRejectedValue(new Error("network"))
		renderApp("/dashboard")
		expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się połączyć")
		expect(screen.queryByText("PANEL PROTETYKA")).not.toBeInTheDocument()
	})
	it("ignores superseded session responses and checks once on StrictMode mount", async () => {
		const get = guest()
		const { result } = renderHook(useAuth, {
			wrapper: AuthProvider,
			reactStrictMode: true,
		})
		await waitFor(() => expect(result.current.status).toBe("guest"))
		expect(get).toHaveBeenCalledTimes(1)
		let rejectOlder
		get
			.mockImplementationOnce(
				() =>
					new Promise((resolve, reject) => {
						rejectOlder = reject
					})
			)
			.mockResolvedValueOnce({ data: { data: { name: "Anna", role: "prosthetist" } } })
		await act(async () => {
			const older = result.current.refresh()
			await result.current.refresh()
			rejectOlder({ response: { status: 401 } })
			expect(await older).toBeNull()
		})
		expect(result.current.status).toBe("authenticated")
	})
})

describe("registration", () => {
	it.each(["created", "existing"])(
		"keeps both steps, submits once and handles %s accounts",
		async (notice) => {
			guest()
			const post = vi.spyOn(http, "post")
			if (notice === "created") post.mockResolvedValue({ data: {} })
			else
				post.mockRejectedValue({
					response: {
						status: 422,
						data: { code: "account_exists", errors: { email: ["Already registered."] } },
					},
				})
			const user = userEvent.setup()
			renderApp("/register")
			await screen.findByLabelText("IMIĘ")
			await user.click(screen.getByRole("button", { name: "DALEJ" }))
			expect(screen.getByLabelText("IMIĘ")).toHaveAttribute("aria-invalid", "true")
			expect(screen.queryByLabelText("HASŁO")).not.toBeInTheDocument()
			for (const [label, value] of [
				["IMIĘ", "Anna Maria"],
				["NAZWISKO", "Żółć-Kowalska"],
				["EMAIL", "anna@example.com"],
				["SPECJALIZACJA MEDYCZNA", "Protetyka"],
				["NUMER NIP", "1234567890"],
			])
				await user.type(screen.getByLabelText(label), value)
			await user.click(screen.getByRole("button", { name: "DALEJ" }))
			expect(screen.getByLabelText("NUMER NIP")).toHaveAttribute("aria-invalid", "true")
			expect(screen.queryByLabelText("HASŁO")).not.toBeInTheDocument()
			await user.clear(screen.getByLabelText("NUMER NIP"))
			await user.type(screen.getByLabelText("NUMER NIP"), "5260250274")
			await user.click(screen.getByRole("button", { name: "DALEJ" }))
			expect(screen.getByRole("button", { name: "UTWÓRZ KONTO" })).toBeDisabled()
			await user.type(screen.getByLabelText("HASŁO"), "Password123!")
			await user.type(screen.getByLabelText("POWTÓRZ HASŁO"), "different")
			expect(screen.getByLabelText("POWTÓRZ HASŁO")).toHaveAttribute("aria-invalid", "true")
			expect(screen.getByRole("button", { name: "UTWÓRZ KONTO" })).toBeDisabled()
			await user.clear(screen.getByLabelText("POWTÓRZ HASŁO"))
			await user.type(screen.getByLabelText("POWTÓRZ HASŁO"), "Password123!")
			expect(screen.getByRole("img", { name: "Hasła są takie same" })).toBeVisible()
			await user.click(screen.getByRole("button", { name: "Wstecz" }))
			expect(screen.getByLabelText("IMIĘ")).toHaveValue("Anna Maria")
			await user.click(screen.getByRole("button", { name: "DALEJ" }))
			expect(screen.getByLabelText("HASŁO")).toHaveValue("Password123!")
			fireEvent.submit(screen.getByRole("button", { name: "UTWÓRZ KONTO" }).closest("form"))
			fireEvent.submit(screen.getByRole("button", { name: "Przetwarzanie…" }).closest("form"))
			await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
			expect(await screen.findByRole("heading", { name: "ZALOGUJ" })).toBeVisible()
			expect(screen.getByLabelText("EMAIL")).toHaveValue("anna@example.com")
			expect(screen.getByLabelText("HASŁO")).toHaveValue("")
			expect(screen.getByRole("status")).toHaveTextContent(
				notice === "created" ? "Konto zostało utworzone" : "istnieje już"
			)
		}
	)
})

describe("language selection", () => {
	it("switches form values, errors and document language live and stores the preference", async () => {
		guest()
		const user = userEvent.setup()
		renderApp("/register")
		await user.type(await screen.findByLabelText("IMIĘ"), "Anna")
		await user.click(screen.getByRole("button", { name: "DALEJ" }))
		await user.selectOptions(screen.getByRole("combobox", { name: "Język" }), "en")
		expect(screen.getByLabelText("FIRST NAME")).toHaveValue("Anna")
		expect(screen.getAllByText("Fill in this field.")[0]).toBeVisible()
		expect(screen.getByRole("heading", { name: "SIGN UP" })).toBeVisible()
		expect(document.documentElement.lang).toBe("en")
		expect(document.title).toBe("My Prosthetic — specialist panel")
		expect(window.localStorage.getItem("language")).toBe("en")
		const failure = apiError({
			response: { status: 401, data: { errors: { email: ["ignored"] } } },
		})
		expect(i18n.t(failure.fields.email)).toBe("The email or password is incorrect.")
		await user.selectOptions(screen.getByRole("combobox", { name: "Language" }), "pl")
		expect(screen.getByLabelText("IMIĘ")).toHaveValue("Anna")
		expect(screen.getAllByText("Uzupełnij to pole.")[0]).toBeVisible()
		expect(i18n.t(failure.fields.email)).toBe("Adres email lub hasło są nieprawidłowe.")
		expect(document.documentElement.lang).toBe("pl")
	})
})
