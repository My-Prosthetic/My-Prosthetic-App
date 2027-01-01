import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom"
import { AuthProvider } from "./auth/AuthProvider.jsx"
import { AuthRoute } from "./auth/AuthRoute.jsx"
import { AuthLayout } from "./components/AuthLayout.jsx"
import { LandingPage } from "./pages/LandingPage.jsx"
import { LoginPage } from "./pages/LoginPage.jsx"
import { RegisterPage } from "./pages/RegisterPage.jsx"
import { DashboardPage } from "./pages/DashboardPage.jsx"
import { PatientCardPage } from "./pages/PatientCardPage.jsx"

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
				<Route path="/dashboard" element={<DashboardPage />} />
				<Route path="/patients/:id" element={<PatientCardPage />} />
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
