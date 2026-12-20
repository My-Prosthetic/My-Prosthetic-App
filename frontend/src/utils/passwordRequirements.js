export function getPasswordRequirements(value, repeatedValue) {
	return [
		{
			id: "minLength",
			label: "signup.passwordRules.minLength",
			valid: Array.from(value).length >= 12,
		},
		{ id: "uppercase", label: "signup.passwordRules.uppercase", valid: /[A-Z]/.test(value) },
		{ id: "lowercase", label: "signup.passwordRules.lowercase", valid: /[a-z]/.test(value) },
		{ id: "number", label: "signup.passwordRules.number", valid: /[0-9]/.test(value) },
		{ id: "symbol", label: "signup.passwordRules.symbol", valid: /[\p{P}\p{S}]/u.test(value) },
		{
			id: "match",
			label: "signup.passwordRules.match",
			valid: value.length > 0 && value === repeatedValue,
		},
	]
}
export function isValidEmail(email) {
	const separator = email.lastIndexOf("@")
	const local = email.slice(0, separator)
	const domain = email.slice(separator + 1)
	return (
		separator > 0 &&
		(/^[^\s\p{C}()<>[\]:;@\\",.]+(?:\.[^\s\p{C}()<>[\]:;@\\",.]+)*$/u.test(local) ||
			/^"(?:[^"\\\r\n]|\\[^\r\n])*"$/u.test(local)) &&
		domain
			.split(".")
			.every(
				(label) =>
					label.length <= 63 && /^[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?$/u.test(label)
			)
	)
}

export function isValidNip(value) {
	const nip = value.replace(/[\s-]+/g, "")
	if (!/^[0-9]{10}$/.test(nip)) return false
	const sum = [6, 5, 7, 2, 3, 4, 5, 6, 7].reduce(
		(total, weight, index) => total + weight * Number(nip[index]),
		0
	)
	return sum % 11 === Number(nip[9])
}
