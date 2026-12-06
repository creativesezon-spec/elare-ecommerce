export default function PolicyPage({ mode = 'privacy' }) {
  const isPrivacy = mode === 'privacy';
  return (
    <section className="section section-blush">
      <div className="container" style={{ maxWidth: 820 }}>
        <span className="section-eyebrow">Maison Elaré</span>
        <h1 className="section-title" style={{ marginBottom: 20 }}>
          {isPrivacy ? 'Privacy Policy' : 'Terms and Conditions'}
        </h1>
        <div className="surface-card" style={{ display: 'grid', gap: 14, color: 'var(--color-muted-text)' }}>
          {isPrivacy ? (
            <>
              <p style={{ margin: 0 }}>
                Elaré respects your privacy and safeguards your account details,
                shipping addresses, and order history using secure server-side
                sessions, HTTP-only cookies, and encrypted password hashing.
              </p>
              <p style={{ margin: 0 }}>
                Your email address and contact number are used solely for account
                authentication, order fulfillment notifications, and optional
                collection updates you choose to enable in Account Settings.
              </p>
            </>
          ) : (
            <>
              <p style={{ margin: 0 }}>
                By using the Elaré e-commerce platform, you agree to provide
                accurate account and delivery information when placing orders
                and to respect community guidelines when submitting product
                reviews.
              </p>
              <p style={{ margin: 0 }}>
                For questions regarding orders, cancellations, or product
                guidance, please reach out via the Help Center or email
                concierge@elarebeauty.com.
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
