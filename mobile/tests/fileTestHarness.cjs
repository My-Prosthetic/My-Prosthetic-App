const assert = require("node:assert/strict")
const fs = require("node:fs")
const path = require("node:path")
const os = require("node:os")
const { fileURLToPath, pathToFileURL } = require("node:url")
const { randomUUID, createHash } = require("node:crypto")
const { DatabaseSync } = require("node:sqlite")
const ts = require("typescript")
const { drizzle } = require(
	path.join(path.dirname(require.resolve("drizzle-orm/expo-sqlite")), "driver.cjs")
)

function harness(t) {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "prosthetic-files-test-"))
	const faults = { copy: false, remove: false, ready: false, forget: false }
	const connections = new Map()
	const secure = new Map()
	const kv = new Map()
	const profiles = new Map()
	const logs = []
	const api = { calls: [], logoutError: null }
	let hookHost = null
	t.after(() => {
		for (const item of connections.values()) item.sql.close()
		assert.equal(path.dirname(root), fs.realpathSync(os.tmpdir()))
		assert.ok(path.basename(root).startsWith("prosthetic-files-test-"))
		fs.rmSync(root, { recursive: true, force: true })
	})
	const toPath = (value) => {
		const uri = typeof value === "string" ? value : value.uri
		return uri.startsWith("file:") ? fileURLToPath(uri) : uri
	}
	const insideRoot = (target) => {
		const relative = path.relative(root, path.resolve(target))
		assert.ok(relative && !relative.startsWith("..") && !path.isAbsolute(relative))
	}
	class Directory {
		constructor(...parts) {
			this.path = path.resolve(...parts.map(toPath))
		}
		get uri() {
			return pathToFileURL(this.path + path.sep).href
		}
		get exists() {
			return fs.existsSync(this.path)
		}
		create() {
			insideRoot(this.path)
			fs.mkdirSync(this.path, { recursive: true })
		}
		delete() {
			insideRoot(this.path)
			if (faults.remove) throw new Error("Injected filesystem deletion failure")
			fs.rmSync(this.path, { recursive: true })
		}
	}
	class File {
		constructor(...parts) {
			this.path = path.resolve(...parts.map(toPath))
		}
		get uri() {
			return pathToFileURL(this.path).href
		}
		get name() {
			return path.basename(this.path)
		}
		get parentDirectory() {
			return new Directory(path.dirname(this.path))
		}
		get exists() {
			return fs.existsSync(this.path)
		}
		get size() {
			return fs.statSync(this.path).size
		}
		get type() {
			if (faults.metadataNames?.includes(this.name)) throw new Error("Injected metadata failure")
			return this.path.endsWith(".jpg") ? "image/jpeg" : "application/pdf"
		}
		get contentUri() {
			return this.uri
		}
		async copy(destination) {
			insideRoot(destination.path)
			if (faults.copy || faults.copyNames?.includes(this.name)) {
				fs.writeFileSync(destination.path, "partial")
				throw new Error("Injected copy failure")
			}
			await fs.promises.copyFile(this.path, destination.path, fs.constants.COPYFILE_EXCL)
		}
		delete() {
			insideRoot(this.path)
			if (faults.remove) throw new Error("Injected deletion failure")
			fs.unlinkSync(this.path)
		}
	}
	function connection(name) {
		if (connections.has(name)) return connections.get(name)
		assert.match(name, /^[a-zA-Z0-9_.-]+$/)
		const sql = new DatabaseSync(path.join(root, name), { enableDoubleQuotedStringLiterals: true })
		const openWriteCursors = []
		const adapter = {
			__testSql: sql,
			closeSync() {
				sql.close()
				connections.delete(name)
			},
			execSync: (query) => sql.exec(query),
			getAllAsync: async (query) => sql.prepare(query).all(),
			execAsync: async (query) => {
				if (faults.purge && query.startsWith("DELETE FROM"))
					throw new Error("Injected SQLite purge failure")
				return sql.exec(query)
			},
			async withTransactionAsync(action) {
				sql.exec("BEGIN")
				try {
					await action()
					sql.exec("COMMIT")
				} catch (error) {
					sql.exec("ROLLBACK")
					throw error
				}
			},
			prepareSync(query) {
				const statement = sql.prepare(query)
				return {
					executeSync(params) {
						if (
							faults.ready &&
							query.startsWith('update "file_entries"') &&
							params.includes("ready")
						)
							throw new Error("Injected SQLite update failure")
						if (faults.forget && query.startsWith('delete from "file_entries"'))
							throw new Error("Injected SQLite delete failure")
						if (/^\s*(select|pragma)/i.test(query)) {
							const rows = statement.all(...params)
							return { getAllSync: () => rows, getFirstSync: () => rows[0] }
						}
						if (faults.stepWriteOnce && sql.isTransaction && /\breturning\b/i.test(query)) {
							// Expo SQLite runSync steps once and leaves a returned row unread.
							const cursor = statement.iterate(...params)
							if (!cursor.next().done) openWriteCursors.push(cursor)
							return { changes: 0 }
						}
						if (/^rollback\b/i.test(query)) {
							for (const cursor of openWriteCursors.splice(0)) cursor.return()
						}
						const result = statement.run(...params)
						return { changes: result.changes, lastInsertRowId: result.lastInsertRowid }
					},
					executeForRawResultSync(params) {
						statement.setReturnArrays(true)
						return { getAllSync: () => statement.all(...params) }
					},
				}
			},
		}
		const result = { sql, adapter }
		connections.set(name, result)
		return result
	}
	const cache = new Map()
	const picker = {
		result: { canceled: true, assets: null },
		permission: { granted: true, canAskAgain: true },
		calls: [],
		cameraOptions: null,
		galleryOptions: null,
		openError: null,
		sharingAvailable: true,
		shared: null,
	}
	const native = {
		react: {
			createContext: () => ({ Provider: "Provider" }),
			useCallback: (callback) => callback,
			useState(initial) {
				const host = hookHost
				const index = host.index++
				if (!(index in host.state)) host.state[index] = initial
				return [
					host.state[index],
					(value) => {
						host.state[index] = value
					},
				]
			},
			useEffect(effect) {
				if (!hookHost.mounted) hookHost.effects.push(effect)
			},
		},
		"react/jsx-runtime": { jsx: (type, props) => ({ type, props }) },
		"react-i18next": { useTranslation: () => ({ t: (key) => key }) },
		"react-native": {
			Platform: { OS: "android" },
			Alert: { alert() {} },
		},
		"drizzle-orm/expo-sqlite": { drizzle },
		"expo-sqlite": {
			defaultDatabaseDirectory: root,
			openDatabaseSync: (name) => connection(name).adapter,
		},
		"expo-sqlite/kv-store": {
			__esModule: true,
			default: {
				getItem: async (key) => kv.get(key) ?? null,
				setItem: async (key, value) => {
					kv.set(key, value)
				},
				removeItem: async (key) => {
					kv.delete(key)
				},
			},
			Storage: {
				getItemAsync: async (key) => kv.get(key) ?? null,
				setItemAsync: async (key, value) => {
					kv.set(key, value)
				},
			},
		},
		"expo-secure-store": {
			getItemAsync: async (key) => secure.get(key) ?? null,
			setItemAsync: async (key, value) => {
				secure.set(key, value)
			},
			deleteItemAsync: async (key) => {
				secure.delete(key)
			},
		},
		"expo-crypto": {
			randomUUID,
			CryptoDigestAlgorithm: { SHA256: "sha256" },
			digestStringAsync: async (algorithm, value) =>
				createHash(algorithm).update(value).digest("hex"),
		},
		"expo-file-system": { Directory, File, Paths: { document: new Directory(root) } },
		"expo-image-picker": {
			UIImagePickerPreferredAssetRepresentationMode: { Current: "current" },
			requestCameraPermissionsAsync: async () => {
				picker.calls.push("permission")
				return picker.permission
			},
			launchCameraAsync: async (options) => {
				picker.calls.push("camera")
				picker.cameraOptions = options
				return picker.result
			},
			launchImageLibraryAsync: async (options) => {
				picker.calls.push("gallery")
				picker.galleryOptions = options
				return picker.result
			},
		},
		"expo-document-picker": {
			getDocumentAsync: async () => {
				picker.calls.push("documents")
				return picker.result
			},
		},
		"expo-intent-launcher": {
			startActivityAsync: async () => {
				picker.calls.push("open")
				if (picker.openError) throw picker.openError
			},
		},
		"expo-sharing": {
			isAvailableAsync: async () => {
				picker.calls.push("sharing-available")
				return picker.sharingAvailable
			},
			shareAsync: async (uri, options) => {
				picker.calls.push("share")
				picker.shared = { uri, options }
			},
		},
		"@/translations/i18n": {
			__esModule: true,
			default: {
				language: "pl",
				t: (key) => (key === "files.unknownDate" ? "Unknown date" : "dzisiaj"),
			},
		},
		"@/src/services/apiClient": {
			apiClient: {
				post: async (url, body, config) => {
					api.calls.push([url, secure.get("auth_token")])
					if (url === "/sync" && api.syncRequest) return api.syncRequest(body, config)
					if (api.logoutError) throw api.logoutError
					return { data: {} }
				},
				get: async (url, config) => {
					const token = config.headers.Authorization.replace("Bearer ", "")
					api.calls.push([url, token])
					if (url.endsWith("/notes") && api.recommendationRequest) {
						return api.recommendationRequest(url, config)
					}
					if (url === "/shares" && api.sharesRequest) return api.sharesRequest(config)
					if (api.profileRequest) return api.profileRequest(config)
					if (!profiles.has(token)) throw new Error("Injected profile lookup failure")
					return { data: { data: profiles.get(token) } }
				},
			},
		},
	}
	function resolve(target) {
		for (const candidate of [
			target,
			target + ".ts",
			target + ".tsx",
			target + ".js",
			path.join(target, "index.ts"),
		])
			if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate
		throw new Error(`Missing test module ${target}`)
	}
	function load(file) {
		file = resolve(path.resolve(file))
		if (cache.has(file)) return cache.get(file).exports
		const module = { exports: {} }
		cache.set(file, module)
		if (file.endsWith(".sql")) {
			module.exports = fs.readFileSync(file, "utf8")
			return module.exports
		}
		if (file.endsWith(".json")) {
			module.exports = JSON.parse(fs.readFileSync(file, "utf8"))
			return module.exports
		}
		const output = ts.transpileModule(fs.readFileSync(file, "utf8"), {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				jsx: ts.JsxEmit.ReactJSX,
				target: ts.ScriptTarget.ES2022,
				esModuleInterop: true,
			},
		}).outputText
		const localRequire = (name) => {
			if (native[name]) return native[name]
			if (name.startsWith("@/") || name.startsWith(".")) {
				const target = name.startsWith("@/")
					? path.resolve(name.slice(2))
					: path.resolve(path.dirname(file), name)
				const alias =
					"@/" + path.relative(process.cwd(), target).replaceAll(path.sep, "/").replace(/\.ts$/, "")
				if (native[alias]) return native[alias]
				return load(target)
			}
			return require(name)
		}
		new Function("require", "module", "exports", "console", "__DEV__", output)(
			localRequire,
			module,
			module.exports,
			{
				warn: (...values) => logs.push(values),
				error: (...values) => logs.push(values),
				info() {},
			},
			false
		)
		return module.exports
	}
	let client = load("db/client.ts")
	const sql = client.getLegacyDatabase().expoDb.__testSql
	const journal = JSON.parse(fs.readFileSync("drizzle/meta/_journal.json", "utf8"))
	for (const entry of journal.entries) sql.exec(fs.readFileSync(`drizzle/${entry.tag}.sql`, "utf8"))
	sql.exec(
		'CREATE TABLE "__drizzle_migrations" (id INTEGER PRIMARY KEY AUTOINCREMENT, hash TEXT NOT NULL, created_at NUMERIC)'
	)
	sql
		.prepare('INSERT INTO "__drizzle_migrations" (hash,created_at) VALUES (?,?)')
		.run("existing", journal.entries.at(-1).when)
	sql.exec("PRAGMA foreign_keys=ON")
	sql.exec(`INSERT INTO users(id,name) VALUES(1,'First user');
		INSERT INTO prostheses(id,name,side,limb_type,amputation_level,created_at,updated_at) VALUES('p1','First','left','lower','test','2026-01-01','2026-01-01'),('p2','Second','right','lower','test','2026-01-01','2026-01-01');
		INSERT INTO brands(id,name) VALUES('b1','Brand');
		INSERT INTO models(id,brand_id,name,type) VALUES('m1','b1','Model','socket');
		INSERT INTO components(id,prosthesis_id,model_id,assembly_date,created_at,updated_at) VALUES('c1','p1','m1','2026-01-01','2026-01-01','2026-01-01');`)
	client.activateDatabaseSession(
		"user_00000000-0000-4000-8000-000000000001",
		client.getLegacyDatabase()
	)
	const metadata = load("src/utils/fileMetadata.ts")
	const source = path.join(root, "source.pdf")
	fs.writeFileSync(source, "complete source file")
	const asset = metadata.pickedFile({
		uri: pathToFileURL(source).href,
		name: "source.pdf",
		mimeType: "application/pdf",
	})
	return {
		root,
		faults,
		metadata,
		asset,
		load,
		cache,
		picker,
		secure,
		kv,
		api,
		profiles,
		logs,
		get client() {
			return client
		},
		async mountAuth() {
			const host = { state: [], index: 0, effects: [], mounted: false }
			const { AuthProvider } = load("context/AuthContext.tsx")
			const render = () => {
				hookHost = host
				host.index = 0
				try {
					return AuthProvider({ children: null }).props.value
				} finally {
					hookHost = null
				}
			}
			render()
			host.mounted = true
			const cleanups = host.effects.map((effect) => effect())
			for (let i = 0; render().status === "INITIALIZING" && i < 100; i++)
				await new Promise(setImmediate)
			assert.notEqual(render().status, "INITIALIZING", "authentication initialization completed")
			return {
				get value() {
					return render()
				},
				unmount() {
					for (const cleanup of cleanups) cleanup?.()
				},
			}
		},
		focusRecommendationInbox(auth, read) {
			const host = { state: [], index: 0 }
			let onNetworkChange
			let focus
			native.react.useContext = () => auth
			native["react-native"].AppState = {
				currentState: "active",
				addEventListener: () => ({ remove() {} }),
			}
			native["expo-router"] = {
				useFocusEffect: (callback) => {
					focus = callback
				},
			}
			native["expo-network"] = {
				addNetworkStateListener(callback) {
					onNetworkChange = callback
					return { remove() {} }
				},
			}
			const { useRecommendationInbox: renderInbox } = load("src/hooks/useRecommendationInbox.ts")
			hookHost = host
			try {
				renderInbox(read)
			} finally {
				hookHost = null
			}
			const blur = focus()
			return { blur, restoreNetwork: () => onNetworkChange({ isConnected: true }) }
		},
		restart() {
			cache.clear()
			client = load("db/client.ts")
		},
		get sql() {
			return client.expoDb.__testSql
		},
		get access() {
			return { userId: 1, session: client.getDatabaseSession() }
		},
		get service() {
			return load("src/services/fileStorageService.ts")
		},
		rows: () => client.expoDb.__testSql.prepare("SELECT * FROM file_entries").all(),
		context: { type: "general", prosthesisId: null, resourceId: null },
	}
}

module.exports = { harness }
