import { useEffect, useState } from 'react';
import { MessageSquareReply, Search } from 'lucide-react';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useToast } from '../../context/ToastContext';
import { adminService } from '../../services/adminService';
import { formatDate } from '../../utils/formatters';
import DataTable from '../../components/admin/DataTable';
import AdminModal from '../../components/admin/AdminModal';

export default function SupportAdmin() {
  const { hasPermission } = useAdminAuth();
  const { showToast } = useToast();

  const [tickets, setTickets] = useState([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [activeTicket, setActiveTicket] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [ticketStatus, setTicketStatus] = useState('Open');

  const loadTickets = () => {
    adminService
      .getSupportTickets({ search, status })
      .then((res) => setTickets(res.tickets || []))
      .catch((err) => showToast(err.message || 'Could not load tickets.', 'error'));
  };

  useEffect(() => {
    loadTickets();
  }, [search, status]);

  const handleSaveTicket = async (e) => {
    e.preventDefault();
    try {
      const res = await adminService.updateSupportTicket(activeTicket.id, {
        status: ticketStatus,
        adminReply: replyText,
      });
      setTickets(res.tickets || []);
      setActiveTicket(null);
      showToast('Support inquiry updated & customer notified.', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to update ticket.', 'error');
    }
  };

  const canWrite = hasPermission('support.write');

  const columns = [
    { key: 'ticketNumber', label: 'Ticket #' },
    {
      key: 'name',
      label: 'Customer',
      render: (t) => (
        <div>
          <strong>{t.name}</strong>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-muted-text)' }}>{t.email}</div>
        </div>
      ),
    },
    { key: 'category', label: 'Category' },
    { key: 'subject', label: 'Subject' },
    { key: 'assignedAdminName', label: 'Assigned' },
    {
      key: 'status',
      label: 'Status',
      render: (t) => (
        <span
          className={`status-pill ${
            t.status === 'Resolved' || t.status === 'Closed'
              ? 'status-pill--success'
              : t.status === 'New'
              ? 'status-pill--rose'
              : 'status-pill--warning'
          }`}
        >
          {t.status}
        </span>
      ),
    },
    { key: 'createdAt', label: 'Date', render: (t) => formatDate(t.createdAt) },
    {
      key: 'actions',
      label: 'Actions',
      render: (t) => (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setActiveTicket(t);
            setReplyText(t.adminReply || '');
            setTicketStatus(t.status === 'New' ? 'In Progress' : t.status);
          }}
        >
          <MessageSquareReply size={14} /> {canWrite ? 'Respond' : 'View'}
        </button>
      ),
    },
  ];

  return (
    <section className="admin-panel">
      <div className="admin-panel-header">
        <div>
          <span className="section-eyebrow" style={{ marginBottom: 4 }}>Customer Care</span>
          <h2 className="admin-panel-title">Support Tickets &amp; Inquiries</h2>
        </div>
      </div>

      <div className="admin-toolbar">
        <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
          <Search size={15} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--color-muted-text)' }} />
          <input
            className="form-input"
            style={{ paddingLeft: 34 }}
            placeholder="Search ticket #, customer, or subject..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <select className="form-select" style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">All Statuses</option>
          {['New', 'Open', 'In Progress', 'Resolved', 'Closed'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      <DataTable columns={columns} rows={tickets} emptyMessage="No support inquiries found." />

      <AdminModal
        open={Boolean(activeTicket)}
        onClose={() => setActiveTicket(null)}
        title={`${activeTicket?.ticketNumber || ''} — ${activeTicket?.subject || ''}`}
        subtitle={`From ${activeTicket?.name} (${activeTicket?.email}) • Category: ${activeTicket?.category}`}
      >
        {activeTicket && (
          <form onSubmit={handleSaveTicket} style={{ display: 'grid', gap: 12 }}>
            <div style={{ padding: 12, background: '#fff9fb', borderRadius: 10, border: '1px solid var(--color-subtle-border)', fontSize: '0.88rem' }}>
              {activeTicket.message}
            </div>
            <div className="form-field">
              <label className="form-label">Resolution Status</label>
              <select className="form-select" value={ticketStatus} onChange={(e) => setTicketStatus(e.target.value)} disabled={!canWrite}>
                {['New', 'Open', 'In Progress', 'Resolved', 'Closed'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Concierge Response</label>
              <textarea
                className="form-textarea"
                rows={4}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                disabled={!canWrite}
                placeholder="Write a helpful response..."
              />
            </div>
            {canWrite && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActiveTicket(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary btn-sm">Send Response &amp; Update</button>
              </div>
            )}
          </form>
        )}
      </AdminModal>
    </section>
  );
}
