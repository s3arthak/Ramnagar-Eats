import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { timeAgo } from "../lib/format";
import { useToast } from "../context/ToastContext";

interface Reply {
  id: string;
  authorRole: "CUSTOMER" | "RESTAURANT" | "ADMIN";
  message: string;
  createdAt: string;
}

interface Ticket {
  id: string;
  customerName: string;
  orderNumber: string;
  subject: string;
  message: string;
  status: "OPEN" | "RESOLVED";
  replies: Reply[];
  createdAt: string;
}

export function HelpPage() {
  const { push } = useToast();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [replyText, setReplyText] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<{ tickets: Ticket[] }>("/help-tickets");
      setTickets(data.tickets);
      setNotice("");
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not load help tickets");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function sendReply(ticketId: string) {
    const text = (replyText[ticketId] ?? "").trim();
    if (!text) return;
    try {
      await api.post(`/help-tickets/${ticketId}/replies`, { message: text });
      setReplyText((prev) => ({ ...prev, [ticketId]: "" }));
      push("Reply sent", { tone: "success" });
      await load();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not send reply");
    }
  }

  async function setStatus(ticketId: string, status: "OPEN" | "RESOLVED") {
    try {
      await api.patch(`/help-tickets/${ticketId}/status`, { status });
      await load();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not update ticket");
    }
  }

  return (
    <>
      <header>
        <div>
          <p className="eyebrow">CUSTOMER SUPPORT</p>
          <h1>Help</h1>
        </div>
      </header>
      {notice && <p className="notice">{notice}</p>}
      {loading ? (
        <p className="muted">Loading…</p>
      ) : tickets.length === 0 ? (
        <p className="muted">No customer queries yet.</p>
      ) : (
        <section className="service-area-form help-tickets">
          {tickets.map((ticket) => (
            <article key={ticket.id} style={{ borderBottom: "1px solid var(--line, #eee)", paddingBottom: 16, marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <strong>{ticket.subject}</strong>
                  <p className="muted" style={{ margin: "4px 0" }}>
                    {ticket.customerName}
                    {ticket.orderNumber ? ` · ${ticket.orderNumber}` : ""} · {timeAgo(ticket.createdAt)}
                  </p>
                </div>
                <span className={`status ${ticket.status === "RESOLVED" ? "delivered" : "preparing"}`}>
                  {ticket.status === "RESOLVED" ? "Resolved" : "Open"}
                </span>
              </div>
              <p>{ticket.message}</p>
              {ticket.replies.length > 0 && (
                <div style={{ margin: "8px 0" }}>
                  {ticket.replies.map((reply) => (
                    <p key={reply.id} style={{ margin: "4px 0" }}>
                      <strong>{reply.authorRole === "CUSTOMER" ? ticket.customerName : reply.authorRole === "RESTAURANT" ? "You" : "Admin"}</strong>: {reply.message}
                      <span className="muted"> · {timeAgo(reply.createdAt)}</span>
                    </p>
                  ))}
                </div>
              )}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                <input
                  style={{ flex: 1, minWidth: 200 }}
                  placeholder="Write a reply"
                  value={replyText[ticket.id] ?? ""}
                  onChange={(e) => setReplyText((prev) => ({ ...prev, [ticket.id]: e.target.value }))}
                />
                <button className="action accept" onClick={() => void sendReply(ticket.id)}>Reply</button>
                <button className="action" onClick={() => void setStatus(ticket.id, ticket.status === "OPEN" ? "RESOLVED" : "OPEN")}>
                  {ticket.status === "OPEN" ? "Mark resolved" : "Reopen"}
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
    </>
  );
}