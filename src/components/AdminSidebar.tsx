import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { LayoutDashboard, Package, ScrollText, LogOut, ShoppingCart, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

const links = [
  { to: "/admin", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/admin/products", icon: Package, label: "Produk" },
  { to: "/admin/transactions", icon: ScrollText, label: "Transaksi" },
];

export default function AdminSidebar() {
  const { signOut, session } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await signOut();
    navigate("/login");
  };

  return (
    <aside className="flex h-screen w-64 flex-col border-r border-sidebar-border bg-[hsl(220,25%,12%)] text-[hsl(210,40%,96%)]">
      {/* Header */}
      <div className="flex items-center gap-3 px-5 py-6">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(217,91%,50%)]">
          <ShoppingCart className="h-5 w-5 text-white" />
        </div>
        <div>
          <span className="text-base font-bold tracking-tight">Toko Saya</span>
          <p className="text-xs text-[hsl(210,20%,60%)]">Panel Admin</p>
        </div>
      </div>

      <Separator className="bg-[hsl(220,20%,20%)]" />

      {/* Navigation */}
      <nav className="flex-1 space-y-1 px-3 py-4">
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-widest text-[hsl(210,20%,50%)]">Menu</p>
        {links.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.to === "/admin"}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200",
                isActive
                  ? "bg-[hsl(217,91%,50%)] text-white shadow-lg shadow-[hsl(217,91%,50%)/20%]"
                  : "text-[hsl(210,20%,65%)] hover:bg-[hsl(220,20%,18%)] hover:text-white"
              )
            }
          >
            <l.icon className="h-4 w-4" />
            {l.label}
          </NavLink>
        ))}
      </nav>

      {/* User & Logout */}
      <div className="p-3">
        <Separator className="mb-3 bg-[hsl(220,20%,20%)]" />
        <div className="mb-2 flex items-center gap-3 rounded-lg px-3 py-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[hsl(220,20%,22%)]">
            <User className="h-4 w-4 text-[hsl(210,20%,60%)]" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="truncate text-xs font-medium text-[hsl(210,40%,90%)]">
              {session?.user?.email ?? "Admin"}
            </p>
            <p className="text-[10px] text-[hsl(210,20%,50%)]">Administrator</p>
          </div>
        </div>
        <Button
          variant="ghost"
          className="w-full justify-start gap-2 rounded-lg text-[hsl(0,70%,65%)] hover:bg-[hsl(0,50%,20%)] hover:text-[hsl(0,70%,70%)]"
          onClick={handleLogout}
        >
          <LogOut className="h-4 w-4" /> Keluar
        </Button>
      </div>
    </aside>
  );
}
