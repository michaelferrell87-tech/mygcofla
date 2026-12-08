import QRCode from "qrcode";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { units } from "@/db/schema";
import { currentActor } from "@/lib/auth";
import { ensureQr } from "@/lib/owner";

// The QR sticker. It opens /q/<code> on MyGCOFLA, never a third-party page, so the sticker outlives
// any vendor. Print on a 2x2 label; the code under the square lets someone type it in by hand.
export default async function Sticker({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await getDb();
  if (!(await currentActor(db))) return <p><a href="/signin">Sign in</a> first.</p>;
  const [u] = await db.select().from(units).where(eq(units.id, id));
  if (!u) notFound();
  const code = await ensureQr(db, u.id);
  const h = await headers();
  const base = process.env.APP_URL || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const url = `${base}/q/${code}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
  return (
    <div className="sticker">
      <div dangerouslySetInnerHTML={{ __html: svg }} style={{ width: "1.6in", height: "1.6in" }} />
      <p><b>Golf Cars of Louisiana</b></p>
      <p>Scan for manual, warranty and service</p>
      <p className="code">{code}</p>
      <p className="noprint muted">{u.serial}. Use your browser's Print (Ctrl+P) on a 2x2 label.</p>
    </div>
  );
}
