# Customer storefront

The storefront is available at `/shop`; staff continue to use `/admin` (the existing root path remains the staff sign-in screen). The storefront calls the configured `VITE_API_BASE_URL` API and does not contain payment credentials.

## Supported customer flow

1. Browse active products using `GET /products` and `GET /products/:id`; search and category filtering happen in the UI.
2. Keep a cart in browser local storage. Only product IDs and quantities are stored; checkout sends the displayed unit prices as expected values so the API can reject a price change and recalculate the authoritative total.
3. Register through `POST /auth/register`, then sign in through `POST /auth/login`. Customer-only pages use the returned bearer token and verify the session through `GET /auth/me`.
4. At checkout, enter a delivery address and check it through `GET /delivery/serviceability?latitude=&longitude=` using current device GPS or coordinates for that delivery address. The API measures straight-line distance to active store coordinates and only reports coverage when `DELIVERY_SERVICE_RADIUS_KM` is configured. The same configured range is applied to every active store. Optional `DELIVERY_ETA_MIN_MINUTES` and `DELIVERY_ETA_MAX_MINUTES` values are shown as a configured estimate; they are not a live ETA feed.
5. Select the covering store and preflight requested quantities through customer-authenticated `POST /stores/:storeId/availability`. It returns current per-store stock and prices. If a price changed, the UI updates its price and requires a fresh review. Order creation checks expected unit prices, coverage, current catalog status, and atomically reserves inventory in the transaction.
6. Customer order submissions require an `Idempotency-Key`; a request fingerprint is stored on the order. Repeating the same request returns the existing order, while reusing its key for different checkout details returns a conflict. The DB migration `0023_customer_order_idempotency.sql` must be applied with `npm run db:migrate:app` before deploying this backend version.
7. Create Razorpay checkout through `POST /payments/checkout`; the browser/native checkout returns payment fields, which are sent to `POST /payments/verify`. The storefront treats payment as successful only when the backend accepts verification.
8. Load customer-owned orders through `GET /orders`, order details through `GET /orders/:orderId`, and customer-owned status history through `GET /orders/:id/lifecycle`. Customer cancellation is offered only for unpaid `pending` or `confirmed` orders; the server releases reserved stock and records the cancellation in status history.
9. If an admin assigns a delivery partner, customer order detail now reads the assignment ID from the customer-authorized order response and polls `GET /delivery-assignments/:id/tracking` while the delivery is active. It shows the timestamped latest GPS point with a stale-location warning. This is not an ETA calculation or a guaranteed real-time map feed.

## Backend limitations surfaced in the UI

- Coverage is only as accurate as store coordinates and the configured radius. It is straight-line distance, not road-network reachability, postcode geocoding, opening-hours, courier capacity, or live serviceability. With no radius configured, the app blocks customer order submission and clearly reports that coverage is not configured.
- Delivery estimates are an operator-configured broad range. There is no workload-aware ETA service.
- Per-store inventory preflight is customer-authenticated; final prices and stock are still validated transactionally when placing the order.
- The current order backend does not separately configure delivery fees, taxes, discounts, or promotions. The UI labels the authoritative server amount and says separate line items are not configured rather than presenting them as verified zeroes.
- Refund initiation and refund-detail APIs are not present. The UI surfaces the backend payment status and routes cancellation/refund questions to `VITE_CUSTOMER_SUPPORT_EMAIL` when configured; it never promises a refund time.
- GPS tracking requires an admin-assigned delivery partner to submit location updates. Missing and old GPS data are shown as unavailable/stale rather than presented as live.
- Street addresses are still entered as text; browser geolocation supplies the coordinates for coverage. Address geocoding, saved address book, and manual map pin selection are not implemented.

Product catalog imagery is intentionally illustrative CSS artwork; no medicine photos, clinical efficacy, prescription eligibility, or medical recommendation is inferred from the catalog data.
