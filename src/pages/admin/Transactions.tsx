import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Search, ReceiptText, Wallet, Landmark, Eye, Download, Undo2, Ban } from "lucide-react";

const fmt = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(n);
const fmtDate = (d: string) => new Date(d).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });

export default function Transactions() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [range, setRange] = useState<"all" | "today" | "week" | "month">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [actionDialog, setActionDialog] = useState<{ id: string; type: "void" | "refund" } | null>(null);
  const [reason, setReason] = useState("");

  const { data: transactions = [], isLoading } = useQuery({
    queryKey: ["admin-transactions"],
    queryFn: async () => {
      const { data, error } = await supabase.from("transactions").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const { data: detailItems = [] } = useQuery({
    queryKey: ["transaction-detail-items", selectedId],
    enabled: !!selectedId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transaction_items")
        .select("*")
        .eq("transaction_id", selectedId!)
        .order("product_name");
      if (error) throw error;
      return data;
    },
  });

  const filtered = useMemo(() => {
    const now = new Date();
    return transactions.filter((t) => {
      const txDate = new Date(t.created_at);
      const inRange =
        range === "all"
          ? true
          : range === "today"
            ? txDate.toISOString().slice(0, 10) === now.toISOString().slice(0, 10)
            : range === "week"
              ? now.getTime() - txDate.getTime() <= 7 * 24 * 60 * 60 * 1000
              : txDate.toISOString().slice(0, 7) === now.toISOString().slice(0, 7);

      const keyword = search.trim().toLowerCase();
      const searchable = `${t.id} ${t.payment_method} ${t.customer_name ?? ""} ${fmtDate(t.created_at)}`.toLowerCase();
      return inRange && (!keyword || searchable.includes(keyword));
    });
  }, [transactions, range, search]);

  const totalNominal = filtered.reduce((sum, t) => sum + Number(t.total_amount), 0);
  const qrisCount = filtered.filter((t) => t.payment_method === "QRIS").length;
  const cashCount = filtered.length - qrisCount;
  const paidCount = filtered.filter((t) => t.status === "paid").length;
  const refundedCount = filtered.filter((t) => t.status === "refunded").length;
  const voidCount = filtered.filter((t) => t.status === "void").length;

  const exportCsv = () => {
    const headers = ["ID", "Tanggal", "Pelanggan", "Metode", "Status", "Total", "Diskon", "Pajak", "Bayar", "Kembalian"];
    const rows = filtered.map((t) => [
      t.id,
      fmtDate(t.created_at),
      t.customer_name ?? "-",
      t.payment_method,
      t.status,
      t.total_amount,
      t.discount_amount,
      t.tax_amount,
      t.paid_amount,
      t.change_amount,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `laporan-transaksi-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const statusMutation = useMutation({
    mutationFn: async ({ id, type, reasonText }: { id: string; type: "void" | "refund"; reasonText: string }) => {
      const payload =
        type === "void"
          ? { status: "void", void_reason: reasonText }
          : { status: "refunded", refund_reason: reasonText, refunded_amount: 0 };

      const { error } = await supabase.from("transactions").update(payload).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Status transaksi diperbarui" });
      setActionDialog(null);
      setReason("");
      qc.invalidateQueries({ queryKey: ["admin-transactions"] });
    },
    onError: (e: Error) => {
      toast({ title: "Gagal update status", description: e.message, variant: "destructive" });
    },
  });

  return (
    <div className="space-y-4">
      <div className="animate-in fade-in-0 slide-in-from-top-2 duration-500">
        <h1 className="text-2xl font-bold">Riwayat Transaksi</h1>
        <p className="text-sm text-muted-foreground">Lacak transaksi, cek metode pembayaran, dan lihat detail item.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Total Transaksi</CardTitle></CardHeader>
          <CardContent className="text-2xl font-bold">{filtered.length}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Total Nominal</CardTitle></CardHeader>
          <CardContent className="text-2xl font-bold">{fmt(totalNominal)}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Komposisi Bayar</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            <div className="flex items-center justify-between"><span className="flex items-center gap-1 text-muted-foreground"><Wallet className="h-3.5 w-3.5" /> Tunai</span><span className="font-semibold">{cashCount}</span></div>
            <div className="flex items-center justify-between"><span className="flex items-center gap-1 text-muted-foreground"><Landmark className="h-3.5 w-3.5" /> QRIS</span><span className="font-semibold">{qrisCount}</span></div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Status Paid</CardTitle></CardHeader>
          <CardContent className="text-2xl font-bold">{paidCount}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Status Refund</CardTitle></CardHeader>
          <CardContent className="text-2xl font-bold">{refundedCount}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Status Void</CardTitle></CardHeader>
          <CardContent className="text-2xl font-bold">{voidCount}</CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" placeholder="Cari ID, metode, atau tanggal..." />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant={range === "all" ? "default" : "outline"} size="sm" onClick={() => setRange("all")}>Semua</Button>
          <Button variant={range === "today" ? "default" : "outline"} size="sm" onClick={() => setRange("today")}>Hari Ini</Button>
          <Button variant={range === "week" ? "default" : "outline"} size="sm" onClick={() => setRange("week")}>7 Hari</Button>
          <Button variant={range === "month" ? "default" : "outline"} size="sm" onClick={() => setRange("month")}>Bulan Ini</Button>
          <Button variant="outline" size="sm" className="gap-1" onClick={exportCsv}><Download className="h-3.5 w-3.5" /> Export CSV</Button>
        </div>
      </div>

      {isLoading ? <p className="text-muted-foreground">Memuat...</p> : (
        <div className="rounded-lg border bg-card animate-in fade-in-0 duration-500">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>Tanggal</TableHead>
                <TableHead>Pelanggan</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Metode</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Aksi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="font-mono text-xs">{t.id.slice(0, 8).toUpperCase()}</TableCell>
                  <TableCell>{fmtDate(t.created_at)}</TableCell>
                  <TableCell>{t.customer_name ?? "-"}</TableCell>
                  <TableCell className="text-right font-medium">{fmt(t.total_amount)}</TableCell>
                  <TableCell><Badge variant={t.payment_method === "QRIS" ? "default" : "secondary"}>{t.payment_method}</Badge></TableCell>
                  <TableCell>
                    <Badge variant={t.status === "paid" ? "default" : t.status === "void" ? "destructive" : "secondary"}>{t.status}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="sm" className="gap-1" onClick={() => setSelectedId(t.id)}>
                      <Eye className="h-3.5 w-3.5" /> Detail
                      </Button>
                      {t.status === "paid" && (
                        <>
                          <Button variant="ghost" size="sm" className="gap-1 text-amber-600" onClick={() => setActionDialog({ id: t.id, type: "void" })}>
                            <Ban className="h-3.5 w-3.5" /> Void
                          </Button>
                          <Button variant="ghost" size="sm" className="gap-1 text-blue-600" onClick={() => setActionDialog({ id: t.id, type: "refund" })}>
                            <Undo2 className="h-3.5 w-3.5" /> Refund
                          </Button>
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {filtered.length === 0 && <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8">Belum ada transaksi sesuai filter</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!selectedId} onOpenChange={(open) => !open && setSelectedId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><ReceiptText className="h-4 w-4" /> Detail Transaksi</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            {detailItems.length === 0 && <p className="text-sm text-muted-foreground">Tidak ada item untuk transaksi ini.</p>}
            {detailItems.map((item) => (
              <div key={item.id} className="flex items-center justify-between rounded-md border p-3 text-sm">
                <div>
                  <p className="font-medium">{item.product_name}</p>
                  <p className="text-xs text-muted-foreground">{item.quantity} x {fmt(item.price)}</p>
                </div>
                <p className="font-semibold">{fmt(item.quantity * item.price)}</p>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!actionDialog} onOpenChange={(open) => !open && setActionDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{actionDialog?.type === "void" ? "Void Transaksi" : "Refund Transaksi"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Alasan</Label>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Masukkan alasan" />
            </div>
            <Button
              className="w-full"
              disabled={!actionDialog || !reason.trim() || statusMutation.isPending}
              onClick={() => actionDialog && statusMutation.mutate({ id: actionDialog.id, type: actionDialog.type, reasonText: reason.trim() })}
            >
              {statusMutation.isPending ? "Memproses..." : "Simpan"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
