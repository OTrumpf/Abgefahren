import qrcode from "qrcode-generator";
import { useMemo } from "react";

export function QrCode({ url }: { url: string }) {
  const svg = useMemo(() => {
    try {
      const q = qrcode(0, "M");
      q.addData(url); q.make();
      return q.createSvgTag({ cellSize: 6, margin: 4, scalable: true });
    } catch { return ""; }
  }, [url]);
  if (!svg) return <div>QR-Code konnte nicht erzeugt werden.</div>;
  return <div role="img" aria-label="QR-Code mit dem Link auf diese App" style={{ display: "flex", justifyContent: "center" }}
    className="qr" dangerouslySetInnerHTML={{ __html: svg }} />;
}
