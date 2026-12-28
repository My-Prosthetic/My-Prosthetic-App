import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { afterEach, describe, expect, it, vi } from "vitest"
import { AppRoutes } from "../App.jsx"
import { http } from "../api/http.js"
import { AuthProvider } from "../auth/AuthProvider.jsx"

const id = "32fbad07-2ae9-4cfd-a35c-75fba899b254"
const card = "/patients/" + id
const endpoint = "/api" + card
const timestamp = "2026-12-10T10:30:00Z"
const patient = {
	id,
	kind: "online",
	name: "Pacjent testowy",
	display_id: "#MP-" + id.toUpperCase(),
	email: "card@example.org",
	access_since: timestamp,
	can_view_medical_history: true,
	can_view_amputations: true,
	amputations: [{ id: "p1", side: "right", limb_type: "lower", amputation_level: "Udo" }],
	medical_profile: {
		k_level: "K3",
		conditions: [{ id: "s1", name: "Testowa alergia" }],
		medications: [{ id: "l1", name: "Lek testowy", usage: "Zastosowanie testowe" }],
	},
}

function renderApp(path) {
	return render(
		<MemoryRouter initialEntries={[path]}>
			<AuthProvider>
				<AppRoutes />
			</AuthProvider>
		</MemoryRouter>
	)
}

function mockApi(overrides = {}) {
	const defaults = {
		"/api/profile": () => ({ data: { name: "Protetyk testowy", role: "prosthetist" } }),
		"/sanctum/csrf-cookie": () => ({}),
		[endpoint + "/card"]: () => ({ data: patient }),
		[endpoint + "/private-note"]: () => ({ data: { content: null } }),
		[endpoint + "/notes"]: () => ({ data: [], meta: {} }),
	}
	return vi.spyOn(http, "get").mockImplementation(async (path, config) => {
		const handler = overrides[path] ?? defaults[path]
		if (!handler) throw new Error("Unexpected request: " + path)
		return { data: await handler(config) }
	})
}

afterEach(() => vi.restoreAllMocks())

