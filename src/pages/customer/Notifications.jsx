import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { customerService } from '../../services/customerService';
import { formatDate } from '../../utils/formatters';
import BackButton from '../../components/common/BackButton';

export default function Notifications() {
  const { notifications, refreshNotifications } = useAuth();
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    refreshNotifications();
  }, []);

  const visible =
    filter === 'unread'
      ? notifications.filter((n) => !n.isRead)
      : notifications;

  const handleMarkRead = async (id) => {
    await customerService.markNotificationRead(id);
    await refreshNotifications();
  };

  const handleMarkAllRead = async () => {
    await customerService.markAllNotificationsRead();
    await refreshNotifications();
  };

  const handleDelete = async (id) => {
    await customerService.deleteNotification(id);
    await refreshNotifications();
  };

  return (
    <section className="section section-blush">
      <div className="container">
        <BackButton fallbackTo="/account" fallbackLabel="Back to My Account" />
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 14,
            marginBottom: 24,
          }}
        >
          <div>
            <span className="section-eyebrow">Activity Center</span>
            <h1 className="section-title">Notifications</h1>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className={`filter-pill ${filter === 'all' ? 'active' : ''}`}
              onClick={() => setFilter('all')}
            >
              All ({notifications.length})
            </button>
            <button
              type="button"
              className={`filter-pill ${filter === 'unread' ? 'active' : ''}`}
              onClick={() => setFilter('unread')}
            >
              Unread ({notifications.filter((n) => !n.isRead).length})
            </button>
            {notifications.some((n) => !n.isRead) && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleMarkAllRead}
              >
                <CheckCheck size={15} /> Mark All Read
              </button>
            )}
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="surface-card" style={{ textAlign: 'center', padding: 48 }}>
            <Bell
              size={30}
              color="var(--color-dusty-rose)"
              style={{ marginInline: 'auto', marginBottom: 10 }}
            />
            <p style={{ margin: 0, color: 'var(--color-muted-text)' }}>
              No notifications to display right now.
            </p>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 14 }}>
            {visible.map((n) => (
              <article
                key={n.id}
                className="surface-card"
                style={{
                  borderLeft: n.isRead
                    ? '4px solid transparent'
                    : '4px solid var(--color-deep-rose)',
                  background: n.isRead
                    ? 'var(--color-white)'
                    : 'var(--color-light-pink)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        marginBottom: 4,
                      }}
                    >
                      <strong>{n.title}</strong>
                      {!n.isRead && <span className="badge-tag">New</span>}
                    </div>
                    <p
                      style={{
                        margin: '0 0 6px',
                        color: 'var(--color-muted-text)',
                        fontSize: '0.92rem',
                      }}
                    >
                      {n.message}
                    </p>
                    <span style={{ fontSize: '0.78rem', color: 'var(--color-dusty-rose)' }}>
                      {formatDate(n.createdAt)}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {n.linkUrl && (
                      <Link to={n.linkUrl} className="btn btn-secondary btn-sm">
                        View
                      </Link>
                    )}
                    {!n.isRead && (
                      <button
                        type="button"
                        className="btn btn-soft btn-sm"
                        onClick={() => handleMarkRead(n.id)}
                      >
                        Mark Read
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => handleDelete(n.id)}
                      aria-label="Delete notification"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
