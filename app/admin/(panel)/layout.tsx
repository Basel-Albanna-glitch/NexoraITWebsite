import { AdminShell } from "@/components/admin/AdminShell";
import { requireAdmin } from "@/lib/admin-session";
import { getMessages } from "@/lib/messages-store";
import { getTickets } from "@/lib/tickets-store";

export const dynamic = "force-dynamic";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const { lang } = await requireAdmin();
  const [messages, tickets] = await Promise.all([getMessages(), getTickets()]);
  const newCount = messages.filter((m) => m.status === "new").length;
  const openCount = tickets.filter((t) => t.status === "open").length;
  return <AdminShell lang={lang} newMessages={newCount} openTickets={openCount}>{children}</AdminShell>;
}
