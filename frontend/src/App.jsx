import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router-dom"
import { AuthProvider, useAuth } from "./auth/AuthProvider.jsx"
import { AuthRoute } from "./auth/AuthRoute.jsx"
import { AuthLayout } from "./components/AuthLayout.jsx"
import { AppHeader } from "./components/AppHeader.jsx"
import { LandingPage } from "./pages/LandingPage.jsx"
import { LoginPage } from "./pages/LoginPage.jsx"
import { RegisterPage } from "./pages/RegisterPage.jsx"
import { DashboardPage } from "./pages/DashboardPage.jsx"
import { PatientCardPage } from "./pages/PatientCardPage.jsx"
import {
	PatientCardIndex,
	PatientCardLayout,
	PatientTabPending,
} from "./pages/PatientCardLayout.jsx"
import "./pages/dashboard.css"

function SpecialistLayout() {
	const { user } = useAuth()
	return (
		<div className="dashboard-shell" key={user?.id}>
			<AppHeader />
			<Outlet />
		</div>
	)
}

export function AppRoutes() {
	return (
		<Routes>
			<Route element={<AuthLayout />}>
				<Route path="/" element={<LandingPage />} />
				<Route element={<AuthRoute stage="guest" />}>
					<Route path="/login" element={<LoginPage />} />
					<Route path="/register" element={<RegisterPage />} />
				</Route>
				<Route path="*" element={<Navigate to="/" replace />} />
			</Route>
			<Route element={<AuthRoute stage="authenticated" />}>
				<Route element={<SpecialistLayout />}>
					<Route path="/dashboard" element={<DashboardPage />} />
					{[
						["patients", "online"],
						["offline-patients", "offline"],
					].map(([path, kind]) => (
						<Route key={path} path={"/" + path + "/:id"}>
							<Route index element={<PatientCardIndex kind={kind} />} />
							<Route element={<PatientCardLayout kind={kind} />}>
								<Route
									path="incidents"
									element={<PatientTabPending title="Oś czasu incydentów" />}
								/>
								<Route
									path="prostheses"
									element={<PatientTabPending title="Ewidencja Protezy" />}
								/>
								<Route path="card" element={<PatientCardPage />} />
								<Route path="files" element={<PatientTabPending title="Pliki Pacjenta" />} />
							</Route>
							<Route path="*" element={<PatientCardIndex kind={kind} />} />
						</Route>
					))}
				</Route>
			</Route>
		</Routes>
	)
}

export default function App() {
	return (
		<BrowserRouter>
			<AuthProvider>
				<AppRoutes />
			</AuthProvider>
		</BrowserRouter>
	)
}
