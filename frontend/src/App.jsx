import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import FullScreenLoader from './components/FullScreenLoader.jsx'
import { AdminRoute, ProtectedRoute, PublicOnlyRoute } from './components/ProtectedRoute.jsx'
import HomePage from './pages/HomePage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'

const TasksPage = lazy(() => import('./pages/TasksPage.jsx'))
const TaskPage = lazy(() => import('./pages/TaskPage.jsx'))
const ProfilePage = lazy(() => import('./pages/ProfilePage.jsx'))
const AdminPage = lazy(() => import('./pages/AdminPage.jsx'))

export default function App() {
  return (
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<HomePage />} />
        <Route
          path="/tasks"
          element={
            <Suspense fallback={<FullScreenLoader label="Загружаем задания…" />}>
              <TasksPage />
            </Suspense>
          }
        />
        <Route
          path="/tasks/:slug"
          element={
            <Suspense fallback={<FullScreenLoader label="Загружаем терминал…" />}>
              <TaskPage />
            </Suspense>
          }
        />
        <Route
          path="/profile"
          element={
            <Suspense fallback={<FullScreenLoader label="Загружаем кабинет…" />}>
              <ProfilePage />
            </Suspense>
          }
        />
        <Route path="/dashboard" element={<Navigate to="/" replace />} />
      </Route>

      <Route element={<AdminRoute />}>
        <Route
          path="/admin"
          element={
            <Suspense fallback={<FullScreenLoader label="Загружаем админ-панель…" />}>
              <AdminPage />
            </Suspense>
          }
        />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
