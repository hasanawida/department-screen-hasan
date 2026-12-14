import { NextRequest, NextResponse } from "next/server";
import { requireFullAdmin, serviceClient } from "@/lib/admin-users-server";

export async function POST(req: NextRequest) {
  const me = await requireFullAdmin();
  if (!me.ok) return me.response;
  const user = me.user;

  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY לא מוגדר" }, { status: 500 });
  }

  const { email, alsoDeleteAuth } = (await req.json()) as {
    email?: string;
    alsoDeleteAuth?: boolean;
  };
  const normalized = (email || "").trim().toLowerCase();
  if (!normalized) return NextResponse.json({ error: "חסר אימייל" }, { status: 400 });

  // הגן מפני מחיקת עצמך
  if (user.email?.toLowerCase() === normalized) {
    return NextResponse.json({ error: "לא ניתן למחוק את עצמך" }, { status: 400 });
  }

  // הסר מטבלת admins (גורם לחסימה מיידית ב-middleware)
  const { error: delErr } = await admin.from("admins").delete().eq("email", normalized);
  if (delErr) return NextResponse.json({ error: delErr.message }, { status: 500 });

  // אופציונלי — מחיקת חשבון ה-auth לגמרי
  if (alsoDeleteAuth) {
    const { data: users, error: listErr } = await admin.auth.admin.listUsers();
    if (!listErr && users?.users) {
      const match = users.users.find((u) => u.email?.toLowerCase() === normalized);
      if (match) await admin.auth.admin.deleteUser(match.id);
    }
  }

  return NextResponse.json({ ok: true });
}
