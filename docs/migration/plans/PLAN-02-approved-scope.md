# PLAN 02 — Final scope and feature-removal specification

**Status:** Complete  
**Owner:** Migration workstream  
**Depends on:** Plan 01  
**Inputs:** Audit deliverables and the 20-plan roadmap

## 1. Goal

Turn the audit into a precise keep/remove decision for Plans 03–05, with a named reason and code reference for every removal.

## 2. Work plan

1. Review the feature inventory and mark each feature keep, fix, remove, or defer.
2. Protect all working browse, menu, cart, checkout, order, payment-test, authentication, restaurant/admin, and rider delivery lifecycle functions.
3. Identify the complete live-tracking path:
   - customer route map and route fetch;
   - rider GPS watch and location upload;
   - backend route calculation and delivery-route APIs;
   - rider-position broadcast and nearby-rider lookup;
   - Leaflet/react-leaflet map components and their callers;
   - Mapbox routing configuration.
4. Decide how to preserve essential non-tracking location tasks without maps or GPS:
   - use the configured service area for customer delivery browsing;
   - keep saved delivery addresses as manual text fields;
   - keep restaurant kitchen coordinates editable as manual numbers for delivery calculations;
   - keep rider assignment working without proximity data.
5. Identify claims, trust badges, and help text that describe removed features.
6. Identify dead code, duplicate map utilities, unused environment variables, and dependencies that become removable.
7. Record retest requirements for every retained feature whose code path changes.
8. Write `approved-scope.md` with a removal checklist and reference table.

## 3. Deliverables

- `docs/migration/approved-scope.md`
- Removal checklist with exact file/package/API/environment references

## 4. Acceptance criteria

- Every removal has a code reference and reason.
- Every retained feature has an automated test or a named verification step.
- Order status, checkout, order history, payments, admin actions, and rider delivery actions are not marked for removal.
- The scope does not silently remove historical orders or customer data.

## 5. Safety rules

- Do not treat a feature as broken only because its name looks suspicious.
- Do not remove the general order-status timeline with live tracking.
- Do not add Firebase or PWA features in Plans 04–05; those belong to Plans 06+.
- Do not make a database schema change unless a retained feature cannot work without it.

## 6. Execution result

Completed on 2026-12-26. `approved-scope.md` records the keep, remove, and defer decisions with exact references.

- Kept all working ordering, payment, admin, restaurant, and rider delivery flows.
- Removed the customer location sheet and maps, restaurant map and kitchen picker map, rider GPS watch, live route API, rider location/nearby endpoints, rider position broadcast, and geospatial assignment dependency.
- Replaced customer browsing location with the server-configured service area, kept manual addresses, and replaced the kitchen picker with numeric coordinates.
- Deferred PWA, push changes, and database schema cleanup to later plans. Left legacy tracking fields inert.
- During implementation, the reverse-geocode endpoint was found to have no caller after map removal, so it was moved to Plan 05 removal and its API test became a 404 regression check. The scope document was updated to record this decision.
