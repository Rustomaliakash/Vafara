# VAFARA (core build)
Run (Node 22.13+, no dependencies): copy .env.example to .env, fill it, then `node --env-file=.env server.js`. Open http://localhost:3000. Test: `npm test`.
Admin: created on first start from ADMIN_EMAIL / ADMIN_PASSWORD (10+ characters).
Logo: add your file as public/logo.png.
Deploy: push to GitHub. Host the backend on a service with a persistent disk, set the variables there, point DB_PATH at that disk. Put its URL in netlify.toml, then connect the repo to Netlify. Back up by copying the database file while the server is stopped.
Try on a separate Netlify site first, so the current site stays up.

API (under /api): GET store; POST register, login, quote; GET/POST orders; POST orders/:id/cancel, orders/:id/status; GET admin/stats; POST admin/product, delete, category, coupon, settings.

Before launch: rate limiting uses the socket IP, so behind a proxy all visitors share one limit.
Test report: `npm test` covers login, admin protection, shipping/free delivery, price tampering, ordering, cancellation and restock. The browser UI is not tested.

## Update 2
Added: wishlist, profile name, password change, saved addresses, category edit/delete/image, extra product images, SKU, featured products, banner text, sales report, customer list, admin creation, About/Contact/Privacy/Terms/Refund (draft wording, review before launch), robots.txt, sitemap.
Environment variables: JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, DB_PATH, PORT. No SMS or payment variables yet, since no integration exists.
Upgrading: database columns are added automatically; users must log in again.

## Update 3
Added: size/colour variations with own stock; manual bKash/Nagad (enter the numbers in Admin settings, verify each transaction ID in your bKash/Nagad account before pressing Verify); website notifications; coupon list and delete (delete and re-create to change one); image upload (PNG/JPG/WEBP, 2 MB); Farm & Quality page, hero image and original homepage text.
New variable: UPLOAD_DIR (put it on the persistent disk and back it up).
Save your hero image as public/vafara-hero.png BEFORE replacing the old site; until then it loads from the old site. Logo goes in public/logo.png.
Still missing: SSLCommerz and automatic bKash/Nagad gateways, SMS, direct PDF files, email change with verification, SEO-friendly URLs and per-page meta tags.


## VAFARA Luxury + Payment update
- Luxury black and metallic-gold responsive storefront styling.
- Manual personal payments: bKash, Nagad, Rocket and UPay. Default public receiving number: `01611483625` for all four; editable in Admin → Shipping, currency and payment settings.
- Customers enter a transaction ID. Orders remain awaiting verification until an admin checks the transfer in the relevant wallet and selects Verify or Reject. This is manual verification, not an automatic payment gateway.
- COD remains available. No SSLCommerz or automatic wallet API is configured.

Before production: change the initial payment number in Admin if needed; set strong `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` environment variables; use persistent storage for database and uploads; run `npm test`.
