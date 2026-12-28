const test = require("node:test")
const assert = require("node:assert/strict")
const { harness } = require("./fileTestHarness.cjs")

const user = (id) => ({ id, name: "Patient", email: "test@example.test", role: "patient" })
const date = "2026-12-28T13:07:25.123456Z"
const authorA = { id: "author-a", name: "First specialist" }
const authorB = { id: "author-b", name: "Second specialist" }
const entry = (id, author, content) => ({ id, content, created_at: date, author })
const page = (data, cursor = null) => ({ data: { data, meta: { next_cursor: cursor } } })

test("syncs all pages into SQLite and refreshes content without duplicating or resetting read status", async (t) => {
	const h = harness(t)
	h.faults.stepWriteOnce = true
	const auth = await h.mountAuth()
	await auth.value.loginWithToken("A", user(37))
	const { syncRecommendations } = h.load("src/services/recommendationsSync.ts")
	const repository = h.load("db/repositories/specialistRepository.ts")
	const seen = []
	let currentContent = "First version"
	h.api.recommendationRequest = async (url, { params, headers }) => {
		assert.equal(url, "/patients/37/notes")
		assert.equal(headers.Authorization, "Bearer A")
		assert.equal(params.type, "recommendation")
		seen.push(params.cursor)
		return params.cursor
			? page([entry("r1", authorA, currentContent)])
			: page(
					[entry("r2", authorB, "Older author history"), entry("r3", null, "Unknown author")],
					"older"
				)
	}
	const first = syncRecommendations(auth.value.sessionKey)
	assert.equal(syncRecommendations(auth.value.sessionKey), first)
	await first
	await repository.markSpecialistMessagesAsRead(authorA.id)
	currentContent = "Updated content"
	await syncRecommendations(auth.value.sessionKey)
	assert.deepEqual(seen, [null, "older", null, "older"])
	const cached = await repository.getSpecialistWithMessagesById(authorA.id)
	assert.equal(cached.messages.length, 1)
	assert.equal(cached.messages[0].content, currentContent)
	assert.equal(cached.messages[0].isUnread, false)
	assert.equal(cached.messages[0].createdAt, "2026-12-28T13:07:25.123Z")
	assert.equal((await repository.getSpecialistsWithSummary()).length, 3)
})

test("preserves offline history, keeps guest rows and ignores an in-flight response from a previous account", async (t) => {
	const h = harness(t)
	const auth = await h.mountAuth()
	const { syncRecommendations } = h.load("src/services/recommendationsSync.ts")
	const repository = h.load("db/repositories/specialistRepository.ts")
	await auth.value.loginAsGuest()
	await repository.upsertSpecialist({ id: "local", name: "Local specialist" })
	await repository.upsertSpecialistMessage({
		id: "local-note",
		specialistId: "local",
		content: "Guest note",
		createdAt: date,
	})
	await syncRecommendations("guest")
	assert.equal(h.api.calls.length, 0)
	await auth.value.loginWithToken("A", user(37))
	h.api.recommendationRequest = async () => page([entry("a1", authorA, "Saved to A")])
	await syncRecommendations(auth.value.sessionKey)
	h.api.recommendationRequest = async () => {
		throw new Error("offline")
	}
	await assert.rejects(syncRecommendations(auth.value.sessionKey), /offline/)
	assert.equal((await repository.getSpecialistsWithSummary())[0].lastMessage.content, "Saved to A")

	let finishRequest
	let beganRequest
	const started = new Promise((resolve) => {
		beganRequest = resolve
	})
	h.api.recommendationRequest = () =>
		new Promise((resolve) => {
			finishRequest = resolve
			beganRequest()
		})
	const inFlight = syncRecommendations(auth.value.sessionKey)
	await started
	await auth.value.loginWithToken("B", user(38))
	finishRequest(page([entry("wrong-session", authorB, "Must never be cached")]))
	await inFlight
	assert.deepEqual(await repository.getSpecialistsWithSummary(), [])
	await auth.value.loginWithToken("A-new", user(37))
	assert.equal((await repository.getSpecialistsWithSummary()).length, 1)
	await auth.value.loginAsGuest()
	assert.equal((await repository.getSpecialistsWithSummary())[0].lastMessage.content, "Guest note")
})

test("retries a failed request when the connection recovered during that request", async (t) => {
	const h = harness(t)
	const auth = await h.mountAuth()
	await auth.value.loginWithToken("A", user(37))
	const repository = h.load("db/repositories/specialistRepository.ts")
	let rejectRequest
	let beganRequest
	const started = new Promise((resolve) => {
		beganRequest = resolve
	})
	let requests = 0
	h.api.recommendationRequest = () => {
		requests += 1
		if (requests > 1) return Promise.resolve(page([entry("recovered", authorA, "After reconnect")]))
		return new Promise((_, reject) => {
			rejectRequest = reject
			beganRequest()
		})
	}
	const inbox = h.focusRecommendationInbox(auth.value, repository.getSpecialistsWithSummary)
	t.after(inbox.blur)
	await started
	inbox.restoreNetwork()
	inbox.restoreNetwork()
	rejectRequest(new Error("offline"))
	await new Promise(setImmediate)
	assert.equal(requests, 2)
	assert.equal(
		(await repository.getSpecialistsWithSummary())[0].lastMessage.content,
		"After reconnect"
	)
	inbox.restoreNetwork()
	await new Promise(setImmediate)
	assert.equal(requests, 2)
})
