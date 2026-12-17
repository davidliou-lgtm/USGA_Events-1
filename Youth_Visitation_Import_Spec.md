# Youth Visitation Template — Import & Mapping Specification

## Overview
This document captures the approved field mapping, new field definitions, and system integration details for adding **`Youth Visitation`** as a regional **18+** event template to the **USGA Events Registration Form Generator**.

* **Target Spreadsheet:** `USGA Events Registration` (`1ZfdmYXN82Mtj3fginstI6aItvvBQNsNoj08s6hCNKF0`)
* **Apps Script Project:** `1yM5ZN3pPqJ_qDWdtoSEOp5KmU9k82-kRrqIqxhaZoRKkkDw9YpKQnwd5`
* **Source Form 1 (Registration):** `YYYY SWR Youth Phoenix Visitation Registration` (`1sERXgnRsCgJYyvBweITk4UBITwe8E6ruCBBGjrpaaAQ`)
* **Source Form 2 (Planning):** `YYYY SWR Youth Phoenix Visitation Planning` (`1S3IOtn1lTAhb88CcY_dcqKh0X5mjDO0uksPX_Ar2Kcg`)

---

## Approved Design Decisions

1. **Merge Form 1 & Form 2:** Combined into a single **`Youth Visitation`** template. Duplicate `Name` from Form 2 is removed, and Form 2 planning questions are **Optional**.
2. **Regional & Age Scope (18+):**
   * Added to `regionalEvents` in `Sidebar.html` so Region selection applies.
   * **Excluded** from `minorTemplates` in `Code.gs` and `Sidebar.html` (event is for participants 18+).
3. **`Local Church` — Option C (Dynamic Regional Radio List):**
   * When a **Region** is selected in the Sidebar, `Local Church` renders as a **Required Radio** question populated with that region's churches from the `Airport Mapping` tab, plus an **`Other:`** text option (`.showOtherOption(true)`).
   * When no Region is selected (national events), `Local Church` remains a standard `Short Answer Text` field.
4. **Standard USGA Contact & Safety Fields Included:** `Phone`, `Gender`, `Emergency Contact Person`, `Emergency Contact Relationship`, and `Emergency Contact Phone`.
5. **Standard USGA Release Section Included:** Replaces the legacy manual PDF upload/email (`swryc@tjc.org`) workflow with the built-in `CONSENT AND WAIVERS` section (`General Media Release Consent`, `Medical Consent and Liability Release Consent`, `Signature by Participant/Authorized Signatory`).
6. **Genericized Wording:** Hardcoded dates and locations (`Friday, November 22`, `Sunday, November 24`, `SoCal to Phoenix`, `San Diego`) are removed from field titles so the template is reusable across all regions and years. Event-specific dates/stopovers can be placed in the form description or field help text.

---

## New Fields to Import into `Field Dictionary`

| Category | Field Name | Input Type | Required | Choice 1 | Choice 2 | Choice 3 | Additional Choices |
|---|---|---|:---:|---|---|---|---|
| **Other Travel Logistics** | `Will you need a ride to the event?` | Radio | `TRUE` | `Yes` | `I will arrange my own transportation` | | |
| **Other Travel Logistics** | `Will you need a ride back from the event?` | Radio | `TRUE` | `Yes` | `I will arrange my own transportation` | | |
| **Other Travel Logistics** | `When is the EARLIEST you can depart for the event?` | Radio | `FALSE` | `11am` | `11:30am` | `12pm` | `12:30pm`, `1pm`, `1:30pm`, `2pm`, `2:30pm`, `3pm`, `3:30pm`, `4pm`, `Other:` |
| **Other Travel Logistics** | `Are you able and willing to help as a driver?` | Radio | `FALSE` | `Yes, and I am at least 25 years old.` | `Yes, but I am under 25 years old.` | `No, I am not able to.` | |
| **Other Travel Logistics** | `Return Trip Availability` | Radio | `FALSE` | `I need to be back by 8pm.` | `I can be back by 10pm.` | `Other:` | |
| **Releases & Feedback** | `Additional Comments` | Paragraph | `FALSE` | | | | |

