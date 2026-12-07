import { useCallback } from "react";
import { useAuth } from "@/context/AuthContext";

export class AuthRequiredError extends Error {
    constructor() {
        super("An authenticated account is required.")
        this.name = "AuthRequiredError"
    }
}


export function useAuthenticatedAction() {
    const { status, sessionKey } = useAuth()

    const withAuth = useCallback(
        async <T,>(fn: (key: string) => Promise<T>): Promise<T> => {
            if (status !== "AUTHENTICATED" || !sessionKey) {
                throw new AuthRequiredError()
            }

            const result = await fn(sessionKey)

            return result
        },
        [status, sessionKey]
    )

    return {withAuth}
}