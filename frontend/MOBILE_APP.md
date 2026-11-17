# Customer Android app

The Android app reuses the React customer storefront through a dedicated Vite entry and Capacitor shell. It does not bundle the admin or analyst portals. The browser storefront remains served by the existing web entry.

## Before building a usable APK

1. Deploy the existing backend to a public HTTPS origin and configure its CORS policy to allow the Capacitor app origin used by the installed app (`https://localhost` on Android) or use a same-domain API gateway. Verify the customer endpoints and Razorpay live/test configuration on that deployment.
2. In `frontend/.env`, set `VITE_API_BASE_URL=https://your-api-host` (no trailing slash). The mobile build refuses to compile without an HTTPS API URL so a release cannot silently point at an empty or insecure API.
3. Install Android Studio and its Android SDK/JDK prerequisites. Open `frontend/android` in Android Studio, allow Gradle sync, then build and sign an APK/AAB using the release signing configuration for distribution. Do not commit signing keys or payment secrets.

## Build and sync

From `frontend` run:

```sh
npm run android:sync
npm run android:open
```

Then use Android Studio to build the APK. To install a debug build from a configured Android SDK, use Android Studio's Run action or `npx cap run android`.

## Customer workflows

Browsing, search, category selection, product detail, local cart, customer registration/login, delivery details, order creation, order history/detail, and server-authorized payment verification reuse the existing customer storefront/backend. Android checkout uses the Razorpay Capacitor plugin; the backend `/payments/verify` response remains authoritative. Web checkout remains unchanged.

For assigned deliveries, the backend provides customer-authorized latest courier GPS data; the storefront displays the timestamped last point and polls during active delivery. This is not a route ETA or a guaranteed live map feed. Existing product rules remain authoritative for which items can be ordered.

## Operational configuration for the new checkout safeguards

Set `DELIVERY_SERVICE_RADIUS_KM` only to a radius approved for the store network. The current configuration applies one straight-line radius to all active stores. Optional `DELIVERY_ETA_MIN_MINUTES` and `DELIVERY_ETA_MAX_MINUTES` render a configured range; they are not a live route ETA. Keep them blank if operations cannot support a range. `VITE_CUSTOMER_SUPPORT_EMAIL` is an optional public support contact shown from checkout and order details. Apply the new DB migration with `npm run db:migrate:app` before deploying this backend version. The customer supplies a delivery address and either confirms current GPS corresponds to it or enters map coordinates; no geocoder is currently integrated.
