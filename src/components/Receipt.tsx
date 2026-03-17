import { useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, Printer, Store } from "lucide-react";
import jsPDF from "jspdf";

interface ReceiptData {
  id: string;
  items: { product: { name: string; price: number }; qty: number }[];
  total: number;
  method: string;
  date: string;
  cashierEmail?: string;
  amountPaid?: number;
  subtotal?: number;
  discountAmount?: number;
  taxAmount?: number;
  customerName?: string;
}

const fmt = (n: number) =>
  new Intl.NumberFormat("id-ID", { minimumFractionDigits: 0 }).format(n);

const fmtDateOnly = (d: string) => {
  const dt = new Date(d);
  return dt.toISOString().slice(0, 10);
};

const fmtTimeOnly = (d: string) => {
  const dt = new Date(d);
  return dt.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
};

const dashedLine = "- - - - - - - - - - - - - - - - - - - - - - - - - -";

export default function Receipt({ data, onClose }: { data: ReceiptData; onClose: () => void }) {
  const receiptRef = useRef<HTMLDivElement>(null);
  const totalQty = data.items.reduce((s, i) => s + i.qty, 0);
  const orderNo = data.id.slice(0, 8).toUpperCase();
  const cashier = data.cashierEmail?.split("@")[0] ?? "kasir";
  const amountPaid = data.amountPaid ?? data.total;
  const subtotal = data.subtotal ?? data.total;
  const discount = data.discountAmount ?? 0;
  const tax = data.taxAmount ?? 0;
  const change = amountPaid - data.total;
  const customer = data.customerName?.trim() || "Umum";

  const printReceipt = () => {
    if (!receiptRef.current) return;

    const printWindow = window.open("", "_blank", "width=420,height=720");
    if (!printWindow) return;

    const receiptHtml = receiptRef.current.outerHTML;
    printWindow.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>Print Struk ${orderNo}</title>
          <style>
            body {
              margin: 0;
              padding: 16px;
              background: #ffffff;
              color: #111827;
              font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
            }
            @page {
              size: 80mm auto;
              margin: 4mm;
            }
          </style>
        </head>
        <body>${receiptHtml}</body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
    printWindow.close();
  };

  const downloadPDF = () => {
    const doc = new jsPDF({ unit: "mm", format: [80, 180] });
    const x = 5;
    const right = 75;
    let y = 8;
    const lh = 4.5;

    // Header
    doc.setFontSize(12);
    doc.setFont("helvetica", "bold");
    doc.text("Toko Saya", 40, y, { align: "center" });
    y += lh + 1;
    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    doc.text("Jl. Contoh Alamat No. 1", 40, y, { align: "center" });
    y += lh;
    doc.text("No. Telp 08xxxxxxxxxx", 40, y, { align: "center" });
    y += lh + 3;

    // Dashed
    doc.setFontSize(6);
    doc.text(dashedLine, 40, y, { align: "center" });
    y += lh + 1;

    // Date & Cashier
    doc.setFontSize(7);
    doc.text(fmtDateOnly(data.date), x, y);
    doc.text(cashier, right, y, { align: "right" });
    y += lh;
    doc.text(fmtTimeOnly(data.date), x, y);
    y += lh + 1;

    doc.text(`Pelanggan: ${customer}`, x, y);
    y += lh;

    doc.text(`No. ${orderNo}`, x, y);
    y += lh + 2;

    // Dashed
    doc.setFontSize(6);
    doc.text(dashedLine, 40, y, { align: "center" });
    y += lh + 1;

    // Items
    doc.setFontSize(7);
    data.items.forEach((item, i) => {
      doc.setFont("helvetica", "bold");
      doc.text(`${i + 1}. ${item.product.name}`, x, y);
      y += lh;
      doc.setFont("helvetica", "normal");
      doc.text(`  ${item.qty} x ${fmt(item.product.price)}`, x, y);
      doc.text(`Rp ${fmt(item.qty * item.product.price)}`, right, y, { align: "right" });
      y += lh + 1;
    });

    // Dashed
    doc.setFontSize(6);
    doc.text(dashedLine, 40, y, { align: "center" });
    y += lh + 2;

    // Totals
    doc.setFontSize(7);
    doc.text(`Total QTY : ${totalQty}`, x, y);
    y += lh + 2;

    doc.text("Sub Total", x, y);
    doc.text(`Rp ${fmt(subtotal)}`, right, y, { align: "right" });
    y += lh;

    if (discount > 0) {
      doc.text("Diskon", x, y);
      doc.text(`- Rp ${fmt(discount)}`, right, y, { align: "right" });
      y += lh;
    }

    if (tax > 0) {
      doc.text("Pajak", x, y);
      doc.text(`+ Rp ${fmt(tax)}`, right, y, { align: "right" });
      y += lh;
    }

    doc.setFontSize(9);
    doc.setFont("helvetica", "bold");
    doc.text("Total", x, y);
    doc.text(`Rp ${fmt(data.total)}`, right, y, { align: "right" });
    y += lh + 1;

    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    doc.text(`Bayar (${data.method})`, x, y);
    doc.text(`Rp ${fmt(amountPaid)}`, right, y, { align: "right" });
    y += lh;
    doc.text("Kembali", x, y);
    doc.text(`Rp ${fmt(change >= 0 ? change : 0)}`, right, y, { align: "right" });
    y += lh + 4;

    // Footer
    doc.setFontSize(8);
    doc.text("Terimakasih Telah Berbelanja", 40, y, { align: "center" });

    doc.save(`struk-${orderNo}.pdf`);
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-xs p-0 overflow-hidden">
        <DialogHeader className="sr-only">
          <DialogTitle>Struk Pembayaran</DialogTitle>
        </DialogHeader>

        {/* Receipt body */}
        <div ref={receiptRef} className="bg-gradient-to-b from-white to-slate-50 text-black font-mono text-xs px-6 py-6 space-y-0">
          {/* Store Header */}
          <div className="text-center space-y-1 pb-3 border-b border-dashed border-slate-300">
            <div className="flex justify-center">
              <Store className="h-10 w-10" strokeWidth={1.5} />
            </div>
            <p className="text-sm font-bold mt-2">Toko Saya</p>
            <p className="text-[10px] leading-tight">
              Jl. Contoh Alamat No. 1<br />
              No. Telp 08xxxxxxxxxx
            </p>
          </div>

          {/* Dashed line */}
          <p className="text-center text-[10px] tracking-tighter text-slate-400 py-1 select-none">
            {dashedLine}
          </p>

          {/* Date & Cashier */}
          <div className="py-1 space-y-0.5">
            <div className="flex justify-between">
              <span>{fmtDateOnly(data.date)}</span>
              <span>{cashier}</span>
            </div>
            <div className="flex justify-between">
              <span>{fmtTimeOnly(data.date)}</span>
            </div>
            <div className="flex justify-between">
              <span>Pelanggan</span>
              <span className="font-bold">{customer}</span>
            </div>
            <p className="pt-1">No. {orderNo}</p>
          </div>

          {/* Dashed line */}
          <p className="text-center text-[10px] tracking-tighter text-slate-400 py-1 select-none">
            {dashedLine}
          </p>

          {/* Items */}
          <div className="py-1 space-y-2">
            {data.items.map((item, i) => (
              <div key={i}>
                <p className="font-bold">
                  {i + 1}. {item.product.name}
                </p>
                <div className="flex justify-between pl-3">
                  <span>
                    {item.qty} x {fmt(item.product.price)}
                  </span>
                  <span>Rp {fmt(item.qty * item.product.price)}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Dashed line */}
          <p className="text-center text-[10px] tracking-tighter text-slate-400 py-1 select-none">
            {dashedLine}
          </p>

          {/* Totals */}
          <div className="py-2 space-y-1">
            <p>Total QTY : {totalQty}</p>

            <div className="flex justify-between pt-2">
              <span>Sub Total</span>
              <span>Rp {fmt(subtotal)}</span>
            </div>
            {discount > 0 && (
              <div className="flex justify-between">
                <span>Diskon</span>
                <span>- Rp {fmt(discount)}</span>
              </div>
            )}
            {tax > 0 && (
              <div className="flex justify-between">
                <span>Pajak</span>
                <span>+ Rp {fmt(tax)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-sm">
              <span>Total</span>
              <span>Rp {fmt(data.total)}</span>
            </div>
            <div className="flex justify-between">
              <span>Bayar ({data.method})</span>
              <span>Rp {fmt(amountPaid)}</span>
            </div>
            <div className="flex justify-between">
              <span>Kembali</span>
              <span>Rp {fmt(change >= 0 ? change : 0)}</span>
            </div>
          </div>

          {/* Footer */}
          <div className="pt-4 pb-1 text-center space-y-1">
            <p className="text-[11px] font-bold">Terima kasih sudah belanja!</p>
            <p className="text-[10px] text-slate-500">Simpan struk ini untuk penukaran/refund</p>
          </div>
        </div>

        {/* Download button */}
        <div className="px-4 pb-4 grid grid-cols-2 gap-2">
          <Button onClick={printReceipt} variant="outline" className="w-full gap-2">
            <Printer className="h-4 w-4" /> Print
          </Button>
          <Button onClick={downloadPDF} className="w-full gap-2">
            <Download className="h-4 w-4" /> PDF
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
