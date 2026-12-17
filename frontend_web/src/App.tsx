import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AdminLayout } from "./components/AdminLayout";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { AdminDashboardPage } from "./pages/AdminDashboardPage";
import { CustomerUnderwritingPage } from "./pages/CustomerUnderwritingPage";
import { LandingPage } from "./pages/LandingPage";
import { Level2GraphPage } from "./pages/Level2GraphPage";
import { LoginPage } from "./pages/LoginPage";
import { MethodologyPage } from "./pages/MethodologyPage";
import { Algo1Page } from "./pages/algos/Algo1Page";
import { Algo2Page } from "./pages/algos/Algo2Page";
import { Algo3Page } from "./pages/algos/Algo3Page";
import { Algo4Page } from "./pages/algos/Algo4Page";
import { Algo5Page } from "./pages/algos/Algo5Page";
import { Algo6Page } from "./pages/algos/Algo6Page";
import { Algo7Page } from "./pages/algos/Algo7Page";
import { Algo8Page } from "./pages/algos/Algo8Page";
import { Algo9Page } from "./pages/algos/Algo9Page";
import { Algo10Page } from "./pages/algos/Algo10Page";
import { Algo11Page } from "./pages/algos/Algo11Page";
import { Algo12Page } from "./pages/algos/Algo12Page";

function LoginRoute() {
  const { user } = useAuth();
  return user ? <Navigate to="/admin" replace /> : <LoginPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginRoute />} />
          <Route element={<ProtectedRoute />}>
            <Route element={<AdminLayout />}>
              <Route path="/admin" element={<AdminDashboardPage />} />
              <Route path="/dashboard" element={<AdminDashboardPage />} />
              <Route path="/admin/methodology" element={<MethodologyPage />} />
              <Route path="/admin/customers/:personId" element={<CustomerUnderwritingPage />} />
              <Route path="/admin/customers/:personId/level2" element={<Level2GraphPage />} />
              <Route path="/admin/customers/:personId/algos/1" element={<Algo1Page />} />
              <Route path="/admin/customers/:personId/algos/2" element={<Algo2Page />} />
              <Route path="/admin/customers/:personId/algos/3" element={<Algo3Page />} />
              <Route path="/admin/customers/:personId/algos/4" element={<Algo4Page />} />
              <Route path="/admin/customers/:personId/algos/5" element={<Algo5Page />} />
              <Route path="/admin/customers/:personId/algos/6" element={<Algo6Page />} />
              <Route path="/admin/customers/:personId/algos/7" element={<Algo7Page />} />
              <Route path="/admin/customers/:personId/algos/8" element={<Algo8Page />} />
              <Route path="/admin/customers/:personId/algos/9" element={<Algo9Page />} />
              <Route path="/admin/customers/:personId/algos/10" element={<Algo10Page />} />
              <Route path="/admin/customers/:personId/algos/11" element={<Algo11Page />} />
              <Route path="/admin/customers/:personId/algos/12" element={<Algo12Page />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
