const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const { harness } = require("./fileTestHarness.cjs")

const CLEANUP = "myprosthetic.settings.deletedAccountCleanupPending.v1"
const PREFERENCES = "myprosthetic.settings.preferences.v1"
const user = (id, name = "Anna Kowalska") => ({
	id,
	name,
	email: `${id}@example.test`,
	role: "patient",
	email_verified_at: null,
})

function snapshot(sql) {
	return sql
		.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
		.all()
		.map(({ name }) => [name, sql.prepare(`SELECT * FROM "${name.replaceAll('"', '""')}"`).all()])
}

function assertBytes(h, rows) {
	for (const row of rows.filter((entry) => entry.kind === "file"))
		assert.equal(
			fs.readFileSync(path.join(h.root, "files", row.storage_path, row.file_name), "utf8"),
			"complete source file"
		)
}

async function saveFolderAndFile(h, name) {
	await h.service.saveManagedEntry(h.access, h.context, null, name)
	const folder = h.rows().find((row) => row.name === name)
	await h.service.saveManagedEntry(h.access, h.context, folder.id, `${name} file`, h.asset)
	return h.rows()
}

test("AuthProvider login/logout and A → B → A preserve SQLite relations, metadata, bytes and session isolation", async (t) => {
	const h = harness(t)
	const auth = await h.mountAuth()
	assert.equal(auth.value.status, "UNAUTHENTICATED")
	assert.equal(await auth.value.loginWithToken("token-A", user(37)), true)
	assert.equal(auth.value.status, "AUTHENTICATED")
	assert.equal(auth.value.sessionKey, "user_37")
	assert.equal(h.client.getDatabaseSession().key, "user_37")
	assert.equal(h.sql.prepare("SELECT name FROM users").get().name, "Anna")
	h.sql.exec(`
		INSERT INTO prostheses(id,name,side,limb_type,amputation_level,created_at,updated_at)
		VALUES('pA','A','left','lower','test','2026-01-01','2026-01-01');
		INSERT INTO brands(id,name,is_custom) VALUES('bA','Custom A',1);
		INSERT INTO models(id,brand_id,name,type,is_custom) VALUES('mA','bA','Custom A','socket',1);
		INSERT INTO components(id,prosthesis_id,model_id,assembly_date,created_at,updated_at)
		VALUES('cA','pA','mA','2026-01-01','2026-01-01','2026-01-01');
	`)
	const rowsA = await saveFolderAndFile(h, "A")
	await h.service.saveManagedEntry(
		h.access,
		{ type: "component", prosthesisId: "pA", resourceId: "cA" },
		null,
		"Component A",
		h.asset
	)
	const databaseA = h.sql
	const beforeA = snapshot(databaseA)
	const accessA = h.access
	h.api.logoutError = new Error("offline")
	await auth.value.logout()
	assert.deepEqual(h.api.calls, [["logout", "token-A"]])
	h.api.logoutError = null
	assert.equal(auth.value.status, "UNAUTHENTICATED")
	assert.equal(auth.value.sessionKey, null)
	assert.equal(h.client.getDatabaseSession(), null)
	for (const key of ["auth_token", "is_guest", "local_active_account_v1"])
		assert.equal(h.secure.has(key), false)
	assert.deepEqual(snapshot(databaseA), beforeA)
	assertBytes(h, rowsA)
	await assert.rejects(h.service.listManagedFiles(accessA), { code: "context" })

	assert.equal(await auth.value.loginWithToken("new-token-A", user(37)), true)
	assert.deepEqual(snapshot(h.sql), beforeA)
	assert.ok((await h.service.getManagedFile(h.access, rowsA[1].id)).uri)
	await assert.rejects(h.service.listManagedFiles(accessA), { code: "context" })
	await auth.value.logout()
	assert.equal(await auth.value.loginWithToken("token-B", user(38, "Bartosz Nowak")), true)
	assert.equal(auth.value.sessionKey, "user_38")
	assert.deepEqual(await h.service.listManagedFiles(h.access), [])
	assert.equal(h.sql.prepare("SELECT count(*) AS n FROM components").get().n, 0)
	await assert.rejects(h.service.getManagedFile(h.access, rowsA[1].id), { code: "missing" })
	const rowsB = await saveFolderAndFile(h, "B")
	const accessB = h.access
	const databaseB = h.sql
	const beforeB = snapshot(databaseB)
	assert.equal(await auth.value.loginWithToken("token-A-3", user(37)), true)
	assert.deepEqual(snapshot(h.sql), beforeA)
	assert.deepEqual(snapshot(databaseB), beforeB)
	assertBytes(h, rowsA)
	assertBytes(h, rowsB)
	await assert.rejects(h.service.listManagedFiles(accessB), { code: "context" })
})

