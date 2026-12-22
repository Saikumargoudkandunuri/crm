# BACKEND CONTRACT — Metal & More Interiors CRM

> **PROTOTYPE NOTICE**: This frontend runs completely offline using `localStorage` (records) and `IndexedDB` (compressed file blobs). Every UI screen reads and writes exclusively through the async services in `src/services/*`. Replacing these mock services with a REST/GraphQL client (e.g., Hostinger Node/PHP API + PostgreSQL + S3/R2 + WhatsApp Business API + FCM/Web Push) requires **zero UI component changes** as long as these contracts are preserved.

## Cross-Cutting Headers & Guarantees (for future backend)
- `Authorization: Bearer <session_token>` — HttpOnly Secure SameSite=Lax cookie or JWT; **never** store plaintext passwords. Use Argon2id / bcrypt hashing on the server.
- `Idempotency-Key: <uuid>` — Required on all mutating POST/PATCH requests (offline queue retries must not create duplicate events, projects, or payments).
- `If-Match: <version>` — Optimistic concurrency check on Leads, SiteVisits, and Projects. Server returns `409 Conflict` with `{ code: "VERSION_CONFLICT", changedByName, currentVersion }`.
- Server assigns authoritative timestamps (stored UTC, rendered IST `Asia/Kolkata`), quotation version numbers (`v1`, `v2`, `v3`), SHA-256 hashes, and project creation locks (`UNIQUE(lead_id)`).
- Money is stored and transmitted as **integer paise** (`100 paise = Rs 1`). Never floats.
- **Server-side PDF optimization will be added with the backend** (e.g., Ghostscript / qpdf linearization + virus scanning). Browser stores PDFs unmodified.
- **WhatsApp Business API** will dispatch one-time invite links, follow-up nudges, and quote updates where noted.

---

## 1. `authService` (`src/services/authService.ts`)
| Method | Endpoint Suggestion | Payload | Response | Rules Enforced |
|---|---|---|---|---|
| `getCurrentUser()` | `GET /api/auth/me` | — | `User \| null` | Active session check |
| `listUsers()` | `GET /api/users` | — | `User[]` | Everyone can read active staff directory |
| `switchDemoRole(userId)` | *(prototype only)* | `{ userId: string }` | `User` | Removed in production |
| `createUser(input, actor)` | `POST /api/users` | `{ fullName, phone, role, email?, team? }` | `{ user: User, inviteLink: string, inviteToken: string }` | Only Admin, CEO, Manager, HR. Manager/HR cannot create Admin/CEO. Unique +91 phone. |
| `sendInvite(userId, actor)` | `POST /api/users/:id/invite` | — | `{ inviteLink, expiresAt }` | 24h expiry, single-use token. **WhatsApp invite will be sent here once connected.** |
| `validateInviteToken(token)` | `GET /api/auth/invite/:token` | — | `{ valid: boolean, user?: { fullName, phone, role }, reason?: string }` | Expired or already used returns invalid |
| `completeInviteActivation(token, password)` | `POST /api/auth/invite/activate` | `{ token, password }` | `User` | Min 10 chars, strength + common-password check, single-use |
| `requestPhoneActivationOtp(phone)` | `POST /api/auth/activate/otp` | `{ phone }` | `{ neutralMessage: string, rateLimited?: boolean }` | Neutral copy (no user enumeration), 5 tries/hour rate limit. Prototype OTP `123456`. |
| `verifyPhoneOtpAndActivate(phone, otp, password)` | `POST /api/auth/activate/verify` | `{ phone, otp, password }` | `User` | Marks user active, creates session |
| `updateUserRole(userId, newRole, actor)` | `PATCH /api/users/:id/role` | `{ newRole }` | `User` | Nobody promotes themselves or above their own level; only Admin sets Admin/CEO. Logged. |
| `deactivateUser(userId, actor)` | `POST /api/users/:id/deactivate` | — | `{ reassignedLeadIds: string[], reassignedVisitIds: string[] }` | Blocks last active Admin. Revokes sessions. Moves open leads/visits to manager pool as `Needs next step`. |
| `listSessions(userId?)` | `GET /api/auth/sessions` | — | `SessionRecord[]` | Active device sessions |
| `logoutEverywhere(userId, actor)` | `POST /api/auth/sessions/revoke-all` | — | `{ revokedCount: number }` | Invalidates all tokens |

