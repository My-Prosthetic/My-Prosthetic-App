import { apiClient } from "./apiClient"

export type SharePermissions = {
	medical_history: boolean
	prostheses: string[]
	incidents: string[]
}

export type Share = {
	specialist: {
		id: string
		name: string
	}
	permissions: SharePermissions
	created_at: string
	updated_at: string
}

type ShareResponse = {
	data: Share
}

type SharesResponse = {
	data: Share[]
}

const authorization = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } })

export async function getShares(token: string, timeout?: number): Promise<Share[]> {
	const response = await apiClient.get<SharesResponse>("/shares", {
		...authorization(token),
		timeout,
	})
	return response.data.data
}

export async function createShare(
	specialistId: string,
	permissions: SharePermissions,
	token: string
): Promise<Share> {
	const response = await apiClient.post<ShareResponse>(
		"/shares",
		{
			specialist_id: specialistId.toLowerCase(),
			permissions,
		},
		authorization(token)
	)

	return response.data.data
}

export async function updateShare(
	specialistId: string,
	permissions: SharePermissions,
	token: string
): Promise<Share> {
	const response = await apiClient.put<ShareResponse>(
		`/shares/${encodeURIComponent(specialistId.toLowerCase())}`,
		{ permissions },
		authorization(token)
	)

	return response.data.data
}

export async function deleteShare(specialistId: string, token: string): Promise<void> {
	await apiClient.delete(
		`/shares/${encodeURIComponent(specialistId.toLowerCase())}`,
		authorization(token)
	)
}
