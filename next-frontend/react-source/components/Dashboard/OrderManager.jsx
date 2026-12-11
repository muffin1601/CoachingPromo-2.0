import React, { useState, useEffect, useMemo } from "react";
import { notify } from "@/components/ui/admin";
import { useConfirm } from "@/components/ui";
import axios from "./adminHttp";
import { Search, AlertCircle, ShoppingCart, CheckCircle2 } from "lucide-react";
import { authConfig, formatDate } from "./adminApi";

const FILTERS = ["All", "Unpaid", "To deliver", "Delivered"];
const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL || "";

const OrderManager = () => {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState("All");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(null);
  const [confirm, confirmDialog] = useConfirm();

  const fetchOrders = async () => {
    try {
      const { data } = await axios.get(`${apiBase}/api/orders`, authConfig());
      setOrders(Array.isArray(data) ? data : []);
      setError(null);
    } catch (err) {
      setError(err.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  const handleDeliver = async (id) => {
    const ok = await confirm({ title: "Mark this order as delivered?", message: "The customer's order will move to Delivered. Do this only after the shipment has reached them.", confirmLabel: "Mark delivered", tone: "primary" });
    if (!ok) return;
    setBusy(id);
    try {
      await axios.put(`${apiBase}/api/orders/${id}/deliver`, {}, authConfig());
      await fetchOrders();
      notify.success("Order marked as delivered");
    } catch {
      notify.error("Error marking as delivered");
    } finally {
      setBusy(null);
    }
  };

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return orders.filter((order) => {
      if (filter === "Unpaid" && order.isPaid) return false;
      if (filter === "To deliver" && order.isDelivered) return false;
      if (filter === "Delivered" && !order.isDelivered) return false;
      return !term || [order._id, order.user?.name, order.user?.email].some((value) => String(value || "").toLowerCase().includes(term));
    });
  }, [orders, filter, query]);

  if (loading) return <section className="admin-card admin-panel"><p className="admin-muted admin-state">Loading orders…</p></section>;
  if (error) return <div className="admin-alert" role="alert"><AlertCircle size={18} aria-hidden="true" /> {error}</div>;

  return (
    <section className="admin-card admin-panel">
      <div className="admin-toolbar">
        <div className="admin-tabs" role="tablist" aria-label="Filter orders">
          {FILTERS.map((value) => <button key={value} type="button" role="tab" aria-selected={filter === value} className={`admin-tab${filter === value ? " is-active" : ""}`} onClick={() => setFilter(value)}>{value}</button>)}
        </div>
        <label className="admin-search">
          <Search size={16} aria-hidden="true" />
          <span className="ds-sr-only">Search orders</span>
          <input type="search" placeholder="Search order ID or customer" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
      </div>

      {visible.length === 0 ? (
        <div className="admin-empty"><ShoppingCart size={32} aria-hidden="true" /><p>{orders.length ? "No orders match these filters." : "No orders yet."}</p></div>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Order</th><th>Customer</th><th>Date</th><th className="admin-num">Total</th><th>Payment</th><th>Delivery</th><th><span className="ds-sr-only">Actions</span></th></tr></thead>
            <tbody>
              {visible.map((order) => (
                <tr key={order._id}>
                  <td><code title={order._id}>#{order._id.slice(-8).toUpperCase()}</code></td>
                  <td><strong>{order.user?.name || "—"}</strong>{order.user?.email && <span className="admin-sub">{order.user.email}</span>}</td>
                  <td>{formatDate(order.createdAt)}</td>
                  <td className="admin-num">₹{Number(order.totalPrice || 0).toLocaleString("en-IN")}</td>
                  <td>{order.isPaid ? <span className="admin-badge admin-badge--closed">Paid · {formatDate(order.paidAt)}</span> : <span className="admin-badge admin-badge--danger">Unpaid</span>}</td>
                  <td>{order.isDelivered ? <span className="admin-badge admin-badge--closed">Delivered · {formatDate(order.deliveredAt)}</span> : <span className="admin-badge admin-badge--new">Pending</span>}</td>
                  <td>
                    {!order.isDelivered && (
                      <button type="button" className="admin-btn admin-btn--primary admin-btn--sm" disabled={busy === order._id} onClick={() => handleDeliver(order._id)}>
                        <CheckCircle2 size={15} aria-hidden="true" /> {busy === order._id ? "Saving…" : "Mark delivered"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {confirmDialog}
    </section>
  );
};

export default OrderManager;
