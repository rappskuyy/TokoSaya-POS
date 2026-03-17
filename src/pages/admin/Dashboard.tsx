import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { DollarSign, ShoppingBag, TrendingUp, Package, Wallet, Landmark, AlertTriangle } from "lucide-react";
import { ResponsiveContainer, LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip } from "recharts";

export default function Dashboard() {
  // Fetch transactions for stats
  const { data: transactions = [] } = useQuery({
    queryKey: ["admin-transactions"],
    queryFn: async () => {
      const { data, error } = await supabase.from("transactions").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  // Fetch transaction items for best seller
  const { data: items = [] } = useQuery({
    queryKey: ["admin-transaction-items"],
    queryFn: async () => {
      const { data, error } = await supabase.from("transaction_items").select("*");
      if (error) throw error;
      return data;
    },
  });

  const { data: products = [] } = useQuery({
    queryKey: ["admin-products"],
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("id,name,stock").order("name");
      if (error) throw error;
      return data;
    },
  });

  const today = new Date().toISOString().slice(0, 10);
  const thisMonth = new Date().toISOString().slice(0, 7);

  const todaySales = transactions.filter((t) => t.created_at.slice(0, 10) === today).reduce((s, t) => s + Number(t.total_amount), 0);
  const monthSales = transactions.filter((t) => t.created_at.slice(0, 7) === thisMonth).reduce((s, t) => s + Number(t.total_amount), 0);
  const todayCount = transactions.filter((t) => t.created_at.slice(0, 10) === today).length;
  const monthTransactions = transactions.filter((t) => t.created_at.slice(0, 7) === thisMonth);
  const avgTicket = monthTransactions.length ? monthSales / monthTransactions.length : 0;
  const qrisCount = monthTransactions.filter((t) => t.payment_method === "QRIS").length;
  const cashCount = monthTransactions.filter((t) => t.payment_method !== "QRIS").length;
  const lowStock = products.filter((p) => p.stock > 0 && p.stock <= 5);
  const outOfStock = products.filter((p) => p.stock === 0);

  // Best seller
  const productCount: Record<string, { name: string; qty: number }> = {};
  items.forEach((i) => {
    if (!productCount[i.product_id]) productCount[i.product_id] = { name: i.product_name, qty: 0 };
    productCount[i.product_id].qty += i.quantity;
  });
  const bestSeller = Object.values(productCount).sort((a, b) => b.qty - a.qty)[0];
  const topProducts = Object.values(productCount).sort((a, b) => b.qty - a.qty).slice(0, 5);

  const fmt = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(n);

  const stats = [
    { title: "Penjualan Hari Ini", value: fmt(todaySales), icon: DollarSign, color: "text-primary" },
    { title: "Penjualan Bulan Ini", value: fmt(monthSales), icon: TrendingUp, color: "text-primary" },
    { title: "Transaksi Hari Ini", value: todayCount.toString(), icon: ShoppingBag, color: "text-primary" },
    { title: "Produk Terlaris", value: bestSeller?.name ?? "-", icon: Package, color: "text-primary" },
    { title: "Rata-rata per Transaksi", value: fmt(avgTicket), icon: Wallet, color: "text-primary" },
    { title: "Transaksi QRIS (Bulan)", value: qrisCount.toString(), icon: Landmark, color: "text-primary" },
  ];

  const paymentTotal = cashCount + qrisCount;
  const qrisRatio = paymentTotal ? (qrisCount / paymentTotal) * 100 : 0;

  const sevenDays = Array.from({ length: 7 }).map((_, idx) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - idx));
    const key = d.toISOString().slice(0, 10);
    const tx = transactions.filter((t) => t.created_at.slice(0, 10) === key);
    return {
      day: d.toLocaleDateString("id-ID", { weekday: "short" }),
      sales: tx.reduce((sum, row) => sum + Number(row.total_amount), 0),
      count: tx.length,
    };
  });

  return (
    <div className="space-y-6">
      <div className="animate-in fade-in-0 slide-in-from-top-2 duration-500">
        <h1 className="text-2xl font-bold">Dashboard Admin</h1>
        <p className="text-sm text-muted-foreground">Ringkasan performa kasir, produk, dan metode pembayaran.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {stats.map((s) => (
          <Card key={s.title} className="border-border/60 transition-all hover:-translate-y-0.5 hover:shadow-md">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{s.title}</CardTitle>
              <s.icon className={`h-5 w-5 ${s.color}`} />
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="border-border/60">
          <CardHeader>
            <CardTitle className="text-base">Komposisi Metode Pembayaran (Bulan Ini)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">QRIS</span>
              <span className="font-semibold">{qrisCount} transaksi</span>
            </div>
            <Progress value={qrisRatio} className="h-2" />
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Tunai</span>
              <span className="font-semibold">{cashCount} transaksi</span>
            </div>
            <Progress value={100 - qrisRatio} className="h-2" />
          </CardContent>
        </Card>

        <Card className="border-border/60">
          <CardHeader>
            <CardTitle className="text-base">Kesehatan Stok</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-md border p-3">
              <span className="text-muted-foreground">Stok menipis</span>
              <Badge variant="outline">{lowStock.length} produk</Badge>
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <span className="text-muted-foreground">Stok habis</span>
              <Badge variant="destructive">{outOfStock.length} produk</Badge>
            </div>
            {outOfStock.length > 0 && (
              <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-muted-foreground">
                <p className="mb-1 flex items-center gap-1 font-semibold text-destructive"><AlertTriangle className="h-3.5 w-3.5" /> Segera restock</p>
                <p>{outOfStock.slice(0, 4).map((p) => p.name).join(", ")}{outOfStock.length > 4 ? " ..." : ""}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="border-border/60">
        <CardHeader>
          <CardTitle className="text-base">Produk Terlaris</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {topProducts.length === 0 && <p className="text-sm text-muted-foreground">Belum ada data penjualan produk.</p>}
          {topProducts.map((p, idx) => (
            <div key={p.name} className="flex items-center justify-between rounded-md border p-3 text-sm">
              <span className="font-medium">#{idx + 1} {p.name}</span>
              <Badge variant="secondary">{p.qty} terjual</Badge>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="border-border/60">
        <CardHeader>
          <CardTitle className="text-base">Statistik 7 Hari Terakhir</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sevenDays} margin={{ top: 8, right: 8, left: 8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="day" />
                <YAxis />
                <Tooltip formatter={(value: number, name: string) => [name === "sales" ? fmt(value) : value, name === "sales" ? "Penjualan" : "Transaksi"]} />
                <Line type="monotone" dataKey="sales" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="count" stroke="hsl(var(--muted-foreground))" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
