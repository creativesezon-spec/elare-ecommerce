import { useEffect, useState } from 'react';
import { KeyRound, Plus, UserCheck, UserX } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { adminService } from '../../services/adminService';
import { formatDate } from '../../utils/formatters';
import DataTable from '../../components/admin/DataTable';
import AdminModal from '../../components/admin/AdminModal';

export default function StaffAdmin() {
  const { showToast } = useToast();
  const [staff, setStaff] = useState([]);
  const [roles, setRoles] = useState([]);
  const [openCreate, setOpenCreate] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const [issuedTempPass, setIssuedTempPass] = useState('');

  const [newStaff, setNewStaff] = useState({
    fullName: '',
    email: '',
    phone: '',
    role: 'inventory_manager',
    password: '',
  });

  const loadStaff = () => {
    adminService
      .getStaff()
      .then((res) => {
        setStaff(res.staff || []);
        setRoles(res.availableRoles || []);
      })
      .catch((err) => showToast(err.message || 'Could not load staff directory.', 'error'));
  };

  useEffect(() => {
    loadStaff();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      const res = await adminService.createStaff(newStaff);
      setStaff(res.staff || []);
      setOpenCreate(false);
      setNewStaff({ fullName: '', email: '', phone: '', role: 'inventory_manager', password: '' });
      showToast('Staff account created.', 'success');
    } catch (err) {
      showToast(err.message || 'Could not create staff account.', 'error');
    }
  };

  const executeConfirmedChange = async () => {
    if (!confirmAction) return;
    try {
      const res = await adminService.updateStaff(confirmAction.id, confirmAction.payload);
      setStaff(res.staff || []);
      if (res.temporaryPasswordIssued) {
        setIssuedTempPass(`${confirmAction.name}: ${res.temporaryPasswordIssued}`);
      }
      showToast(res.message, 'info');
      setConfirmAction(null);
    } catch (err) {
      showToast(err.message || 'Could not update staff account.', 'error');
    }
  };

  const columns = [
    {
      key: 'fullName',
      label: 'Staff Member',
      render: (s) => (
        <div>
          <strong>{s.fullName}</strong>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-muted-text)' }}>{s.email}</div>
        </div>
      ),
    },
    {
      key: 'role',
      label: 'Assigned Role',
      render: (s) => (
        <select
          className="form-select"
          style={{ width: 'auto', padding: '5px 10px', fontSize: '0.82rem' }}
          value={s.role}
          onChange={(e) =>
            setConfirmAction({
              id: s.id,
              name: s.fullName,
              summary: `Change role for ${s.fullName} to "${e.target.options[e.target.selectedIndex].text}"?`,
              payload: { role: e.target.value },
            })
          }
        >
          {roles.map((r) => (
            <option key={r.id} value={r.id}>{r.label}</option>
          ))}
        </select>
      ),
    },
    {
      key: 'accountStatus',
      label: 'Status',
      render: (s) => (
        <span className={`status-pill ${s.accountStatus === 'active' ? 'status-pill--success' : 'status-pill--danger'}`}>
          {s.accountStatus}
        </span>
      ),
    },
    { key: 'lastLoginAt', label: 'Last Login', render: (s) => (s.lastLoginAt ? formatDate(s.lastLoginAt) : 'Never') },
    { key: 'createdAt', label: 'Created', render: (s) => formatDate(s.createdAt) },
    {
      key: 'actions',
      label: 'Actions',
      render: (s) => (
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() =>
              setConfirmAction({
                id: s.id,
                name: s.fullName,
                summary: `Generate new staff credentials and revoke active sessions for ${s.fullName}?`,
                payload: { resetPassword: true },
              })
            }
          >
            <KeyRound size={13} /> Reset Key
          </button>
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() =>
              setConfirmAction({
                id: s.id,
                name: s.fullName,
                summary: `${s.accountStatus === 'active' ? 'Deactivate' : 'Restore'} access for ${s.fullName}?`,
                payload: { accountStatus: s.accountStatus === 'active' ? 'deactivated' : 'active' },
              })
            }
          >
            {s.accountStatus === 'active' ? <><UserX size={13} /> Deactivate</> : <><UserCheck size={13} /> Restore</>}
          </button>
        </div>
      ),
    },
  ];

  return (
    <section className="admin-panel">
      <div className="admin-panel-header">
        <div>
          <span className="section-eyebrow" style={{ marginBottom: 4 }}>Super Administrator</span>
          <h2 className="admin-panel-title">Staff &amp; Role-Based Access Control</h2>
        </div>

        <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpenCreate(true)}>
          <Plus size={15} /> Add Staff Member
        </button>
      </div>

      {issuedTempPass && (
        <div className="auth-alert auth-alert--warning" style={{ marginBottom: 16 }}>
          <span>
            <strong>Issued One-Time Staff Credential:</strong> <code>{issuedTempPass}</code> (deliver securely and dismiss).
          </span>
        </div>
      )}

      <DataTable columns={columns} rows={staff} />

      <AdminModal open={openCreate} onClose={() => setOpenCreate(false)} title="Provision New Administrator Staff" subtitle="Only Super Administrators can create internal staff accounts.">
        <form onSubmit={handleCreate} style={{ display: 'grid', gap: 12 }}>
          <div className="form-field">
            <label className="form-label">Full Name *</label>
            <input className="form-input" value={newStaff.fullName} onChange={(e) => setNewStaff((p) => ({ ...p, fullName: e.target.value }))} required />
          </div>
          <div className="form-field">
            <label className="form-label">Staff Email *</label>
            <input type="email" className="form-input" value={newStaff.email} onChange={(e) => setNewStaff((p) => ({ ...p, email: e.target.value }))} required />
          </div>
          <div className="two-col-inputs">
            <div className="form-field">
              <label className="form-label">RBAC Role *</label>
              <select className="form-select" value={newStaff.role} onChange={(e) => setNewStaff((p) => ({ ...p, role: e.target.value }))}>
                {roles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Initial Strong Password *</label>
              <input type="password" className="form-input" value={newStaff.password} onChange={(e) => setNewStaff((p) => ({ ...p, password: e.target.value }))} required />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpenCreate(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm">Provision Account</button>
          </div>
        </form>
      </AdminModal>

      <AdminModal
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        title="Confirm Staff Governance Change"
        subtitle={confirmAction?.summary}
      >
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setConfirmAction(null)}>Cancel</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={executeConfirmedChange}>Confirm Change</button>
        </div>
      </AdminModal>
    </section>
  );
}