describe("patient card", () => {
	it("loads a nested tab directly and marks the active link when switching tabs", async () => {
		const user = userEvent.setup()
		mockApi()
		renderApp(card + "/files")
		expect(await screen.findByRole("heading", { name: "Pacjent testowy" })).toBeVisible()
		expect(screen.getByRole("link", { name: "Pliki Pacjenta" })).toHaveAttribute(
			"aria-current",
			"page"
		)
		expect(screen.getByText("K3")).toBeVisible()
		await user.click(screen.getByRole("link", { name: "Karta Pacjenta" }))
		expect(screen.getByRole("link", { name: "Karta Pacjenta" })).toHaveAttribute(
			"aria-current",
			"page"
		)
		expect(screen.getByText("Testowa alergia")).toBeVisible()
		expect(screen.getByText("Lek testowy (Zastosowanie testowe)")).toBeVisible()
		const measurements = screen.getByRole("link", { name: "Karta miarowa kikuta" })
		expect(measurements).toHaveAttribute("aria-disabled", "true")
		expect(measurements).not.toHaveAttribute("href")
		expect(screen.queryByText(/Wiek|Telefon/)).not.toBeInTheDocument()
		expect(screen.getByRole("link", { name: "Wróć do pulpitu pacjentów" })).toHaveAttribute(
			"href",
			"/dashboard"
		)
		expect(screen.getAllByRole("button", { name: "WYLOGUJ" })).toHaveLength(1)
	})

	it("saves the private note by POST and loads the saved content after remount", async () => {
		const user = userEvent.setup()
		let note = null
		mockApi({ [endpoint + "/private-note"]: () => ({ data: { content: note } }) })
		const post = vi.spyOn(http, "post").mockImplementation(async (_path, payload) => {
			note = payload.content
			return { data: { data: { content: note } } }
		})
		const view = renderApp(card)
		const field = await screen.findByRole("textbox", { name: "Notatka prywatna" })
		expect(field).toHaveValue("")
		await user.type(field, "  Moja notatka  ")
		await user.click(screen.getByRole("button", { name: "zapisz" }))
		expect(await screen.findByText("Zapisano prywatną notatkę.")).toBeVisible()
		expect(post).toHaveBeenCalledExactlyOnceWith(
			endpoint + "/private-note",
			{ content: "Moja notatka" },
			expect.objectContaining({ signal: expect.any(window.AbortSignal) })
		)
		view.unmount()
		renderApp(card + "/card")
		expect(await screen.findByRole("textbox", { name: "Notatka prywatna" })).toHaveValue(
			"Moja notatka"
		)
	})

	it("discards the previous specialist's private note when the browser session changes", async () => {
		let specialist = { id: "first", name: "Pierwszy protetyk", role: "prosthetist" }
		mockApi({
			"/api/profile": () => ({ data: specialist }),
			[endpoint + "/private-note"]: () => ({ data: { content: "Notatka: " + specialist.name } }),
		})
		renderApp(card + "/card")
		const field = () => screen.getByRole("textbox", { name: "Notatka prywatna" })
		expect(await screen.findByRole("textbox", { name: "Notatka prywatna" })).toHaveValue(
			"Notatka: Pierwszy protetyk"
		)
		specialist = { id: "second", name: "Drugi protetyk", role: "prosthetist" }
		fireEvent.focus(window)
		expect(await screen.findByText("Drugi protetyk")).toBeVisible()
		await waitFor(() => expect(field()).toHaveValue("Notatka: Drugi protetyk"))
	})

	it("does not submit a previous specialist's draft after the browser account changes during CSRF initialization", async () => {
		const user = userEvent.setup()
		let specialist = { id: "first", name: "Pierwszy protetyk", role: "prosthetist" }
		let finishCsrf
		mockApi({
			"/api/profile": () => ({ data: specialist }),
			"/sanctum/csrf-cookie": () =>
				new Promise((resolve) => {
					finishCsrf = resolve
				}),
		})
		const post = vi.spyOn(http, "post").mockResolvedValue({ data: { data: { content: "" } } })
		renderApp(card + "/card")
		await user.type(await screen.findByRole("textbox", { name: "Notatka prywatna" }), "Szkic")
		await user.click(screen.getByRole("button", { name: "zapisz" }))
		expect(finishCsrf).toBeTypeOf("function")
		specialist = { id: "second", name: "Drugi protetyk", role: "prosthetist" }
		fireEvent.focus(window)
		expect(await screen.findByText("Drugi protetyk")).toBeVisible()
		await act(async () => finishCsrf({}))
		expect(post).not.toHaveBeenCalled()
	})

	it("pages recommendations, posts once and reloads the newest page", async () => {
		const user = userEvent.setup()
		let published = false
		let finishPost
		mockApi({
			[endpoint + "/notes"]: ({ params }) => ({
				data: [
					{
						id: "note",
						content: params.cursor
							? "Starsze zalecenie"
							: published
								? "Nowe zalecenie"
								: "Pierwsze zalecenie",
						created_at: timestamp,
						author: { name: "Protetyk testowy" },
					},
				],
				meta: params.cursor ? { prev_cursor: "newer" } : { next_cursor: "older" },
			}),
		})
		const post = vi.spyOn(http, "post").mockImplementation(
			() =>
				new Promise((resolve) => {
					finishPost = () => {
						published = true
						resolve({})
					}
				})
		)
		renderApp(card + "/card")
		expect(await screen.findByText("Pierwsze zalecenie")).toBeVisible()
		await user.click(screen.getByRole("button", { name: "Następna strona zaleceń" }))
		expect(await screen.findByText("Starsze zalecenie")).toBeVisible()
		const field = screen.getByRole("textbox", { name: "Treść zalecenia" })
		expect(screen.getByRole("button", { name: "Wyślij zalecenie" })).toBeDisabled()
		await user.type(field, "Nowe zalecenie")
		await user.click(screen.getByRole("button", { name: "Wyślij zalecenie" }))
		fireEvent.submit(screen.getByRole("form", { name: "Treść zalecenia" }))
		expect(post).toHaveBeenCalledExactlyOnceWith(
			endpoint + "/notes",
			{ type: "recommendation", content: "Nowe zalecenie" },
			expect.objectContaining({ signal: expect.any(window.AbortSignal) })
		)
		await act(async () => finishPost())
		expect(await screen.findByText("Nowe zalecenie")).toBeVisible()
		expect(screen.getByText("Zapisano zalecenie i udostępniono je pacjentowi.")).toBeVisible()
		expect(field).toHaveValue("")
		const latest = screen.getByText("Nowe zalecenie").closest("li")
		expect(within(latest).getByText("Protetyk testowy")).toBeVisible()
		expect(within(latest).getByText(/^10\.12\.2026, \d{2}:\d{2}$/)).toHaveAttribute(
			"datetime",
			timestamp
		)
	})

	it("shows restricted data separately from missing data and drops protected content after a refusal", async () => {
		const user = userEvent.setup()
		mockApi({
			[endpoint + "/card"]: () => ({
				data: { ...patient, medical_profile: null, can_view_medical_history: false },
			}),
		})
		vi.spyOn(http, "post").mockRejectedValue({ response: { status: 403 } })
		renderApp(card + "/card")
		expect(await screen.findAllByText("Pacjent nie udostępnił historii medycznej.")).toHaveLength(2)
		expect(screen.getByText("E-mail nieudostępniony")).toBeVisible()
		expect(screen.queryByText("Lek testowy", { exact: false })).not.toBeInTheDocument()
		await user.type(screen.getByRole("textbox", { name: "Treść zalecenia" }), "Zalecenie")
		await user.click(screen.getByRole("button", { name: "Wyślij zalecenie" }))
		expect(await screen.findByRole("alert")).toHaveTextContent("Pacjent mógł cofnąć udostępnienie")
		expect(screen.queryByRole("heading", { name: "Pacjent testowy" })).not.toBeInTheDocument()
	})

	it("keeps the filtered dashboard state and marks incidents read before opening a card", async () => {
		const user = userEvent.setup()
		const get = mockApi({
			"/api/shared-patients": ({ params }) => ({
				data: [
					{
						...patient,
						prostheses: [],
						has_new_incident: true,
						can_read_incidents: true,
						unread_incident_ids: ["incident"],
					},
				],
				counts: { all: 15, attention: 1 },
				meta: { current_page: params.page, last_page: 3, total: 15, from: 6, to: 10 },
			}),
		})
		const post = vi.spyOn(http, "post").mockResolvedValue({})
		renderApp("/dashboard?page=2")
		await screen.findByText("Nowy incydent")
		expect(screen.getAllByRole("columnheader")).toHaveLength(5)
		await user.click(screen.getByRole("button", { name: /Wymagają uwagi/ }))
		await waitFor(() =>
			expect(get).toHaveBeenCalledWith(
				"/api/shared-patients",
				expect.objectContaining({ params: { q: "", filter: "attention", page: 1 } })
			)
		)
		fireEvent.change(screen.getByRole("searchbox"), { target: { value: "testowy" } })
		await waitFor(() =>
			expect(get).toHaveBeenCalledWith(
				"/api/shared-patients",
				expect.objectContaining({ params: { q: "testowy", filter: "attention", page: 1 } })
			)
		)
		await user.click(await screen.findByRole("button", { name: /Otwórz Kartę/ }))
		expect(await screen.findByRole("link", { name: "Karta Pacjenta" })).toHaveAttribute(
			"aria-current",
			"page"
		)
		expect(post).toHaveBeenCalledExactlyOnceWith(
			"/api/shared-patients/" + id + "/incidents/read",
			{ incident_ids: ["incident"] },
			{ signal: expect.any(window.AbortSignal) }
		)
		const back = screen.getByRole("link", { name: "Wróć do pulpitu pacjentów" })
		expect(back.getAttribute("href")).toContain("q=testowy")
		expect(back.getAttribute("href")).toContain("filter=attention")
	})

	it("reloads recommendations when the patient narrows access to their medical history", async () => {
		let medicalHistory = true
		const get = mockApi({
			[endpoint + "/card"]: () => ({
				data: { ...patient, can_view_medical_history: medicalHistory },
			}),
			[endpoint + "/notes"]: () => ({
				data: medicalHistory
					? [{ id: "history", content: "Zalecenie innego protetyka", created_at: timestamp }]
					: [],
				meta: {},
			}),
		})
		renderApp(card + "/card")
		expect(await screen.findByText("Zalecenie innego protetyka")).toBeVisible()
		medicalHistory = false
		fireEvent.focus(window)
		expect(await screen.findByText("Brak zaleceń dla pacjenta.")).toBeVisible()
		expect(screen.queryByText("Zalecenie innego protetyka")).not.toBeInTheDocument()
		expect(get.mock.calls.filter(([url]) => url === endpoint + "/notes")).toHaveLength(2)
	})

	it("imports a confirmed report, opens its offline card and saves a recommendation locally to the card", async () => {
		const user = userEvent.setup()
		const offline = { ...patient, kind: "offline", name: "Pacjent z pliku" }
		const path = "/api/offline-patients/" + id
		const report = {
			schemaVersion: 1,
			source: "my-prosthetic-app",
			title: "Testowy eksport",
			patient: [],
			metadata: [],
			sections: [],
		}
		let imported = false
		let recommendation = ""
		mockApi({
			"/api/shared-patients": () => ({
				data: imported
					? [{ ...offline, prostheses: [], has_new_incident: null, can_read_incidents: false }]
					: [],
				counts: { all: imported ? 1 : 0, attention: 0 },
				meta: { current_page: 1, last_page: 1 },
			}),
			[path + "/card"]: () => ({ data: { ...offline, report } }),
			[path + "/private-note"]: () => ({ data: { content: "" } }),
			[path + "/notes"]: () => ({
				data: recommendation
					? [{ id: "offline-note", content: recommendation, created_at: timestamp }]
					: [],
				meta: {},
			}),
		})
		const post = vi.spyOn(http, "post").mockImplementation(async (url, data) => {
			if (url === "/api/offline-patients/import") {
				expect(data.get("offline_confirmed")).toBe("1")
				expect(data.get("file").name).toBe("raport.json")
				imported = true
				return { data: { data: { id, kind: "offline", created: true } } }
			}
			expect(url).toBe(path + "/notes")
			recommendation = data.content
			return {}
		})
		renderApp("/dashboard")
		await screen.findByText("Brak pacjentów")
		const file = new window.File([JSON.stringify(report)], "raport.json", {
			type: "application/json",
		})
		await user.upload(screen.getByLabelText("Plik karty pacjenta"), file)
		const dialog = await screen.findByRole("dialog")
		const submit = within(dialog).getByRole("button", { name: "Dodaj osobną kartę" })
		expect(submit).toBeDisabled()
		await user.click(within(dialog).getByRole("checkbox"))
		await user.click(submit)
		expect(await screen.findByText("Dane z importu")).toBeVisible()
		expect(screen.queryByText("Stan stabilny")).not.toBeInTheDocument()
		await user.click(screen.getByRole("button", { name: /Otwórz Kartę/ }))
		expect(await screen.findByText(/nie zostaną przesłane do aplikacji mobilnej/)).toBeVisible()
		await user.type(screen.getByRole("textbox", { name: "Treść zalecenia" }), "Zalecenie offline")
		await user.click(screen.getByRole("button", { name: "Zapisz zalecenie" }))
		expect(await screen.findByText("Zapisano zalecenie w karcie.")).toBeVisible()
		expect(await screen.findByText("Zalecenie offline")).toBeVisible()
		expect(post).toHaveBeenCalledTimes(2)
	})
})