---

## Complete `Youth Visitation` Template Field Mapping (In Form Order)

| # | Category / Section | Legacy Form 1 / Form 2 Source | Target System Field (`Field Dictionary`) | Input Type & Options | Req? | Notes |
|---|---|---|---|---|:---:|---|
| 1 | **Personal & Contact Info** | Form 1 Q1 (`Name`) + Form 2 Q1 (`Name`) | `First Name` | Short Answer Text | Yes | Splits legacy `Name`; eliminates duplicate `Name` from Form 2. |
| 2 | **Personal & Contact Info** | Form 1 Q1 (`Name`) + Form 2 Q1 (`Name`) | `Last Name` | Short Answer Text | Yes | Used by `Participants`, `Check-In`, and `Logistics` tabs. |
| 3 | **Personal & Contact Info** | Form 1 Q2 (`E-Mail`) | `Email` | Short Answer Text | Yes | Primary confirmation & edit-link recipient. |
| 4 | **Personal & Contact Info** | *(Added: USGA Standard Contact)* | `Phone` | Short Answer Text | Yes | Standard mobile contact field. |
| 5 | **Personal & Contact Info** | *(Added: USGA Standard Contact)* | `Gender` | Radio (`Male`, `Female`) | Yes | Standard demographic/lodging field. |
| 6 | **Personal & Contact Info** | Form 1 Q3 (`Church`) | `Local Church` *(Option C: Dynamic by Region)* | Radio (Region's churches from `Airport Mapping` + `Other:`) | Yes | Dynamically populated by Sidebar Region; feeds `Local Church/Place of Worship`. |
| 7 | **Personal & Contact Info** | *(Added: USGA Standard Safety)* | `Emergency Contact Person` | Short Answer Text | Yes | Standard emergency contact name. |
| 8 | **Personal & Contact Info** | *(Added: USGA Standard Safety)* | `Emergency Contact Relationship` | Short Answer Text | Yes | Relationship to participant. |
| 9 | **Personal & Contact Info** | *(Added: USGA Standard Safety)* | `Emergency Contact Phone` | Short Answer Text | Yes | Emergency contact phone number. |
| 10 | **Other Travel Logistics** | Form 1 Q5 (`Will you need a ride from SoCal to Phoenix?`) | `Will you need a ride to the event?` | Radio (`Yes`, `I will arrange my own transportation`) | Yes | Genericized carpool field; avoids triggering flight/train branching. |
| 11 | **Other Travel Logistics** | Form 1 Q6 (`Will you need a ride back from Phoenix to SoCal?`) | `Will you need a ride back from the event?` | Radio (`Yes`, `I will arrange my own transportation`) | Yes | Genericized carpool field; avoids triggering flight/train branching. |
| 12 | **Other Travel Logistics** | Form 2 Q2 (`When is the EARLIEST you can depart from SoCal to Phoenix on Friday, November 22?`) | `When is the EARLIEST you can depart for the event?` | Radio (`11am`–`4pm` in 30m increments + `Other:`) | No | Genericized; marked **Optional**. |
| 13 | **Other Travel Logistics** | Form 2 Q3 (`Are you able and willing to help as a driver?`) | `Are you able and willing to help as a driver?` | Radio (`Yes, and I am at least 25 years old.`, `Yes, but I am under 25 years old.`, `No, I am not able to.`) | No | Marked **Optional**. |
| 14 | **Other Travel Logistics** | Form 2 Q4 (`Return Trip on Sunday, November 24`) | `Return Trip Availability` | Radio (`I need to be back by 8pm.`, `I can be back by 10pm.`, `Other:`) | No | Genericized; marked **Optional**. |
| 15 | **Lodging & Accommodation** | Form 1 Q4 (`Any food allergies?`) | `Food/Medicine Restrictions` | Paragraph | No | Existing standard field; syncs to `Logistics`, `Check-In`, and `Summary` tabs. |
| 16 | **Releases & Feedback** | Form 1 Q8 (`Additional Comments`) | `Additional Comments` | Paragraph | No | General open-ended comments/notes field. |
| 17 | **Releases & Feedback** | Form 1 Q7 (`General Media, Medical Consent, and Liability Release Form`) | `General Media Release Consent` | Radio (`Yes, I consent.` / `No, I choose to opt out...`) | Yes | Part of standard `CONSENT AND WAIVERS` section. |
| 18 | **Releases & Feedback** | Form 1 Q7 (`General Media, Medical Consent, and Liability Release Form`) | `Medical Consent and Liability Release Consent` | Radio (`Yes, I consent.` / `No, I do not grant...`) | Yes | Part of standard `CONSENT AND WAIVERS` section; `No` triggers auto-rejection. |
| 19 | **Releases & Feedback** | Form 1 Q7 (`General Media, Medical Consent, and Liability Release Form`) | `Signature by Participant/Authorized Signatory` | Short Answer Text | Yes | Electronic signature replacing manual PDF upload/email. |

---

## Legacy Release Field vs. USGA Standard Release Section

* **Legacy Form 1 Q7:** `General Media, Medical Consent, and Liability Release Form [LINK THE RELEASE FORM TO THE QUESTION]`
  * Checkboxes instructing registrants to download a PDF, name it `Simon Peter - YYYY SWRYF Release Form`, and upload to a separate Google Form or email to `swryc@tjc.org`.
* **USGA Standard `CONSENT AND WAIVERS` Section:**
  1. **`General Media Release Consent`:** Full legal preamble + Required Radio (`Yes, I consent.` / `No, I choose to opt out...`).
  2. **`Medical Consent and Liability Release Consent`:** 5-paragraph legal waiver using the standardized USGA entity clause (General Assembly, related local churches and houses of prayer, and authorized personnel) + Required Radio (`Yes, I consent.` / `No, I do not grant medical consent...`). Selecting `No` automatically marks the registration as rejected/cancelled and sends an automated notification email.
  3. **`Signature by Participant/Authorized Signatory`:** Required Short Answer Text capturing full legal name as electronic signature and acceptance of `https://tjc.org/terms-conditions/`.

---

## Option C: Dynamic Regional `Local Church` List (from `Airport Mapping`)

When a **Region** is selected in `Sidebar.html`, `Local Church` renders as a Required Radio list with `.showOtherOption(true)`:

* **Southwest Region (`SWR`):** `Baldwin Park`, `Canoga Park`, `Cerritos`, `Denver`, `Garden Grove`, `Glendale`, `Irvine`, `Ontario`, `Phoenix`, `San Diego` *(+ `Other:`)*
* **Northwest Region (`NWR`):** `East Bay`, `Pacifica`, `Portland`, `Sacramento`, `San Jose`, `Seattle` *(+ `Other:`)*
* **Central Region (`Central`):** `Austin`, `Chicago`, `Dallas`, `Houston` *(+ `Other:`)*
* **East Region (`East`):** `Atlanta`, `Boston`, `Brooklyn`, `Elizabeth`, `Flushing`, `Hillsborough`, `Manhattan`, `Miami`, `Orlando`, `Philadelphia`, `Queens`, `Raleigh`, `Tampa`, `Washington DC` *(+ `Other:`)*

---

## Implementation Checklist (Next Steps)

1. **`Code.gs`:**
   * Add the 6 new fields to `setupFieldDictionary(ss)`.
   * Add `'Youth Visitation'` row to `setupTemplates(ss)`.
   * Update `addFieldToForm()` to handle Option C for `Local Church` (read region churches from `Airport Mapping` when `payload.eventDetails.region` is set, and support `Other:` option on the new Radio fields).
   * Add `'Youth Visitation'` to `regionalEvents` (where applicable) and keep it excluded from `minorTemplates`.
2. **`Sidebar.html`:**
   * Add `'Youth Visitation'` to `regionalEvents` arrays so the Region dropdown appears when selected.
3. **`USGA Events Registration` Spreadsheet:**
   * Append the 6 new fields to `Field Dictionary`.
   * Append the `Youth Visitation` template row to `Templates`.
4. **Documentation:**
   * Update `EventTemplatesIndex.md` and `MasterFieldDictionary.md`.
