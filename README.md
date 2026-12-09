# abstracker-device-manager

ABSTracker AIS140 Device, Customer, Vehicle & Dealer Management Portal built with React 19, Vite, Tailwind CSS v4, and dual-mode storage (Local Express JSON API or 100% Static Cloudflare Pages mode).

## Features

- **Active vs Inactive Overview:** Live SVG ring gauge, carrier-wise Active/Provisioned split, assigned-inactive queue, and 1-click SIM activation toggles.
- **Customer, Vehicle & Dealer Management:** Complete directory & search across Customer Name, Mobile Number, Vehicle Number, Dealer / Fitted By, 15-digit IMEI, Vahan Sr No, SIM Number, Billing NW, and Payment Status.
- **Dealers Directory & Analytics:** Partner performance cards, dues summary, and renewal window tracking.
- **Excel/CSV Import & Export:** Match uploaded Excel rows by IMEI or Vehicle Number and export filtered or full records cleanly.
- **Static Edge Ready (`dist/`):** Works completely serverless on Cloudflare Pages using bundled static data + browser `localStorage` persistence, or locally with the Express backend.

## Local Development

```bash
npm install
npm run build
npm start
```

Open `http://localhost:4080`.

## Deploy to Cloudflare Pages (Git Integration)

- **Framework preset:** `Vite`
- **Build command:** `npm run build`
- **Build output directory:** `dist`
