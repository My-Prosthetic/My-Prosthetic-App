const test = require("node:test")
const assert = require("node:assert/strict")
const { harness } = require("./fileTestHarness.cjs")

const user = (id) => ({ id, name: "Patient", email: "test@example.test", role: "patient" })
const specialist = { id: "specialist-1", name: "Specialist" }
const permissions = (medicalHistory) => ({
	medical_history: medicalHistory,
	prostheses: [],
	incidents: [],
})
const grant = (medicalHistory) => ({
	data: { data: [{ specialist, permissions: permissions(medicalHistory) }] },
})

test("publishes current medical history and tombstones with the existing grant after reconnecting", async (t) => {
	const h = harness(t)
	const auth = await h.mountAuth()
	await auth.value.loginWithToken("A", user(37))
	const account = auth.value.sessionKey
	const profile = h.load("db/repositories/medicalProfileRepository.ts")
	const { syncSharedMedicalHistory } = h.load("src/services/sharedRecordsSync.ts")

	const condition = await profile.addMedicalCondition({ name: "Condition for sync" })
	const medication = await profile.addMedicalMedication({
		name: "Medication for sync",
		usage: "Test",
	})
	await profile.updateMedicalKLevel("K3")
	const payloads = []
	let online = false
	h.api.sharesRequest = async () => grant(true)
	h.api.syncRequest = async (body, config) => {
		assert.equal(config.headers.Authorization, "Bearer A")
		if (!online) throw new Error("offline")
		payloads.push(body.changes)
		return { data: { data: { cursor: payloads.length } } }
	}

	await assert.rejects(syncSharedMedicalHistory(account), /offline/)
	assert.equal((await profile.getMedicalProfileData()).conditions[0].id, condition.id)
	online = true
	await syncSharedMedicalHistory(account)
	await syncSharedMedicalHistory(account)
	assert.equal(payloads.length, 1)
	assert.equal(payloads[0].medical_profile.k_level, "K3")
	assert.equal(payloads[0].conditions[0].id, condition.id)
	assert.equal(payloads[0].medications[0].id, medication.id)

	await profile.deleteMedicalCondition(condition.id)
	await profile.deleteMedicalMedication(medication.id)
	await syncSharedMedicalHistory(account)
	assert.equal(payloads.length, 2)
	assert.ok(payloads[1].conditions[0].deleted_at)
	assert.ok(payloads[1].medications[0].deleted_at)
	assert.deepEqual((await profile.getMedicalProfileData()).medications, [])
})

test("keeps an unpublished update for a later grant and ignores a grant response after account change", async (t) => {
	const h = harness(t)
	const auth = await h.mountAuth()
	await auth.value.loginWithToken("A", user(37))
	const account = auth.value.sessionKey
	const profile = h.load("db/repositories/medicalProfileRepository.ts")
	const { syncSharedMedicalHistory } = h.load("src/services/sharedRecordsSync.ts")
	await profile.addMedicalCondition({ name: "Private to A" })

	h.api.sharesRequest = async () => grant(false)
	const posts = []
	h.api.syncRequest = async (body) => {
		posts.push(body)
		return { data: { data: { cursor: 1 } } }
	}
	await syncSharedMedicalHistory(account)
	assert.equal(posts.length, 0)

	let finishGrant
	let beganGrant
	const started = new Promise((resolve) => {
		beganGrant = resolve
	})
	h.api.sharesRequest = () =>
		new Promise((resolve) => {
			finishGrant = resolve
			beganGrant()
		})
	const inFlight = syncSharedMedicalHistory(account)
	await started
	await auth.value.loginWithToken("B", user(38))
	finishGrant(grant(true))
	await inFlight
	await syncSharedMedicalHistory(auth.value.sessionKey)
	assert.equal(posts.length, 0)

	await auth.value.loginWithToken("A-new", user(37))
	h.api.sharesRequest = async () => grant(true)
	await syncSharedMedicalHistory(auth.value.sessionKey)
	assert.equal(posts.length, 1)
	assert.equal(posts[0].changes.conditions[0].name, "Private to A")
})

test("holds new medical data while removing the recipient's permission is still queued", async (t) => {
	const h = harness(t)
	const auth = await h.mountAuth()
	await auth.value.loginWithToken("A", user(37))
	const account = auth.value.sessionKey
	const profile = h.load("db/repositories/medicalProfileRepository.ts")
	const shares = h.load("db/repositories/shareRepository.ts")
	const { syncSharedMedicalHistory } = h.load("src/services/sharedRecordsSync.ts")

	shares.createLocalShare(account, { specialist, permissions: permissions(true) })
	shares.updateLocalShare(account, specialist.id, permissions(false))
	await profile.addMedicalCondition({ name: "Must remain local until revocation is processed" })
	h.api.sharesRequest = async () => grant(true)
	let posts = 0
	h.api.syncRequest = async () => {
		posts += 1
		return { data: { data: { cursor: posts } } }
	}

	await syncSharedMedicalHistory(account)
	assert.equal(posts, 0)
	shares.updateLocalShare(account, specialist.id, permissions(true))
	await syncSharedMedicalHistory(account)
	assert.equal(posts, 1)
})

test("coalesces a medical history upload shared by profile sync and the sharing queue", async (t) => {
	const h = harness(t)
	const auth = await h.mountAuth()
	await auth.value.loginWithToken("A", user(37))
	const profile = h.load("db/repositories/medicalProfileRepository.ts")
	const { syncSharedMedicalHistory, pushSharedRecords } = h.load(
		"src/services/sharedRecordsSync.ts"
	)
	await profile.addMedicalCondition({ name: "One snapshot" })

	let finishUpload
	let beganUpload
	const started = new Promise((resolve) => {
		beganUpload = resolve
	})
	h.api.sharesRequest = async (config) => {
		assert.equal(config.timeout, 30_000)
		return grant(true)
	}
	let posts = 0
	h.api.syncRequest = async (_body, config) => {
		assert.equal(config.timeout, 30_000)
		if (++posts === 1) {
			await new Promise((resolve) => {
				finishUpload = resolve
				beganUpload()
			})
		}
		return { data: { data: { cursor: posts } } }
	}

	const profileSync = syncSharedMedicalHistory(auth.value.sessionKey)
	await started
	const shareSync = pushSharedRecords(h.client.getDatabaseSession(), "A", [permissions(true)])
	await new Promise(setImmediate)
	finishUpload()
	await Promise.all([profileSync, shareSync])
	assert.equal(posts, 1)
})
