import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { HelpCircle, MessageSquare, Package } from "lucide-react";
import { api } from "../lib/api";
import { formatDateTime } from "../lib/format";
import type { Order } from "../lib/types";
import { useToast } from "../context/ToastContext";
import { EmptyState, ErrorState } from "../components/ui/StateViews";
import { Spinner } from "../components/ui/Skeleton";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";

interface Reply {
  id: string;
  authorRole: "CUSTOMER" | "RESTAURANT" | "ADMIN";
  message: string;
  createdAt: string;
}

interface Ticket {
  id: string;
  orderId: string | null;
  orderNumber: string;
  subject: string;
  message: string;
  status: "OPEN" | "RESOLVED";
  replies: Reply[];
  createdAt: string;
}

export function HelpPage() {
  const { push } = useToast();
  const [orders, setOrders] = useState<Order[]>([]);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [orderId, setOrderId] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [replyText, setReplyText] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [ordersData, ticketsData] = await Promise.all([
        api.get<{ orders: Order[] }>("/orders"),
        api.get<{ tickets: Ticket[] }>("/users/help-tickets"),
      ]);
      setOrders(ordersData.orders);
      setTickets(ticketsData.tickets);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load help data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!orderId) {
      push("Please select an order to ask about", { tone: "danger" });
      return;
    }
    if (!subject.trim() || !message.trim()) return;
    setSubmitting(true);
    try {
      const body: Record<string, unknown> = { subject: subject.trim(), message: message.trim() };
      if (orderId) body.orderId = orderId;
      await api.post("/users/help-tickets", body);
      push("Your query was sent", { tone: "success" });
      setSubject("");
      setMessage("");
      setOrderId("");
      await load();
    } catch (caught) {
      push(caught instanceof Error ? caught.message : "Could not send query", { tone: "danger" });
    } finally {
      setSubmitting(false);
    }
  }

  async function sendReply(ticketId: string) {
    const text = (replyText[ticketId] ?? "").trim();
    if (!text) return;
    try {
      await api.post(`/users/help-tickets/${ticketId}/replies`, { message: text });
      setReplyText((prev) => ({ ...prev, [ticketId]: "" }));
      await load();
    } catch (caught) {
      push(caught instanceof Error ? caught.message : "Could not send reply", { tone: "danger" });
    }
  }

  if (loading) return <Spinner label="Loading help…" />;
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <div className="content page help-page">
      <h1 className="page-title">Help & support</h1>
      <p className="muted">Ask a question about an order. Your query goes to the restaurant and our team.</p>

      <section className="profile-section">
        <h3>Ask a question</h3>
        <form className="profile-edit-form" onSubmit={(e) => void submit(e)}>
          <label>
            Order (optional)
            <select value={orderId} onChange={(e) => setOrderId(e.target.value)}>
              <option value="">General question</option>
              {orders.map((order) => (
                <option key={order.id} value={order.id}>
                  {order.orderNumber} · {order.restaurantName} · {formatDateTime(order.createdAt)}
                </option>
              ))}
            </select>
          </label>
          <Input label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Missing item" />
          <label>
            Message
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Describe your issue" rows={4} />
          </label>
          <Button type="submit" loading={submitting}>Send query</Button>
        </form>
      </section>

      <section className="profile-section">
        <h3>Your queries</h3>
        {tickets.length === 0 ? (
          <EmptyState icon={<HelpCircle size={30} />} title="No queries yet" copy="Your questions and replies will appear here." />
        ) : (
          <ul className="order-stack">
            {tickets.map((ticket) => (
              <li key={ticket.id} className="order-stack-card">
                <div className="order-stack-head">
                  <span className="order-stack-title">
                    <strong>{ticket.subject}</strong>
                    <small>
                      {ticket.orderNumber ? `${ticket.orderNumber} · ` : ""}
                      {formatDateTime(ticket.createdAt)}
                    </small>
                  </span>
                  <span className={`status ${ticket.status === "RESOLVED" ? "delivered" : "preparing"}`}>
                    {ticket.status === "RESOLVED" ? "Resolved" : "Open"}
                  </span>
                </div>
                <p>{ticket.message}</p>
                {ticket.replies.length > 0 && (
                  <ul className="order-stack-items">
                    {ticket.replies.map((reply) => (
                      <li key={reply.id}>
                        <strong>{reply.authorRole === "CUSTOMER" ? "You" : reply.authorRole === "RESTAURANT" ? "Restaurant" : "Support"}</strong>: {reply.message}
                        <small className="muted"> · {formatDateTime(reply.createdAt)}</small>
                      </li>
                    ))}
                  </ul>
                )}
                {ticket.status === "OPEN" && (
                  <div className="form-row">
                    <Input
                      label="Reply"
                      value={replyText[ticket.id] ?? ""}
                      onChange={(e) => setReplyText((prev) => ({ ...prev, [ticket.id]: e.target.value }))}
                    />
                    <Button type="button" onClick={() => void sendReply(ticket.id)}>Send</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="profile-links">
        <Link to="/orders">
          <Package size={18} /> My orders
        </Link>
        <Link to="/profile">
          <MessageSquare size={18} /> Profile
        </Link>
      </div>
    </div>
  );
}