# USGA Event Registration Form Generator

Comprehensive Google Apps Script suite powering automated event registration, Google Forms generation, live dual-sheet transportation dispatching, lodging and room inventory management, printable check-in rosters, and registration lifecycle automation for True Jesus Church (USGA) events.

---

## Key Capabilities

- **Self-Service Web App Portal (`WebAppUI.html`, v3.0.0)**:
  - Full-page TJC-branded 2-tab portal (**Create New Event** & **Manage Active Events**) served directly by the Hub's `doGet(e)` endpoint (`executeAs: USER_DEPLOYING`, `access: DOMAIN`).
  - Eliminates the need for event coordinators to open or hold access to the Master Google Sheet, while keeping the Sheet sidebars (`Sidebar.html`, `ManageEventsSidebar.html`) intact for Admins.
  - **Role-Based Access Control (`Authorized Users` tab)**: `Admin` users see and manage all active events; `Coordinator` users only see and manage events where they are the `Coordinator` or `Send-As Mailbox`.
  - **Live Host Church Guide Shortcut**: Automatically places a Google Drive shortcut (`createDriveShortcut_` via Advanced Drive Service v3) to the central Host Church & Coordinator Guide inside each newly provisioned event subfolder—keeping one single source of truth with zero stale copies.
- **Automated Google Form Generation**:
  - Dynamically builds bilingual (English / Traditional Chinese) Google Forms from standardized templates (*CYSC*, *SSC*, *YASC*, *NCC*, *Ministers Workshop*, *NEWW*, *NMCW*, *RETW*, *Youth Visitation*, *Regional Youth Fellowship*).
  - Handles complex conditional branching (Flight vs. Train/Bus vs. Car arrival/departure), minors compliance consent flows, and legal liability waivers.
- **Dedicated Response Workbooks**:
  - Automatically provisions linked response spreadsheets with pre-configured sheets:
    - `Summary Dashboard`: Real-time KPI summaries, demographics, sleep habits, dietary needs, sleeping bag/pillow needs, room capacities, and per-day pre/post-event lodging & arrival/departure volume panels.
    - `Logistics`: Check-in demographics, local church affiliation, and host church stay status.
    - `Lodging`: Dedicated rooming roster filtering for participants staying at the host church with arrival/departure dates, live cancellation, and modification tracking.
    - `Daily Lodging Schedule`: Formula-driven nightly matrix marking `✓` for every night each participant stays, with nightly Total/Male/Female bed counts.
    - `Room Inventory`: Building/room capacity tracking, dynamic remaining spots, and live occupant rosters.
    - `Check-In`: Print-ready (8.5" × 11" / tablet) attendance sheet with interactive check-in and welcome gift checkboxes.
    - `Change Log`: Audit trail recording timestamped before-and-after diffs for lodging and transit updates.
    - `Pickup` & `Drop-Off`: Internal coordinator transit master sheets with one-click copy-ready dispatch SMS generation.
- **Dual-Sheet Transportation Sync**:
  - Decouples coordinator logistics from public volunteer drivers via a dedicated Public Driver Signup Workbook.
  - Masks attendee names and withholds contact PII while dynamically packing families and arrival clusters into vehicle slots using First-Fit-Decreasing bin packing.
- **Registration Lifecycle & Capacity Automation**:
  - Scheduled registration windows (`regStartDate` to `regEndDate`) with automatic opening and closing.
  - Automatic form closure as soon as the event itself begins (`eventStart`).
  - Active event management via Web App or sidebar (`Manage Active Events`) with live attendee capacity tracking and waitlist routing.
  - Automatic background quota cleanup releasing Apps Script submit triggers for closed/ended events.

---

## Architecture Comparison (v3.0.0)

The v3.0.0 Web App Portal adapts the standalone TJC Web App Provisioner pattern (used by the Church Expense Reimbursement System) directly inside the existing Hub Apps Script project so the **Hub-and-Spoke** code-sync model is preserved 100%:

| Dimension | Legacy Sheet Sidebar (v2.x) | Expense Reimbursement Provisioner (Reference) | USGA Event Portal (v3.0.0 Hybrid) |
| :--- | :--- | :--- | :--- |
| **Entry Point** | Master Sheet → `USGA Events` menu → 350px sidebar | Standalone bookmarkable Web App URL | Bookmarkable Web App URL (`doGet(e)`), plus Sheet sidebars for Admins |
| **Code Sync Model** | **Hub-and-Spoke** (1 Hub script updates all spokes) | **Cloned Copies** (bound script copied per church) | **Hub-and-Spoke preserved 100%** (1 Hub script, 1 `clasp push`, zero spoke drift) |
| **Execution Identity** | Coordinator → `UrlFetchApp` POST → Hub `doPost` (`USER_DEPLOYING`) | `USER_ACCESSING` / `ANYONE` (runs as each local church user) | **`USER_DEPLOYING` / `DOMAIN`** (runs directly as `us.events@tjc.org`; no `UrlFetchApp` hop) |
| **Access Control** | Master Sheet sharing + domain check | Open to anyone with link | **`Authorized Users` tab** on Master Sheet (`Admin` vs. `Coordinator` scoping) |
| **Guide Distribution** | Manual link | Copies & personalizes Docs per folder | **Drive v3 Shortcut** to central guide (`HOST_CHURCH_GUIDE_FILE_ID`) |

---

## File Structure

- `Code.gs`: Core backend engine covering Web App `doGet(e)`, `Authorized Users` RBAC, form generation, lifecycle crons, audit tools, response spreadsheet setup, and menu actions.
- `WebAppUI.html`: Full-page TJC-branded 2-tab Web App Portal (**Create New Event** & **Manage Active Events**).
- `Sidebar.html`: Admin Sheet sidebar/modal UI for event creation.
- `ManageEventsSidebar.html`: Admin Sheet sidebar UI for active event management.
- `TransportationSync.gs`: Bidirectional dual-sheet sync engine for volunteer driver rosters and vehicle slot assignments.
- `appsscript.json`: Apps Script manifest with Advanced Drive Service v3 and `USER_DEPLOYING` / `DOMAIN` Web App config.
- `RELEASE_NOTES.md`: Comprehensive historical changelog across all versions.
- `technical_deployment_walkthrough.md`: Detailed technical architecture, setup, and rollout guide.

---

## Recent Updates

See [`RELEASE_NOTES.md`](RELEASE_NOTES.md) for complete version history and details on the latest release (**v3.0.5**).
