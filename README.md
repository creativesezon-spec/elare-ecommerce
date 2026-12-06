# Elaré — Premium Cosmetics E-Commerce Website

Elaré is a full-stack, responsive cosmetics e-commerce web application featuring a pastel-pink luxury editorial storefront, a glassmorphism Login & Registration experience with synchronized sliding transitions, and server-side progressive failed-login lockout security backed by SQLite.

## Tech Stack

- **Frontend:** React 19, React Router, Vite, Lucide Icons, modular CSS (`variables.css`, `global.css`, `animations.css`, `auth.css`, `responsive.css`)
- **Backend:** Node.js (v24+), Express, Helmet, Cookie-Parser, CORS, `bcryptjs`
- **Database:** SQLite (`node:sqlite` built-in to Node 24) with parameterized queries and schema/seed automation

## Features

- **Editorial Storefront:** Hero banner (*"Beauty in Every Touch."*), 6 cosmetic categories (*Face Makeup, Lip Products, Eye Makeup, Skincare, Beauty Essentials, Accessories*), Featured Products, Best Sellers, New Arrivals, promotional banner, customer testimonials, newsletter subscription, and concierge contact form.
- **Shopping & Account:** Live search, category filtering, sorting, Quick View modal, full product detail pages with ingredients, application rituals & customer reviews, slide-out Shopping Bag drawer, Cart page, Wishlist, Order History, and clearly labeled Sandbox Demo Checkout.
- **Glassmorphism Authentication:** Centered frosted-glass dual-panel card with smooth sliding/fading transitions between **Sign In** and **Sign Up**, password visibility toggles, Remember Me, Forgot Password, and responsive mobile stacking.
- **Server-Side Security:**
  - `bcryptjs` password hashing (12 rounds)
  - `HttpOnly`, `SameSite=Lax` (and `Secure` in production) session cookies stored hashed in SQLite
  - HMAC-signed CSRF token verification on mutating routes
  - Sliding-window IP rate limiting
  - Generic authentication error responses to prevent account enumeration
  - Progressive failed-login lockout policy:
    - Attempts 1–2: retry allowed
    - Attempt 3: security warning (2 attempts remaining)
    - Attempt 4: security warning (1 attempt remaining)
    - Attempt 5: temporary login lockout with live countdown timer (`3 min` → `5 min` → `10 min` → `30 min`)

## Prerequisites

- **Node.js v22.5+ / v24+** (uses built-in `node:sqlite`)
- **npm**

## Installation & Setup

1. Navigate to the project folder:
   ```bash
   cd elare-ecommerce
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Configure environment variables (`.env` is pre-configured for local development; see `.env.example` for production settings):
   ```bash
   cp .env.example .env
   ```

4. Initialize and seed the SQLite database:
   ```bash
   npm run db:init
   ```
   This creates `database/elare.db`, applies `database/schema.sql`, seeds 6 categories, 12 products, customer reviews, and a demo account (`claire@elarebeauty.com` / `ElareGlow!2026`).

## Running Locally

Start both the Express backend (`http://localhost:5000`) and Vite frontend (`http://localhost:5173`) together:
```bash
npm run dev
```

Or run them separately in two terminals:
```bash
npm run dev:server
npm run dev:client
```

### Production Build & Start
```bash
npm run build
NODE_ENV=production npm start
```
*(In production behind HTTPS, set `COOKIE_SECURE=true` and replace `SESSION_SECRET` and `CSRF_SECRET` with strong random secrets.)*

## Running Automated Security & API Tests

```bash
npm run test:security
```
