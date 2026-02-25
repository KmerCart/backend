# KmerCart Platform — Security & Performance Audit Report

**Date:** February 11, 2025  
**Scope:** Backend (NestJS, MongoDB), Frontend (Next.js)

---

## Executive Summary

This report documents a security and performance review of the KmerCart e-commerce platform. **Critical authorization issues** (IDOR and privilege escalation) have been **fixed** in code. Remaining items are documented as recommendations. MongoDB indexes are in place for main entities; pagination caps and Swagger hardening have been applied.

---

## 1. Security Findings

### 1.1 Critical (Fixed)

| Finding | Location | Fix Applied |
|--------|----------|-------------|
| **Users API — IDOR / privilege escalation** | `src/modules/users/users.controller.ts` | `GET /` (list all users) and `DELETE /:id` now require **AdminGuard**. `GET /:id`, `PUT /:id`, and `GET /:id/stats` enforce **own-profile-or-admin**: users can only read/update self; admins can access any. |
| **Return status update — any user** | `src/modules/returns/returns.controller.ts` | `PUT /returns/:id/status` now uses **AdminGuard**; only admins can change return status. |
| **Categories — create/update/delete** | `src/modules/categories/categories.controller.ts` | `POST`, `PUT`, and `DELETE` now use **AdminGuard** in addition to **JwtAuthGuard**; only admins can create/update/delete categories. |

### 1.2 High (Addressed)

| Finding | Location | Action |
|--------|----------|--------|
| **Unbounded pagination** | Products list/search | **Fixed.** `products.service.ts`: added `MAX_PAGE_LIMIT = 100` and cap `limit` in `getAllProducts()` and `getProductsByCategory()`. |
| **Swagger exposed in production** | `src/main.ts` | **Fixed.** Swagger UI and spec are only mounted when `NODE_ENV !== 'production'`. |

### 1.3 Medium (Recommendations)

| Finding | Location | Recommendation |
|--------|----------|----------------|
| **Pagination limit uncapped** | Returns (`findAll`, `findByCustomer`, `findByVendor`), Coupons (`findAll`) | Cap `limit` (e.g. max 100) in service or controller to avoid heavy queries. |
| **Health endpoint info** | `src/health.controller.ts` | Avoid returning `NODE_ENV` or `uptime` in production if you want to minimize information disclosure. |
| **Tokens in localStorage** | Frontend auth | Tokens in `localStorage` are exposed to XSS. Prefer httpOnly cookies for refresh token; keep access token in memory or short-lived cookie. |
| **Rate limiting scope** | `ThrottlerGuard` on auth controller only | Consider applying throttling to other sensitive or expensive endpoints (e.g. password reset, search, upload). |

### 1.4 Low / Informational

| Finding | Recommendation |
|--------|-----------------|
| **Secrets in `.env`** | Ensure `.env` is in `.gitignore` and never committed; use a secrets manager in production. |
| **JWT/refresh expiry** | Confirm access and refresh token TTLs and secret strength are suitable for production. |

### 1.5 Positive Security Controls in Place

- **Authentication:** JWT + refresh flow; bcrypt for passwords; password and refreshToken excluded from API responses.
- **Authorization:** Orders service enforces customer/vendor checks in `getOrder`, `cancelOrder`, `updateOrderStatus`.
- **Input:** Global `ValidationPipe` with `whitelist` and `forbidNonWhitelisted`; `SanitizeInterceptor` strips script/event handlers and dangerous URLs.
- **Headers & CORS:** Helmet enabled; CORS allowlist (including production domains).
- **Upload:** Auth required; image types and size/count limits (e.g. 10MB, 10 files).

---

## 2. Performance Findings

### 2.1 Addressed

- **Products pagination:** `limit` is now capped at 100 for list and category product queries to avoid unbounded result sets and heavy DB load.

### 2.2 Recommendations

| Area | Recommendation |
|------|----------------|
| **Returns / Coupons pagination** | Cap `limit` (e.g. max 100) for list endpoints to align with products. |
| **Caching** | Consider response caching for high-read, low-change endpoints (e.g. categories tree, featured products) via Redis or in-memory cache. |
| **Frontend** | Lazy-load below-the-fold content; optimize images (format, size, CDN); monitor bundle size and consider code-splitting for admin/vendor vs customer flows. |

### 2.3 Database Indexes

Existing schema indexes are in place for:

- **Products:** text (name, description, tags), vendorId, categoryId, price, rating, createdAt, isFeatured + isActive.
- **Orders:** customerId, items.vendorId, status, createdAt.
- **Returns:** customerId, vendorId, orderId, status.
- **Users:** role.
- **Reviews:** productId, userId, rating, createdAt.
- **Categories:** parentId, isActive.
- **Coupons:** isActive, startDate, endDate.
- **Notifications, Payouts, Wishlist, Shipping:** relevant query fields.

No additional indexes were required for the audited query patterns.

---

## 3. Files Changed (Summary)

| File | Changes |
|------|---------|
| `src/modules/users/users.controller.ts` | Import `AdminGuard`, `ForbiddenException`, `Req`; `GET /` and `DELETE /:id` use `AdminGuard`; `GET /:id`, `PUT /:id`, `GET /:id/stats` enforce own-profile-or-admin. |
| `src/modules/returns/returns.controller.ts` | `PUT :id/status` now uses `AdminGuard`. |
| `src/modules/categories/categories.controller.ts` | Import `AdminGuard`; `POST`, `PUT`, `DELETE` use `JwtAuthGuard` + `AdminGuard`. |
| `src/modules/products/products.service.ts` | `MAX_PAGE_LIMIT = 100`; `getAllProducts` and `getProductsByCategory` cap `limit`. |
| `src/main.ts` | Swagger setup wrapped in `NODE_ENV !== 'production'`. |

---

## 4. Next Steps

1. **Apply pagination cap** to returns and coupons list endpoints (same pattern as products).
2. **Review token storage** on the frontend and move to httpOnly cookies where feasible.
3. **Optionally** restrict or simplify the health response in production.
4. **Monitor** auth and high-traffic endpoints and extend rate limiting if needed.
5. **Run** regression tests (especially admin vs customer vs vendor) after these changes.

---

*End of report.*
