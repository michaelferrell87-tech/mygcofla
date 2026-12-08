# Zaps that post into MyGCOFLA

Every Zap posts JSON to `https://<app>/api/zapier/<hook>` with the header `X-Hook-Secret: <secret>`.
Only the secret's SHA-256 is stored on Vercel (`ZAPIER_HOOK_SECRET_SHA256`); the secret itself lives
in Zapier. Every post is kept as it arrived, counted once by its `ref`, and can be replayed.

## payment
A payment Lightspeed doesn't carry (QuoteMachine, ACH, a lender funding).

```json
{ "lightspeedSaleId": "70001", "source": "quotemachine", "ref": "QM-12345", "amount": "1649.45" }
```
`dealId` works in place of `lightspeedSaleId`. `source` is one of quotemachine, ach, check, finance;
anything else is recorded as zapier.

## finance-approved
A lender approved the customer's financing. Counts as a confirmed sale (delist, commission).

```json
{ "lightspeedSaleId": "70001", "lender": "Sheffield", "ref": "SHF-889" }
```

A post that matches no deal answers 202 and is kept, so it can be replayed once the sale is marked sold.
