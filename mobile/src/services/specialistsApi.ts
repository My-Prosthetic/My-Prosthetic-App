import { apiClient } from "./apiClient"

export type Specialist = {
	id: string
	name: string
}

export type SpecialistSearchResponse = {
	data: Specialist[]
	links: {
		next: string | null
	}
}

export async function searchSpecialists(
	query: string,
	page = 1
): Promise<SpecialistSearchResponse> {
	console.log("SPECIALIST SEARCH REQUEST:", {
		query,
		page,
		url: apiClient.defaults.baseURL,
	})

	const response = await apiClient.get<SpecialistSearchResponse>("/specialists/search", {
		params: {
			q: query.trim(),
			page,
		},
	})

	console.log("SPECIALIST SEARCH RESPONSE:", response.status, response.data)

	return response.data
}
