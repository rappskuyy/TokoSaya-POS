import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { Plus, Pencil, Trash2, Search, Package, AlertCircle, AlertTriangle, ScanLine } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";

type Product = Tables<"products">;

const fmt = (n: number) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(n);

const LOW_STOCK_THRESHOLD = 5;

export default function Products() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState({ name: "", price: "", stock: "", category: "Umum", barcode: "" });
  const [search, setSearch] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  const { data: products = [], isLoading } = useQuery({
    queryKey: ["products"],
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("*").order("name");
      if (error) throw error;
      return data;
    },
  });

  const filtered = products.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.category.toLowerCase().includes(search.toLowerCase()) ||
      (p.barcode ?? "").toLowerCase().includes(search.toLowerCase())
  );

  const lowStockProducts = products.filter((p) => p.stock > 0 && p.stock <= LOW_STOCK_THRESHOLD);
  const outOfStockProducts = products.filter((p) => p.stock === 0);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name,
        price: parseFloat(form.price),
        stock: parseInt(form.stock),
        category: form.category,
        barcode: form.barcode.trim() || null,
      };
      if (editing) {
        const { error } = await supabase.from("products").update(payload).eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("products").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["products"] });
      setOpen(false);
      setEditing(null);
      toast({ title: editing ? "✅ Produk diperbarui" : "✅ Produk ditambahkan" });
    },
    onError: (e: Error) => toast({ title: "Gagal menyimpan", description: e.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("products").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["products"] });
      toast({ title: "🗑️ Produk berhasil dihapus", description: `"${deleteTarget?.name}" telah dihapus dari daftar.` });
      setDeleteTarget(null);
    },
    onError: (e: Error) => {
      toast({
        title: "❌ Gagal menghapus produk",
        description: e.message.includes("violates foreign key")
          ? "Produk ini tidak bisa dihapus karena sudah pernah digunakan dalam transaksi. Anda bisa mengubah stok menjadi 0 sebagai gantinya."
          : e.message,
        variant: "destructive",
      });
      setDeleteTarget(null);
    },
  });

  const openAdd = () => {
    setEditing(null);
    setForm({ name: "", price: "", stock: "", category: "Umum", barcode: "" });
    setOpen(true);
  };
  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({ name: p.name, price: String(p.price), stock: String(p.stock), category: p.category, barcode: p.barcode ?? "" });
    setOpen(true);
  };

  const categories = [...new Set(products.map((p) => p.category))];

  return (
    <div className="space-y-6">
      {/* Low Stock Alert Banner */}
      {(lowStockProducts.length > 0 || outOfStockProducts.length > 0) && (
        <div className="space-y-3">
          {outOfStockProducts.length > 0 && (
            <div className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
              <div>
                <p className="text-sm font-semibold text-destructive">Stok Habis!</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {outOfStockProducts.length} produk kehabisan stok:{" "}
                  <span className="font-medium text-foreground">
                    {outOfStockProducts.map((p) => p.name).join(", ")}
                  </span>
                </p>
              </div>
            </div>
          )}
          {lowStockProducts.length > 0 && (
            <div className="flex items-start gap-3 rounded-lg border border-[hsl(40,80%,50%)]/30 bg-[hsl(40,80%,50%)]/5 p-4">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[hsl(40,80%,40%)]" />
              <div>
                <p className="text-sm font-semibold text-[hsl(40,80%,30%)]">Stok Hampir Habis</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {lowStockProducts.length} produk stoknya ≤ {LOW_STOCK_THRESHOLD}:{" "}
                  <span className="font-medium text-foreground">
                    {lowStockProducts.map((p) => `${p.name} (${p.stock})`).join(", ")}
                  </span>
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Manajemen Produk</h1>
          <p className="text-sm text-muted-foreground">
            {products.length} produk terdaftar · {categories.length} kategori
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button onClick={openAdd} className="gap-2 shadow-md">
              <Plus className="h-4 w-4" /> Tambah Produk
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{editing ? "Edit Produk" : "Tambah Produk Baru"}</DialogTitle>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveMutation.mutate();
              }}
              className="space-y-4"
            >
              <div className="space-y-2">
                <Label>Nama Produk</Label>
                <Input
                  placeholder="Masukkan nama produk..."
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Harga (Rp)</Label>
                  <Input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>Stok</Label>
                  <Input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={form.stock}
                    onChange={(e) => setForm({ ...form, stock: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Kategori</Label>
                <Input
                  placeholder="Contoh: Makanan, Minuman..."
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Barcode (opsional)</Label>
                <div className="relative">
                  <ScanLine className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Contoh: 899990000111"
                    className="pl-9"
                    value={form.barcode}
                    onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                  />
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? "Menyimpan..." : "Simpan Produk"}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Cari produk, kategori, atau barcode..."
          className="pl-10"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Product Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="animate-pulse">
              <CardContent className="p-6">
                <div className="h-4 w-2/3 rounded bg-muted" />
                <div className="mt-3 h-3 w-1/3 rounded bg-muted" />
                <div className="mt-4 h-6 w-1/2 rounded bg-muted" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-muted">
              <Package className="h-8 w-8 text-muted-foreground" />
            </div>
            <h3 className="text-lg font-semibold text-foreground">
              {search ? "Produk tidak ditemukan" : "Belum ada produk"}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {search ? `Tidak ada hasil untuk "${search}"` : "Mulai tambahkan produk pertama Anda"}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => (
            <Card
              key={p.id}
              className="group relative overflow-hidden transition-shadow hover:shadow-lg"
            >
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <Badge variant="secondary" className="mb-2 text-[10px] font-medium">
                      {p.category}
                    </Badge>
                    <h3 className="truncate text-base font-semibold text-foreground">{p.name}</h3>
                    <p className="mt-1 text-lg font-bold text-primary">{fmt(p.price)}</p>
                    {p.barcode && <p className="mt-1 text-[11px] text-muted-foreground">Barcode: {p.barcode}</p>}
                  </div>
                  <div className="flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(p)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive hover:text-destructive"
                      onClick={() => setDeleteTarget(p)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2">
                  {p.stock <= LOW_STOCK_THRESHOLD && p.stock > 0 ? (
                    <Badge variant="outline" className="gap-1 border-[hsl(40,80%,50%)] text-[hsl(40,80%,40%)]">
                      <AlertCircle className="h-3 w-3" /> Stok Menipis ({p.stock})
                    </Badge>
                  ) : p.stock === 0 ? (
                    <Badge variant="destructive" className="gap-1">
                      <AlertCircle className="h-3 w-3" /> Habis
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-muted-foreground">
                      Stok: {p.stock}
                    </Badge>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus Produk?</AlertDialogTitle>
            <AlertDialogDescription>
              Anda yakin ingin menghapus <span className="font-semibold text-foreground">"{deleteTarget?.name}"</span>?
              {"\n"}Tindakan ini tidak dapat dibatalkan.
              {deleteTarget && deleteTarget.stock > 0 && (
                <span className="mt-2 block text-xs text-destructive">
                  ⚠️ Produk ini masih memiliki {deleteTarget.stock} stok tersisa.
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? "Menghapus..." : "Ya, Hapus"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
