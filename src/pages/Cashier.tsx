import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  LogOut,
  Search,
  Sparkles,
  Wallet,
  ReceiptText,
  Save,
  Play,
  History,
  Percent,
  Landmark,
  ScanLine,
  DoorOpen,
  DoorClosed,
  AlertTriangle,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import Receipt from "@/components/Receipt";
import QrisModal from "@/components/QrisModal";
import type { Tables, TablesInsert } from "@/integrations/supabase/types";

type Product = Tables<"products">;
type Shift = Tables<"cashier_shifts">;

interface CartItem {
  product: Product;
  qty: number;
}

interface HoldOrder {
  id: string;
  name: string;
  createdAt: string;
  paymentMethod: "Tunai" | "QRIS";
  cashAmount: number;
  discountPercent: number;
  taxPercent: number;
  customerName: string;
  cart: CartItem[];
}

const fmt = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(n);
const HOLD_KEY = "pos-hold-orders";

export default function Cashier() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState("");
  const [barcodeInput, setBarcodeInput] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"Tunai" | "QRIS">("Tunai");
  const [customerName, setCustomerName] = useState("");
  const [cashAmount, setCashAmount] = useState(0);
  const [discountPercent, setDiscountPercent] = useState(0);
  const [taxPercent, setTaxPercent] = useState(11);
  const [openShiftDialog, setOpenShiftDialog] = useState(false);
  const [closeShiftDialog, setCloseShiftDialog] = useState(false);
  const [openingCash, setOpeningCash] = useState(0);
  const [closingCash, setClosingCash] = useState(0);
  const [shiftNote, setShiftNote] = useState("");
  const [shiftProcessing, setShiftProcessing] = useState(false);
  const [holdName, setHoldName] = useState("");
  const [holdOrders, setHoldOrders] = useState<HoldOrder[]>([]);
  const [showReceipt, setShowReceipt] = useState(false);
  const [showQris, setShowQris] = useState(false);
  const [lastTx, setLastTx] = useState<{
    id: string;
    items: CartItem[];
    total: number;
    method: string;
    date: string;
    amountPaid?: number;
    subtotal?: number;
    discountAmount?: number;
    taxAmount?: number;
    customerName?: string;
  } | null>(null);
  const [processing, setProcessing] = useState(false);
  const lowStockNotified = useRef(false);

  const { data: products = [] } = useQuery({
    queryKey: ["cashier-products"],
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("*").gt("stock", 0).order("name");
      if (error) throw error;
      return data;
    },
  });

  const { data: todayTransactions = [] } = useQuery({
    queryKey: ["cashier-today-transactions", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const { data, error } = await supabase
        .from("transactions")
        .select("id,total_amount,payment_method,created_at")
        .eq("user_id", user!.id)
        .gte("created_at", todayStart.toISOString())
        .order("created_at", { ascending: false })
        .limit(8);
      if (error) throw error;
      return data;
    },
  });

  const { data: activeShift } = useQuery({
    queryKey: ["active-cashier-shift", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cashier_shifts")
        .select("*")
        .eq("user_id", user!.id)
        .eq("status", "open")
        .order("opened_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as Shift | null;
    },
  });

  const { data: lowStocks = [] } = useQuery({
    queryKey: ["low-stocks"],
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("id,name,stock").gt("stock", 0).lte("stock", 5).order("stock");
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    const raw = localStorage.getItem(HOLD_KEY);
    if (!raw) return;
    try {
      const parsed: HoldOrder[] = JSON.parse(raw);
      setHoldOrders(parsed);
    } catch {
      localStorage.removeItem(HOLD_KEY);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(HOLD_KEY, JSON.stringify(holdOrders));
  }, [holdOrders]);

  useEffect(() => {
    if (lowStockNotified.current || lowStocks.length === 0) return;
    lowStockNotified.current = true;
    toast({
      title: "Peringatan stok menipis",
      description: `${lowStocks.length} produk perlu restock: ${lowStocks.slice(0, 3).map((p) => p.name).join(", ")}${lowStocks.length > 3 ? "..." : ""}`,
    });
  }, [lowStocks, toast]);

  const categories = [...new Set(products.map((p) => p.category))];
  const filtered = products.filter((p) => {
    const needle = search.toLowerCase();
    const matchSearch = p.name.toLowerCase().includes(needle) || (p.barcode ?? "").toLowerCase().includes(needle);
    const matchCat = !catFilter || p.category === catFilter;
    return matchSearch && matchCat;
  });

  const subtotal = useMemo(() => cart.reduce((s, c) => s + c.qty * c.product.price, 0), [cart]);
  const discountAmount = Math.round((subtotal * discountPercent) / 100);
  const taxedBase = Math.max(subtotal - discountAmount, 0);
  const taxAmount = Math.round((taxedBase * taxPercent) / 100);
  const total = taxedBase + taxAmount;
  const change = Math.max(cashAmount - total, 0);
  const canProcess = cart.length > 0 && !processing && (paymentMethod === "QRIS" || cashAmount >= total);

  const handleBarcodeAdd = () => {
    const code = barcodeInput.trim().toLowerCase();
    if (!code) return;
    const found = products.find((p) => (p.barcode ?? "").toLowerCase() === code);
    if (!found) {
      toast({ title: "Barcode tidak ditemukan", variant: "destructive" });
      return;
    }
    addToCart(found);
    setBarcodeInput("");
  };

  const addToCart = (p: Product) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === p.id);
      if (existing) {
        if (existing.qty >= p.stock) { toast({ title: "Stok tidak cukup", variant: "destructive" }); return prev; }
        return prev.map((c) => c.product.id === p.id ? { ...c, qty: c.qty + 1 } : c);
      }
      return [...prev, { product: p, qty: 1 }];
    });
  };

  const updateQty = (productId: string, delta: number) => {
    setCart((prev) => prev.map((c) => {
      if (c.product.id !== productId) return c;
      const newQty = c.qty + delta;
      if (newQty <= 0) return c;
      if (newQty > c.product.stock) { toast({ title: "Stok tidak cukup", variant: "destructive" }); return c; }
      return { ...c, qty: newQty };
    }));
  };

  const removeFromCart = (productId: string) => setCart((prev) => prev.filter((c) => c.product.id !== productId));

  const saveHoldOrder = () => {
    if (cart.length === 0) {
      toast({ title: "Keranjang kosong", description: "Tambahkan produk dulu sebelum disimpan." });
      return;
    }
    const payload: HoldOrder = {
      id: crypto.randomUUID(),
      name: holdName.trim() || `Pesanan ${holdOrders.length + 1}`,
      createdAt: new Date().toISOString(),
      paymentMethod,
      cashAmount,
      discountPercent,
      taxPercent,
      customerName,
      cart,
    };
    setHoldOrders((prev) => [payload, ...prev].slice(0, 10));
    setCart([]);
    setCashAmount(0);
    setHoldName("");
    setCustomerName("");
    toast({ title: "Pesanan disimpan", description: `${payload.name} masuk daftar hold.` });
  };

  const restoreHoldOrder = (order: HoldOrder) => {
    setCart(order.cart);
    setPaymentMethod(order.paymentMethod);
    setCashAmount(order.cashAmount);
    setDiscountPercent(order.discountPercent);
    setTaxPercent(order.taxPercent);
    setCustomerName(order.customerName);
    setHoldOrders((prev) => prev.filter((h) => h.id !== order.id));
    toast({ title: "Pesanan dipulihkan", description: `${order.name} siap diproses.` });
  };

  const removeHoldOrder = (id: string) => {
    setHoldOrders((prev) => prev.filter((h) => h.id !== id));
  };

  const processOrder = async () => {
    if (!user || cart.length === 0) return;
    if (!activeShift?.id) {
      toast({ title: "Shift belum dibuka", description: "Buka shift kasir dulu sebelum transaksi.", variant: "destructive" });
      return;
    }
    if (paymentMethod === "Tunai" && cashAmount < total) {
      toast({ title: "Nominal bayar kurang", description: "Masukkan uang bayar yang cukup.", variant: "destructive" });
      return;
    }
    setProcessing(true);

    try {
      // 1. Create transaction
      const payload: TablesInsert<"transactions"> = {
        user_id: user.id,
        total_amount: total,
        payment_method: paymentMethod,
        subtotal_amount: subtotal,
        discount_amount: discountAmount,
        tax_amount: taxAmount,
        paid_amount: paymentMethod === "Tunai" ? cashAmount : total,
        change_amount: paymentMethod === "Tunai" ? Math.max(cashAmount - total, 0) : 0,
        customer_name: customerName || null,
        shift_id: activeShift.id,
      };

      const { data: tx, error: txErr } = await supabase
        .from("transactions")
        .insert(payload)
        .select()
        .single();
      if (txErr) throw txErr;

      // 2. Create transaction items
      const items = cart.map((c) => ({
        transaction_id: tx.id,
        product_id: c.product.id,
        product_name: c.product.name,
        quantity: c.qty,
        price: c.product.price,
      }));
      const { error: itemsErr } = await supabase.from("transaction_items").insert(items);
      if (itemsErr) throw itemsErr;

      // 3. Save receipt data
      setLastTx({
        id: tx.id,
        items: [...cart],
        total,
        method: paymentMethod,
        date: tx.created_at,
        amountPaid: paymentMethod === "Tunai" ? cashAmount : total,
        subtotal,
        discountAmount,
        taxAmount,
        customerName,
      });
      setCart([]);
      setCashAmount(0);
      setDiscountPercent(0);
      setCustomerName("");
      qc.invalidateQueries({ queryKey: ["cashier-products"] });
      qc.invalidateQueries({ queryKey: ["cashier-today-transactions", user.id] });
      qc.invalidateQueries({ queryKey: ["active-cashier-shift", user.id] });

      // 4. Show QRIS or receipt
      if (paymentMethod === "QRIS") {
        setShowQris(true);
      } else {
        setShowReceipt(true);
      }

      toast({ title: "Transaksi berhasil!" });
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "Terjadi kesalahan saat memproses transaksi";
      toast({ title: "Gagal", description: message, variant: "destructive" });
    } finally {
      setProcessing(false);
    }
  };

  const openShift = async () => {
    if (!user) return;
    setShiftProcessing(true);
    const { error } = await supabase.from("cashier_shifts").insert({ user_id: user.id, opening_cash: openingCash, status: "open" });
    setShiftProcessing(false);
    if (error) {
      toast({ title: "Gagal buka shift", description: error.message, variant: "destructive" });
      return;
    }
    setOpenShiftDialog(false);
    setOpeningCash(0);
    toast({ title: "Shift dibuka" });
    qc.invalidateQueries({ queryKey: ["active-cashier-shift", user.id] });
  };

  const closeShift = async () => {
    setShiftProcessing(true);
    const { error } = await supabase.rpc("close_my_shift", { _closing_cash: closingCash, _note: shiftNote || null });
    setShiftProcessing(false);
    if (error) {
      toast({ title: "Gagal tutup shift", description: error.message, variant: "destructive" });
      return;
    }
    setCloseShiftDialog(false);
    setClosingCash(0);
    setShiftNote("");
    toast({ title: "Shift ditutup" });
    qc.invalidateQueries({ queryKey: ["active-cashier-shift", user?.id] });
  };

  const handleLogout = async () => {
    await signOut();
    navigate("/login");
  };

  return (
    <div className="flex min-h-screen flex-col 2xl:h-screen 2xl:flex-row bg-gradient-to-br from-background via-background to-muted/40">
      {/* Product Grid */}
      <div className="flex-1 overflow-auto p-4 2xl:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 animate-in fade-in-0 slide-in-from-top-2 duration-500">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-6 w-6 text-primary" />
            <h1 className="text-xl font-bold">Toko Saya — Kasir</h1>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={lowStocks.length > 0 ? "destructive" : "outline"} className="gap-1 px-2">
              <AlertTriangle className="h-3.5 w-3.5" /> Low stock {lowStocks.length}
            </Badge>
            <Badge variant="secondary" className="gap-1 px-3 py-1">
              <Sparkles className="h-3.5 w-3.5" />
              {todayTransactions.length} transaksi hari ini
            </Badge>
            <Button variant="ghost" size="sm" onClick={handleLogout}><LogOut className="mr-1 h-4 w-4" /> Keluar</Button>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Cari nama/barcode produk..." className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="flex min-w-[210px] flex-1 gap-2 sm:max-w-sm">
            <div className="relative flex-1">
              <ScanLine className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Scan barcode"
                className="pl-9"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleBarcodeAdd();
                  }
                }}
              />
            </div>
            <Button type="button" variant="outline" onClick={handleBarcodeAdd}>Tambah</Button>
          </div>
          <div className="flex flex-wrap gap-1">
            <Badge variant={!catFilter ? "default" : "outline"} className="cursor-pointer" onClick={() => setCatFilter("")}>Semua</Badge>
            {categories.map((c) => (
              <Badge key={c} variant={catFilter === c ? "default" : "outline"} className="cursor-pointer" onClick={() => setCatFilter(c)}>{c}</Badge>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-4">
          {filtered.map((p) => (
            <Card key={p.id} className="group cursor-pointer border-border/60 transition-all hover:-translate-y-0.5 hover:shadow-lg animate-in fade-in-0 zoom-in-95 duration-300" onClick={() => addToCart(p)}>
              <CardContent className="p-4">
                <p className="font-semibold truncate">{p.name}</p>
                <p className="text-primary font-bold">{fmt(p.price)}</p>
                <div className="mt-1 space-y-1">
                  <p className="text-xs text-muted-foreground">Stok: {p.stock}</p>
                  {p.barcode && <p className="text-[10px] text-muted-foreground truncate">Barcode: {p.barcode}</p>}
                  <Progress value={(p.stock / Math.max(p.stock, 20)) * 100} className="h-1.5" />
                </div>
              </CardContent>
            </Card>
          ))}
          {filtered.length === 0 && <p className="col-span-full text-center text-muted-foreground py-8">Produk tidak ditemukan</p>}
        </div>
      </div>

      {/* Cart Sidebar */}
      <div className="w-full border-t 2xl:w-[440px] 2xl:border-l 2xl:border-t-0 bg-card/90 backdrop-blur-sm 2xl:max-h-screen 2xl:overflow-y-auto">
        <div className="p-4 border-b space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-lg">Keranjang</h2>
            <Badge variant="outline" className="gap-1"><ReceiptText className="h-3.5 w-3.5" /> {cart.length} item</Badge>
          </div>
          <Card className="border-dashed">
            <CardContent className="p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Status Shift</span>
                <Badge variant={activeShift ? "default" : "secondary"} className="gap-1">
                  {activeShift ? <DoorOpen className="h-3.5 w-3.5" /> : <DoorClosed className="h-3.5 w-3.5" />}
                  {activeShift ? "Aktif" : "Belum dibuka"}
                </Badge>
              </div>
              {activeShift ? (
                <div className="flex gap-2">
                  <div className="flex-1 text-[11px] text-muted-foreground">
                    Modal awal: {fmt(activeShift.opening_cash)}
                  </div>
                  <Button size="sm" variant="outline" className="h-7" onClick={() => setCloseShiftDialog(true)}>Tutup Shift</Button>
                </div>
              ) : (
                <Button size="sm" className="h-7 w-full" onClick={() => setOpenShiftDialog(true)}>Buka Shift</Button>
              )}
            </CardContent>
          </Card>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant={paymentMethod === "Tunai" ? "default" : "outline"} className="gap-2" onClick={() => setPaymentMethod("Tunai")}>
              <Wallet className="h-4 w-4" /> Tunai
            </Button>
            <Button type="button" variant={paymentMethod === "QRIS" ? "default" : "outline"} className="gap-2" onClick={() => setPaymentMethod("QRIS")}>
              <Landmark className="h-4 w-4" /> QRIS
            </Button>
          </div>
        </div>
        <div className="p-4 space-y-3">
          {cart.length === 0 && <p className="text-center text-muted-foreground py-8">Keranjang kosong</p>}
          {cart.map((c) => (
            <div key={c.product.id} className="rounded-lg border p-3 animate-in fade-in-0 slide-in-from-right-3 duration-300 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-medium truncate">{c.product.name}</p>
                  <p className="text-sm text-muted-foreground">{fmt(c.product.price)}</p>
                </div>
                <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => removeFromCart(c.product.id)}><Trash2 className="h-3 w-3 text-destructive" /></Button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => updateQty(c.product.id, -1)}><Minus className="h-3 w-3" /></Button>
                  <span className="w-8 text-center text-sm font-medium">{c.qty}</span>
                  <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => updateQty(c.product.id, 1)}><Plus className="h-3 w-3" /></Button>
                </div>
                <p className="font-semibold text-sm shrink-0">{fmt(c.qty * c.product.price)}</p>
              </div>
            </div>
          ))}

          <Card className="border-dashed">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm flex items-center gap-2"><History className="h-4 w-4" /> Hold Pesanan</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex gap-2">
                <Input placeholder="Nama hold (opsional)" value={holdName} onChange={(e) => setHoldName(e.target.value)} />
                <Button type="button" variant="outline" onClick={saveHoldOrder}><Save className="h-4 w-4" /></Button>
              </div>
              <div className="space-y-2 max-h-40 overflow-auto pr-1">
                {holdOrders.length === 0 && <p className="text-xs text-muted-foreground">Belum ada pesanan yang disimpan.</p>}
                {holdOrders.map((order) => (
                  <div key={order.id} className="rounded-md border p-2 text-xs space-y-1">
                    <p className="font-medium truncate">{order.name}</p>
                    <p className="text-muted-foreground">{new Date(order.createdAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })} · {order.cart.length} item</p>
                    <div className="flex gap-2">
                      <Button type="button" size="sm" className="h-7 flex-1" onClick={() => restoreHoldOrder(order)}>
                        <Play className="h-3.5 w-3.5 mr-1" /> Muat
                      </Button>
                      <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => removeHoldOrder(order.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="border-t p-4 space-y-3 bg-muted/20">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1 col-span-2">
              <Label className="text-xs">Nama Pelanggan (opsional)</Label>
              <Input placeholder="Contoh: Budi" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Diskon (%)</Label>
              <div className="relative">
                <Percent className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="number"
                  min={0}
                  max={99}
                  className="pl-7"
                  value={discountPercent}
                  onChange={(e) => setDiscountPercent(Math.min(99, Math.max(0, Number(e.target.value) || 0)))}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Pajak (%)</Label>
              <Input
                type="number"
                min={0}
                max={30}
                value={taxPercent}
                onChange={(e) => setTaxPercent(Math.min(30, Math.max(0, Number(e.target.value) || 0)))}
              />
            </div>
          </div>

          {paymentMethod === "Tunai" && (
            <div className="space-y-1">
              <Label className="text-xs">Uang Bayar</Label>
              <Input
                type="number"
                min={0}
                placeholder="Masukkan nominal bayar"
                value={cashAmount || ""}
                onChange={(e) => setCashAmount(Number(e.target.value) || 0)}
              />
            </div>
          )}

          <Separator />

          <div className="space-y-1 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span>{fmt(subtotal)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Diskon</span><span>- {fmt(discountAmount)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Pajak</span><span>+ {fmt(taxAmount)}</span></div>
            <div className="flex justify-between text-lg font-bold"><span>Total</span><span>{fmt(total)}</span></div>
            {paymentMethod === "Tunai" && (
              <div className="flex justify-between text-primary font-semibold"><span>Kembalian</span><span>{fmt(change)}</span></div>
            )}
          </div>

          <Button className="w-full" size="lg" disabled={!canProcess} onClick={processOrder}>
            {processing ? "Memproses..." : "PESAN"}
          </Button>
          {paymentMethod === "Tunai" && cashAmount > 0 && cashAmount < total && (
            <p className="text-xs text-destructive text-center">Nominal bayar masih kurang.</p>
          )}
        </div>
      </div>

      <div className="w-full border-t bg-card/70 p-4 2xl:hidden">
        <h3 className="text-sm font-semibold mb-2">Transaksi Terakhir Hari Ini</h3>
        <div className="grid grid-cols-2 gap-2">
          {todayTransactions.slice(0, 4).map((tx) => (
            <Card key={tx.id} className="animate-in fade-in-0 zoom-in-95 duration-300">
              <CardContent className="p-3">
                <p className="text-xs text-muted-foreground">{new Date(tx.created_at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</p>
                <p className="text-sm font-semibold">{fmt(tx.total_amount)}</p>
                <Badge variant={tx.payment_method === "QRIS" ? "default" : "secondary"} className="mt-1 text-[10px]">{tx.payment_method}</Badge>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      {/* Receipt Dialog */}
      {lastTx && showReceipt && <Receipt data={lastTx} onClose={() => setShowReceipt(false)} />}

      {/* QRIS Modal */}
      {lastTx && showQris && (
        <QrisModal
          data={lastTx}
          onClose={() => { setShowQris(false); setShowReceipt(true); }}
        />
      )}

      <Dialog open={openShiftDialog} onOpenChange={setOpenShiftDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Buka Shift Kasir</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Modal awal kas</Label>
              <Input type="number" min={0} value={openingCash || ""} onChange={(e) => setOpeningCash(Number(e.target.value) || 0)} />
            </div>
            <Button onClick={openShift} disabled={shiftProcessing} className="w-full">{shiftProcessing ? "Memproses..." : "Mulai Shift"}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={closeShiftDialog} onOpenChange={setCloseShiftDialog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Tutup Shift Kasir</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Kas akhir aktual</Label>
              <Input type="number" min={0} value={closingCash || ""} onChange={(e) => setClosingCash(Number(e.target.value) || 0)} />
            </div>
            <div className="space-y-1">
              <Label>Catatan (opsional)</Label>
              <Input value={shiftNote} onChange={(e) => setShiftNote(e.target.value)} placeholder="Catatan selisih kas / operasional" />
            </div>
            <Button onClick={closeShift} disabled={shiftProcessing} className="w-full">{shiftProcessing ? "Memproses..." : "Konfirmasi Tutup Shift"}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
