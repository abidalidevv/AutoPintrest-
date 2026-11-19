# Pinterest Developer App Approval & Standard Access Checklist

**Purpose:** Complete preparation guide for the owner to apply for and pass Pinterest's "Standard Access" App Review.

---

## 1. Overview of Pinterest Access Tiers

Pinterest uses a tiered developer model:
1. **Trial Access (Sandbox):**
   - Automatically granted upon app creation in the Pinterest Developer Portal.
   - **Limitations:** All created boards, pins, and comments are visible **only to the developer account**. They do not appear in public feeds or search results.
   - **Purpose in PinPilot AI:** Used for initial OAuth testing and sandbox verification.
2. **Standard Access (Production):**
   - Requires formal submission, compliance review, and approval by the Pinterest Developer Operations team.
   - **Capabilities:** Creates public Pins visible to all Pinterest users, enables production analytics, and allows scheduling for production distribution.

---

## 2. Pre-Submission Requirements

Before submitting your Pinterest Developer App for Standard Access, verify each requirement:

- [ ] **Public Company / App Website:** A clean, accessible landing page explaining what PinPilot AI is (e.g., "A content planning and management tool for publishers").
- [ ] **Public Privacy Policy:** Hosted at a live public URL (e.g., `https://yourdomain.com/privacy`), explicitly stating:
  - What Pinterest user data is accessed (boards, user profile).
  - How tokens are stored (encrypted at rest, never shared).
  - Data retention and deletion policies.
- [ ] **Public Terms of Service:** Hosted at a live public URL (e.g., `https://yourdomain.com/terms`).
- [ ] **Exact Redirect URIs:** Matching production callback URL configured in the Pinterest portal:
  - Production: `https://your-domain.com/api/v1/integrations/pinterest/callback`
  - Development: `http://localhost:4000/api/v1/integrations/pinterest/callback`
- [ ] **Requested Scopes (Minimum Necessary):**
  - `boards:read` (List boards for mapping)
  - `boards:write` (Create relevant campaign boards)
  - `pins:read` (Check existing pins and analytics)
  - `pins:write` (Publish approved pins)
  - `user_accounts:read` (Display connected account name)

---

## 3. Demonstration Video Screen-Recording Script (2–3 minutes)

Pinterest App Review requires a video recording demonstrating the OAuth authorization flow and core features.

### Step-by-Step Recording Flow:
1. **Show Login & Settings:** Start on the PinPilot AI dashboard. Navigate to **Integrations -> Pinterest**.
2. **Initiate OAuth:** Click "Connect Pinterest Account". Show the redirect to the official Pinterest authorization consent screen.
3. **Show Permissions:** Point out the clear scopes requested (`boards:read`, `pins:write`, etc.) and click "Allow".
4. **Show Successful Connection:** Show the app returning to the PinPilot dashboard with the connected Pinterest account name and profile badge visible.
5. **Demonstrate Creative Review:** Show an article that was imported, show the generated Pin with title, description, and high-quality image preview.
6. **Demonstrate Approval & Schedule:** Click "Approve", select a board, and show the Pin added to the publishing calendar.
7. **Explain User Value:** State clearly in voiceover: *"PinPilot AI allows our editorial team to create original, high-quality Pins representing our verified web articles, review each Pin for policy compliance, and schedule publication through the official Pinterest API."*

---

## 4. Common Reasons for Rejection & How PinPilot AI Prevents Them

| Pinterest Rejection Reason | PinPilot AI Architectural Prevention |
|---|---|
| **Spam / Mass Repetitive Content** | AI Content Studio generates 8–15 distinct angles per article. Duplicate detection (`phash`) and 24h spacing buffer prevent repetitive Pins. |
| **Broken or Misleading Destination Links** | Automated Quality Gate executes HTTP pre-flight checks and LLM relevance evaluation to ensure destination pages match Pin copy. |
| **Insecure Token Storage** | AES-256-GCM encryption at rest; tokens never sent to frontend. |
| **Excessive Scope Requests** | Only requests scopes strictly required for board management and Pin publishing. |
