import { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { adminService } from '../../services/adminService';
import { useToast } from '../../context/ToastContext';
import { formatCurrency } from '../../utils/formatters';
import StatCard from '../../components/admin/StatCard';
import DataTable from '../../components/admin/DataTable';

export default function ReportsAdmin() {
  const { showToast } = useToast();
  const [period, setPeriod] = useState('monthly');
  const [category, setCategory] = useState('all');
  const [categories, setCategories] = useState([]);
  const [report, setReport] = useState(null);

  useEffect(() => {
    adminService.getCategories().then((r) => setCategories(r.categories || [])).catch(() => {});
  }, []);

  useEffect(() => {
    adminService
      .getReports({ period, category })
      .then((res) => setReport(res))
      .catch((err) => showToast(err.message || 'Could not load business reports.', 'error'));
  }, [period, category]);

  const exportCsv = () => {
    if (!report) return;
    const header = ['SKU', 'Product', 'Category', 'Price (PHP)', 'Units Sold', 'Gross Revenue (PHP)', 'Stock', 'Cost Valuation (PHP)'];
    const lines = report.byProduct.map((p) => {
      const val = Number((p.stock * p.costPrice).toFixed(2));
      return [p.sku, p.name, p.categoryName, p.price, p.unitsSold, p.grossRevenue, p.stock, val]
        .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`)
        .join(',');
    });
    const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `elare-business-report-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!report) {
    return (
      <div className="admin-panel">
        <div className="skeleton-shimmer" style={{ height: 260, borderRadius: 'var(--radius-sm)' }} />
      </div>
    );
  }

  const { financials, byPaymentMethod, byProduct, byCategory, customerMetrics } = report;

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <section className="admin-panel">
        <div className="admin-panel-header">
          <div>
            <span className="section-eyebrow" style={{ marginBottom: 4 }}>Executive Reporting</span>
            <h2 className="admin-panel-title">Sales, Inventory, Order &amp; Customer Reports</h2>
          </div>

          <div className="admin-toolbar no-print" style={{ marginBottom: 0 }}>
            <select className="form-select" style={{ width: 'auto' }} value={period} onChange={(e) => setPeriod(e.target.value)}>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="annual">Annual</option>
            </select>
            <select className="form-select" style={{ width: 'auto' }} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="all">All Categories</option>
              {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
            <button type="button" className="btn btn-secondary btn-sm" onClick={exportCsv}>
              <Download size={14} /> Export CSV
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
              <Printer size={14} /> Print Report
            </button>
          </div>
        </div>

        <div className="admin-kpi-grid">
          <StatCard label="Gross Merchandise Sales" value={formatCurrency(financials.grossSales)} subtext="Product subtotal before discounts" />
          <StatCard label="Promotional Discounts" value={formatCurrency(financials.discounts)} subtext="Active promo deductions" badgeTone="warning" />
          <StatCard label="Net Order Total" value={formatCurrency(financials.netSalesTotal)} subtext={`Incl. ${formatCurrency(financials.shippingRevenue)} shipping & ${formatCurrency(financials.taxCollected)} tax`} />
          <StatCard label="Cancelled / Refunded" value={formatCurrency(financials.refundedOrCancelled)} subtext={`${financials.cancelledCount} cancelled • ${financials.deliveredCount} delivered`} />
          <StatCard label="Customer Metrics" value={customerMetrics.totalCustomers} subtext={`${customerMetrics.newRegistrations} new • ${customerMetrics.repeatBuyers} repeat buyers`} />
        </div>
      </section>

      <section className="admin-panel">
        <h3 className="admin-panel-title" style={{ marginBottom: 12 }}>Sales by Product &amp; Stock Valuation</h3>
        <DataTable
          columns={[
            { key: 'sku', label: 'SKU' },
            { key: 'name', label: 'Product' },
            { key: 'categoryName', label: 'Category' },
            { key: 'price', label: 'Selling Price', render: (r) => formatCurrency(r.price) },
            { key: 'unitsSold', label: 'Units Sold' },
            { key: 'grossRevenue', label: 'Gross Sales', render: (r) => <strong>{formatCurrency(r.grossRevenue)}</strong> },
            { key: 'stock', label: 'Current Stock' },
          ]}
          rows={byProduct}
          pageSize={12}
        />
      </section>

      <div className="admin-two-col">
        <section className="admin-panel">
          <h3 className="admin-panel-title" style={{ marginBottom: 12 }}>Sales by Category</h3>
          <DataTable
            columns={[
              { key: 'name', label: 'Category' },
              { key: 'unitsSold', label: 'Units Sold' },
              { key: 'grossRevenue', label: 'Gross Sales', render: (r) => formatCurrency(r.grossRevenue) },
            ]}
            rows={byCategory}
            rowKey={(r) => r.slug}
          />
        </section>

        <section className="admin-panel">
          <h3 className="admin-panel-title" style={{ marginBottom: 12 }}>Sales by Payment Method</h3>
          <DataTable
            columns={[
              { key: 'method', label: 'Payment Method' },
              { key: 'orders', label: 'Orders' },
              { key: 'total', label: 'Net Total', render: (r) => formatCurrency(r.total) },
            ]}
            rows={byPaymentMethod}
            rowKey={(r) => r.method}
          />
        </section>
      </div>
    </div>
  );
}
