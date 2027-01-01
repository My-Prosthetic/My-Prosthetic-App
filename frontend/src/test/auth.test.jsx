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
		vi.spyOn(http, "get").mockImplementation((url) =>
			Promise.resolve({
				data:
					url === "/api/profile"
						? { data: { name: "Anna", role: "prosthetist" } }
						: {
								data: [],
								counts: { all: 0, attention: 0 },
								attention_available: true,
								meta: { current_page: 1, last_page: 1, total: 0, from: null, to: null },
							},
			})
		)
		renderApp("/dashboard")
		expect(await screen.findByText("Anna")).toBeVisible()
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
	it("keeps both steps and submits once with a neutral notice", async () => {
		guest()
		const post = vi.spyOn(http, "post").mockResolvedValue({ status: 200 })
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
			fireEvent.change(screen.getByLabelText(label), { target: { value } })
		await user.click(screen.getByRole("button", { name: "DALEJ" }))
		expect(screen.getByLabelText("NUMER NIP")).toHaveAttribute("aria-invalid", "true")
		expect(screen.queryByLabelText("HASŁO")).not.toBeInTheDocument()
		fireEvent.change(screen.getByLabelText("NUMER NIP"), { target: { value: "5260250274" } })
		await user.click(screen.getByRole("button", { name: "DALEJ" }))
		expect(screen.getByRole("button", { name: "UTWÓRZ KONTO" })).toBeDisabled()
		const requirements = screen.getAllByRole("listitem")
		fireEvent.change(screen.getByLabelText("HASŁO"), { target: { value: "Password123!" } })
		expect(screen.getAllByRole("listitem")).toEqual(requirements)
		expect(requirements[0]).toHaveClass("requirement-valid")
		expect(requirements[5]).toHaveClass("requirement-invalid")
		fireEvent.change(screen.getByLabelText("POWTÓRZ HASŁO"), { target: { value: "different" } })
		expect(screen.getByLabelText("POWTÓRZ HASŁO")).toHaveAttribute("aria-invalid", "true")
		expect(screen.getByRole("button", { name: "UTWÓRZ KONTO" })).toBeDisabled()
		fireEvent.change(screen.getByLabelText("POWTÓRZ HASŁO"), { target: { value: "Password123!" } })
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
			"Przyjęliśmy zgłoszenie rejestracyjne. Możesz teraz spróbować się zalogować."
		)
	})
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
