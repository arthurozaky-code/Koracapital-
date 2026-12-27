# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Client Clock Manipulation on Daily Yield | `firestore.rules` / `src/services/koraService.ts` | 280 / 449 | Daily yield cycles were checked against client `Date.now()` without server-time enforcement in Firestore rules, allowing a user to advance their system clock to credit all future contract days immediately. | High | Fixed | Enforced server-side `request.time` elapsed 24h checks per credited day inside `investments/{investmentId}` update rules and clamped client timestamps. |
| Uncoupled Wallet Balance Updates & Ghost Referrals | `firestore.rules` | 233 / 300 | Wallet counters could be updated independently of transactions, and referral commission records could be created for arbitrary sponsors without verifying the sponsor chain or matching investment debit. | High | Fixed | Added atomic `getAfter()` ledger coupling across `users`, `investments`, `transactions`, `referrals`, and `referralDirectory`, plus monotonic lifetime counter bounds and sponsor-chain verification. |
| Unreconciled Balance Display | `src/components/Dashboard4K.tsx` / `src/services/ledgerReconciliation.ts` | 115 / 26 | Dashboard displayed `profile.balance` directly without reconciling against confirmed (`status === 'completed'`) transaction records. | Medium | Fixed | Added `reconcileWalletFromTransactions()` to compute available balance and KPIs from confirmed transactions and surface any drift in the Security center. |
| Official Support Reply Tampering | `firestore.rules` | 348 | Ticket owners could modify `replyText` during ticket updates, allowing forged support responses. | Medium | Fixed | Locked `replyText` against modification on `supportTickets` updates so only `status`, `message`, and `updatedAt` can be updated. |
| Spreadsheet Formula Injection in CSV Export | `src/services/ledgerReconciliation.ts` | 109 | Exported transaction descriptions and references were quoted without neutralizing leading `=`, `+`, `-`, or `@` characters. | Medium | Fixed | Added `sanitizeCsvCell()` prefixing formula-triggering characters with `'` before CSV serialization. |
| Raw Error Metadata Exposure & Unsafe LocalStorage Parse | `src/components/ErrorBoundary.tsx` / `src/components/Dashboard4K.tsx` | 20 / 155 | Error boundaries could display serialized internal auth context JSON, and `localStorage` read-notification state lacked array validation. | Low | Fixed | Parsed and stripped internal `authInfo` JSON in `ErrorBoundary` and added strict runtime array type checks for `localStorage` state. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Dependency Vulnerability Scan | `package.json` | Ran `bun audit` across all 437 resolved packages with zero known vulnerabilities found. |
| Input & Amount Validation | `src/services/koraService.ts` | Enforces safe integer checks, CEMAC operator/country allowlists, phone regex checks, canonical plan catalog lookups, and a 10,000,000 FCFA per-transaction cap. |
| PawaPay Gateway Honesty | `src/services/adapters/pawaPayAdapter.ts` | Gateway remains explicitly unconfigured (`isConfigured: false`) and throws an explicit error if live payment intent creation is attempted without validated server credentials. |
| Authenticated Owner Isolation | `firestore.rules` | Requires verified Google Auth (`email_verified == true`) and strict `request.auth.uid` ownership across profiles, contracts, transactions, and support tickets. |

> **Architectural Follow-Up**: While Firestore rules now enforce server-time cycle checks, atomic counter coupling, and sponsor-chain validation, moving treasury deposits/withdrawals and PawaPay webhooks onto a dedicated backend server (Express + PostgreSQL with double-entry ledger) remains recommended before enabling real Mobile Money cash-in/cash-out.

---

## PoC Verification

### 1. Client Clock Fast-Forward Yield Harvesting Blocked on Server
#### Summary
| Field | Value |
|---|---|
| Issue Type | Client Time-Skew Bypass on Investment Yield |
| Impact | High |
| Affected File | `firestore.rules:296-298` |
| Test Scenario | Authenticated owner advances local clock +30 days immediately after contract creation and submits `daysCredited: 30` with a future `lastCreditedAt`. |

#### How It Was Fixed
Firestore update rules on `investments/{investmentId}` now verify both `incoming().lastCreditedAt <= request.time + duration.value(60, 's')` and `request.time >= existing().lastCreditedAt + duration.value((incoming().daysCredited - existing().daysCredited) * 86400 - 60, 's')`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Client with skewed clock submits `updateDoc` setting `daysCredited: 30` | Request reaches Firestore security rules |
| 2 | `firestore.rules` evaluates `request.time >= existing().lastCreditedAt + duration.value(30 * 86400 - 60, 's')` | Evaluates to `false` against Google server time |
| 3 | Write batch/transaction aborts atomically | **Handled Safely (`PERMISSION_DENIED`)** |

#### Conclusion
**Fix Verified** - Yield credits cannot be accelerated beyond real elapsed server time.

---

### 2. Arbitrary Wallet Balance Inflation & Ghost Referral Blocking
#### Summary
| Field | Value |
|---|---|
| Issue Type | Direct Client Ledger Manipulation / Uncoupled Referral Creation |
| Impact | High |
| Affected File | `firestore.rules:235-248, 323-336` |
| Test Scenario | Direct SDK call attempting `updateDoc(users/uid, { balance: 90000000 })` without increasing `totalDeposited`/`totalEarned`, or creating a `referrals` bonus pointing to an unrelated `sponsorUid`. |

#### How It Was Fixed
`users/{userId}` Action B now enforces monotonic lifetime counters and the invariant `incoming().balance <= (incoming().totalDeposited + incoming().totalEarned + incoming().totalReferralEarned - incoming().totalInvested - incoming().totalWithdrawn)`. `referrals/{referralRecordId}` creation requires `sponsorUid` to match `referredByUid`, `parentSponsorUid`, or `grandParentSponsorUid` on the caller's profile alongside an atomic `totalInvested` increase.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Direct write sets `balance: 90000000` without matching counter/transaction or sets an unlinked `sponsorUid` | Request enters `users/{userId}` or `referrals/{referralRecordId}` rule |
| 2 | `incoming().balance <= (...)` or sponsor-chain check evaluates to `false` | Rule evaluation fails |
| 3 | Firestore rejects the write | **Handled Safely (`PERMISSION_DENIED`)** |

#### Conclusion
**Fix Verified** - Unbacked balance inflation and forged referral commissions are blocked by Firestore rules.

---

### 3. CSV Formula Injection Neutralization
#### Summary
| Field | Value |
|---|---|
| Issue Type | Spreadsheet Formula Injection in Transaction Export |
| Impact | Medium |
| Affected File | `src/services/ledgerReconciliation.ts:109-113` |
| Test Scenario | Exporting a transaction whose description begins with `=HYPERLINK("https://example.com","Open")`. |

#### How It Was Fixed
`sanitizeCsvCell()` inspects every exported string cell and prepends a leading single quote (`'`) whenever the trimmed string starts with `=`, `+`, `-`, `@`, or `\t`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `buildTransactionsCsv()` passes `tx.description` to `sanitizeCsvCell()` | Input enters sanitizer |
| 2 | Regex `/^[=+\-@\t]/` matches leading `=` and prepends `'` | Escaped to `"'=HYPERLINK(...)"` |
| 3 | Excel/LibreOffice opens cell as plain text literal | **Handled Safely** |

#### Conclusion
**Fix Verified** - Formula-prefixed transaction text is rendered inert in CSV exports.
