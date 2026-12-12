import { defaultDatabaseDirectory, openDatabaseSync } from "expo-sqlite"
import { File } from "expo-file-system"
import { drizzle } from "drizzle-orm/expo-sqlite"
import * as schema from "./schema"

function openLocalDatabase(name: string) {
	const connection = openDatabaseSync(name)
	connection.execSync("PRAGMA journal_mode = WAL;")
	connection.execSync("PRAGMA foreign_keys = ON;")
	return { name, expoDb: connection, db: drizzle(connection, { schema }) }
}

export type LocalDatabase = ReturnType<typeof openLocalDatabase>
export const LEGACY_OWNER = "local_legacy_owner_v1"
const LEGACY_DATABASE_NAME = "prosthetic-app.db"
let legacyDatabase: LocalDatabase | null = null
const databases = new Map<string, LocalDatabase>()
const disconnected = {
	get(): never {
		throw new Error("No active local database")
	},
}
const disconnectedExpoDb = new Proxy({} as LocalDatabase["expoDb"], disconnected)
const disconnectedDb = new Proxy({} as LocalDatabase["db"], disconnected)
export let expoDb = disconnectedExpoDb
export let db = disconnectedDb

export type DatabaseSession = { key: string; storagePrefix: string; database: LocalDatabase }
let session: DatabaseSession | null = null

export function getDatabaseSession(): DatabaseSession | null {
	return session
}
export function invalidateDatabaseSession(): void {
	session = null
}

export function isAccountKey(value: unknown): value is string {
	if (typeof value !== "string") return false
	if (value === "guest") return true
	if (!value.startsWith("user_")) return false
	const id = value.slice(5)
	return (
		/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id) ||
		/^[1-9][0-9]{0,18}$/.test(id)
	)
}

function accountDatabaseName(key: string, legacy: boolean): string {
	if (!isAccountKey(key)) throw new Error("Invalid local account key")
	return legacy ? LEGACY_DATABASE_NAME : `account-${key}.db`
}

export function accountDatabaseExists(key: string, legacy: boolean): boolean {
	return new File(defaultDatabaseDirectory, accountDatabaseName(key, legacy)).exists
}

export function getLegacyDatabase(): LocalDatabase {
	if (!legacyDatabase) {
		legacyDatabase = openLocalDatabase(LEGACY_DATABASE_NAME)
		databases.set(legacyDatabase.name, legacyDatabase)
	}
	return legacyDatabase
}

export function getAccountDatabase(key: string, legacy: boolean): LocalDatabase {
	const name = accountDatabaseName(key, legacy)
	if (legacy) return getLegacyDatabase()
	let database = databases.get(name)
	if (!database) {
		database = openLocalDatabase(name)
		databases.set(name, database)
	}
	return database
}

export function closeDatabase(database: LocalDatabase): void {
	if (databases.get(database.name) !== database) return
	if (session?.database === database) session = null
	if (db === database.db) db = disconnectedDb
	if (expoDb === database.expoDb) expoDb = disconnectedExpoDb
	database.expoDb.closeSync()
	databases.delete(database.name)
	if (legacyDatabase === database) legacyDatabase = null
}

export function activateDatabaseSession(key: string, database: LocalDatabase): void {
	db = database.db
	expoDb = database.expoDb
	session = {
		key,
		database,
		storagePrefix: database.name === LEGACY_DATABASE_NAME ? "" : `accounts/${key}/`,
	}
}
