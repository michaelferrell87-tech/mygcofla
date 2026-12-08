import "./globals.css";
import Link from "next/link";
import type { ReactNode } from "react";
import { getDb } from "@/db/client";
import { currentActor, devSignInAllowed } from "@/lib/auth";

export const metadata = { title: "MyGCOFLA", description: "Golf Cars of Louisiana: carts, sales close, owners and floor plan" };
export const dynamic = "force-dynamic";

export default async function Layout({ children }: { children: ReactNode }) {
  const actor = await currentActor(await getDb());
  return (
    <html lang="en">
      <body>
        <header>
          <strong>MyGCOFLA</strong>
          <Link href="/">Home</Link>
          <Link href="/units">Carts</Link>
          <Link href="/intake">Intake</Link>
          <Link href="/floorplan">Floor plan</Link>
          <Link href="/commission">Commission</Link>
          {actor?.role === "owner" && <Link href="/lightspeed">Lightspeed</Link>}
          <span className="who">{actor ? `${actor.name} (${actor.role})` : "Not signed in"}{devSignInAllowed() ? <> · <Link href="/dev">switch</Link></> : actor ? <form action="/api/auth/logout" method="post" style={{ display: "inline" }}> <button>Lock</button></form> : <> · <Link href="/signin">sign in</Link></>}</span>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
