import { AttendancePage } from './pages/AttendancePage';
import { ReportsPage } from './pages/ReportsPage';
import { createBrowserRouter, createRoutesFromElements, RouterProvider, Navigate, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { CoursesSubjectsPage } from './pages/CoursesSubjectsPage';
import { FacultyProfilePage } from './pages/FacultyProfilePage';
import { ExcelImportPage } from './pages/ExcelImportPage';
import { StudentSearchPage } from './pages/StudentSearchPage';
import { StudentProfilePage } from './pages/StudentProfilePage';
import { TimetablePage } from './pages/TimetablePage';
import { AdminOverviewPage } from './pages/admin/AdminOverviewPage';
import { FacultyManagementPage } from './pages/admin/FacultyManagementPage';
import { AcademicStructurePage } from './pages/admin/AcademicStructurePage';
import { SubjectsOfferingsPage } from './pages/admin/SubjectsOfferingsPage';
import { AssignmentsPage } from './pages/admin/AssignmentsPage';
import { AdminTimetablePage } from './pages/admin/AdminTimetablePage';
import { AuditLogsPage } from './pages/admin/AuditLogsPage';

const router = createBrowserRouter(createRoutesFromElements(<>
  <Route path="/login" element={<LoginPage />} />

  {/* Faculty & Admin Routes */}
  <Route
    path="/"
    element={
      <ProtectedRoute allowedRoles={['ADMIN', 'FACULTY']}>
        <DashboardPage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/timetable"
    element={
      <ProtectedRoute allowedRoles={['ADMIN', 'FACULTY']}>
        <TimetablePage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/courses"
    element={
      <ProtectedRoute allowedRoles={['ADMIN', 'FACULTY']}>
        <CoursesSubjectsPage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/students"
    element={
      <ProtectedRoute allowedRoles={['ADMIN', 'FACULTY']}>
        <StudentSearchPage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/students/:studentId"
    element={
      <ProtectedRoute allowedRoles={['ADMIN', 'FACULTY']}>
        <StudentProfilePage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/import"
    element={
      <ProtectedRoute allowedRoles={['ADMIN', 'FACULTY']}>
        <ExcelImportPage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/profile"
    element={
      <ProtectedRoute allowedRoles={['ADMIN', 'FACULTY']}>
        <FacultyProfilePage />
      </ProtectedRoute>
    }
  />

  {/* Admin-Only Routes */}
  <Route
    path="/admin"
    element={
      <ProtectedRoute allowedRoles={['ADMIN']}>
        <AdminOverviewPage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/admin/faculty"
    element={
      <ProtectedRoute allowedRoles={['ADMIN']}>
        <FacultyManagementPage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/admin/structure"
    element={
      <ProtectedRoute allowedRoles={['ADMIN']}>
        <AcademicStructurePage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/admin/subjects"
    element={
      <ProtectedRoute allowedRoles={['ADMIN']}>
        <SubjectsOfferingsPage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/admin/assignments"
    element={
      <ProtectedRoute allowedRoles={['ADMIN']}>
        <AssignmentsPage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/admin/timetable"
    element={
      <ProtectedRoute allowedRoles={['ADMIN']}>
        <AdminTimetablePage />
      </ProtectedRoute>
    }
  />
  <Route
    path="/admin/audit-logs"
    element={
      <ProtectedRoute allowedRoles={['ADMIN']}>
        <AuditLogsPage />
      </ProtectedRoute>
    }
  />

  {/* No student login or public registration routes exist */}
  <Route path="*" element={<Navigate to="/" replace />} />

  <Route path="/attendance/:id" element={<ProtectedRoute allowedRoles={['ADMIN','FACULTY']}><AttendancePage /></ProtectedRoute>} />
  <Route path="/reports" element={<ProtectedRoute allowedRoles={['ADMIN','FACULTY']}><ReportsPage /></ProtectedRoute>} />
</>));
export function App() {
  return <ToastProvider><AuthProvider><RouterProvider router={router} /></AuthProvider></ToastProvider>;
}
export default App;
