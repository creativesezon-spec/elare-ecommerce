import { Link } from 'react-router-dom';
import PhilosophySection from '../../components/PhilosophySection/PhilosophySection';

export default function About() {
  return (
    <>
      <PhilosophySection />
      <section className="section" style={{ paddingTop: 12 }}>
        <div className="container" style={{ textAlign: 'center' }}>
          <div
            className="surface-card"
            style={{
              background:
                'linear-gradient(135deg, var(--color-light-pink), var(--color-blush-pink))',
              padding: '44px 28px',
            }}
          >
            <span className="section-eyebrow">Elaré Boutique</span>
            <h2 className="section-title" style={{ marginBottom: 12 }}>
              Discover Your Everyday Ritual
            </h2>
            <p
              style={{
                color: 'var(--color-muted-text)',
                maxWidth: 540,
                margin: '0 auto 24px',
              }}
            >
              Explore our curated collection of luminous complexion formulas,
              velvet lip colors, and rose-infused skincare.
            </p>
            <Link to="/shop" className="btn btn-primary btn-lg">
              Shop the Collection
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