## 2. `leadsService` (`src/services/leadsService.ts`)
| Method | Endpoint Suggestion | Payload | Response | Rules Enforced |
|---|---|---|---|---|
| `listLeads(filters?)` | `GET /api/leads` | `LeadFilter` | `Lead[]` | Everyone can view |
| `getLeadById(leadId)` | `GET /api/leads/:id` | — | `Lead \| null` | Includes customer, open follow-ups, pending call |
| `listCustomers()` | `GET /api/customers` | — | `Customer[]` | Multi-phone support |
| `listFollowUps()` | `GET /api/followups` | — | `FollowUp[]` | Grouped: Needs next step, Call outcome pending, Overdue, Today, Upcoming |
| `listSiteVisits()` | `GET /api/site-visits` | — | `SiteVisit[]` | Schedule & conflict check |
| `listTimeline(leadId, filter?)` | `GET /api/leads/:id/timeline` | `{ category? }` | `TimelineEvent[]` | Append-only, never edited/deleted |
| `createLead(input, actor, idempotencyKey?)` | `POST /api/leads` | `CreateLeadInput` | `{ lead, merged?: boolean, reopened?: boolean, warning?: string }` | Duplicate phone normalization: same open job merges; Lost lead reopens; different job creates linked lead under same customer. |
| `claimLead(leadId, actor, expectedVersion)` | `POST /api/leads/:id/claim` | `{ expectedVersion }` | `Lead` | Atomic first-claim wins; else `409 Already claimed by X`. |
| `updateLeadDetails(leadId, patch, actor, expectedVersion)` | `PATCH /api/leads/:id` | `Partial<Lead>` | `Lead` | Permission check + optimistic version |
| `startCall(leadId, actor, source?)` | `POST /api/leads/:id/calls/start` | `{ source?: 'crm_tap' \| 'outside_crm' \| 'inbound' }` | `{ pendingCall: PendingCall, concurrentCallerWarning?: string }` | Blocks if actor already has a pending call on any lead. Writes immutable call_clicked event. Applies to ALL roles including CEO/Admin. |
| `resolveCallOutcome(input, actor)` | `POST /api/leads/:id/calls/:callId/outcome` | `CallOutcomeInput` | `{ lead, followUp?, siteVisit? }` | Mandatory note ≥15 chars (except mistake). Enforces Rule 1 (next step, quote task, visit picker, Won/Lost). Supports `tapped_by_mistake`. |
| `completeFollowUp(followUpId, resolution, actor)` | `POST /api/followups/:id/complete` | `FollowUpResolution` | `{ lead, nextFollowUp? }` | Rule 1: cannot complete without scheduling next follow-up, Won, or Lost. |
| `createFollowUp(input, actor)` | `POST /api/followups` | `CreateFollowUpInput` | `FollowUp` | Logs event |
| `changeLeadStage(leadId, newStage, actor, nextStep?)` | `POST /api/leads/:id/stage` | `{ newStage, lostReason?, lostNote?, nextFollowUp?, expectedVersion }` | `Lead` | Rule 1: open lead needs follow-up; Lost needs reason (Other ≥10 chars); Won requires accepted quotation. Blocks close if actor has pending call. |
| `reopenLead(leadId, reason, nextFollowUp, actor)` | `POST /api/leads/:id/reopen` | `{ reason, nextFollowUp }` | `Lead` | Logs `reopened` event |
| `assignSiteVisit(input, actor)` | `POST /api/site-visits` | `{ leadId, assigneeId, scheduledAt \| null, toBeFixedFollowUp?, reason?, expectedVersion? }` | `{ siteVisit, conflictWarning?: string, churnFlagged?: boolean }` | Optimistic version check, 2h conflict warning, >3 reassignments/24h manager alert, notification sent. |
| `reassignSiteVisit(visitId, assigneeId, reason, actor, expectedVersion)` | `POST /api/site-visits/:id/reassign` | `{ assigneeId, reason, expectedVersion }` | `{ siteVisit, conflictWarning?: string, churnFlagged?: boolean }` | One-tap take-back or reassign. Throws `VERSION_CONFLICT` on concurrent edits. |
| `completeSiteVisit(visitId, outcome, actor)` | `POST /api/site-visits/:id/outcome` | `{ status: 'done' \| 'rescheduled' \| 'cancelled', note, nextStep?, newTime? }` | `{ siteVisit, lead }` | Visit done requires next step (quote, follow-up, or Lost). |
| `reassignLeadOwner(leadId, newOwnerId, reason, actor, expectedVersion)` | `POST /api/leads/:id/reassign` | `{ newOwnerId, reason, expectedVersion }` | `{ lead, churnFlagged?: boolean }` | Anyone can reassign; every change logged; version checked. |
| `addNote(leadId, text, actor)` | `POST /api/leads/:id/notes` | `{ text }` | `TimelineEvent` | Append-only |
| `bulkAssignLeads(leadIds, newOwnerId, actor)` | `POST /api/leads/bulk-assign` | `{ leadIds, newOwnerId }` | `{ updated: number }` | Logs each |
| `bulkArchiveLeads(leadIds, reason, actor)` | `POST /api/leads/bulk-archive` | `{ leadIds, reason }` | `{ updated: number }` | Reason required |

