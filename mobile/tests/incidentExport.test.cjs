const test = require("node:test")
const assert = require("node:assert/strict")
const { harness } = require("./fileTestHarness.cjs")

test("manual guest export includes unshared incidents only for the selected prosthesis and dates", async (t) => {
	const h = harness(t)
	const auth = await h.mountAuth()
	await auth.value.loginAsGuest()
	const { createProsthesis } = h.load("db/repositories/prosthesisRepository.ts")
	const { createIncident } = h.load("db/repositories/incidentRepository.ts")
	const { buildStructuredExport } = h.load("db/repositories/exportRepository.ts")
	const { buildExportReport } = h.load("src/services/exportReport.ts")
	const input = {
		name: "Test prosthesis",
		side: "right",
		limbType: "lower",
		amputationLevel: "Udo",
	}
	const selected = await createProsthesis(input)
	const other = await createProsthesis({ ...input, name: "Other prosthesis" })
	const occurredAt = "2026-12-28T12:30:00.000Z"
	const incident = {
		prosthesisId: selected.id,
		occurredAt,
		type: "pain",
		intensity: 4,
		activity: "walking",
	}
	const unshared = await createIncident({ ...incident, description: "Selected unshared incident" })
	assert.equal(unshared.isSharingWithProsthetist, false)
	await createIncident({
		...incident,
		description: "Selected shared incident",
		isSharingWithProsthetist: true,
	})
	await createIncident({ ...incident, prosthesisId: other.id, description: "Other prosthesis" })
	await createIncident({
		...incident,
		occurredAt: "2026-12-27T23:59:59.999Z",
		description: "Outside date range",
	})
	const deleted = await createIncident({ ...incident, description: "Deleted incident" })
	h.sql.prepare("UPDATE incidents SET deleted_at = ? WHERE id = ?").run(occurredAt, deleted.id)

	const exportData = await buildStructuredExport({
		fromIso: "2026-12-28T00:00:00.000Z",
		toIso: "2026-12-28T23:59:59.999Z",
		includeMedicalProfile: false,
		prostheses: [{ prosthesisId: selected.id, includeIncidents: true, includeComponents: false }],
	})
	const serialized = JSON.stringify(
		buildExportReport(exportData, {
			locale: "pl-PL",
			t: (key) => key,
			formatDate: (iso) => iso,
			formatDateTime: (iso) => iso,
		})
	)
	const report = JSON.parse(serialized)
	assert.equal(report.schemaVersion, 1)
	const section = report.sections[0].sections[0].sections.find(({ key }) => key === "incidents")
	const records = section.records.map((row) =>
		Object.fromEntries(row.map(({ key, value }) => [key, value]))
	)
	assert.deepEqual(records.map(({ description }) => description).sort(), [
		"Selected shared incident",
		"Selected unshared incident",
	])
	const result = records.find(({ description }) => description === "Selected unshared incident")
	assert.equal(result.intensity, "4/10")
	assert.equal(result.occurredAt, occurredAt)
	assert.ok(result.type)
	assert.ok(result.activity)
	assert.equal(result.component, undefined)
})
