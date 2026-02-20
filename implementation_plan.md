# Implementation Plan: Tabulation System Enhancements

This plan outlines the roadmap for transforming the current tabulation tool into a commercial-grade product with high-value features for event organizers.

## Phase 1: Visual & Public Engagement ("The Show")
**Goal:** Create a "wow" factor for the audience and organizers.
**Status:** *In Progress*

### 1.1 "Big Screen" Projector View
*   **Objective:** Auto-updating, high-impact leaderboard for main stage projection.
*   **Components:**
    *   `ProjectorView.js`: Main public-facing component (no auth required or read-only key).
    *   `ProjectorStyles.css`: Large typography, animations, dark mode default.
    *   **Route:** `/projector` (accessible via direct link).
*   **Features:**
    *   Top 5/10 Leaderboard.
    *   "Pageant Mode" vs "Standard Mode" toggles (show/hide scores, show/hide distinct ranks).
    *   Auto-refresh interval (5s).
    *   Fullscreen toggle button.

## Phase 2: Integrity & Control (Chief Adjudicator)
**Goal:** Provide oversight and audit capabilities for the head judge.

### 2.1 Chief Adjudicator Dashboard
*   **Objective:** Real-time monitoring of scoring activities to detect anomalies or delays.
*   **Components:**
    *   `ChiefAdjudicator.js` (Administrator Sub-view).
    *   **Backend:** New endpoint `GET /api/monitor/judges` (aggregate status).
*   **Features:**
    *   **Live Progress Grid:** See which judge has submitted for which contestant.
    *   **Deviation Alerting:** Visual flag if a score differs by >2 standard deviations from the mean (e.g., one judge gives a 2 when others give 9s).
    *   **Score Unlocking:** Admin capability to "Unlock" a submitted score for re-entry if a judge made a mistake.

## Phase 3: Reliability & Robustness ("Offline-First")
**Goal:** Ensure zero data loss during network interruptions.

### 3.1 Offline Queueing System
*   **Objective:** Allow judges to continue scoring without internet.
*   **Implementation:**
    *   **Local Storage:** Save `pending_scores` array in browser LocalStorage.
    *   **Service Worker / Logic:**
        *   On "Submit": Try API call.
        *   If Fail: Save to LocalStorage, update UI to show "⚠ Saved Offline".
        *   Background Retry: Hook into `window.addEventListener('online')` to auto-flush queue.
*   **UI Changes:**
    *   Connection Status Indicator in Judge Header (Green/Red).
    *   "Sync Now" button if pending items exist.

## Phase 4: Customization (White-Labeling)
**Goal:** Allow clients to brand the system as their own.

### 4.1 Branding Engine
*   **Objective:** Dynamic theming without code changes.
*   **Implementation:**
    *   **Settings Store:** New backend collection `settings` (stores logo URL, primary color HEX).
    *   **CSS Variables:** Update `index.css` to use `var(--primary-brand)` instead of hardcoded colors.
    *   **Admin Interface:** Simple "Appearance" tab in Admin settings.
    *   **Logo Injection:** Replace hardcoded "Tabulate.io" with uploaded image/text.

## Phase 5: Documentation & Compliance
**Goal:** Physical backups and legal records.

### 5.1 Printable Score Sheets
*   **Objective:** PDF generation for physical signatures.
*   **Implementation:**
    *   **Library:** Use `jspdf` or backend Go PDF generation (already partially in place).
    *   **Templates:**
        *   *Blank Score Sheet:* Grid of Contestants x Criteria for manual scoring.
        *   *Final Tabulation:* Signed summary for final winner announcement.

---

## Execution Order
1.  **Complete Phase 1 (Projector)** as it provides immediate visual value.
2.  **Execute Phase 2 (Chief Adjudicator)** to secure the scoring integrity.
3.  **Execute Phase 3 (Offline)** to harden the system reliability.
4.  **Execute Phase 4 (Branding)** as a finishing polish.
