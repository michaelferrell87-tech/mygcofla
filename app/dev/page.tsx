import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { people } from "@/db/schema";
import { devSignInAllowed } from "@/lib/auth";

// Laptop and protected-preview only: switch which demo person you are, to see each role's screens.
async function switchTo(form: FormData) {
  "use server";
  if (!devSignInAllowed()) return;
  (await cookies()).set("dev_as", String(form.get("id")), { httpOnly: true, sameSite: "lax", path: "/" });
  redirect("/");
}

export default async function Dev() {
  if (!devSignInAllowed()) return <p>Not available here.</p>;
  const list = await (await getDb()).select().from(people);
  return (
    <div className="card">
      <h1>Sign in as</h1>
      {list.map((p) => <form key={p.id} action={switchTo}><input type="hidden" name="id" value={p.id} /><button>{p.name} ({p.role})</button></form>)}
    </div>
  );
}
