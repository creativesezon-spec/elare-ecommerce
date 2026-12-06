import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { adminService } from '../../services/adminService';
import { useToast } from '../../context/ToastContext';
import { formatDate } from '../../utils/formatters';
import DataTable from '../../components/admin/DataTable';

export default function AuditLogs() {
  const { showToast } = useToast();
  const [logs, setLogs] = useState([]);
  const [search, setSearch] = useState('');
  const [entityType, setEntityType] = useState('all');

  useEffect(() => {
    adminService
      .getAuditLogs({ search, entityType })
      .then((res) => setLogs(res.logs || []))
      .catch((err) => showToast(err.message || 'Could not load audit trail.', 'error'));
  }, [search, entityType]);

  const columns = [
    { key: 'adminName', label: 'Administrator', render: (l) => `${l.adminName} (${l.adminRole || 'System'})` },
    {
      key: 'action',
      label: 'Action',
      render: (l) => <span className="status-pill status-pill--rose">{l.action}</span>,
    },
    { key: 'entityType', label: 'Module', render: (l) => `${l.entityType} #${l.entityId}` },
    { key: 'reference', label: 'Reference', render: (l) => l.reference || '—' },
    {
      key: 'diff',
      label: 'Change Details',
      render: (l) => (
        <div style={{ fontSize: '0.74rem', maxWidth: 280, wordBreak: 'break-word', color: 'var(--color-muted-text)' }}>
          {l.newValue || l.previousValue || 'Recorded'}
        </div>
      ),
    },
    { key: 'createdAt', label: 'Timestamp', render: (l) => `${formatDate(l.createdAt)} ${l.createdAt?.slice(11, 16) || ''}` },
  ];

  return (
    <section className="admin-panel">
      <div className="admin-panel-header">
        <div>
          <span className="section-eyebrow" style={{ marginBottom: 4 }}>Security &amp; Compliance</span>
          <h2 className="admin-panel-title">Administrative Activity &amp; Audit Logs</h2>
        </div>
      </div>

      <div className="admin-toolbar">
        <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--color-muted-text)' }} />
          <input
            className="form-input"
            style={{ paddingLeft: 34 }}
            placeholder="Search administrator, action, or reference..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className="form-select" style={{ width: 'auto' }} value={entityType} onChange={(e) => setEntityType(e.target.value)}>
          <option value="all">All Modules</option>
          {['product', 'inventory', 'order', 'payment', 'customer', 'promotion', 'cms', 'category', 'collection', 'staff', 'settings', 'support'].map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      </div>

      <DataTable columns={columns} rows={logs} pageSize={14} />
    </section>
  );
}
