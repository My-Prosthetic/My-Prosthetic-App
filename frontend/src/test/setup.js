import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { afterEach } from "vitest"

// jsdom models the open attribute but does not implement the dialog methods.
if (!window.HTMLDialogElement.prototype.showModal) {
	window.HTMLDialogElement.prototype.showModal = function () {
		this.open = true
	}
	window.HTMLDialogElement.prototype.close = function () {
		this.open = false
	}
}

afterEach(cleanup)
