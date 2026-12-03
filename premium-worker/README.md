# DIAMOND LOUNGE Premium Checkout Worker

## Products
- Diamond Customization Collection: one-time $4.99 USD; unlocks all profile cosmetics and premium server themes.
- Silver GIF Profile & Server GIF Pack: separate one-time product; keeps the existing Silver GIF entitlement.
- Early Username Change Pass: one-time $0.86 USD total, with Stripe Tax set to inclusive so applicable tax is calculated inside the displayed amount. Stripe Tax must be enabled and configured on the account.

## Test-mode setup
1. In Stripe TEST mode, create the Diamond Customization Collection product and a one-time $4.99 USD price. Copy its Price ID.
2. Keep the existing Silver GIF product and its Price ID.
3. Configure Firebase service-account credentials for project `diamond-lounge-7caf6`, with the least privilege needed to write Firestore entitlement documents.
4. Set Worker variables `PRICE_CUSTOMIZATION_COLLECTION` and `PRICE_SILVER_GIF_PACK` to the corresponding Stripe Price IDs.
5. Set Worker secrets using Wrangler:
   ```bash
   wrangler secret put STRIPE_SECRET
   wrangler secret put STRIPE_WEBHOOK_SECRET
   wrangler secret put FIREBASE_API_KEY
   wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON
   ```
6. Deploy from this folder:
   ```bash
   npm install -g wrangler
   wrangler login
   cd premium-worker
   wrangler deploy
   ```
7. In Stripe TEST mode, configure webhook endpoint `https://YOUR-WORKER-NAME.YOUR-SUBDOMAIN.workers.dev/webhook/stripe` for:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
8. Set the webhook signing secret as `STRIPE_WEBHOOK_SECRET` and redeploy.

## API
- `POST /checkout/customization-collection`: Firebase ID token required; returns Stripe Checkout URL.
- `POST /checkout/silver-gif-pack`: Firebase ID token required; returns Stripe Checkout URL.
- `POST /checkout/name-change-pass`: creates the $0.86 tax-inclusive early-change checkout session.
- `POST /profile/change-name`: validates the six-month free-change schedule or consumes a previously paid pass, then updates the Firebase Auth and Firestore profile name.
- `POST /webhook/stripe`: verifies Stripe signature and grants only paid matching entitlements.

## Verification
Use Stripe test card `4242 4242 4242 4242`, any future expiry, any CVC and postal code. Verify webhook delivery and the resulting fields on `premiumEntitlements/{uid}`:
- `customizationCollection: true`
- `silverGifPack: true` (Silver purchase only)
- `nameChangePass: true` (after successful early-change pass payment; consumed after use)

Owner access is separately enforced by the verified Google owner UID/email in both client logic and Firestore rules. Do not create a client-side entitlement flag.

## Security and launch checklist
- Never use live keys until the complete test-mode flow succeeds.
- Keep secrets out of GitHub and chat.
- Verify the Firebase ID token before checkout.
- Verify webhook signatures before fulfillment.
- Fulfill only paid sessions and validate SKU plus UID.
- Stripe Tax must be enabled and account tax details completed before the $0.86 inclusive-tax checkout can succeed.
- Refund/dispute revocation, rate limiting, concurrency-safe name-change transactions, and live-mode verification remain outstanding.
