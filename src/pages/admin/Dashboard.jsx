import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Boxes,
  DollarSign,
  FileBarChart,
  Package,
  Plus,
  ShoppingBag,
  Tag,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { adminService } from '../../services/adminService';
import { formatCurrency, formatDate } from '../../utils/formatters';
import StatCard from '../../components/admin/StatCard';
import SalesChart from '../../components/admin/SalesChart';

const PERIODS = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'annual', label: 'Annual' },
];

export default function Dashboard({ analyticsOnly = false }) {
  const { hasPermission } = useAdminAuth();
  const [period, setPeriod] = useState('monthly');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    adminService
      .getDashboard(period)
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        if (active) setData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [period]);

  if (loading || !data) {
    return (
      <div className="admin-panel">
        <div className="skeleton-shimmer" style={{ height: 280, borderRadius: 'var(--radius-sm)' }} />
      </div>
    );
  }

  const { kpis, salesSeries, topProducts, topCategories, lowStockProducts, recentActivities } = data;
  const maxCatRev = Math.max(...topCategories.map((c) => Number(c.revenue || 0)), 1);

  return (
    <>
      {/* Period Selector & Quick Actions */}
      <section className="admin-panel">
        <div className="admin-panel-header">
          <div>
            <span className="section-eyebrow" style={{ marginBottom: 4 }}>
              {analyticsOnly ? 'Sales Performance' : 'Business Command'}
            </span>
            <h2 className="admin-panel-title">
              {analyticsOnly ? 'Sales Analytics & Category Performance' : 'Elaré Store Overview'}
            </h2>
          </div>

          <div className="filter-pills" role="group" aria-label="Reporting period">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`filter-pill ${period === p.id ? 'active' : ''}`}
                onClick={() => setPeriod(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {!analyticsOnly && (
          <div className="admin-quick-grid" style={{ marginBottom: 18 }}>
            {hasPermission('products.write') && (
              <Link to="/admin/products/new" className="admin-quick-card">
                <Plus size={16} /> Add New Product
              </Link>
            )}
            {hasPermission('inventory.write') && (
              <Link to="/admin/inventory" className="admin-quick-card">
                <Boxes size={16} /> Add Stock
              </Link>
            )}
            {hasPermission('orders.read') && (
              <Link to="/admin/orders" className="admin-quick-card">
                <ShoppingBag size={16} /> View Orders
              </Link>
            )}
            {hasPermission(['products.read', 'inventory.read']) && (
              <Link to="/admin/products" className="admin-quick-card">
                <Package size={16} /> Manage Products
              </Link>
            )}
            {hasPermission('promotions.write') && (
              <Link to="/admin/promotions" className="admin-quick-card">
                <Tag size={16} /> Create Promotion
              </Link>
            )}
            {hasPermission(['reports.inventory', 'reports.orders', 'dashboard.view']) && (
              <Link to="/admin/reports" className="admin-quick-card">
                <FileBarChart size={16} /> View Inventory Report
              </Link>
            )}
          </div>
        )}

        <div className="admin-kpi-grid">
          <StatCard
            label="Total Sales"
            value={formatCurrency(kpis.totalSales)}
            subtext={`Prev period: ${formatCurrency(kpis.previousPeriodSales)}`}
            badgeText={`${kpis.salesDeltaPercent >= 0 ? '+' : ''}${kpis.salesDeltaPercent}%`}
            badgeTone={kpis.salesDeltaPercent >= 0 ? 'success' : 'warning'}
            icon={TrendingUp}
          />
          <StatCard
            label="Total Orders"
            value={kpis.totalOrders}
            subtext={`${kpis.pendingOrders} pending • ${kpis.completedOrders} delivered`}
            icon={ShoppingBag}
          />
          <StatCard
            label="Total Products"
            value={kpis.activeProducts}
            subtext={`${kpis.inactiveProducts} draft / inactive / out of stock`}
            icon={Package}
          />
          <StatCard
            label="Inventory Value"
            value={formatCurrency(kpis.inventoryCostValue)}
            subtext={`Retail value: ${formatCurrency(kpis.inventoryRetailValue)}`}
            icon={DollarSign}
          />
          <StatCard
            label="Low Stock Products"
            value={kpis.lowStockCount}
            subtext="At or below threshold"
            badgeTone={kpis.lowStockCount > 0 ? 'warning' : 'success'}
            badgeText={kpis.lowStockCount > 0 ? 'Needs Restock' : 'Healthy'}
            icon={AlertTriangle}
          />
          <StatCard
            label="Total Customers"
            value={kpis.totalCustomers}
            subtext="Registered customer accounts"
            icon={Users}
          />
        </div>
      </section>

      {/* Sales Trend & Category Breakdown */}
      <div className="admin-two-col">
        <section className="admin-panel">
          <div className="admin-panel-header">
            <h3 className="admin-panel-title">Sales Trend ({period})</h3>
            <span className="status-pill status-pill--rose">
              {kpis.completedOrders} Completed Orders
            </span>
          </div>
          <SalesChart data={salesSeries} />

          <h4 style={{ margin: '18px 0 10px', fontSize: '0.92rem' }}>Top-Selling Products</h4>
          {topProducts.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--color-muted-text)' }}>
              No completed product sales recorded yet.
            </p>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {topProducts.map((tp) => (
                <div
                  key={tp.productId}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-sm)',
                    background: '#fff9fb',
                    border: '1px solid var(--color-subtle-border)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <img
                      src={tp.imageUrl}
                      alt=""
                      style={{ width: 34, height: 34, borderRadius: 6, objectFit: 'cover' }}
                    />
                    <div>
                      <strong style={{ fontSize: '0.86rem', display: 'block' }}>{tp.name}</strong>
                      <span style={{ fontSize: '0.76rem', color: 'var(--color-muted-text)' }}>
                        {tp.unitsSold} units sold
                      </span>
                    </div>
                  </div>
                  <strong style={{ color: 'var(--color-deep-rose)' }}>
                    {formatCurrency(tp.revenue)}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="admin-panel">
          <div className="admin-panel-header">
            <h3 className="admin-panel-title">Best-Performing Categories</h3>
          </div>
          <div style={{ display: 'grid', gap: 12, marginBottom: 22 }}>
            {topCategories.map((cat) => {
              const widthPct = Math.max(4, Math.round((Number(cat.revenue || 0) / maxCatRev) * 100));
              return (
                <div key={cat.categorySlug}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: 4 }}>
                    <strong>{cat.categoryName}</strong>
                    <span>
                      {formatCurrency(cat.revenue)} ({cat.unitsSold} units)
                    </span>
                  </div>
                  <div style={{ height: 8, background: '#f4edf0', borderRadius: 99, overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${widthPct}%`,
                        height: '100%',
                        background: 'linear-gradient(90deg, var(--color-deep-rose), var(--color-rose-pink))',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <h4 style={{ margin: '0 0 10px', fontSize: '0.92rem' }}>Low Stock Watchlist</h4>
          {lowStockProducts.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--color-muted-text)' }}>
              All catalog products are above their low-stock thresholds.
            </p>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {lowStockProducts.map((p) => (
                <div
                  key={p.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    background: '#fff5f7',
                    border: '1px solid var(--color-card-border)',
                  }}
                >
                  <div>
                    <strong style={{ fontSize: '0.84rem', display: 'block' }}>{p.name}</strong>
                    <span style={{ fontSize: '0.74rem', color: 'var(--color-muted-text)' }}>
                      {p.stock} remaining (Threshold: {p.lowStockThreshold})
                    </span>
                  </div>
                  <Link to="/admin/inventory" className="btn btn-soft btn-sm">
                    Restock
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Recent Activities */}
      {!analyticsOnly && (
        <section className="admin-panel">
          <div className="admin-panel-header">
            <h3 className="admin-panel-title">Recent Store &amp; Admin Activity</h3>
          </div>
          {recentActivities.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--color-muted-text)', fontSize: '0.86rem' }}>
              No recent activities recorded.
            </p>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {recentActivities.map((act, idx) => (
                <div
                  key={`${act.kind}-${act.id}-${idx}`}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--color-subtle-border)',
                    fontSize: '0.85rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span
                      className={`status-pill ${
                        act.kind === 'order'
                          ? 'status-pill--rose'
                          : act.kind === 'inventory'
                          ? 'status-pill--warning'
                          : act.kind === 'customer'
                          ? 'status-pill--success'
                          : 'status-pill--neutral'
                      }`}
                    >
                      {act.kind}
                    </span>
                    <div>
                      <strong>{act.reference}</strong> &mdash; {act.actor}
                      {act.detail ? ` (${act.detail})` : ''}
                      {act.amount !== undefined ? ` • ${formatCurrency(act.amount)}` : ''}
                      {act.delta !== undefined ? ` • ${act.delta > 0 ? `+${act.delta}` : act.delta} units` : ''}
                    </div>
                  </div>
                  <span style={{ fontSize: '0.76rem', color: 'var(--color-muted-text)' }}>
                    {formatDate(act.createdAt)} {act.createdAt?.slice(11, 16) || ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}
