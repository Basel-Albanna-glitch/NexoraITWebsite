import { Tickets } from "@/components/admin/Tickets";
import { requireAdmin } from "@/lib/admin-session";
import { sortTickets } from "@/lib/tickets";
import { getTickets } from "@/lib/tickets-store";

export const metadata = { title: "Tickets" };

export default async function TicketsPage({ searchParams }: PageProps<"/admin/tickets">) {
  const { lang } = await requireAdmin();
  const { id } = await searchParams;
  return <Tickets lang={lang} tickets={sortTickets(await getTickets())} openId={typeof id === "string" ? id : undefined} />;
}