## 3. `quotationsService` (`src/services/quotationsService.ts`)
| Method | Endpoint Suggestion | Payload | Response | Rules Enforced |
|---|---|---|---|---|
| `listQuotations(leadId?)` | `GET /api/quotations` | `{ leadId? }` | `Quotation[]` | Oldest to newest per number |
| `uploadQuotation(input, actor)` | `POST /api/quotations` | `UploadQuotationInput` | `{ quotation, warnings: string[] }` | **Serial mutex assigns version number server-side** so concurrent uploads become `v2` & `v3`. Warns on duplicate number+version, cross-customer reuse, 10x amount anomaly. Creates auto follow-up due in `N` days (default 2). |
| `updateQuotationStatus(id, status, actor, reason?)` | `PATCH /api/quotations/:id/status` | `{ status, reason? }` | `Quotation` | Marking Revised after Accepted logs warning event. Archiving requires reason. |
| `archiveQuotation(id, reason, actor)` | `POST /api/quotations/:id/archive` | `{ reason }` | `Quotation` | Never deletes; logs reason. |
| `compareVersions(idA, idB)` | `GET /api/quotations/compare` | `{ idA, idB }` | `QuotationComparison` | Side-by-side diff |

## 4. `filesService` (`src/services/filesService.ts`)
| Method | Endpoint Suggestion | Payload | Response | Rules Enforced |
|---|---|---|---|---|
| `uploadFile(input, actor)` | `POST /api/files` | `UploadFileInput` (multipart) | `FileRecord` | Browser compresses images (EXIF fix, max 2000px long side, WebP/JPEG q≈0.8, 400px thumb). Rejects duplicate SHA-256 hashes. PDF stored unmodified (*server-side PDF optimization will be added with the backend*). |
| `listFiles(filter)` | `GET /api/files` | `{ leadId?, quotationId?, projectId? }` | `FileRecord[]` | Everyone views; uploads require sales/manager/CEO/admin |
| `getFileBlobUrl(fileId)` | `GET /api/files/:id/url` | — | `string` (signed URL in prod) | Resolves IndexedDB Blob or local asset URL |
| `getStorageStats()` | `GET /api/files/stats` | — | `StorageStats` | Total bytes used, original bytes, saved bytes, file count |

## 5. `paymentsService` (`src/services/paymentsService.ts`)
| Method | Endpoint Suggestion | Payload | Response | Rules Enforced |
|---|---|---|---|---|
| `listProjects()` | `GET /api/projects` | — | `Project[]` | Salesperson sees % received only (UI + DTO redaction helper `redactProjectForRole`). |
| `getProjectById(projectId)` | `GET /api/projects/:id` | — | `Project \| null` | Includes payments, stage history, overrides |
| `createProjectFromWonLead(leadId, quotationId, actor)` | `POST /api/projects` | `{ leadId, quotationId }` | `{ project, alreadyExisted: boolean }` | **Idempotent**: exactly one project per lead even if Won tapped twice. |
| `recordPayment(input, actor)` | `POST /api/projects/:id/payments` | `RecordPaymentInput` | `Payment` | Accounts, Manager, CEO, Admin only. Integer paise. Auto-notifies owner/Accounts when gate reached. |
| `reversePayment(paymentId, reason, actor)` | `POST /api/payments/:id/reverse` | `{ reason }` | `Payment` | Never edits/deletes; writes negative reversal entry. |
| `reviseContractValue(projectId, newValuePaise, reason, actor)` | `PATCH /api/projects/:id/contract` | `{ newValuePaise, reason }` | `Project` | Recalculates % received and logs event. |
| `advanceProjectStage(projectId, targetStage, actor)` | `POST /api/projects/:id/stage` | `{ targetStage }` | `Project` | Blocks `Design in progress` if received % < gate (default 20%) unless CEO/Admin override exists. |
| `overridePaymentGate(projectId, reason, actor)` | `POST /api/projects/:id/gate-override` | `{ reason }` | `Project` | CEO & Admin ONLY. Mandatory reason. Logged & surfaced on CEO dashboard. |

## 6. `notificationsService` (`src/services/notificationsService.ts`)
| Method | Endpoint Suggestion | Payload | Response | Rules Enforced |
|---|---|---|---|---|
| `listInbox(userId)` | `GET /api/notifications` | — | `NotificationItem[]` | First name + short reason only (never full phone) |
| `markRead(notificationId)` | `PATCH /api/notifications/:id/read` | — | `void` | Per-user |
| `markAllRead(userId)` | `POST /api/notifications/read-all` | — | `void` | Per-user |
| `pushNotification(input)` | *(FCM / Web Push later)* | `CreateNotificationInput` | `NotificationItem \| null` | Deduplicated, respects quiet hours (21:00–08:00 IST), daily cap w/ priority |
| `runReminderSweep()` | *(Cron worker later)* | — | `number` | Checks 30s intervals for due/15m-before/overdue follow-ups, >30m pending calls, >15m untouched New leads |
| `getCoverageTable()` | `GET /api/notifications/coverage` | — | `NotificationCoverageRow[]` | Admin/Manager table of granted / denied / never asked |
| `setPermissionStatus(userId, status)` | `PATCH /api/users/:id/notification-permission` | `{ status }` | `void` | Synced from browser Notification API tap |
