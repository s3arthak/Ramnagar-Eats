# PLAN 04 — Remove broken location and live-order tracking

**Status:** Complete  
**Owner:** Migration workstream  
**Depends on:** Plans 01–03  
**Inputs:** Approved scope and removal checklist

## 1. Goal

Remove live GPS/location collection, map screens, live rider position, route drawing, and route services. Keep a clear order-status timeline and all retained ordering and delivery actions.

## 2. Work plan

### Customer app

1. Remove the route map component, route DTO/type, route fetch, route polling dependency, and rider-position socket listener from order details.
2. Keep the status timeline, estimated delivery time from the order record, rider contact, restaurant contact, delivery OTP, feedback, items, and bill.
3. Replace live-map copy with accurate order-status copy.
4. Remove the map/GPS delivery-location sheet and GPS address button. Use the server-configured Ramnagar service area for browsing and keep manual saved addresses.
5. Remove the restaurant-page map; keep the address and external directions link.
6. Remove Leaflet/react-leaflet imports, map utilities, and map CSS that no retained customer feature uses.

### Restaurant and admin app

7. Replace the Leaflet/GPS kitchen picker with plain numeric latitude/longitude inputs. Keep the same API field and existing coordinates.
8. Remove Leaflet/react-leaflet packages, map utilities, and unused picker files.

### Rider app

9. Remove the continuous GPS watch and location upload.
10. Remove the unused route fields and route-related types from the client.

### Backend

11. Remove `GET /api/v1/orders/:orderId/route`, `POST /api/v1/riders/location`, `GET /api/v1/riders/delivery/route`, and `GET /api/v1/riders/nearby`.
12. Remove `services/routing.ts`, route imports, route cache writes, route fields in delivery responses, and `rider:location` broadcasts.
13. Change rider auto-assignment to choose any eligible online approved rider without requiring stored GPS coordinates.
14. Remove `MAPBOX_ACCESS_TOKEN` from active templates and deployment configuration.
15. Do not drop existing order/customer records or order coordinates. Leave legacy rider location fields inert unless a later reviewed migration proves they are safe to drop.

### Tests and docs

16. Update API and browser-walk tracking assertions to expect the tracking endpoints/UI to be absent while retained order/rider tests pass.
17. Update docs that describe live tracking as a current feature.

## 3. Deliverables

- Tracking removal code changes
- Regression tests updated and passing
- Updated order details/status UI
- No database migration required for this removal because retained features do not read the removed fields

## 4. Acceptance criteria

- The app has no GPS permission call.
- No map or live-tracking screen is reachable.
- Leaflet/react-leaflet are absent from the dependency tree.
- No removed tracking endpoint remains registered.
- Checkout, order creation, order history, status display, rider assignment, and delivery actions pass regression checks.
- Removed UI does not call removed APIs.

## 5. Safety rules

- Do not delete historical orders, addresses, restaurants, or users.
- Keep `Order.status`, `statusHistory`, delivery coordinates, and estimated-delivery fields used by retained flows.
- Keep manual delivery-address fields and restaurant coordinates.
- Do not change payment, pricing, coupon, or authentication behaviour in this plan.

## 6. Execution result

Implemented on 2026-12-26.

- Customer: removed route map, location sheet, restaurant map, GPS address helper, Leaflet helpers, tracking CSS, and associated location state. `LocationContext` now reads the service-area address and pincode from `/config`. Order details retain the status timeline, order ETA, restaurant phone, call link, and external directions link.
- Restaurant: removed the Leaflet/GPS kitchen picker and map utilities. Kitchen coordinates remain editable as numeric latitude and longitude fields.
- Rider: removed the GPS watch, location upload, route state, and route types. Delivery buttons and the external maps link remain.
- Backend: removed `GET /orders/:orderId/route`, `POST /riders/location`, `GET /riders/delivery/route`, `GET /riders/nearby`, `services/routing.ts`, route payloads, and `rider:location` broadcasts. Auto-assignment now picks an approved, online, free rider without GPS. `/locations/reverse-geocode` was also removed because its only caller was deleted.
- Email copy no longer claims live tracking.
- API regression checks for removed endpoints expect 404. The final API suite passed with 237 checks after implementation.
- No database migration was made. Historical `Order.route` and `User.riderLocation` values remain inert.
- Not verified in this environment: browser UI walkthrough and Docker smoke test.
