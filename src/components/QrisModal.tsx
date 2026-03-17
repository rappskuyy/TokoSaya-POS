/**
 * QRIS DUMMY - Simulasi QR Code pembayaran
 *
 * ===== CARA KERJA QRIS DUMMY INI =====
 * 1. QR Code dibuat menggunakan library `qrcode.react`
 * 2. Data yang di-encode ke QR: info transaksi (ID, total, metode)
 * 3. Ini BUKAN payment gateway sungguhan — hanya simulasi visual
 *
 * ===== CARA INTEGRASI QRIS ASLI =====
 * Untuk integrasi QRIS sungguhan, Anda perlu:
 * 1. Daftar ke payment gateway (Midtrans, Xendit, DOKU, dll)
 * 2. Dapatkan API key dari dashboard mereka
 * 3. Buat Edge Function untuk memanggil API payment gateway
 * 4. Payment gateway akan mengembalikan QR string resmi
 * 5. Tampilkan QR string tersebut menggunakan qrcode.react
 * 6. Polling status pembayaran via webhook atau API
 *
 * Contoh alur Midtrans:
 *   Frontend → Edge Function → Midtrans API (create charge, type: "gopay")
 *   Midtrans → return QR URL → Frontend tampilkan QR
 *   User scan → Midtrans kirim webhook → Edge Function update status transaksi
 */

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { QRCodeSVG } from "qrcode.react";

interface QrisData {
  id: string;
  total: number;
  method: string;
  date: string;
}

const fmt = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", minimumFractionDigits: 0 }).format(n);

export default function QrisModal({ data, onClose }: { data: QrisData; onClose: () => void }) {
  // Data dummy yang di-encode ke QR
  const qrValue = JSON.stringify({
    merchant: "TOKO SAYA",
    transaction_id: data.id,
    amount: data.total,
    currency: "IDR",
    timestamp: data.date,
  });

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-sm text-center">
        <DialogHeader><DialogTitle>Pembayaran QRIS</DialogTitle></DialogHeader>
        <div className="flex flex-col items-center space-y-4 py-4">
          <div className="rounded-xl border-2 border-primary/20 bg-white p-4">
            <QRCodeSVG value={qrValue} size={200} level="H" includeMargin />
          </div>
          <div>
            <p className="text-2xl font-bold">{fmt(data.total)}</p>
            <p className="text-sm text-muted-foreground">Scan QR untuk membayar</p>
            <p className="text-xs text-muted-foreground mt-1">(Dummy — simulasi saja)</p>
          </div>
          <Button onClick={onClose} className="w-full">Selesai — Lihat Struk</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
