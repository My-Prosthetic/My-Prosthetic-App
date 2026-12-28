import { and, eq, sql } from "drizzle-orm"

import { db, type LocalDatabase } from "../client"
import {
	specialists,
	type Specialist,
	specialistMessages,
	type SpecialistMessage,
} from "../schema/specialists"

export type SpecialistWithRelations = NonNullable<Awaited<ReturnType<typeof getSpecialistById>>>
export type SpecialistListItem = Awaited<ReturnType<typeof getSpecialistsWithSummary>>[number]

export type UpsertSpecialistInput = Pick<Specialist, "id" | "name"> &
	Partial<Pick<Specialist, "surname" | "email" | "phone">>

export type UpsertSpecialistMessageInput = Pick<
	SpecialistMessage,
	"id" | "specialistId" | "content" | "createdAt"
>

export async function getSpecialistsWithSummary() {
	const [rows, unreadRows] = await Promise.all([
		db.query.specialists.findMany({
			with: {
				messages: {
					orderBy: (message, { desc }) => [desc(message.createdAt), desc(message.id)],
					limit: 1,
				},
			},
			orderBy: (fields, { asc }) => [asc(fields.name), asc(fields.id)],
		}),
		db
			.select({
				specialistId: specialistMessages.specialistId,
				count: sql<number>`count(*)`.mapWith(Number),
			})
			.from(specialistMessages)
			.where(eq(specialistMessages.isUnread, true))
			.groupBy(specialistMessages.specialistId),
	])

	const unreadBySpecialist = new Map(unreadRows.map((row) => [row.specialistId, row.count]))

	return rows.map(({ messages, ...specialist }) => ({
		...specialist,
		lastMessage: messages[0] ?? null,
		unreadCount: unreadBySpecialist.get(specialist.id) ?? 0,
	}))
}

export async function getUnreadSpecialistMessageCount(): Promise<number> {
	const [result] = await db
		.select({ count: sql<number>`count(*)`.mapWith(Number) })
		.from(specialistMessages)
		.where(eq(specialistMessages.isUnread, true))

	if (!result) {
		throw new Error("Failed to count unread specialist messages")
	}

	return result.count
}

export async function getSpecialistById(id: string) {
	const specialist = await db.query.specialists.findFirst({
		where: (fields, { eq }) => eq(fields.id, id),
	})

	return specialist ?? null
}

export async function getSpecialistWithMessagesById(id: string) {
	const specialist = await db.query.specialists.findFirst({
		where: (fields, { eq }) => eq(fields.id, id),
		with: {
			messages: {
				orderBy: (message, { desc }) => [desc(message.createdAt), desc(message.id)],
			},
		},
	})

	return specialist ?? null
}

function specialistUpsert(
	database: Pick<LocalDatabase["db"], "insert">,
	input: UpsertSpecialistInput
) {
	const optionalValues = {
		...(input.surname !== undefined ? { surname: input.surname } : {}),
		...(input.email !== undefined ? { email: input.email } : {}),
		...(input.phone !== undefined ? { phone: input.phone } : {}),
	}

	return database
		.insert(specialists)
		.values({
			id: input.id,
			name: input.name,
			surname: input.surname ?? null,
			email: input.email ?? null,
			phone: input.phone ?? null,
		})
		.onConflictDoUpdate({
			target: specialists.id,
			set: { name: input.name, ...optionalValues },
		})
}

export async function upsertSpecialist(input: UpsertSpecialistInput) {
	const [specialist] = await specialistUpsert(db, input).returning()

	if (!specialist) {
		throw new Error("Failed to save specialist")
	}

	return specialist
}

function normalizeCreatedAt(createdAt: string): string {
	const timestamp = Date.parse(createdAt)

	if (Number.isNaN(timestamp)) {
		throw new Error(`Invalid createdAt: ${createdAt}`)
	}

	return new Date(timestamp).toISOString()
}

function messageUpsert(
	database: Pick<LocalDatabase["db"], "insert">,
	input: UpsertSpecialistMessageInput
) {
	const createdAt = normalizeCreatedAt(input.createdAt)

	return database
		.insert(specialistMessages)
		.values({ ...input, createdAt })
		.onConflictDoUpdate({
			target: specialistMessages.id,
			set: {
				specialistId: input.specialistId,
				content: input.content,
				createdAt,
			},
		})
}

export async function upsertSpecialistMessage(input: UpsertSpecialistMessageInput) {
	const [message] = await messageUpsert(db, input).returning()

	if (!message) {
		throw new Error("Failed to save specialist message")
	}

	return message
}

export function saveRecommendationPage(
	database: LocalDatabase["db"],
	page: { specialist: UpsertSpecialistInput; message: UpsertSpecialistMessageInput }[]
) {
	database.transaction((transaction) => {
		// SQLite cannot commit while a RETURNING statement still has unread rows.
		const authors = new Map(page.map(({ specialist }) => [specialist.id, specialist]))
		for (const specialist of authors.values()) specialistUpsert(transaction, specialist).run()
		for (const { message } of page) messageUpsert(transaction, message).run()
	})
}

export async function markSpecialistMessagesAsRead(specialistId: string) {
	return db
		.update(specialistMessages)
		.set({ isUnread: false })
		.where(
			and(eq(specialistMessages.specialistId, specialistId), eq(specialistMessages.isUnread, true))
		)
		.returning()
}
