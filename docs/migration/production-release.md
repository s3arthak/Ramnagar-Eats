# Production release and rollback (Plan 17)

## Build checks
- Backend: `cd backend && npm run typecheck && npm run test:api`
- Customer web: `cd apps/customer-web && npm run build`
- Restaurant web: `cd apps/restaurant-web && npm run build`
- Rider web: `cd apps/rider-web && npm run build`

## Deploy
- Push to `main`; Render and Vercel auto-deploy.
- Verify `/api/v1/health`, `/api/v1/push/config`, and the customer site.

## Rollback
- Revert the commit and push to `main`, or redeploy the previous commit from the Render/Vercel dashboards.
