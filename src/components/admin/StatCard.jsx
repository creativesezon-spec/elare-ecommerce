export default function StatCard({ label, value, subtext, icon: Icon, badgeText, badgeTone = 'rose' }) {
  return (
    <article className="admin-stat-card">
      <div className="admin-stat-top">
        <span className="admin-stat-label">{label}</span>
        {Icon && (
          <span className="admin-stat-icon" aria-hidden="true">
            <Icon size={18} />
          </span>
        )}
      </div>
      <div className="admin-stat-value">{value}</div>
      {(subtext || badgeText) && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span className="admin-stat-sub">{subtext}</span>
          {badgeText && <span className={`status-pill status-pill--${badgeTone}`}>{badgeText}</span>}
        </div>
      )}
    </article>
  );
}
