# Diamond Lounge customization shop

## Paid launch collections

### Diamond Customization Collection — $4.99 one-time
A single purchase unlocks:
- Profile auras
- Luxury avatar frames
- Nameplate styles
- Collectible profile badges (up to three equipped)
- Profile backdrops, including the optional Spectrum RGB profile-card ring/glow

### Preview before purchase
Members can preview every selectable cosmetic style in the live profile-card preview before purchasing. Locked options are preview-only and cannot be saved until their category entitlement is granted. Spectrum RGB is part of the independently purchasable Profile Backdrops category; it is not enabled by default.

### Silver GIF Pack — separate purchase
Animated profile GIF uploads remain a separate Silver entitlement, with a 400 KB upload limit.

### Owner benefit
Only the verified Google-authenticated owner account receives free access to every collection:
- Firebase UID: `NlOxj6tdInP9SMKcYIUtz1MeZ2z2`
- Verified Google email: `jeffreygustave1@gmail.com`

The client checks UID, verified email and Google provider. Firestore rules independently enforce the same owner identity and require the server-written `premiumEntitlements/{uid}.customizationCollection` flag for ordinary purchasers. Never trust client-side flags or local storage for paid access.

## Profile storage and security
- User cosmetic choices are saved under `users/{uid}.cosmetics`.
- Firestore rules restrict values to the published catalog and require the collection entitlement before cosmetics can be changed.
- The platform chat theme is fixed and cannot be customized by any account, server owner, member, or purchase.
- Future server identity options (such as server icons or banners) must be stored per server and may be changed only by that server's verified `ownerUid`; they must never alter chat colors, backgrounds, message styling, or layout.
- Premium entitlement documents are readable only by their owner and cannot be written by clients.
- Stripe webhook fulfillment writes entitlements using the Cloudflare Worker service account.
- Silver GIF profile images remain separately entitlement-controlled.
- No Firebase Storage / Blaze upgrade is required for the current profile GIF implementation.

## Stripe and Cloudflare Worker
The premium Worker supports:
- `POST /checkout/customization-collection`
- `POST /checkout/silver-gif-pack`
- `POST /webhook/stripe`

Checkout requires a Firebase ID token. The webhook verifies Stripe's signature and grants access only for paid Checkout Sessions whose SKU and Firebase UID match. Handle both `checkout.session.completed` and `checkout.session.async_payment_succeeded`. Keep Stripe keys, webhook secret and Firebase service-account JSON in Cloudflare Worker secrets only; never commit them.

Required Worker variables:
- `PRICE_CUSTOMIZATION_COLLECTION`: Stripe one-time $4.99 USD price ID
- `PRICE_SILVER_GIF_PACK`: existing Silver GIF price ID
- `SITE_URL` and `FIREBASE_PROJECT_ID`

Required secrets:
- `STRIPE_SECRET`
- `STRIPE_WEBHOOK_SECRET`
- `FIREBASE_API_KEY`
- `FIREBASE_SERVICE_ACCOUNT_JSON`

Use Stripe test mode first. Do not enable live payments until test checkout, webhook delivery, entitlement granting, and owner bypass have all been verified. Webhook retries are safe because entitlement grants are idempotent boolean updates. Refund/dispute revocation, rate limiting, and production end-to-end verification remain follow-up work.

## Advertising and partnerships
The site can host clearly labeled sponsor placements for direct brand partnerships. No ad network or live advertiser inventory is connected yet. Any partner campaign should have a written agreement, approved creative, placement dates, click destination, payment terms and a clear "Sponsored" disclosure. Do not show a company's logo or claim a partnership until it has been approved by that company.
