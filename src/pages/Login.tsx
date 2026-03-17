import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { ShoppingCart, Sparkles, ShieldCheck, TimerReset } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    const { error } = await signIn(email, password);
    setIsLoading(false);
    if (error) {
      toast({ title: "Login gagal", description: error.message, variant: "destructive" });
    } else {
      // Role-based redirect handled in App.tsx
      navigate("/");
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-background via-muted/30 to-background p-4">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,hsl(var(--primary)/0.15),transparent_40%),radial-gradient(circle_at_bottom_right,hsl(var(--primary)/0.1),transparent_45%)]" />

      <div className="relative z-10 grid w-full max-w-5xl gap-6 lg:grid-cols-2 lg:items-center">
        <div className="hidden rounded-2xl border border-border/60 bg-card/70 p-8 backdrop-blur lg:block animate-in fade-in-0 slide-in-from-left-6 duration-700">
          <div className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground">
            <Sparkles className="h-3.5 w-3.5 text-primary" /> Sistem Kasir Modern
          </div>
          <h1 className="mt-5 text-4xl font-extrabold leading-tight">Jualan lebih cepat, rapi, dan minim salah input.</h1>
          <p className="mt-3 text-sm text-muted-foreground">Kelola transaksi, stok, dan laporan harian dalam satu dashboard yang responsif.</p>

          <div className="mt-7 space-y-3 text-sm">
            <div className="flex items-center gap-3"><ShieldCheck className="h-4 w-4 text-primary" /> Akses aman berbasis role</div>
            <div className="flex items-center gap-3"><TimerReset className="h-4 w-4 text-primary" /> Proses checkout cepat & realtime</div>
            <div className="flex items-center gap-3"><ShoppingCart className="h-4 w-4 text-primary" /> Alur kasir siap dipakai di desktop dan mobile</div>
          </div>
        </div>

        <Card className="w-full max-w-md justify-self-center border-border/60 shadow-2xl animate-in fade-in-0 zoom-in-95 duration-500">
          <CardHeader className="text-center space-y-2">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-lg shadow-primary/30">
              <ShoppingCart className="h-7 w-7" />
            </div>
            <CardTitle className="text-2xl font-bold">Toko Saya</CardTitle>
            <CardDescription>Sistem Kasir Modern — Masuk untuk melanjutkan</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" type="email" placeholder="email@contoh.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input id="password" type="password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </div>
              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading ? "Masuk..." : "Masuk"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