test("AuthProvider guest logout and re-login preserve guest data and invalidate old access", async (t) => {
	const h = harness(t)
	const auth = await h.mountAuth()
	assert.equal(await auth.value.loginAsGuest(), true)
	assert.equal(auth.value.status, "GUEST")
	assert.equal(h.client.getDatabaseSession().key, "guest")
	const rows = await saveFolderAndFile(h, "Guest")
	const before = snapshot(h.sql)
	const access = h.access
	await auth.value.logout()
	assert.equal(auth.value.sessionKey, null)
	assert.equal(h.client.getDatabaseSession(), null)
	assert.deepEqual(snapshot(h.sql), before)
	assert.equal(h.secure.has("is_guest"), false)
	assert.equal(h.api.calls.length, 0)
	await assert.rejects(h.service.listManagedFiles(access), { code: "context" })
	assert.equal(await auth.value.loginAsGuest(), true)
	assert.deepEqual(snapshot(h.sql), before)
	assertBytes(h, rows)
	assert.equal((await h.service.listManagedFiles(h.access)).length, 2)
})

test("AuthProvider mount restores active account and its files offline after module restart", async (t) => {
	const h = harness(t)
	let auth = await h.mountAuth()
	await auth.value.loginWithToken("offline-token", user(37))
	assert.equal(h.sql.prepare("SELECT name FROM users").get().name, "Anna")
	const rows = await saveFolderAndFile(h, "Offline")
	const before = snapshot(h.sql)
	const access = h.access
	auth.unmount()
	h.restart()
	auth = await h.mountAuth()
	assert.equal(auth.value.status, "AUTHENTICATED")
	assert.equal(auth.value.sessionKey, "user_37")
	assert.equal(h.client.getDatabaseSession().key, "user_37")
	assert.deepEqual(snapshot(h.sql), before)
	assert.equal(h.sql.prepare("SELECT name FROM users").get().name, "Anna")
	assert.equal(h.api.calls.length, 0, "a stored name needs no network request")
	assertBytes(h, rows)
	await assert.rejects(h.service.listManagedFiles(access), { code: "context" })
})

test("permanent account A cleanup removes A records and custom catalog while preserving B", async (t) => {
	const h = harness(t)
	const auth = await h.mountAuth()
	await auth.value.loginWithToken("token-B", user(38))
	const rowsB = await saveFolderAndFile(h, "B")
	const databaseB = h.sql
	const beforeB = snapshot(databaseB)
	await auth.value.loginWithToken("token-A", user(37))
	await saveFolderAndFile(h, "A")
	h.sql.exec("INSERT INTO brands(id,name,is_custom) VALUES('custom','Custom',1)")
	h.kv.set(PREFERENCES, JSON.stringify({ pushEnabled: true }))
	const databaseA = h.sql
	const accessA = h.access
	await auth.value.closeDeletedAccountSession()
	assert.equal(auth.value.status, "UNAUTHENTICATED")
	assert.equal(auth.value.sessionKey, null)
	assert.equal(h.client.getDatabaseSession(), null)
	assert.equal(h.secure.has("local_active_account_v1"), false)
	assert.equal(h.secure.has("auth_token"), false)
	assert.equal(h.kv.has(CLEANUP), false)
	assert.equal(h.kv.has(PREFERENCES), false)
	assert.throws(() => databaseA.prepare("SELECT 1"), /not open/)
	const reopened = h.client.getAccountDatabase("user_37", false).expoDb.__testSql
	assert.notEqual(reopened, databaseA)
	assert.equal(reopened.prepare("SELECT count(*) AS n FROM users").get().n, 0)
	assert.equal(reopened.prepare("SELECT count(*) AS n FROM file_entries").get().n, 0)
	assert.equal(reopened.prepare("SELECT count(*) AS n FROM brands WHERE is_custom=1").get().n, 0)
	assert.ok(reopened.prepare("SELECT count(*) AS n FROM brands WHERE is_custom=0").get().n > 0)
	assert.equal(reopened.prepare("PRAGMA foreign_keys").get().foreign_keys, 1)
	assert.deepEqual(snapshot(databaseB), beforeB)
	assertBytes(h, rowsB)
	await assert.rejects(h.service.listManagedFiles(accessA), { code: "context" })
	await auth.value.loginWithToken("token-B-2", user(38))
	assert.deepEqual(snapshot(h.sql), beforeB)
	assert.ok((await h.service.getManagedFile(h.access, rowsB[1].id)).uri)
})

