import { useEffect, useState } from "react";
import { Link } from "react-router";
import QRCode from "qrcode";
import { Printer, ExternalLink, Copy, Download } from "lucide-react";
import { toast } from "sonner";
import { USE_MOCKS } from "@/api/client";
import { downloadQrStandeePdf, useRule, useShop } from "@/api/hooks";
import { PageHeader, Logo } from "@/components/layout/Brand";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { toastError } from "@/lib/errors";

export function joinUrl(slug: string) {
  const base = window.location.href.split("#")[0].replace(/\/app.*$/, "");
  return import.meta.env.MODE === "preview" ? `${base}#/c/${slug}/join` : `${window.location.origin}/c/${slug}/join`;
}

export default function QrStandee() {
  const { data: shop } = useShop(); const { data: rule } = useRule();
  const [svg, setSvg] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const url = shop ? joinUrl(shop.slug) : "";
  useEffect(() => { if (url) QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#0f3d2e" } }).then(setSvg); }, [url]);

  const onDownloadPdf = async () => {
    if (USE_MOCKS) {
      toast.info("PDF download runs on the backend — use Print in demo mode");
      return;
    }
    setPdfBusy(true);
    try {
      const blob = await downloadQrStandeePdf();
      const objUrl = URL.createObjectURL(blob);
      const a = Object.assign(document.createElement("a"), {
        href: objUrl,
        download: `qr-standee-${shop?.slug || "shop"}.pdf`,
      });
      a.click();
      setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
    } catch (err) {
      toastError(err);
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="QR standee" description="Customers scan to join — no app needed"
        actions={<>
          <Button variant="outline" onClick={() => { navigator.clipboard?.writeText(url).then(() => toast.success("Link copied"), () => toast.error("Copy blocked")); }}><Copy /> Copy link</Button>
          <Button variant="outline" asChild><Link to={`/c/${shop?.slug}/join`} target="_blank"><ExternalLink /> Open join page</Link></Button>
          <Button variant="outline" disabled={!shop || pdfBusy} onClick={onDownloadPdf}><Download /> {pdfBusy ? "Downloading…" : "Download PDF"}</Button>
          <Button onClick={() => window.print()}><Printer /> Print</Button>
        </>} />
      <Card className="mx-auto max-w-sm print:border-0 print:shadow-none">
        <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
          {shop?.logo_url ? (
            <img src={shop.logo_url} alt={`${shop.name} logo`} className="size-16 rounded-xl border object-cover" />
          ) : (
            <Logo />
          )}
          <h2 className="text-2xl font-extrabold">{shop?.name}</h2>
          <p className="text-lg font-semibold text-primary">Scan to join our rewards</p>
          <div className="w-56 rounded-xl border-4 border-primary/20 p-2 [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
          <p className="text-sm">Get <b>{rule?.welcome_bonus ?? 0} bonus points</b> today · {rule?.points_per_100_rupees} points on every ₹100</p>
          <p className="text-xs text-muted-foreground">Points on WhatsApp · Reply STOP anytime</p>
        </CardContent>
      </Card>
      <p className="mt-4 text-center text-xs text-muted-foreground">Download an A5 PDF standee directly from the API or print from your browser.</p>
    </>
  );
}
