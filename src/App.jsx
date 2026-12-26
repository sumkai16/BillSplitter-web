import { lazy, Suspense, useEffect } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import { afterLoginPath } from './lib/invite'
import LandingPage from './pages/LandingPage'
import Login from './pages/Login'

// The two pages above are small and are where most visits start, so they load right away.
// Every other page is its own download, fetched when it is first opened.
const loadDashboard = () => import('./pages/Dashboard')
const loadBillDetail = () => import('./pages/BillDetail')
const Register = lazy(() => import('./pages/Register'))
const Dashboard = lazy(loadDashboard)
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))
const BillDetail = lazy(loadBillDetail)
const JoinBill = lazy(() => import('./pages/JoinBill'))
const Archive = lazy(() => import('./pages/Archive'))
const UserProfile = lazy(() => import('./pages/UserProfile'))

function LoadingScreen({ message }) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-black via-slate-900 to-black text-white flex items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <div className="w-10 h-10 rounded-full border-4 border-emerald-400 border-t-transparent animate-spin" />
        {message && <p className="text-sm text-slate-400">{message}</p>}
      </div>
    </div>
  )
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <LoadingScreen message="Restoring your session..." />
  if (!user) return <Navigate to="/login" />
  return children
}

export default function App() {
  const { user, loading } = useAuth()
  const { search } = useLocation()

  // Signed-in users nearly always open these next, so have them ready.
  useEffect(() => {
    if (!user) return
    loadDashboard().catch(() => {})
    loadBillDetail().catch(() => {})
  }, [user])

  if (loading) return <LoadingScreen message="Restoring your session..." />

  return (
    <Suspense fallback={<LoadingScreen />}>
    <Routes>
      <Route path="/landing" element={<LandingPage />} />
      <Route path="/login" element={user ? <Navigate to={afterLoginPath(search)} /> : <Login />} />
      <Route path="/register" element={user ? <Navigate to={afterLoginPath(search)} /> : <Register />} />
      <Route path="/" element={<Navigate to={user ? "/dashboard" : "/landing"} />} />
      <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
      <Route path="*" element={<Navigate to={user ? "/dashboard" : "/login"} />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/bills/:id" element={<BillDetail />} />
      <Route path="/join" element={<JoinBill />} />
      <Route path="/archive" element={<ProtectedRoute><Archive /></ProtectedRoute>} />
      <Route path="/profile" element={<ProtectedRoute><UserProfile /></ProtectedRoute>} />
    </Routes>
    </Suspense>
  )
}
