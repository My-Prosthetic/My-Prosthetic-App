import PropTypes from "prop-types"
import { useEffect, useRef } from "react"

export function Modal({ title, children, onClose, busy = false }) {
	const dialog = useRef(null)
	useEffect(() => {
		const previous = document.activeElement
		const node = dialog.current
		node.showModal()
		return () => {
			node.close()
			previous?.focus()
		}
	}, [])
	return (
		<dialog
			ref={dialog}
			className="dashboard-modal"
			aria-label={title}
			onCancel={(event) => {
				event.preventDefault()
				if (!busy) onClose()
			}}
		>
			<div className="modal-heading">
				<h2>{title}</h2>
				<button
					className="icon-button"
					type="button"
					aria-label="Zamknij okno"
					disabled={busy}
					onClick={onClose}
				>
					×
				</button>
			</div>
			{children}
		</dialog>
	)
}
Modal.propTypes = {
	title: PropTypes.string.isRequired,
	children: PropTypes.node.isRequired,
	onClose: PropTypes.func.isRequired,
	busy: PropTypes.bool,
}
