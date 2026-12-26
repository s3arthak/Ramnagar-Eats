import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { useToast } from "../context/ToastContext";

interface Banner {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  deepLinkUrl: string;
  isActive: boolean;
  lastPushedAt: string | null;
  totalPushes: number;
  createdAt: string;
}
interface Quota {
  usedToday: number;
  limit: number;
  remainingToday: number;
  resetsAt: string;
}

const EMPTY_FORM = { title: "", description: "", deepLinkUrl: "", pushNow: false };

export function NotificationsPage() {
  const { push } = useToast();
  const [banners, setBanners] = useState<Banner[]>([]);
  const [quota, setQuota] = useState<Quota | null>(null);
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(EMPTY_FORM);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await api.get<{ banners: Banner[]; quota: Quota }>("/restaurant/notifications");
      setBanners(data.banners);
      setQuota(data.quota);
      setNotice("");
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not load notifications");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function saveBanner() {
    if (!form.title.trim() || !form.description.trim()) {
      setNotice("Title and description are required.");
      return;
    }
    if (!editingId && !file) {
      setNotice("Choose a banner image.");
      return;
    }
    setSaving(true);
    setNotice("");
    try {
      if (editingId) {
        await api.patch(`/restaurant/notifications/${editingId}`, {
          title: form.title.trim(),
          description: form.description.trim(),
          deepLinkUrl: form.deepLinkUrl.trim() || undefined,
        });
        push("Banner updated", { tone: "success" });
      } else {
        const fd = new FormData();
        if (file) fd.append("file", file);
        fd.append("title", form.title.trim());
        fd.append("description", form.description.trim());
        if (form.deepLinkUrl.trim()) fd.append("deepLinkUrl", form.deepLinkUrl.trim());
        if (form.pushNow) fd.append("pushNow", "true");
        await api.upload("/restaurant/notifications", fd);
        push(form.pushNow ? "Banner created and pushed" : "Banner saved", { tone: "success" });
      }
      setForm(EMPTY_FORM);
      setFile(null);
      setEditingId(null);
      await load();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not save banner");
    } finally {
      setSaving(false);
    }
  }

  async function pushBanner(banner: Banner) {
    if (!window.confirm(`Push "${banner.title}" to all users? ${quota?.remainingToday ?? 0} of ${quota?.limit ?? 5} pushes remaining today.`)) return;
    try {
      await api.post(`/restaurant/notifications/${banner.id}/push`);
      push("Push queued", { tone: "success" });
      await load();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not push banner");
    }
  }

  async function deleteBanner(banner: Banner) {
    if (!window.confirm(`Delete "${banner.title}"? This cannot be undone.`)) return;
    try {
      await api.delete(`/restaurant/notifications/${banner.id}`);
      push("Banner deleted", { tone: "success" });
      await load();
    } catch (caught) {
      setNotice(caught instanceof Error ? caught.message : "Could not delete banner");
    }
  }

  function editBanner(banner: Banner) {
    setEditingId(banner.id);
    setForm({ title: banner.title, description: banner.description, deepLinkUrl: banner.deepLinkUrl, pushNow: false });
    setFile(null);
  }

  if (loading) return <p className="notice">Loading notifications…</p>;

  return (
    <>
      <header>
        <div>
          <p className="eyebrow">PROMOTIONS</p>
          <h1>Notifications</h1>
        </div>
      </header>
      {notice && <p className="notice">{notice}</p>}

      {quota && (
        <section className="notification-card" style={{ marginBottom: 16, padding: 16, border: "1px solid var(--gray-200)", borderRadius: 12 }}>
          <p style={{ fontWeight: 800, marginBottom: 6 }}>Daily push quota</p>
          <div style={{ height: 8, background: "var(--gray-200)", borderRadius: 999, overflow: "hidden", marginBottom: 6 }}>
            <div style={{ width: `${(quota.usedToday / quota.limit) * 100}%`, height: "100%", background: "var(--accent, #173b35)" }} />
          </div>
          <small>{quota.usedToday} of {quota.limit} pushes used today · {quota.remainingToday} remaining · resets {new Date(quota.resetsAt).toLocaleString()}</small>
        </section>
      )}

      <section className="service-area-form" style={{ marginBottom: 24 }}>
        <div className="service-area-intro">
          <h3>{editingId ? "Edit banner" : "Create banner"}</h3>
          <p>Upload a promotional banner (JPEG/PNG/WebP, max 5 MB). It is compressed to WebP automatically.</p>
        </div>
        <div className="form-grid">
          {!editingId && (
            <label className="wide">
              Banner image (recommended 1024 × 512 px, 2:1)
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
          )}
          <label className="wide">
            Title ({form.title.length}/60)
            <input value={form.title} maxLength={60} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Tonight's special" />
          </label>
          <label className="wide">
            Description ({form.description.length}/140)
            <textarea value={form.description} maxLength={140} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Order now from local kitchens." />
          </label>
          <label className="wide">
            Deep link (optional)
            <input value={form.deepLinkUrl} onChange={(e) => setForm({ ...form, deepLinkUrl: e.target.value })} placeholder="/restaurants or /restaurant/<id>" />
          </label>
          {!editingId && (
            <label className="wide checkbox-label">
              <input type="checkbox" checked={form.pushNow} onChange={(e) => setForm({ ...form, pushNow: e.target.checked })} />
              Save & push now
            </label>
          )}
        </div>

        <div className="notification-preview" aria-label="Notification preview" style={{ marginBottom: 12 }}>
          <small>PREVIEW</small>
          {preview && <img src={preview} alt="preview" style={{ width: "100%", borderRadius: 8, marginBottom: 8 }} />}
          <strong>{form.title.trim() || "Ramnagar Eats"}</strong>
          <p>{form.description.trim() || "Your message will appear here."}</p>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <button className="action accept" disabled={saving} onClick={() => void saveBanner()}>
            {saving ? "Saving…" : editingId ? "Update banner" : "Save banner"}
          </button>
          {editingId && (
            <button className="action" onClick={() => { setEditingId(null); setForm(EMPTY_FORM); setFile(null); }}>
              Cancel
            </button>
          )}
        </div>
      </section>

      <section>
        <div className="section-title">
          <div>
            <p className="eyebrow">SAVED LAYOUTS</p>
            <h2>Your banners</h2>
          </div>
        </div>
        {banners.length === 0 ? (
          <div className="empty"><p>No banners yet. Create one above.</p></div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 16 }}>
            {banners.map((b) => (
              <article key={b.id} style={{ border: "1px solid var(--gray-200)", borderRadius: 12, overflow: "hidden" }}>
                {b.imageUrl && <img src={b.imageUrl} alt={b.title} style={{ width: "100%", height: 140, objectFit: "cover" }} />}
                <div style={{ padding: 12 }}>
                  <strong>{b.title}</strong>
                  <p style={{ fontSize: 13, color: "var(--muted)", margin: "4px 0 8px" }}>{b.description}</p>
                  <small style={{ display: "block", marginBottom: 8 }}>
                    Pushes: {b.totalPushes} · Last pushed: {b.lastPushedAt ? new Date(b.lastPushedAt).toLocaleString() : "never"}
                  </small>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button className="action accept" disabled={(quota?.remainingToday ?? 0) <= 0} onClick={() => void pushBanner(b)}>
                      Push now
                    </button>
                    <button className="action" onClick={() => editBanner(b)}>Edit</button>
                    <button className="action reject" onClick={() => void deleteBanner(b)}>Delete</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}