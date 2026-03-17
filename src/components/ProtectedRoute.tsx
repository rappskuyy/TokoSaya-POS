import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import type { Database } from "@/integrations/supabase/types";

type AppRole = Database["public"]["Enums"]["app_role"];

export default function ProtectedRoute({ children, allowedRole }: { children: React.ReactNode; allowedRole?: AppRole }) {
  const { user, role, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-muted-foreground">Memuat...</p>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  if (allowedRole && role !== allowedRole) {
    // Redirect to correct dashboard
    if (role === "admin") return <Navigate to="/admin" replace />;
    if (role === "kasir") return <Navigate to="/cashier" replace />;
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}