for (const staleBinding of [false, true]) {
	test(`pending legacy A cleanup preserves B ${staleBinding ? "after restart with a mismatched token hash" : "while B is active"}`, async (t) => {
		const h = harness(t)
		h.secure.set("auth_token", "legacy-A")
		h.profiles.set("legacy-A", user(37))
		let auth = await h.mountAuth()
		let databaseA = h.sql
		const bindingA = h.secure.get("local_active_account_v1")
		assert.equal(h.client.getDatabaseSession().database.name, "prosthetic-app.db")
		databaseA.exec(`
		INSERT INTO prostheses(id,name,side,limb_type,amputation_level,created_at,updated_at)
		VALUES('legacy-pA','Legacy A','left','lower','test','2026-01-01','2026-01-01');
		INSERT INTO brands(id,name,is_custom) VALUES('legacy-bA','Legacy custom A',1);
		INSERT INTO models(id,brand_id,name,type,is_custom)
		VALUES('legacy-mA','legacy-bA','Legacy custom A','socket',1);
		INSERT INTO components(id,prosthesis_id,model_id,assembly_date,created_at,updated_at)
		VALUES('legacy-cA','legacy-pA','legacy-mA','2026-01-01','2026-01-01','2026-01-01');
	`)
		const rowsA = await saveFolderAndFile(h, "Legacy A")
		await auth.value.loginWithToken("token-B", user(38))
		const rowsB = await saveFolderAndFile(h, "B")
		const beforeB = snapshot(h.sql)
		const credentialsB = new Map(h.secure)
		if (staleBinding) {
			h.secure.set("local_active_account_v1", bindingA)
			h.profiles.set("token-B", user(38))
		}
		assert.equal(databaseA.prepare("SELECT name FROM users").get().name, "Anna")
		assert.deepEqual(
			{
				...databaseA
					.prepare("SELECT prosthesis_id, model_id FROM components WHERE id='legacy-cA'")
					.get(),
			},
			{ prosthesis_id: "legacy-pA", model_id: "legacy-mA" }
		)
		assert.equal(databaseA.prepare("SELECT count(*) AS n FROM file_entries").get().n, rowsA.length)
		assert.equal(rowsA.length, 2)
		h.kv.set(CLEANUP, "user_37")
		h.kv.set(PREFERENCES, "B preferences")
		if (staleBinding) {
			auth.unmount()
			h.restart()
			auth = await h.mountAuth()
		} else {
			assert.equal(await auth.value.loginWithToken("token-B", user(38)), true)
		}
		assert.equal(auth.value.status, "AUTHENTICATED")
		assert.equal(auth.value.sessionKey, "user_38")
		assert.deepEqual(h.secure, credentialsB)
		assert.equal(h.kv.get(PREFERENCES), "B preferences")
		assert.deepEqual(snapshot(h.sql), beforeB)
		assertBytes(h, rowsB)
		assert.throws(() => databaseA.prepare("SELECT 1"), /not open/)
		databaseA = h.client.getLegacyDatabase().expoDb.__testSql
		assert.equal(databaseA.prepare("SELECT count(*) AS n FROM components").get().n, 0)
		for (const table of ["users", "prostheses", "file_entries"])
			assert.equal(databaseA.prepare(`SELECT count(*) AS n FROM ${table}`).get().n, 0)
		assert.equal(
			databaseA.prepare("SELECT count(*) AS n FROM brands WHERE id='legacy-bA'").get().n,
			0
		)
		assert.equal(
			databaseA.prepare("SELECT count(*) AS n FROM models WHERE id='legacy-mA'").get().n,
			0
		)
		assert.equal(h.kv.has(CLEANUP), false)
	})
}

test("failed deletion cleanup exits INITIALIZING, closes the database and preserves its retry marker", async (t) => {
	const h = harness(t)
	const auth = await h.mountAuth()
	await auth.value.loginWithToken("token-A", user(37))
	const database = h.sql
	h.faults.purge = true
	await assert.rejects(auth.value.closeDeletedAccountSession(), /Injected SQLite purge failure/)
	assert.equal(auth.value.status, "UNAUTHENTICATED")
	assert.equal(auth.value.sessionKey, null)
	assert.equal(h.client.getDatabaseSession(), null)
	assert.equal(h.kv.get(CLEANUP), "user_37")
	assert.throws(() => database.prepare("SELECT 1"), /not open/)
	h.faults.purge = false
	assert.equal(await auth.value.loginWithToken("token-B", user(38)), true)
	assert.equal(h.kv.has(CLEANUP), false)
})

test("purge skips missing account and legacy databases and preserves the active account", async (t) => {
	const h = harness(t)
	const auth = await h.mountAuth()
	await auth.value.loginWithToken("token-B", user(38))
	const session = h.client.getDatabaseSession()
	const before = snapshot(h.sql)
	const { purgeDatabase } = h.load("db/purgeDataBase.ts")
	await purgeDatabase("user_37")
	assert.equal(fs.existsSync(path.join(h.root, "account-user_37.db")), false)
	h.secure.set(h.client.LEGACY_OWNER, "user_37")
	h.client.closeDatabase(h.client.getLegacyDatabase())
	const legacyFile = path.join(h.root, "prosthetic-app.db")
	fs.unlinkSync(legacyFile)
	await purgeDatabase("user_37")
	assert.equal(fs.existsSync(legacyFile), false)
	assert.equal(h.client.getDatabaseSession(), session)
	assert.deepEqual(snapshot(h.sql), before)
})

test("a profile timeout preserves offline session restoration", async (t) => {
	const h = harness(t)
	const accounts = h.load("src/services/localAccountService.ts")
	await accounts.loginLocalAccount("token-A", user(37, ""))
	let timeout
	h.api.profileRequest = async (config) => {
		timeout = config.timeout
		throw new Error("timeout of 5000ms exceeded")
	}
	assert.deepEqual(await accounts.restoreLocalAccount(), {
		status: "AUTHENTICATED",
		key: "user_37",
	})
	assert.equal(timeout, 5000)
	assert.equal(h.sql.prepare("SELECT name FROM users").get().name, "")
})
