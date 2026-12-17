/**
 * @fileoverview Main backend logic for the USGA Event Registration Form Generator V2
 */

function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('USGA Events')
      .addItem('Open Form Generator (Sidebar)', 'showSidebar')
      .addItem('Open Form Generator (Wide Window)', 'showDialog')
      .addItem('Manage Active Events', 'showManageEventsSidebar')
      .addItem('Refresh Event Dashboard', 'refreshMasterEventDashboardMenu')
      .addSeparator()
      .addItem('Setup Initial Configuration (Run Once)', 'runSetup')
      .addSeparator()
      .addSubMenu(ui.createMenu('Audit Tools')
          .addItem('Run Field Audit (Discover Custom Fields)', 'runFieldAudit')
          .addSeparator()
          .addItem('Setup Historical Forms Description Audit Sheet', 'setupAuditSheet')
          .addItem('Run Historical Forms Description Audit', 'runAudit'))
      .addSeparator()
      .addSubMenu(ui.createMenu('Transportation & Drivers')
          .addItem('Setup / Sync Public Driver Signup Sheet', 'generatePublicTransportationSheetMenu')
          .addItem('Sync Transportation & Drivers Now', 'syncPublicTransportationMenu')
          .addItem('Generate Driver Summary Roster', 'generateDriverSummaryRosterMenu')
          .addSeparator()
          .addItem('Install Auto-Sync Trigger (15 Mins)', 'installTransportationTriggerMenu'))
      .addSeparator()
      .addSubMenu(ui.createMenu('Advanced Maintenance')
          .addItem('Sync Active Events from System Log', 'syncActiveEventsFromSystemLogMenu')
          .addItem('Upgrade Existing Sheet (Full Sync)', 'upgradeExistingSheet')
          .addItem('Rebuild Summary Dashboard for Event Sheet', 'rebuildSummaryDashboardMenu')
          .addItem('Setup / Sync Lodging & Room Inventory Tabs', 'syncLodgingAndRoomsMenu')
          .addItem('Setup / Sync Printable Check-In & Change Log Tabs', 'syncCheckInAndChangeLogMenu')
          .addItem('Import Host Church Rooms into Event Sheet', 'importHostChurchRoomsMenu')
          .addItem('Sync Logistics "Staying at Church" Column', 'syncLogisticsStayingAtChurchMenu')
          .addItem('Standardize Medical Consent Waiver Text', 'standardizeMedicalConsentTextMenu')
          .addItem('Restore Active Event Submit Triggers', 'restoreActiveEventTriggersMenu')
          .addItem('Clean Up Dead Triggers', 'cleanupDeadTriggers')
          .addItem('Delete ALL Triggers (Reset)', 'deleteAllTriggers')
          .addSeparator()
          .addItem('Install Dashboard Auto-Refresh (Every 6 Hours)', 'installDashboardTriggerMenu')
          .addItem('Rebuild Dashboard (Clear Archive Cache)', 'resetDashboardArchiveCacheMenu')
          .addSeparator()
          .addItem('Setup / Open Authorized Users Tab', 'setupAuthorizedUsersMenu')
          .addItem('Configure Host Church Guide Shortcut', 'configureHostChurchGuideShortcut')
          .addItem('Configure Delegated Web App URL', 'configureDelegatedWebApp'))
      .addToUi();
}

function showSidebar() {
  const html = HtmlService.createHtmlOutputFromFile('Sidebar')
      .setTitle('USGA Event Form Generator')
      .setWidth(350);
  SpreadsheetApp.getUi().showSidebar(html);
}

function showDialog() {
  const html = HtmlService.createHtmlOutputFromFile('Sidebar')
      .setTitle('USGA Event Form Generator')
      .setWidth(500)
      .setHeight(750);
  SpreadsheetApp.getUi().showModelessDialog(html, 'USGA Event Form Generator');
}

function showManageEventsSidebar() {
  const html = HtmlService.createHtmlOutputFromFile('ManageEventsSidebar')
      .setTitle('Manage Active Events')
      .setWidth(350);
  SpreadsheetApp.getUi().showSidebar(html);
}

// =======================================================================
// V3.0.0 WEB APP PORTAL, ACCESS CONTROL (RBAC) & DRIVE V3 HELPERS
// =======================================================================

const DEFAULT_MASTER_SPREADSHEET_ID_ = "1ZfdmYXN82Mtj3fginstI6aItvvBQNsNoj08s6hCNKF0";
const DEFAULT_TJC_LOGO_URL_ = "https://drive.google.com/thumbnail?id=1T-yPu0zyc3OVRVBAjGh5jZVyfLe2ZcXJ&sz=w500";
const DEFAULT_HOST_CHURCH_GUIDE_NAME_ = "Host Church & Coordinator Guide (USGA Events)";

/**
 * Returns the active spreadsheet when bound/open in Sheets, or opens the
 * Master Spreadsheet by ID when running headless (Web App / triggers).
 */
function getMasterSpreadsheet_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  const props = PropertiesService.getScriptProperties();
  const masterId = props.getProperty('MASTER_SPREADSHEET_ID') || DEFAULT_MASTER_SPREADSHEET_ID_;
  return SpreadsheetApp.openById(masterId);
}

/**
 * Retries transient Google API / rate-limit errors with exponential backoff.
 */
function withRetry_(label, fn, maxAttempts) {
  const attempts = maxAttempts || 4;
  const delaysMs = [1500, 3000, 6000, 10000];
  let lastErr = null;

  for (let i = 0; i < attempts; i++) {
    try {
      return fn();
    } catch (err) {
      lastErr = err;
      const msg = (err && err.message ? err.message : String(err)).toLowerCase();
      const isTransient =
        msg.includes("rate limit") ||
        msg.includes("quota") ||
        msg.includes("429") ||
        msg.includes("500") ||
        msg.includes("503") ||
        msg.includes("timed out");
      if (!isTransient || i === attempts - 1) {
        throw new Error(`[${label}] ${err && err.message ? err.message : String(err)}`);
      }
      Utilities.sleep(delaysMs[Math.min(i, delaysMs.length - 1)]);
    }
  }
  throw lastErr;
}

/**
 * Extracts a Google Drive File or Folder ID from a URL or raw ID string.
 */
function extractDriveFileId_(input) {
  if (!input) return "";
  const str = String(input).trim();
  const dMatch = str.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (dMatch && dMatch[1]) return dMatch[1];
  const folderMatch = str.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch && folderMatch[1]) return folderMatch[1];
  const idMatch = str.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idMatch && idMatch[1]) return idMatch[1];
  if (/^[a-zA-Z0-9_-]{15,}$/.test(str)) return str;
  return "";
}

/**
 * Creates a Google Drive Shortcut inside parentFolderId pointing to targetId.
 * Uses Advanced Drive Service v3 with supportsAllDrives: true.
 */
function createDriveShortcut_(shortcutName, targetId, parentFolderId) {
  return withRetry_("Create Drive Shortcut", function() {
    return Drive.Files.create(
      {
        name: shortcutName,
        mimeType: "application/vnd.google-apps.shortcut",
        shortcutDetails: {
          targetId: targetId
        },
        parents: [parentFolderId]
      },
      null,
      {
        supportsAllDrives: true,
        fields: "id,name,webViewLink"
      }
    );
  });
}

/**
 * Non-destructively creates or formats the "Authorized Users" tab on the Master Sheet.
 * Columns: Email | Role | Active | Notes
 */
function setupAuthorizedUsersSheet(ss) {
  const targetSs = ss || getMasterSpreadsheet_();
  let sheet = targetSs.getSheetByName("Authorized Users");
  const isNew = !sheet;
  if (!sheet) {
    sheet = targetSs.insertSheet("Authorized Users");
  }

  const headers = ["Email", "Role", "Active", "Notes"];
  if (isNew || sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    const effectiveEmail = (Session.getEffectiveUser().getEmail() || "us.events@tjc.org").toLowerCase().trim();
    sheet.getRange(2, 1, 1, headers.length).setValues([
      [effectiveEmail, "Admin", true, "Master Admin (auto-seeded)"]
    ]);
  } else {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  }

  sheet.getRange(1, 1, 1, headers.length)
    .setFontWeight("bold")
    .setBackground("#23356f")
    .setFontColor("#ffffff");
  sheet.setFrozenRows(1);
  sheet.setColumnWidth(1, 260);
  sheet.setColumnWidth(2, 140);
  sheet.setColumnWidth(3, 90);
  sheet.setColumnWidth(4, 340);

  const roleRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(["Admin", "Coordinator"], true)
    .setAllowInvalid(false)
    .build();
  const activeRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(["TRUE", "FALSE"], true)
    .setAllowInvalid(true)
    .build();
  sheet.getRange("B2:B500").setDataValidation(roleRule);
  sheet.getRange("C2:C500").setDataValidation(activeRule);

  try {
    CacheService.getScriptCache().remove("USGA_AUTHORIZED_USERS_V1");
  } catch (e) {}
  return sheet;
}

/**
 * Menu handler to create/open the "Authorized Users" tab on the Master Sheet.
 */
function setupAuthorizedUsersMenu() {
  const ss = getMasterSpreadsheet_();
  const sheet = setupAuthorizedUsersSheet(ss);
  ss.setActiveSheet(sheet);
  SpreadsheetApp.getUi().alert(
    "Authorized Users Tab Ready",
    "Add @tjc.org emails with Role = 'Admin' (all events) or 'Coordinator' (own events only) and Active = TRUE.",
    SpreadsheetApp.getUi().ButtonSet.OK
  );
}

/**
 * Menu handler to configure the Host Church / Coordinator Guide shortcut target in ScriptProperties.
 */
function configureHostChurchGuideShortcut() {
  const ui = SpreadsheetApp.getUi();
  const props = PropertiesService.getScriptProperties();
  const currentId = props.getProperty("HOST_CHURCH_GUIDE_FILE_ID") || "";
  const currentName = props.getProperty("HOST_CHURCH_GUIDE_NAME") || DEFAULT_HOST_CHURCH_GUIDE_NAME_;

  const urlPrompt = ui.prompt(
    "Configure Host Church Guide Shortcut",
    "Paste the Google Drive/Docs URL or File ID for the Host Church / Coordinator Guide (must be shared as 'Anyone with the link can view').\n\n" +
    "Current File ID: " + (currentId || "(Not configured)") + "\n\n" +
    "Leave blank to disable automatic guide shortcuts:",
    ui.ButtonSet.OK_CANCEL
  );
  if (urlPrompt.getSelectedButton() !== ui.Button.OK) return;

  const raw = urlPrompt.getResponseText().trim();
  if (!raw) {
    props.deleteProperty("HOST_CHURCH_GUIDE_FILE_ID");
    props.deleteProperty("HOST_CHURCH_GUIDE_NAME");
    ui.alert("Cleared", "Host Church Guide shortcut has been disabled.", ui.ButtonSet.OK);
    return;
  }

  const fileId = extractDriveFileId_(raw);
  if (!fileId) {
    ui.alert("Invalid URL or File ID", "Could not extract a valid Google Drive File ID from your input.", ui.ButtonSet.OK);
    return;
  }

  const namePrompt = ui.prompt(
    "Shortcut Display Name",
    "Enter the shortcut name to create inside each event subfolder:\n(Default: " + currentName + ")",
    ui.ButtonSet.OK_CANCEL
  );
  if (namePrompt.getSelectedButton() !== ui.Button.OK) return;
  const customName = namePrompt.getResponseText().trim() || currentName;

  props.setProperty("HOST_CHURCH_GUIDE_FILE_ID", fileId);
  props.setProperty("HOST_CHURCH_GUIDE_NAME", customName);
  ui.alert(
    "Configured",
    "New event subfolders will automatically receive a shortcut named:\n\"" + customName + "\"\npointing to File ID: " + fileId,
    ui.ButtonSet.OK
  );
}

/**
 * Reads the "Authorized Users" tab into a lowercase-email map, cached for 60s.
 */
function getAuthorizedUsersMap_() {
  const cache = CacheService.getScriptCache();
  try {
    const cached = cache.get("USGA_AUTHORIZED_USERS_V1");
    if (cached) return JSON.parse(cached);
  } catch (e) {}

  const map = {};
  try {
    const ss = getMasterSpreadsheet_();
    const sheet = ss ? ss.getSheetByName("Authorized Users") : null;
    if (sheet && sheet.getLastRow() > 1) {
      const data = sheet.getDataRange().getValues();
      const headers = data[0].map(function(h) { return String(h || "").trim().toLowerCase(); });
      const emailIdx = headers.indexOf("email") !== -1 ? headers.indexOf("email") : 0;
      const roleIdx = headers.indexOf("role") !== -1 ? headers.indexOf("role") : 1;
      const activeIdx = headers.indexOf("active") !== -1 ? headers.indexOf("active") : 2;

      for (let i = 1; i < data.length; i++) {
        const email = String(data[i][emailIdx] || "").toLowerCase().trim();
        if (!email) continue;
        const rawRole = String(data[i][roleIdx] || "Coordinator").toLowerCase().trim();
        const role = (rawRole === "admin") ? "admin" : "coordinator";
        const activeVal = data[i][activeIdx];
        const isActive = (activeVal === true) || (String(activeVal).toUpperCase().trim() === "TRUE") || (String(activeVal).toLowerCase().trim() === "yes");
        if (isActive) {
          map[email] = { role: role };
        }
      }
    }
  } catch (e) {
    Logger.log("getAuthorizedUsersMap_ error: " + e.message);
  }

  try {
    cache.put("USGA_AUTHORIZED_USERS_V1", JSON.stringify(map), 60);
  } catch (e) {}
  return map;
}

/**
 * Resolves the caller's authorization and role ('admin' | 'coordinator' | 'none').
 * Sheet-bound calls and the effective Master Admin resolve as 'admin'.
 * Headless calls with a blank activeEmail fail closed ('none') as a defense-in-depth guard.
 */
function getCallerAccessContext_() {
  const activeEmail = (Session.getActiveUser().getEmail() || "").toLowerCase().trim();
  const effectiveEmail = (Session.getEffectiveUser().getEmail() || "").toLowerCase().trim();

  if (SpreadsheetApp.getActiveSpreadsheet() !== null) {
    return { authorized: true, role: "admin", email: activeEmail || effectiveEmail };
  }
  if (!activeEmail) {
    return { authorized: false, role: "none", email: "" };
  }
  if (effectiveEmail && activeEmail === effectiveEmail) {
    return { authorized: true, role: "admin", email: activeEmail };
  }

  const usersMap = getAuthorizedUsersMap_();
  if (usersMap[activeEmail]) {
    return { authorized: true, role: usersMap[activeEmail].role, email: activeEmail };
  }

  return { authorized: false, role: "none", email: activeEmail };
}

/**
 * Ensures the caller is authorized; throws a clear error otherwise.
 */
function assertCallerAuthorized_() {
  const ctx = getCallerAccessContext_();
  if (!ctx.authorized) {
    throw new Error(
      "Access Restricted: Your account (" + (ctx.email || "unknown") + ") is not listed as an active user in the Master Sheet 'Authorized Users' tab. Please contact us.events@tjc.org."
    );
  }
  return ctx;
}

/**
 * Checks whether the caller may access/manage a specific event.
 * Admins can access all events; Coordinators can access events where their email
 * matches coordinatorEmail or contactEmail (Send-As Mailbox).
 */
function canCallerAccessEvent_(ctx, formId, config, masterSs) {
  if (!ctx || !ctx.authorized) return false;
  if (ctx.role === "admin") return true;
  if (!ctx.email) return false;

  const callerEmail = ctx.email.toLowerCase().trim();
  const cfg = config || {};
  const coordEmail = String(cfg.coordinatorEmail || "").toLowerCase().trim();
  const contactEmail = String(cfg.contactEmail || "").toLowerCase().trim();

  if (coordEmail && coordEmail === callerEmail) return true;
  if (contactEmail && contactEmail === callerEmail) return true;

  // Fallback for legacy events whose coordinatorEmail isn't cached in FormsToMonitor yet
  if (!coordEmail && formId) {
    try {
      const ss = masterSs || getMasterSpreadsheet_();
      const logSheet = ss ? ss.getSheetByName("System Log") : null;
      if (logSheet && logSheet.getLastRow() > 1) {
        const data = logSheet.getDataRange().getValues();
        const headers = data[0];
        const formUrlIdx = headers.indexOf("Form URL");
        const coordIdx = headers.indexOf("Coordinator");
        const sendAsIdx = headers.indexOf("Send-As Mailbox");
        const respUrlIdx = headers.indexOf("Response Sheet URL");
        const sId = cfg.sheetId ? String(cfg.sheetId) : "";

        for (let r = 1; r < data.length; r++) {
          const rowFormUrl = formUrlIdx !== -1 ? String(data[r][formUrlIdx] || "") : "";
          const rowRespUrl = respUrlIdx !== -1 ? String(data[r][respUrlIdx] || "") : "";
          const matchesForm = (rowFormUrl && rowFormUrl.indexOf(formId) !== -1) || (sId && rowRespUrl && rowRespUrl.indexOf(sId) !== -1);
          if (matchesForm) {
            const logCoord = coordIdx !== -1 ? String(data[r][coordIdx] || "").toLowerCase().trim() : "";
            const logSendAs = sendAsIdx !== -1 ? String(data[r][sendAsIdx] || "").toLowerCase().trim() : "";
            if (logCoord === callerEmail || logSendAs === callerEmail) {
              return true;
            }
          }
        }
      }
    } catch (e) {
      Logger.log("canCallerAccessEvent_ System Log fallback error: " + e.message);
    }
  }

  return false;
}

/**
 * Throws if the caller is not authorized to view or modify the specified event.
 */
function assertCallerCanAccessEvent_(formId) {
  const ctx = assertCallerAuthorized_();
  if (ctx.role === "admin") return ctx;
  const props = PropertiesService.getScriptProperties();
  const formsToMonitor = JSON.parse(props.getProperty("FormsToMonitor") || "{}");
  const config = formsToMonitor[formId] || {};
  if (!canCallerAccessEvent_(ctx, formId, config)) {
    throw new Error("Access Denied: You do not have permission to manage this event (" + (config.title || formId) + ").");
  }
  return ctx;
}

/**
 * Returns Web App initialization context for WebAppUI.html.
 */
function getWebAppContext() {
  const ctx = getCallerAccessContext_();
  const props = PropertiesService.getScriptProperties();
  const guideId = props.getProperty("HOST_CHURCH_GUIDE_FILE_ID") || "";
  const guideName = props.getProperty("HOST_CHURCH_GUIDE_NAME") || DEFAULT_HOST_CHURCH_GUIDE_NAME_;
  return {
    authorized: ctx.authorized,
    role: ctx.role,
    email: ctx.email,
    defaultLogoUrl: DEFAULT_TJC_LOGO_URL_,
    guideConfigured: !!guideId,
    guideName: guideName,
    guideUrl: guideId ? ("https://drive.google.com/file/d/" + guideId + "/view") : ""
  };
}

/**
 * Formats a date value into human-readable MM/dd/yyyy HH:mm or MM/dd/yyyy for System Log.
 */
function formatLogDate(dtVal) {
  if (!dtVal) return "";
  if (dtVal instanceof Date) {
    return Utilities.formatDate(dtVal, Session.getScriptTimeZone(), "MM/dd/yyyy HH:mm");
  }
  const str = String(dtVal).trim();
  if (!str) return "";
  const d = parseLocalDate(str);
  if (d && !isNaN(d.getTime())) {
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const yyyy = d.getFullYear();
    if (str.includes('T') || str.includes(':')) {
      const hh = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      return `${mm}/${dd}/${yyyy} ${hh}:${min}`;
    }
    return `${mm}/${dd}/${yyyy}`;
  }
  return str;
}

/**
 * Parses a date or string value from System Log into an epoch millisecond timestamp.
 */
function parseLogDateToTimestamp(dtVal) {
  if (!dtVal) return null;
  if (dtVal instanceof Date) return isNaN(dtVal.getTime()) ? null : dtVal.getTime();
  const str = String(dtVal).trim();
  if (!str) return null;

  // Match MM/dd/yyyy HH:mm or MM/dd/yyyy
  const slashMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (slashMatch) {
    const month = parseInt(slashMatch[1], 10) - 1;
    const day = parseInt(slashMatch[2], 10);
    const year = parseInt(slashMatch[3], 10);
    const hours = slashMatch[4] !== undefined ? parseInt(slashMatch[4], 10) : 0;
    const minutes = slashMatch[5] !== undefined ? parseInt(slashMatch[5], 10) : 0;
    const d = new Date(year, month, day, hours, minutes, 0, 0);
    return isNaN(d.getTime()) ? null : d.getTime();
  }

  // Fallback to parseLocalDate (ISO / YYYY-MM-DD)
  const d = parseLocalDate(str);
  return (d && !isNaN(d.getTime())) ? d.getTime() : null;
}

const CHURCH_TIMEZONE_MAP = {
  // Eastern Time (America/New_York)
  'atlanta': 'America/New_York', 'boston': 'America/New_York', 'brooklyn': 'America/New_York',
  'elizabeth': 'America/New_York', 'flushing': 'America/New_York', 'hillsborough': 'America/New_York',
  'manhattan': 'America/New_York', 'miami': 'America/New_York', 'orlando': 'America/New_York',
  'philadelphia': 'America/New_York', 'queens': 'America/New_York', 'raleigh': 'America/New_York',
  'tampa': 'America/New_York', 'washington': 'America/New_York', 'dc': 'America/New_York',
  'new jersey': 'America/New_York', 'new york': 'America/New_York', 'pennsylvania': 'America/New_York',
  'massachusetts': 'America/New_York', 'georgia': 'America/New_York', 'florida': 'America/New_York',
  'north carolina': 'America/New_York', 'east region': 'America/New_York', 'eastern': 'America/New_York',
  'ncc': 'America/New_York',

  // Central Time (America/Chicago)
  'austin': 'America/Chicago', 'chicago': 'America/Chicago', 'dallas': 'America/Chicago',
  'houston': 'America/Chicago', 'rolling meadows': 'America/Chicago', 'fort worth': 'America/Chicago',
  'texas': 'America/Chicago', 'illinois': 'America/Chicago', 'midwest': 'America/Chicago', 'central region': 'America/Chicago',

  // Mountain Time (America/Denver / America/Phoenix)
  'denver': 'America/Denver', 'colorado': 'America/Denver', 'phoenix': 'America/Phoenix', 'arizona': 'America/Phoenix',

  // Pacific Time (America/Los_Angeles)
  'baldwin park': 'America/Los_Angeles', 'canoga park': 'America/Los_Angeles', 'cerritos': 'America/Los_Angeles',
  'east bay': 'America/Los_Angeles', 'garden grove': 'America/Los_Angeles', 'glendale': 'America/Los_Angeles',
  'irvine': 'America/Los_Angeles', 'ontario': 'America/Los_Angeles', 'pacifica': 'America/Los_Angeles',
  'portland': 'America/Los_Angeles', 'sacramento': 'America/Los_Angeles', 'san diego': 'America/Los_Angeles',
  'san francisco': 'America/Los_Angeles', 'san jose': 'America/Los_Angeles', 'seattle': 'America/Los_Angeles',
  'california': 'America/Los_Angeles', 'washington state': 'America/Los_Angeles', 'oregon': 'America/Los_Angeles',
  'west region': 'America/Los_Angeles', 'pacific': 'America/Los_Angeles',
  'northwest region': 'America/Los_Angeles', 'nwr': 'America/Los_Angeles',
  'southwest region': 'America/Los_Angeles', 'swr': 'America/Los_Angeles',

  // Hawaii Time (Pacific/Honolulu)
  'honolulu': 'Pacific/Honolulu', 'hawaii': 'Pacific/Honolulu'
};

/**
 * Resolves the host church or regional IANA time zone identifier from text.
 */
function resolveChurchTimeZone(text, fallbackTz) {
  if (!text) return fallbackTz || Session.getScriptTimeZone();
  const lower = String(text).toLowerCase();
  for (const key in CHURCH_TIMEZONE_MAP) {
    if (lower.includes(key)) {
      return CHURCH_TIMEZONE_MAP[key];
    }
  }
  return fallbackTz || Session.getScriptTimeZone();
}

function syncActiveEventsFromSystemLog() {
  assertCallerAuthorized_();
  return syncActiveEventsFromSystemLogInternal_();
}

function syncActiveEventsFromSystemLogInternal_() {
  const props = PropertiesService.getScriptProperties();
  let ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    const masterId = props.getProperty('MASTER_SPREADSHEET_ID') || "1ZfdmYXN82Mtj3fginstI6aItvvBQNsNoj08s6hCNKF0";
    try {
      ss = SpreadsheetApp.openById(masterId);
    } catch (e) {
      Logger.log("Failed to open master spreadsheet by ID: " + e.message);
    }
  }
  if (!ss) {
    return { synced: 0, total: 0, message: "Could not open active or master spreadsheet." };
  }

  const logSheet = ss.getSheetByName("System Log");
  if (!logSheet) {
    return { synced: 0, total: 0, message: "No 'System Log' sheet found in active spreadsheet." };
  }
  
  const data = logSheet.getDataRange().getValues();
  if (data.length <= 1) {
    return { synced: 0, total: 0, message: "No event records found in System Log." };
  }
  
  const headers = data[0];
  const titleIdx = headers.indexOf("Event Title");
  const templateIdx = headers.indexOf("Template Name");
  const coordinatorIdx = headers.indexOf("Coordinator");
  const formUrlIdx = headers.indexOf("Form URL");
  const respSsUrlIdx = headers.indexOf("Response Sheet URL");
  const folderUrlIdx = headers.indexOf("Drive Folder URL");
  const sendAsIdx = headers.indexOf("Send-As Mailbox");
  const archiveStatusIdx = headers.indexOf("Archive Status");
  const regOpenIdx = headers.indexOf("Registration Open");
  const regCloseIdx = headers.indexOf("Registration Close");
  const eventStartIdx = headers.indexOf("Event Start Date");
  const eventEndIdx = headers.indexOf("Event End Date");
  
  const formsToMonitor = JSON.parse(props.getProperty('FormsToMonitor') || '{}');
  const archivedIds = JSON.parse(props.getProperty('ArchivedFormIds') || '[]');
  
  let syncedCount = 0;
  const respSsUrlMap = (respSsUrlIdx !== -1) ? fetchSmartChipUrlsFromSheetsApi(ss, "System Log", 2, data.length, respSsUrlIdx + 1) : {};
  const folderUrlMap = (folderUrlIdx !== -1) ? fetchSmartChipUrlsFromSheetsApi(ss, "System Log", 2, data.length, folderUrlIdx + 1) : {};
  
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    
    const rawTitle = (titleIdx !== -1 && row[titleIdx]) ? String(row[titleIdx]).trim() : "";
    const tmplName = (templateIdx !== -1 && row[templateIdx]) ? String(row[templateIdx]).trim() : "";
    const isEmailTitle = rawTitle.includes('@');
    const eventTitle = (!isEmailTitle && rawTitle) ? rawTitle : (tmplName || ("Event " + i));
    const formUrl = formUrlIdx !== -1 ? String(row[formUrlIdx]).trim() : "";
    const rawRespSsVal = respSsUrlIdx !== -1 ? String(row[respSsUrlIdx]).trim() : "";
    const rawFolderVal = folderUrlIdx !== -1 ? String(row[folderUrlIdx]).trim() : "";

    let respSsUrl = respSsUrlMap[i + 1] || "";
    if (!respSsUrl) {
      respSsUrl = resolveUrlFromRowData(logSheet, i + 1, {
        headers: headers,
        rowVals: row,
        urlMap: respSsUrlMap
      });
    }
    if (!respSsUrl && rawRespSsVal) {
      respSsUrl = rawRespSsVal;
    }

    let folderUrl = folderUrlMap[i + 1] || "";
    if (!folderUrl && rawFolderVal) {
      folderUrl = rawFolderVal;
    }

    const sendAs = sendAsIdx !== -1 ? String(row[sendAsIdx]).trim() : "us.events@tjc.org";
    
    // Extract sheetId
    let sheetId = null;
    if (respSsUrl) {
      const ssMatch = respSsUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
      if (ssMatch) sheetId = ssMatch[1];
    }

    // Extract folderId
    let folderId = null;
    if (folderUrl) {
      const fMatch = folderUrl.match(/\/folders\/([a-zA-Z0-9_-]+)/);
      if (fMatch) folderId = fMatch[1];
    }

    // Check if any existing monitored form already matches this event by sheetId, title, or publishedUrl
    let formId = null;
    for (const id in formsToMonitor) {
      const cfg = formsToMonitor[id];
      const cfgSheetId = cfg.sheetId || (cfg.sheetUrl ? (cfg.sheetUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/) || [])[1] : null);
      if ((sheetId && cfgSheetId && sheetId === cfgSheetId) ||
          (cfg.title && eventTitle && cfg.title.toLowerCase() === eventTitle.toLowerCase()) ||
          (cfg.publishedUrl && formUrl && cfg.publishedUrl === formUrl)) {
        formId = id;
        break;
      }
    }

    // Handle archived events: purge from formsToMonitor if present
    if (archiveStatusIdx !== -1 && String(row[archiveStatusIdx]).toLowerCase().trim() === "archived") {
      if (formId) {
        delete formsToMonitor[formId];
        if (!archivedIds.includes(formId)) archivedIds.push(formId);
      }
      continue;
    }
    
    // If not found in existing formsToMonitor, resolve formId through all available paths:
    if (!formId) {
      // 1. Check if Form URL has direct form edit/view ID (not /d/e/)
      if (formUrl) {
        const directMatch = formUrl.match(/\/forms\/d\/([a-zA-Z0-9_-]+)/);
        if (directMatch && directMatch[1] !== 'e') {
          formId = directMatch[1];
        }
      }
      
      // 2. Resolve via Response Spreadsheet (Spreadsheet.getFormUrl())
      if (!formId && sheetId) {
        try {
          const respSs = SpreadsheetApp.openById(sheetId);
          const editFormUrl = respSs.getFormUrl();
          if (editFormUrl) {
            const editMatch = editFormUrl.match(/\/forms\/d\/([a-zA-Z0-9_-]+)/);
            if (editMatch) formId = editMatch[1];
          }
        } catch (e) {
          Logger.log(`Could not open response spreadsheet ${sheetId}: ${e.message}`);
        }
      }
      
      // 3. Resolve via Drive Folder from Column I
      if (!formId && folderId) {
        try {
          const folder = DriveApp.getFolderById(folderId);
          const files = folder.getFilesByType(MimeType.GOOGLE_FORMS);
          if (files.hasNext()) {
            formId = files.next().getId();
          }
        } catch (e) {
          Logger.log(`Could not search drive folder ${folderId}: ${e.message}`);
        }
      }

      // 4. Resolve via parent folder of Response Spreadsheet
      if (!formId && sheetId) {
        try {
          const ssFile = DriveApp.getFileById(sheetId);
          const parents = ssFile.getParents();
          if (parents.hasNext()) {
            const parentFolder = parents.next();
            const files = parentFolder.getFilesByType(MimeType.GOOGLE_FORMS);
            if (files.hasNext()) {
              formId = files.next().getId();
            }
          }
        } catch (e) {
          Logger.log(`Could not search parent folder of sheet ${sheetId}: ${e.message}`);
        }
      }

      // 5. Fallback: Search Drive across all drives for Google Form matching title
      if (!formId && eventTitle) {
        try {
          const cleanTitle = eventTitle.replace(/'/g, "\\'");
          const files = DriveApp.searchFiles(`title contains '${cleanTitle}' and mimeType = 'application/vnd.google-apps.form' and trashed = false`);
          if (files.hasNext()) {
            formId = files.next().getId();
          }
        } catch (e) {
          Logger.log(`Could not search Drive for form by title '${eventTitle}': ${e.message}`);
        }
      }
    }
    
    // Skip if in archived IDs (and backfill Archive Status if blank)
    if (formId && archivedIds.includes(formId)) {
      if (archiveStatusIdx !== -1 && String(row[archiveStatusIdx]).toLowerCase().trim() !== "archived") {
        try {
          logSheet.getRange(i + 1, archiveStatusIdx + 1).setValue("Archived");
        } catch (wErr) {
          Logger.log("Could not backfill Archive Status in System Log: " + wErr.message);
        }
      }
      continue;
    }

    if (formId) {
      // Check live acceptance status of form
      let isFormAccepting = true;
      let formTitleLive = eventTitle;
      let formDescLive = "";
      let livePubUrl = formUrl || `https://docs.google.com/forms/d/${formId}/viewform`;
      let liveEditUrl = `https://docs.google.com/forms/d/${formId}/edit`;

      try {
        const formObj = FormApp.openById(formId);
        isFormAccepting = formObj.isAcceptingResponses();
        if (formObj.getTitle()) formTitleLive = formObj.getTitle();
        formDescLive = formObj.getDescription() || "";
        livePubUrl = formObj.getPublishedUrl() || livePubUrl;
        liveEditUrl = formObj.getEditUrl() || liveEditUrl;
      } catch (fErr) {}

      const cleanTitle = (formTitleLive && !formTitleLive.includes('@')) ? formTitleLive : (eventTitle || ("Event " + i));
      const coordEmail = (coordinatorIdx !== -1 && row[coordinatorIdx]) ? String(row[coordinatorIdx]).trim().toLowerCase() : "";

      // Parse dates from System Log row if present
      const rawRegOpen = (regOpenIdx !== -1 && row[regOpenIdx]) ? row[regOpenIdx] : "";
      const rawRegClose = (regCloseIdx !== -1 && row[regCloseIdx]) ? row[regCloseIdx] : "";
      const rawEventStart = (eventStartIdx !== -1 && row[eventStartIdx]) ? row[eventStartIdx] : "";

      const parsedStart = parseLogDateToTimestamp(rawRegOpen);
      const parsedEnd = parseLogDateToTimestamp(rawRegClose);
      const parsedEvStart = parseLogDateToTimestamp(rawEventStart);
      const rawEventEnd = (eventEndIdx !== -1 && row[eventEndIdx]) ? row[eventEndIdx] : "";
      let parsedEvEnd = parseLogDateToTimestamp(rawEventEnd);

      // Resolve host church time zone from event title, response sheet, and drive folder
      const eventTz = resolveChurchTimeZone(cleanTitle + " " + rawRespSsVal + " " + rawFolderVal, Session.getScriptTimeZone());

      // Event End Date missing in System Log: recover it from the form description ("Event Dates: <start> - <end>")
      // and write it back to the System Log so it only needs to be derived once.
      if (!parsedEvEnd && formDescLive) {
        const descEnd = parseEventEndFromDescription_(formDescLive, eventTz);
        if (descEnd) {
          parsedEvEnd = descEnd.timestamp;
          if (eventEndIdx !== -1) {
            try {
              logSheet.getRange(i + 1, eventEndIdx + 1).setValue(descEnd.display);
            } catch (wErr) {
              Logger.log("Could not write Event End Date to System Log: " + wErr.message);
            }
          }
        }
      }

      if (!formsToMonitor[formId]) {
        formsToMonitor[formId] = {
          title: cleanTitle,
          start: parsedStart || null,
          end: parsedEnd || null,
          eventStart: parsedEvStart || null,
          eventEnd: parsedEvEnd || null,
          isExactEnd: !!parsedEnd,
          max: null,
          contactEmail: sendAs || "us.events@tjc.org",
          coordinatorEmail: coordEmail || null,
          timeZone: eventTz,
          isZh: false,
          sheetId: sheetId,
          sheetUrl: respSsUrl || (sheetId ? `https://docs.google.com/spreadsheets/d/${sheetId}/edit` : ""),
          publishedUrl: livePubUrl,
          editUrl: liveEditUrl,
          isAutoClosed: !isFormAccepting
        };
        syncedCount++;
      } else {
        // Update cached metadata and backfill dates and timezone from System Log if present
        formsToMonitor[formId].timeZone = eventTz;
        if (!formsToMonitor[formId].title || formsToMonitor[formId].title.includes('@') || formsToMonitor[formId].title.startsWith("Unknown Event") || formsToMonitor[formId].title.startsWith("Event (ID:")) {
          formsToMonitor[formId].title = cleanTitle;
        }
        if (!formsToMonitor[formId].coordinatorEmail && coordEmail) {
          formsToMonitor[formId].coordinatorEmail = coordEmail;
        }
        if (!formsToMonitor[formId].sheetId && sheetId) {
          formsToMonitor[formId].sheetId = sheetId;
        }
        if (!formsToMonitor[formId].sheetUrl && respSsUrl) {
          formsToMonitor[formId].sheetUrl = respSsUrl;
        }
        if (!formsToMonitor[formId].publishedUrl && livePubUrl) {
          formsToMonitor[formId].publishedUrl = livePubUrl;
        }
        if (!formsToMonitor[formId].editUrl && liveEditUrl) {
          formsToMonitor[formId].editUrl = liveEditUrl;
        }
        if (parsedStart) {
          formsToMonitor[formId].start = parsedStart;
        }
        if (parsedEnd) {
          formsToMonitor[formId].end = parsedEnd;
          formsToMonitor[formId].isExactEnd = true;
        }
        if (parsedEvStart) {
          formsToMonitor[formId].eventStart = parsedEvStart;
        }
        if (parsedEvEnd) {
          formsToMonitor[formId].eventEnd = parsedEvEnd;
        }
      }
    }
  }
  
  props.setProperty('FormsToMonitor', JSON.stringify(formsToMonitor));
  props.setProperty('ArchivedFormIds', JSON.stringify(archivedIds));
  
  // Ensure cron trigger exists
  const triggers = ScriptApp.getProjectTriggers();
  let hasCron = false;
  for (let i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'masterFormLifecycleCron') {
      hasCron = true;
      break;
    }
  }
  if (!hasCron) {
    ScriptApp.newTrigger('masterFormLifecycleCron').timeBased().everyHours(1).create();
  }
  
  return {
    synced: syncedCount,
    total: Object.keys(formsToMonitor).length,
    message: `Successfully synced ${syncedCount} new event(s) from System Log. Total active monitored events: ${Object.keys(formsToMonitor).length}.`
  };
}

function syncActiveEventsFromSystemLogMenu() {
  const ui = SpreadsheetApp.getUi();
  try {
    const res = syncActiveEventsFromSystemLog();
    ui.alert("Sync Active Events", res.message, ui.ButtonSet.OK);
  } catch (e) {
    ui.alert("Sync Error", "Failed to sync events: " + e.message, ui.ButtonSet.OK);
  }
}

/**
 * Parses the end of the "Event Dates: <start> - <end>" line in a generated form description.
 * Handles the Unicode bold styling used in headings and optional weekday/time, e.g.
 *   "Event Dates: Saturday, 01/02/2027, 5:00 PM - Friday, 01/08/2027, 3:00 PM"
 *   "Event Dates: 12/19/2026 (Saturday) - 12/25/2026 (Friday)"
 * Returns { timestamp, display } (display = System Log format) or null.
 */
function parseEventEndFromDescription_(desc, tz) {
  try {
    const text = String(desc).normalize('NFKC');
    const m = text.match(/Event Dates?:\s*([^\n]+)/i);
    if (!m) return null;
    const line = m[1];
    const parts = line.split(/\s+[-\u2013\u2014]\s+/);
    const endPart = parts.length > 1 ? parts[parts.length - 1] : parts[0];
    const dm = endPart.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (!dm) return null;
    const mm = ('0' + dm[1]).slice(-2), dd = ('0' + dm[2]).slice(-2), yyyy = dm[3];
    const tm = endPart.slice(endPart.indexOf(dm[0]) + dm[0].length).match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    let hh = 23, mi = 59, hasTime = false;
    if (tm) {
      hh = parseInt(tm[1], 10) % 12 + (tm[3].toUpperCase() === 'PM' ? 12 : 0);
      mi = parseInt(tm[2], 10);
      hasTime = true;
    }
    const hhStr = ('0' + hh).slice(-2), miStr = ('0' + mi).slice(-2);
    const ts = Utilities.parseDate(`${mm}/${dd}/${yyyy} ${hhStr}:${miStr}`, tz, "MM/dd/yyyy HH:mm").getTime();
    return { timestamp: ts, display: hasTime ? `${mm}/${dd}/${yyyy} ${hhStr}:${miStr}` : `${mm}/${dd}/${yyyy}` };
  } catch (e) {
    return null;
  }
}

// Fallback when an event has no Event End Date: assume it ends this many days after its start.
const EVENT_END_FALLBACK_DAYS_AFTER_START = 3;
// Events are archived this many days after the END OF the day the event concludes.
const EVENT_ARCHIVE_GRACE_DAYS = 1;

/**
 * Timestamp (ms) at which an event becomes archivable: the end of the calendar day on
 * which the event concludes (in the event's time zone) plus EVENT_ARCHIVE_GRACE_DAYS.
 * Uses Event End Date; if missing, falls back to Event Start Date + 3 days.
 * Returns null if the event has neither date (never auto-archived).
 */
function getEventArchiveThreshold_(config) {
  if (!config) return null;
  let endTs = config.eventEnd || null;
  if (!endTs && config.eventStart) {
    endTs = config.eventStart + EVENT_END_FALLBACK_DAYS_AFTER_START * 24 * 60 * 60 * 1000;
  }
  if (!endTs) return null;
  const tz = config.timeZone || Session.getScriptTimeZone();
  const ymd = Utilities.formatDate(new Date(endTs), tz, "yyyy-MM-dd").split("-").map(Number);
  // Midnight starting (end day + 1 + grace days) = end of event day + grace
  const target = new Date(Date.UTC(ymd[0], ymd[1] - 1, ymd[2] + 1 + EVENT_ARCHIVE_GRACE_DAYS));
  const targetStr = Utilities.formatDate(target, "UTC", "yyyy-MM-dd");
  return Utilities.parseDate(targetStr, tz, "yyyy-MM-dd").getTime();
}

/**
 * True only when the event itself has concluded and the archive grace period has passed.
 * Closed registration does not count.
 */
function isEventConcluded_(config, nowMs) {
  const threshold = getEventArchiveThreshold_(config);
  return threshold !== null && nowMs >= threshold;
}

function getMonitoredEvents() {
  const ctx = assertCallerAuthorized_();
  const props = PropertiesService.getScriptProperties();
  let formsToMonitor = JSON.parse(props.getProperty('FormsToMonitor') || '{}');
  let masterSsForScope = null;
  
  // Auto-sync from System Log if any active non-archived events are missing
  try {
    let ss = getMasterSpreadsheet_();
    masterSsForScope = ss;
    const logSheet = ss ? ss.getSheetByName("System Log") : null;
    if (logSheet && logSheet.getLastRow() > 1) {
      const logData = logSheet.getDataRange().getValues();
      const headers = logData[0];
      const archiveStatusIdx = headers.indexOf("Archive Status");
      let activeCountInLog = 0;
      for (let r = 1; r < logData.length; r++) {
        const isArchived = archiveStatusIdx !== -1 && String(logData[r][archiveStatusIdx]).toLowerCase().trim() === "archived";
        if (!isArchived) activeCountInLog++;
      }
      
      // If the number of monitored events is less than active events in System Log, or if formsToMonitor is empty, auto-sync
      if (Object.keys(formsToMonitor).length < activeCountInLog || Object.keys(formsToMonitor).length === 0) {
        syncActiveEventsFromSystemLogInternal_();
        formsToMonitor = JSON.parse(props.getProperty('FormsToMonitor') || '{}');
      }
    }
  } catch (e) {
    Logger.log("Auto-sync from System Log error: " + e.message);
  }

  const results = [];
  let purged = false;
  
  for (const formId in formsToMonitor) {
    const config = formsToMonitor[formId];
    let title = config.title || "";
    let sId = config.sheetId || (config.sheetUrl ? (config.sheetUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/) || [])[1] : null);
    let publishedUrl = config.publishedUrl || (formId ? `https://docs.google.com/forms/d/${formId}/viewform` : "");
    let editUrl = config.editUrl || (formId ? `https://docs.google.com/forms/d/${formId}/edit` : "");
    let sheetUrl = config.sheetUrl || (sId ? `https://docs.google.com/spreadsheets/d/${sId}/edit` : "");
    
    // Quick fallback to get title and acceptance status; purge if form is trashed or deleted
    let isAccepting = true;
    try {
      const file = DriveApp.getFileById(formId);
      if (file.isTrashed()) {
        delete formsToMonitor[formId];
        purged = true;
        continue;
      }
      const form = FormApp.openById(formId);
      isAccepting = form.isAcceptingResponses();
      if (!title || title.startsWith("Unknown Event") || title.startsWith("Event (ID:")) {
        title = String(form.getTitle() || "");
        if (!title) title = String(file.getName() || "");
        publishedUrl = form.getPublishedUrl() || publishedUrl;
        editUrl = form.getEditUrl() || editUrl;
        config.title = title;
        if (sId) config.sheetId = sId;
        // Keep compact in properties
        formsToMonitor[formId] = {
          title: title,
          start: config.start,
          end: config.end,
          eventStart: config.eventStart || null,
          eventEnd: config.eventEnd || null,
          isExactEnd: !!config.isExactEnd,
          max: config.max,
          contactEmail: config.contactEmail || "us.events@tjc.org",
          coordinatorEmail: config.coordinatorEmail || null,
          timeZone: config.timeZone || Session.getScriptTimeZone(),
          isZh: !!config.isZh,
          sheetId: sId,
          pubTransId: config.pubTransId || config.publicTransportSheetId || null
        };
        props.setProperty('FormsToMonitor', JSON.stringify(formsToMonitor));
      }
    } catch(e) {
      delete formsToMonitor[formId];
      purged = true;
      continue;
    }

    // An event stays listed until it has concluded (registration being closed does NOT hide it).
    // Concluded events are archived by masterFormLifecycleCron.
    if (isEventConcluded_(config, new Date().getTime())) {
      continue;
    }

    if (!canCallerAccessEvent_(ctx, formId, config, masterSsForScope)) {
      continue;
    }
    
    results.push({
      formId: formId,
      title: title || ("Event (ID: " + formId.substring(0, 8) + "...)"),
      config: config,
      publishedUrl: publishedUrl,
      editUrl: editUrl,
      sheetUrl: sheetUrl
    });
  }

  if (purged) {
    props.setProperty('FormsToMonitor', JSON.stringify(formsToMonitor));
  }
  
  return results;
}

function getEventDetails(formId) {
  assertCallerCanAccessEvent_(formId);
  const props = PropertiesService.getScriptProperties();
  const formsToMonitor = JSON.parse(props.getProperty('FormsToMonitor') || '{}');
  const config = formsToMonitor[formId] || {};
  
  let title = config.title || "";
  let sId = config.sheetId || (config.sheetUrl ? (config.sheetUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/) || [])[1] : null);
  let publishedUrl = config.publishedUrl || (formId ? `https://docs.google.com/forms/d/${formId}/viewform` : "");
  let editUrl = config.editUrl || (formId ? `https://docs.google.com/forms/d/${formId}/edit` : "");
  let sheetUrl = config.sheetUrl || (sId ? `https://docs.google.com/spreadsheets/d/${sId}/edit` : "");
  let isOpen = false;
  let registrantCount = 0;
  
  try {
    const form = FormApp.openById(formId);
    title = form.getTitle() || title;
    publishedUrl = form.getPublishedUrl() || publishedUrl;
    editUrl = form.getEditUrl() || editUrl;
    isOpen = form.isAcceptingResponses();
    
    let destId = form.getDestinationId() || sId;
    
    if (destId) {
      sId = destId;
      try {
        const respSs = SpreadsheetApp.openById(destId);
        sheetUrl = respSs.getUrl();
        const respSheet = respSs.getSheetByName("Form Responses 1") || respSs.getSheets()[0];
        if (respSheet && respSheet.getLastRow() > 1) {
          registrantCount = respSheet.getLastRow() - 1;
        }
      } catch (ssErr) {
        Logger.log("Could not open destination spreadsheet for " + formId + ": " + ssErr.message);
      }
    }
  } catch (e) {
    title = title || "Deleted/Inaccessible Form";
    Logger.log("Error loading form details for " + formId + ": " + e.message);
  }
  
  // Cache updated values compactly into formsToMonitor
  if (title && title !== "Deleted/Inaccessible Form") {
    formsToMonitor[formId] = {
      title: title,
      start: config.start,
      end: config.end,
      eventStart: config.eventStart || null,
      eventEnd: config.eventEnd || null,
      isExactEnd: !!config.isExactEnd,
      max: config.max,
      contactEmail: config.contactEmail || "us.events@tjc.org",
      coordinatorEmail: config.coordinatorEmail || null,
      timeZone: config.timeZone || Session.getScriptTimeZone(),
      isZh: !!config.isZh,
      sheetId: sId,
      pubTransId: config.pubTransId || config.publicTransportSheetId || null
    };
    props.setProperty('FormsToMonitor', JSON.stringify(formsToMonitor));
  }
  
  return {
    formId: formId,
    title: title,
    config: formsToMonitor[formId] || config,
    publishedUrl: publishedUrl,
    editUrl: editUrl,
    sheetUrl: sheetUrl,
    isOpen: isOpen,
    registrantCount: registrantCount
  };
}

function ensureFormSubmitTrigger_(sheetId) {
  if (!sheetId) return { created: false, existed: false, error: 'Missing spreadsheet ID' };
  const triggers = ScriptApp.getProjectTriggers();
  for (let i = 0; i < triggers.length; i++) {
    const trig = triggers[i];
    if (trig.getHandlerFunction() === 'masterRespondToRegistration' && trig.getTriggerSourceId() === sheetId) {
      return { created: false, existed: true };
    }
  }
  try {
    ScriptApp.newTrigger('masterRespondToRegistration')
      .forSpreadsheet(sheetId)
      .onFormSubmit()
      .create();
    Logger.log(`Installed onFormSubmit trigger for spreadsheet ${sheetId}`);
    return { created: true, existed: false };
  } catch (err) {
    Logger.log(`Failed to install onFormSubmit trigger for spreadsheet ${sheetId}: ${err.message}`);
    return { created: false, existed: false, error: err.message };
  }
}

function restoreActiveEventTriggersMenu() {
  const ui = SpreadsheetApp.getUi();
  const props = PropertiesService.getScriptProperties();
  const formsToMonitor = JSON.parse(props.getProperty('FormsToMonitor') || '{}');
  const now = Date.now();
  let restored = 0;
  let alreadyOk = 0;
  let failed = 0;
  const details = [];
  let changed = false;

  for (const formId in formsToMonitor) {
    const config = formsToMonitor[formId];
    if (!config || isEventConcluded_(config, now)) continue;

    let sheetId = config.sheetId;
    if (!sheetId) {
      try {
        sheetId = FormApp.openById(formId).getDestinationId();
        if (sheetId) {
          config.sheetId = sheetId;
          changed = true;
        }
      } catch (e) {
        Logger.log(`restoreActiveEventTriggersMenu: could not resolve sheetId for ${formId}: ${e.message}`);
      }
    }

    if (!sheetId) {
      failed++;
      details.push(`- ${config.title || formId}: could not resolve response spreadsheet ID`);
      continue;
    }

    const res = ensureFormSubmitTrigger_(sheetId);
    if (config.triggerReleased) {
      config.triggerReleased = false;
      changed = true;
    }

    if (res.created) {
      restored++;
      details.push(`- ${config.title || formId}: RESTORED`);
    } else if (res.existed) {
      alreadyOk++;
    } else {
      failed++;
      details.push(`- ${config.title || formId}: FAILED (${res.error || 'unknown error'})`);
    }
  }

  if (changed) {
    props.setProperty('FormsToMonitor', JSON.stringify(formsToMonitor));
  }

  const summary = [
    `Active Event Submit Trigger Check Complete:`,
    `• Restored: ${restored}`,
    `• Already Active: ${alreadyOk}`,
    `• Failed: ${failed}`
  ];
  if (details.length > 0) {
    summary.push('', 'Details:', ...details);
  }
  ui.alert('Restore Active Event Submit Triggers', summary.join('\n'), ui.ButtonSet.OK);
}

function updateMonitoredEvent(formId, updatedConfig) {
  assertCallerCanAccessEvent_(formId);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const props = PropertiesService.getScriptProperties();
    const formsToMonitor = JSON.parse(props.getProperty('FormsToMonitor') || '{}');
    
    const existing = formsToMonitor[formId] || {};
    let sId = updatedConfig.sheetId || existing.sheetId;
    if (!sId && updatedConfig.sheetUrl) {
      const m = updatedConfig.sheetUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
      if (m) sId = m[1];
    }
    let pId = updatedConfig.pubTransId || updatedConfig.publicTransportSheetId || existing.pubTransId || existing.publicTransportSheetId || null;

    formsToMonitor[formId] = {
      title: updatedConfig.title !== undefined ? updatedConfig.title : (existing.title || ""),
      start: updatedConfig.start !== undefined ? updatedConfig.start : existing.start,
      end: updatedConfig.end !== undefined ? updatedConfig.end : existing.end,
      eventStart: updatedConfig.eventStart !== undefined ? updatedConfig.eventStart : (existing.eventStart || null),
      eventEnd: updatedConfig.eventEnd !== undefined ? updatedConfig.eventEnd : (existing.eventEnd || null),
      isExactEnd: updatedConfig.isExactEnd !== undefined ? !!updatedConfig.isExactEnd : !!existing.isExactEnd,
      max: updatedConfig.max !== undefined ? updatedConfig.max : existing.max,
      contactEmail: updatedConfig.contactEmail !== undefined ? updatedConfig.contactEmail : (existing.contactEmail || "us.events@tjc.org"),
      coordinatorEmail: updatedConfig.coordinatorEmail !== undefined ? updatedConfig.coordinatorEmail : (existing.coordinatorEmail || null),
      timeZone: updatedConfig.timeZone || existing.timeZone || Session.getScriptTimeZone(),
      isZh: updatedConfig.isZh !== undefined ? !!updatedConfig.isZh : !!existing.isZh,
      sheetId: sId,
      pubTransId: pId,
      triggerReleased: false
    };
    
    props.setProperty('FormsToMonitor', JSON.stringify(formsToMonitor));
    
    // Also sync contactEmail with response spreadsheet's Settings sheet and maxAttendees in Form description
    try {
      const form = FormApp.openById(formId);
      const destId = form.getDestinationId();
      if (destId && updatedConfig.contactEmail) {
        const respSs = SpreadsheetApp.openById(destId);
        const settingsSheet = respSs.getSheetByName("Settings");
        if (settingsSheet) {
          settingsSheet.getRange("B4").setValue(updatedConfig.contactEmail);
        }
      }

      if (updatedConfig.max !== undefined) {
        let desc = form.getDescription() || "";
        let updatedDesc = desc;
        const maxRegex = /(𝗠𝗮𝘅𝗶𝗺𝘂𝗺 𝗔𝘁𝘁𝗲𝗻𝗱𝗲𝗲𝘀|Maximum Attendees)\s*:\s*\d+/g;
        const zhMaxRegex = /(人數上限)\s*:\s*\d+/g;

        if (updatedConfig.max) {
          if (maxRegex.test(updatedDesc)) {
            updatedDesc = updatedDesc.replace(maxRegex, `$1: ${updatedConfig.max}`);
          } else {
            updatedDesc = updatedDesc ? `${updatedDesc}\n\n𝗠𝗮𝘅𝗶𝗺𝘂𝗺 𝗔𝘁𝘁𝗲𝗻𝗱𝗲𝗲𝘀: ${updatedConfig.max}` : `𝗠𝗮𝘅𝗶𝗺𝘂𝗺 𝗔𝘁𝘁𝗲𝗻𝗱𝗲𝗲𝘀: ${updatedConfig.max}`;
          }
          if (zhMaxRegex.test(updatedDesc)) {
            updatedDesc = updatedDesc.replace(zhMaxRegex, `$1: ${updatedConfig.max}`);
          }
        } else {
          updatedDesc = updatedDesc
            .replace(/\n*(𝗠𝗮𝘅𝗶𝗺𝘂𝗺 𝗔𝘁𝘁𝗲𝗻𝗱𝗲𝗲𝘀|Maximum Attendees)\s*:\s*\d+/g, "")
            .replace(/\n*(人數上限)\s*:\s*\d+/g, "")
            .trim();
        }

        if (updatedDesc !== desc) {
          form.setDescription(updatedDesc);
        }
      }
    } catch (err) {
      Logger.log("Could not update Settings sheet or Form description: " + err.message);
    }

    // Two-Way Sync: Update System Log date columns
    try {
      let masterSs = SpreadsheetApp.getActiveSpreadsheet();
      if (!masterSs) {
        const masterId = props.getProperty('MASTER_SPREADSHEET_ID') || "1ZfdmYXN82Mtj3fginstI6aItvvBQNsNoj08s6hCNKF0";
        try { masterSs = SpreadsheetApp.openById(masterId); } catch (e) {}
      }
      const logSheet = masterSs ? masterSs.getSheetByName("System Log") : null;
      if (logSheet && logSheet.getLastRow() > 1) {
        const logData = logSheet.getDataRange().getValues();
        const headers = logData[0];
        const formUrlIdx = headers.indexOf("Form URL");
        const respSsUrlIdx = headers.indexOf("Response Sheet URL");
        const titleIdx = headers.indexOf("Event Title");
        const regOpenIdx = headers.indexOf("Registration Open");
        const regCloseIdx = headers.indexOf("Registration Close");
        const eventStartIdx = headers.indexOf("Event Start Date");
        const eventEndIdx = headers.indexOf("Event End Date");

        const targetTitle = String(formsToMonitor[formId].title || "").toLowerCase();

        for (let r = 1; r < logData.length; r++) {
          const rowFormUrl = formUrlIdx !== -1 ? String(logData[r][formUrlIdx]) : "";
          const rowRespVal = respSsUrlIdx !== -1 ? String(logData[r][respSsUrlIdx]) : "";
          const rowTitle = titleIdx !== -1 ? String(logData[r][titleIdx]).toLowerCase() : "";

          const matchesForm = (rowFormUrl && rowFormUrl.includes(formId));
          const matchesSheet = (sId && rowRespVal && rowRespVal.includes(sId));
          const matchesTitle = (targetTitle && rowTitle && (targetTitle === rowTitle || targetTitle.includes(rowTitle)));

          if (matchesForm || matchesSheet || matchesTitle) {
            const tz = formsToMonitor[formId].timeZone || Session.getScriptTimeZone();
            if (regOpenIdx !== -1 && updatedConfig.start !== undefined) {
              const openStr = updatedConfig.start ? Utilities.formatDate(new Date(updatedConfig.start), tz, "MM/dd/yyyy HH:mm") : "";
              logSheet.getRange(r + 1, regOpenIdx + 1).setValue(openStr);
            }
            if (regCloseIdx !== -1 && updatedConfig.end !== undefined) {
              const closeStr = updatedConfig.end ? Utilities.formatDate(new Date(updatedConfig.end), tz, "MM/dd/yyyy HH:mm") : "";
              logSheet.getRange(r + 1, regCloseIdx + 1).setValue(closeStr);
            }
            if (eventStartIdx !== -1 && updatedConfig.eventStart !== undefined) {
              const evStartStr = updatedConfig.eventStart ? Utilities.formatDate(new Date(updatedConfig.eventStart), tz, "MM/dd/yyyy HH:mm") : "";
              logSheet.getRange(r + 1, eventStartIdx + 1).setValue(evStartStr);
            }
            if (eventEndIdx !== -1 && updatedConfig.eventEnd !== undefined) {
              const evEndStr = updatedConfig.eventEnd ? Utilities.formatDate(new Date(updatedConfig.eventEnd), tz, "MM/dd/yyyy HH:mm") : "";
              logSheet.getRange(r + 1, eventEndIdx + 1).setValue(evEndStr);
            }
            break;
          }
        }
      }
    } catch (logErr) {
      Logger.log("Could not update dates in System Log: " + logErr.message);
    }

    // Ensure cron trigger exists
    const triggers = ScriptApp.getProjectTriggers();
    let hasCron = false;
    for (let i = 0; i < triggers.length; i++) {
      if (triggers[i].getHandlerFunction() === 'masterFormLifecycleCron') {
        hasCron = true;
        break;
      }
    }
    if (!hasCron) {
      ScriptApp.newTrigger('masterFormLifecycleCron').timeBased().everyHours(1).create();
    }

    // Ensure onFormSubmit trigger exists if event is not concluded
    if (sId && !isEventConcluded_(formsToMonitor[formId], Date.now())) {
      ensureFormSubmitTrigger_(sId);
    }

    // Re-run the lifecycle cron immediately to apply any date changes instantly
    masterFormLifecycleCron();
    
    return true;
  } finally {
    lock.releaseLock();
  }
}

function toggleEventAcceptingResponses(formId, shouldAccept) {
  assertCallerCanAccessEvent_(formId);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const form = FormApp.openById(formId);
    form.setAcceptingResponses(shouldAccept);

    if (shouldAccept) {
      try {
        const destId = form.getDestinationId();
        if (destId) {
          ensureFormSubmitTrigger_(destId);
        }
        const props = PropertiesService.getScriptProperties();
        const formsToMonitor = JSON.parse(props.getProperty('FormsToMonitor') || '{}');
        if (formsToMonitor[formId] && formsToMonitor[formId].triggerReleased) {
          formsToMonitor[formId].triggerReleased = false;
          props.setProperty('FormsToMonitor', JSON.stringify(formsToMonitor));
        }
      } catch (trigErr) {
        Logger.log("Could not restore submit trigger on reopen: " + trigErr.message);
      }
    } else {
      try {
        const destId = form.getDestinationId();
        if (destId) {
          const respSs = SpreadsheetApp.openById(destId);
          const closedSheet = respSs.getSheetByName("Closed Form Messages");
          if (closedSheet) {
            const msg = closedSheet.getRange("B3").getValue();
            if (msg) form.setCustomClosedFormMessage(msg);
          }
        }
      } catch (err) {
        Logger.log("Could not update closed form message: " + err.message);
      }
    }

    return { success: true, isOpen: form.isAcceptingResponses() };
  } finally {
    lock.releaseLock();
  }
}

function archiveMonitoredEvent(formId) {
  assertCallerCanAccessEvent_(formId);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return archiveMonitoredEventInternal_(formId);
  } finally {
    lock.releaseLock();
  }
}

// Does the archive work; caller must already hold the script lock.
// options.skipClose: auto-archive path, where the cron has already closed the form.
function archiveMonitoredEventInternal_(formId, options) {
  {
    const skipClose = !!(options && options.skipClose);
    const props = PropertiesService.getScriptProperties();
    const formsToMonitor = JSON.parse(props.getProperty('FormsToMonitor') || '{}');
    const existingCfg = formsToMonitor[formId] || {};

    let destId = null;
    let publishedUrl = null;
    try {
      const form = FormApp.openById(formId);
      if (!skipClose) form.setAcceptingResponses(false);
      destId = form.getDestinationId();
      publishedUrl = form.getPublishedUrl() || null;
    } catch (e) {
      Logger.log("Form may be already deleted or inaccessible: " + e.message);
    }

    if (!destId) {
      destId = existingCfg.sheetId || (existingCfg.sheetUrl ? (existingCfg.sheetUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/) || [])[1] : null);
    }
    if (!publishedUrl) {
      publishedUrl = existingCfg.publishedUrl || null;
    }

    // Safely delete submit trigger tied to the destination spreadsheet
    if (destId) {
      const triggers = ScriptApp.getProjectTriggers();
      for (let i = 0; i < triggers.length; i++) {
        const trig = triggers[i];
        if (trig.getHandlerFunction() === 'masterRespondToRegistration' && trig.getTriggerSourceId() === destId) {
          ScriptApp.deleteTrigger(trig);
          Logger.log(`Archived event: safely released trigger for spreadsheet ${destId}`);
        }
      }
    }

    // Record in ArchivedFormIds in ScriptProperties
    const archivedIds = JSON.parse(props.getProperty('ArchivedFormIds') || '[]');
    if (!archivedIds.includes(formId)) {
      archivedIds.push(formId);
      props.setProperty('ArchivedFormIds', JSON.stringify(archivedIds));
    }

    // Mark Archive Status in System Log
    try {
      const ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(props.getProperty('MASTER_SPREADSHEET_ID') || "1ZfdmYXN82Mtj3fginstI6aItvvBQNsNoj08s6hCNKF0");
      const logSheet = ss.getSheetByName("System Log");
      if (logSheet && logSheet.getLastRow() > 1) {
        let headers = logSheet.getRange(1, 1, 1, logSheet.getLastColumn()).getValues()[0];
        let archiveColIdx = headers.indexOf("Archive Status") + 1;
        if (archiveColIdx === 0) {
          archiveColIdx = headers.length + 1;
          logSheet.getRange(1, archiveColIdx).setValue("Archive Status").setFontWeight("bold").setBackground("#f3f3f3");
        }
        const formUrlCol = headers.indexOf("Form URL") + 1;
        const respUrlCol = headers.indexOf("Response Sheet URL") + 1;
        const logData = logSheet.getDataRange().getValues();
        const respUrlMap = respUrlCol > 0 ? fetchSmartChipUrlsFromSheetsApi(ss, "System Log", 2, logData.length, respUrlCol) : {};
        const formUrlMap = formUrlCol > 0 ? fetchSmartChipUrlsFromSheetsApi(ss, "System Log", 2, logData.length, formUrlCol) : {};
        const normUrl = (u) => u ? String(u).trim().split(/[?#]/)[0].replace(/\/+$/, '') : '';
        const normPubUrl = normUrl(publishedUrl);

        for (let r = 1; r < logData.length; r++) {
          const rowNum = r + 1;
          const fUrl = formUrlMap[rowNum] || (formUrlCol > 0 ? String(logData[r][formUrlCol - 1]).trim() : "");
          const sUrl = respUrlMap[rowNum] || (respUrlCol > 0 ? String(logData[r][respUrlCol - 1]).trim() : "");
          const matchesFormId = fUrl && fUrl.includes(formId);
          const matchesPubUrl = normPubUrl && fUrl && normUrl(fUrl) === normPubUrl;
          const matchesDestId = destId && sUrl && sUrl.includes(destId);
          if (matchesFormId || matchesPubUrl || matchesDestId) {
            logSheet.getRange(rowNum, archiveColIdx).setValue("Archived");
          }
        }
      }
    } catch (logErr) {
      Logger.log("Could not update Archive Status in System Log: " + logErr.message);
    }

    // Remove from FormsToMonitor
    if (formsToMonitor[formId]) {
      delete formsToMonitor[formId];
      props.setProperty('FormsToMonitor', JSON.stringify(formsToMonitor));
    }

    return { success: true };
  }
}

/**
 * Reconciles any concluded System Log rows whose Archive Status is still blank
 * (e.g., if previously archived in ScriptProperties without updating System Log).
 */
function reconcileConcludedSystemLogRows_(props, now) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(props.getProperty('MASTER_SPREADSHEET_ID') || "1ZfdmYXN82Mtj3fginstI6aItvvBQNsNoj08s6hCNKF0");
    const logSheet = ss ? ss.getSheetByName("System Log") : null;
    if (!logSheet || logSheet.getLastRow() <= 1) return;

    const logData = logSheet.getDataRange().getValues();
    const headers = logData[0];
    const archiveStatusIdx = headers.indexOf("Archive Status");
    const titleIdx = headers.indexOf("Event Title");
    const formUrlIdx = headers.indexOf("Form URL");
    const respUrlIdx = headers.indexOf("Response Sheet URL");
    const folderUrlIdx = headers.indexOf("Drive Folder URL");
    const eventStartIdx = headers.indexOf("Event Start Date");
    const eventEndIdx = headers.indexOf("Event End Date");

    const candidates = [];
    for (let r = 1; r < logData.length; r++) {
      const row = logData[r];
      const status = archiveStatusIdx !== -1 ? String(row[archiveStatusIdx]).toLowerCase().trim() : "";
      if (status === "archived") continue;

      const eventStart = eventStartIdx !== -1 ? parseLogDateToTimestamp(row[eventStartIdx]) : null;
      const eventEnd = eventEndIdx !== -1 ? parseLogDateToTimestamp(row[eventEndIdx]) : null;
      const titleText = [
        titleIdx !== -1 ? row[titleIdx] : "",
        respUrlIdx !== -1 ? row[respUrlIdx] : "",
        folderUrlIdx !== -1 ? row[folderUrlIdx] : ""
      ].join(" ");
      const timeZone = resolveChurchTimeZone(titleText, Session.getScriptTimeZone());

      if (isEventConcluded_({ eventStart: eventStart, eventEnd: eventEnd, timeZone: timeZone }, now)) {
        candidates.push({ rowIndex: r, rowNum: r + 1, row: row });
      }
    }

    if (candidates.length === 0) return;

    let archiveColIdx = archiveStatusIdx + 1;
    if (archiveColIdx === 0) {
      archiveColIdx = headers.length + 1;
      logSheet.getRange(1, archiveColIdx).setValue("Archive Status").setFontWeight("bold").setBackground("#f3f3f3");
    }

    const respUrlMap = respUrlIdx !== -1 ? fetchSmartChipUrlsFromSheetsApi(ss, "System Log", 2, logData.length, respUrlIdx + 1) : {};

    candidates.forEach(function(item) {
      const row = item.row;
      const rowNum = item.rowNum;
      const fUrl = formUrlIdx !== -1 ? String(row[formUrlIdx]).trim() : "";
      const sUrl = respUrlMap[rowNum] || (respUrlIdx !== -1 ? String(row[respUrlIdx]).trim() : "");

      let sheetId = null;
      if (sUrl) {
        const ssMatch = sUrl.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
        if (ssMatch) sheetId = ssMatch[1];
      }

      let formId = null;
      if (fUrl) {
        const directMatch = fUrl.match(/\/forms\/d\/([a-zA-Z0-9_-]+)/);
        if (directMatch && directMatch[1] !== 'e') {
          formId = directMatch[1];
        }
      }
      if (!formId && sheetId) {
        try {
          const editFormUrl = SpreadsheetApp.openById(sheetId).getFormUrl();
          if (editFormUrl) {
            const editMatch = editFormUrl.match(/\/forms\/d\/([a-zA-Z0-9_-]+)/);
            if (editMatch) formId = editMatch[1];
          }
        } catch (e) {
          Logger.log(`reconcileConcludedSystemLogRows_: could not open sheet ${sheetId}: ${e.message}`);
        }
      }

      if (formId) {
        archiveMonitoredEventInternal_(formId, { skipClose: true });
      }

      const currentVal = String(logSheet.getRange(rowNum, archiveColIdx).getValue() || "").toLowerCase().trim();
      if (currentVal !== "archived") {
        logSheet.getRange(rowNum, archiveColIdx).setValue("Archived");
      }
      Logger.log(`Reconciled concluded System Log row ${rowNum} as Archived.`);
    });
  } catch (e) {
    Logger.log("reconcileConcludedSystemLogRows_ error: " + e.message);
  }
}


function getConfigData() {
  assertCallerAuthorized_();
  const cache = CacheService.getScriptCache();
  try {
    const cached = cache.get("USGA_CONFIG_DATA_V3");
    if (cached) {
      return JSON.parse(cached);
    }
  } catch (cacheErr) {
    Logger.log("CacheService read error: " + cacheErr.message);
  }

  let ss = null;
  try {
    ss = getMasterSpreadsheet_();
  } catch (e) {
    Logger.log("getConfigData could not open master spreadsheet: " + e.message);
  }
  if (!ss) {
    return { dictionary: [], templates: [], airportMapping: {} };
  }
  
  const dictSheet = ss.getSheetByName('Field Dictionary');
  let dictionary = [];
  if (dictSheet) {
    const data = dictSheet.getDataRange().getDisplayValues();
    for (let i = 1; i < data.length; i++) {
      if (data[i][1]) {
        let options = [];
        for (let k = 4; k < data[i].length; k++) {
           if (data[i][k] && String(data[i][k]).trim() !== '') {
              options.push(String(data[i][k]).trim());
           }
        }
        dictionary.push({
          category: data[i][0],
          name: data[i][1],
          type: data[i][2],
          required: data[i][3] === true || String(data[i][3]).toUpperCase() === 'TRUE' || String(data[i][3]).toLowerCase() === 'yes',
          options: options
        });
      }
    }
  }

  const templateSheet = ss.getSheetByName('Templates');
  let templates = [];
  if (templateSheet) {
    const data = templateSheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (data[i][0]) {
        let templateFields = [];
        for (let j = 1; j < data[i].length; j++) {
          if (data[i][j]) templateFields.push(data[i][j]);
        }
        templates.push({
          name: data[i][0],
          fields: templateFields
        });
      }
    }
  }

  // Alphabetize templates by name
  templates.sort((a, b) => a.name.localeCompare(b.name));

  const airportSheet = ss.getSheetByName('Airport Mapping');
  let airportMapping = {};
  if (airportSheet) {
    const data = airportSheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (data[i][0]) {
        let mapped = [];
        for (let j = 1; j <= 5; j++) {
           if (data[i][j]) mapped.push(String(data[i][j]).trim());
        }
        airportMapping[data[i][0].trim()] = mapped;
      }
    }
  }

  const result = { dictionary: dictionary, templates: templates, airportMapping: airportMapping };
  try {
    const serialized = JSON.stringify(result);
    if (serialized.length < 100000) {
      cache.put("USGA_CONFIG_DATA_V3", serialized, 3600); // 1 hour TTL
    }
  } catch (cacheErr) {
    Logger.log("CacheService write error: " + cacheErr.message);
  }

  return result;
}

// =======================================================================
// MODULAR SHEET BUILDERS (SHARED BETWEEN GENERATOR & UPGRADE TOOL)
// =======================================================================

/**
 * Prevents Google Sheets from interpreting text values starting with +, -, or = as formulas
 * (e.g., international phone numbers like "+54 1166513382" causing #ERROR!, or
 * leading-zero phone numbers losing their leading zero).
 */
function formatSheetTextValue(val, isPhoneField) {
  if (val === null || val === undefined) return "";
  const str = String(val).trim();
  if (!str) return "";
  if (str.startsWith("'")) return str;
  if (isPhoneField || /^[+=\-]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function setupTransportationSheets(ss) {
  let pickupSheet = ss.getSheetByName("Pickup");
  if (!pickupSheet) {
    pickupSheet = ss.insertSheet("Pickup");
  } else {
    pickupSheet.clear();
  }
  pickupSheet.appendRow([
    "First Name", "Last Name", "Email", "Phone Number", 
    "Arrival Details", "Arrival Date", "Arrival Time", 
    "Departing City/Airport", "Arrival City/Airport", "Arrival Airline", "Arrival Flight Number", "Arrival Train/Bus Station", "Arrival Carrier", "Arrival Train/Bus Number", 
    "Status", "Driver Full Name", "Driver Phone Number",
    "Trip Sub-ID", "Vehicle Slot", "Driver Vehicle / Notes", "Coordinator Status", "One-Click Dispatch SMS Text"
  ]);
  pickupSheet.getRange(1, 1, 1, pickupSheet.getLastColumn()).setFontWeight("bold").setBackground("#4a86e8").setFontColor("white");
  pickupSheet.setFrozenRows(1);
  if (pickupSheet.getMaxRows() > 1) {
    pickupSheet.getRange(2, 4, pickupSheet.getMaxRows() - 1, 1).setNumberFormat("@");
    pickupSheet.getRange(2, 17, pickupSheet.getMaxRows() - 1, 1).setNumberFormat("@");
    pickupSheet.getRange(2, 18, pickupSheet.getMaxRows() - 1, 1).setNumberFormat("@");
    const statusRule = SpreadsheetApp.newDataValidation()
      .requireValueInList(["Unassigned", "Driver Claimed", "Confirmed / Contacted", "Reassign Needed", "Completed"], true)
      .setAllowInvalid(false)
      .build();
    pickupSheet.getRange(2, 21, pickupSheet.getMaxRows() - 1, 1).setDataValidation(statusRule);
  }
  if (!pickupSheet.getFilter()) {
    pickupSheet.getRange(1, 1, pickupSheet.getMaxRows(), pickupSheet.getLastColumn()).createFilter();
  }

  let dropoffSheet = ss.getSheetByName("Drop-Off");
  if (!dropoffSheet) {
    dropoffSheet = ss.insertSheet("Drop-Off");
  } else {
    dropoffSheet.clear();
  }
  dropoffSheet.appendRow([
    "First Name", "Last Name", "Email", "Phone Number", 
    "Departure Details", "Departure Date", "Departure Time", 
    "Departure City/Airport", "Departure Airline", "Departure Flight Number", "Destination City/Airport", "Departure Train/Bus Station", "Departure Carrier", "Departure Train/Bus Number", 
    "Status", "Driver Full Name", "Driver Phone Number",
    "Trip Sub-ID", "Vehicle Slot", "Driver Vehicle / Notes", "Coordinator Status", "One-Click Dispatch SMS Text"
  ]);
  dropoffSheet.getRange(1, 1, 1, dropoffSheet.getLastColumn()).setFontWeight("bold").setBackground("#4a86e8").setFontColor("white");
  dropoffSheet.setFrozenRows(1);
  if (dropoffSheet.getMaxRows() > 1) {
    dropoffSheet.getRange(2, 4, dropoffSheet.getMaxRows() - 1, 1).setNumberFormat("@");
    dropoffSheet.getRange(2, 17, dropoffSheet.getMaxRows() - 1, 1).setNumberFormat("@");
    dropoffSheet.getRange(2, 18, dropoffSheet.getMaxRows() - 1, 1).setNumberFormat("@");
    const statusRule = SpreadsheetApp.newDataValidation()
      .requireValueInList(["Unassigned", "Driver Claimed", "Confirmed / Contacted", "Reassign Needed", "Completed"], true)
      .setAllowInvalid(false)
      .build();
    dropoffSheet.getRange(2, 21, dropoffSheet.getMaxRows() - 1, 1).setDataValidation(statusRule);
  }
  if (!dropoffSheet.getFilter()) {
    dropoffSheet.getRange(1, 1, dropoffSheet.getMaxRows(), dropoffSheet.getLastColumn()).createFilter();
  }

  return { pickupSheet: pickupSheet, dropoffSheet: dropoffSheet };
}

function buildFullTransportationRow(headers, baseRowData, defaultCoordinatorStatus) {
  const coordStatus = defaultCoordinatorStatus || "Unassigned";
  const numCols = (headers && headers.length) ? headers.length : Math.max(baseRowData.length, 22);
  const fullRow = new Array(numCols).fill("");
  for (let c = 0; c < baseRowData.length && c < numCols; c++) {
    fullRow[c] = baseRowData[c];
  }
  if (headers && headers.length) {
    const coordIdx = headers.indexOf("Coordinator Status");
    if (coordIdx !== -1) {
      fullRow[coordIdx] = coordStatus;
    }
  } else if (numCols >= 21) {
    fullRow[20] = coordStatus;
  }
  return fullRow;
}

function columnToLetter(column) {
  let temp, letter = '';
  while (column > 0) {
    temp = (column - 1) % 26;
    letter = String.fromCharCode(temp + 65) + letter;
    column = (column - temp - 1) / 26;
  }
  return letter;
}

function isStayingAtChurchField(fieldName) {
  if (!fieldName) return false;
  const lower = String(fieldName).toLowerCase().trim();
  return lower.includes("staying at the hosting church") ||
         lower.includes("staying at church") ||
         lower.includes("staying at host church") ||
         (lower.includes("stay") && lower.includes("church")) ||
         lower.includes("lodging arrangement") ||
         lower.includes("住宿安排") ||
         lower.includes("我將住在主辦教會") ||
         lower.includes("住在主辦教會") ||
         lower.includes("住在教會") ||
         lower.includes("church lodging") ||
         lower.includes("host church lodging");
}

function isStayingAtChurchResponse(val) {
  if (val === null || val === undefined) return false;
  const str = String(val).trim();
  if (!str) return false;
  const lower = str.toLowerCase();
  if (/^(no|n|false)\b/.test(lower) || lower.includes("self") || lower.includes("自行安排") || lower.includes("not staying")) {
    return false;
  }
  return /^(yes|y|true)\b/.test(lower) ||
         lower.includes("host church") ||
         lower.includes("hosting church") ||
         lower.includes("church") ||
         lower.includes("主辦教會") ||
         lower.includes("住在教會") ||
         lower.includes("住在主辦教會");
}

function getBuildingLookupFormula() {
  return `=IF(INDIRECT("RC[-1]", FALSE)="", "", IFERROR(VLOOKUP(INDIRECT("RC[-1]", FALSE), {'Room Inventory'!$F$2:$F, 'Room Inventory'!$A$2:$A}, 2, FALSE), ""))`;
}

function setupLogisticsSheet(ss, selectedFieldNames) {
  let logisticsSheet = ss.getSheetByName("Logistics");
  if (!logisticsSheet) {
    logisticsSheet = ss.insertSheet("Logistics");
  } else {
    logisticsSheet.clear();
  }
  
  let logHeaders = ["First Name", "Last Name", "Email", "Phone"];
  
  const optionalHeadersMap = {
    "Gender": "Gender",
    "Age": "Age",
    "Name of Parent/Guardian": "Parent/Guardian",
    "Grade (As of September)": "Grade",
    "My current age group": "Age Group",
    "Age Group": "Age Group",
    "Local Church": "Local Church/Place of Worship",
    "What fellowship": "Local Church/Place of Worship",
    "I will be staying at the hosting church.": "Staying at Host Church?",
    "Lodging Arrangement": "Staying at Host Church?",
    "Lodging Arrangement 住宿安排": "Staying at Host Church?",
    "住宿安排": "Staying at Host Church?",
    "Food/Medicine Restrictions": "Food/Medicine Restrictions",
    "Other Special Needs/Accommodations (e.g., mobility assistance)": "Other Special Needs",
    "Emergency Contact Person": "Emergency Contact Person",
    "Emergency Contact Relationship": "Emergency Contact Relationship",
    "Emergency Contact Phone": "Emergency Contact Phone"
  };

  const names = selectedFieldNames || [];

  if (names.some(n => n.includes("Local Church") || n.includes("What fellowship"))) {
     logHeaders.push("Local Church/Place of Worship");
  }
  
  for (const [key, headerStr] of Object.entries(optionalHeadersMap)) {
    if (key.includes("Local Church") || key.includes("What fellowship")) continue;
    if (headerStr === "Staying at Host Church?") continue; // Handled comprehensively below
    if (names.some(n => n.includes(key))) {
      if (!logHeaders.includes(headerStr)) {
         logHeaders.push(headerStr);
      }
    }
  }

  // Include Staying at Host Church if any staying at church or lodging arrangement question was asked
  if (names.some(isStayingAtChurchField) && !logHeaders.includes("Staying at Host Church?")) {
      logHeaders.push("Staying at Host Church?");
  }

  if (names.some(n => n === "Food/Medicine Restrictions") && !logHeaders.includes("Food/Medicine Restrictions")) {
      logHeaders.push("Food/Medicine Restrictions");
  }
  if (names.some(n => n === "Other Special Needs/Accommodations (e.g., mobility assistance)") && !logHeaders.includes("Other Special Needs")) {
      logHeaders.push("Other Special Needs");
  }

  logHeaders.push("Group/Team", "Notes");

  logisticsSheet.appendRow(logHeaders);
  
  const autoColCount = logHeaders.length - 2;
  logisticsSheet.getRange(1, 1, 1, autoColCount).setFontWeight("bold").setBackground("#4a86e8").setFontColor("white");
  logisticsSheet.getRange(1, autoColCount + 1, 1, 2).setFontWeight("bold").setBackground("#ffd966").setFontColor("black");
  
  logisticsSheet.setFrozenRows(1);
  logisticsSheet.setColumnWidth(1, 150);
  logisticsSheet.setColumnWidth(2, 150);
  for (let i = 3; i <= logHeaders.length; i++) {
     logisticsSheet.setColumnWidth(i, 200);
  }

  // Format Phone and Emergency Contact Phone columns as Plain Text (@) to prevent international "+..." #ERROR! formula parse errors
  if (logisticsSheet.getMaxRows() > 1) {
    const phoneColIdx = logHeaders.indexOf("Phone") + 1;
    if (phoneColIdx > 0) {
      logisticsSheet.getRange(2, phoneColIdx, logisticsSheet.getMaxRows() - 1, 1).setNumberFormat("@");
    }
    const emgPhoneColIdx = logHeaders.indexOf("Emergency Contact Phone") + 1;
    if (emgPhoneColIdx > 0) {
      logisticsSheet.getRange(2, emgPhoneColIdx, logisticsSheet.getMaxRows() - 1, 1).setNumberFormat("@");
    }
  }

  // Apply conditional formatting for Staying at Host Church? (soft green for Yes / Host Church, soft gray for No / Self)
  const stayingColIdx = logHeaders.indexOf("Staying at Host Church?") + 1;
  if (stayingColIdx > 0 && logisticsSheet.getMaxRows() > 1) {
    const topCellA1 = logisticsSheet.getRange(2, stayingColIdx).getA1Notation();
    const stayingRange = logisticsSheet.getRange(2, stayingColIdx, logisticsSheet.getMaxRows() - 1, 1);
    
    const yesRule = SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied(`=REGEXMATCH(TO_TEXT(${topCellA1}), "(?i)yes|host church|主辦教會")`)
      .setBackground("#e6f4ea")
      .setFontColor("#137333")
      .setRanges([stayingRange])
      .build();
      
    const noRule = SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied(`=REGEXMATCH(TO_TEXT(${topCellA1}), "(?i)no|self|自行安排")`)
      .setBackground("#f1f3f4")
      .setFontColor("#5f6368")
      .setRanges([stayingRange])
      .build();
      
    const existingRules = logisticsSheet.getConditionalFormatRules() || [];
    existingRules.push(yesRule, noRule);
    logisticsSheet.setConditionalFormatRules(existingRules);
  }

  if (!logisticsSheet.getFilter()) {
    logisticsSheet.getRange(1, 1, logisticsSheet.getMaxRows(), logHeaders.length).createFilter();
  }

  return logisticsSheet;
}

/**
 * Sets up the dedicated Lodging sheet filtered to participants staying at the host church,
 * with room assignment dropdowns linked to the Room Inventory tab.
 */
function setupLodgingSheet(ss, selectedFieldNames) {
  let lodgingSheet = ss.getSheetByName("Lodging");
  if (!lodgingSheet) {
    lodgingSheet = ss.insertSheet("Lodging");
  } else {
    lodgingSheet.clear();
  }

  const names = selectedFieldNames || [];
  let lodgHeaders = ["First Name", "Last Name", "Email", "Phone"];

  if (names.some(n => n.includes("Gender"))) lodgHeaders.push("Gender");
  if (names.some(n => n === "Age" || (n.startsWith("Age") && !n.includes("group")))) lodgHeaders.push("Age");
  if (names.some(n => n.includes("My current age group") || n.toLowerCase().includes("age group"))) lodgHeaders.push("Age Group");
  if (names.some(n => n.startsWith("Grade"))) lodgHeaders.push("Grade");
  if (names.some(n => n.includes("Name of Parent/Guardian") || (n.toLowerCase().includes("parent/guardian") && !n.toLowerCase().includes("signature")))) lodgHeaders.push("Parent/Guardian");
  if (names.some(n => n.includes("Local Church") || n.includes("What fellowship"))) lodgHeaders.push("Local Church/Place of Worship");
  if (names.some(isStayingAtChurchField)) lodgHeaders.push("Staying at Host Church?");
  if (names.some(n => { const l = String(n).toLowerCase(); return l.includes("arrival date") || l.includes("抵達日期"); })) lodgHeaders.push("Arrival Date");
  if (names.some(n => { const l = String(n).toLowerCase(); return l.includes("departure date") || l.includes("出發日期"); })) lodgHeaders.push("Departure Date");
  if (names.some(n => n.toLowerCase().includes("lodging before"))) lodgHeaders.push("Lodging Before");
  if (names.some(n => n.toLowerCase().includes("lodging after"))) lodgHeaders.push("Lodging After");
  if (names.some(n => n.toLowerCase().includes("exact dates of arrival/departure for lodging") || n.toLowerCase().includes("exact lodging dates"))) lodgHeaders.push("Exact Lodging Dates");
  if (names.some(n => n.toLowerCase().includes("sleeping bag") || n.toLowerCase().includes("pillow"))) lodgHeaders.push("Sleeping Bag/Pillow");
  if (names.some(n => n.toLowerCase().includes("sleep preferences"))) lodgHeaders.push("Sleep Preferences & Habits");
  if (names.some(n => n.toLowerCase().includes("other special needs"))) lodgHeaders.push("Other Special Needs");

  lodgHeaders.push("Status");

  const manualHeaders = ["Room Assignment", "Building", "Bed / Spot", "Lodging Notes"];
  const allHeaders = [...lodgHeaders, ...manualHeaders];

  lodgingSheet.appendRow(allHeaders);

  const autoColCount = lodgHeaders.length;
  lodgingSheet.getRange(1, 1, 1, autoColCount).setFontWeight("bold").setBackground("#4a86e8").setFontColor("white");
  lodgingSheet.getRange(1, autoColCount + 1, 1, manualHeaders.length).setFontWeight("bold").setBackground("#ffd966").setFontColor("black");

  // Add helpful hover notes on the yellow Host Church rooming columns in Lodging
  const lodgingManualNotes = [[
    "[Host Church Input]\nClick the dropdown arrow to select a room from your 'Room Inventory' tab (or type a custom room name).\n\nSelecting a room here automatically:\n• Fills in the Building column\n• Updates the room's Assigned Count & Remaining Capacity on 'Room Inventory'\n• Adds this participant's name to the room's Live Roster",
    "[Auto-Filled / Editable]\nAutomatically displays the Building Name from 'Room Inventory' once a Room Assignment is selected.\n\n(You may also type directly into this column if assigning off-site or custom lodging.)",
    "[Host Church Input - Optional]\nEnter a specific bed number, bunk (Top/Bottom), cot, or floor mattress spot if your team tracks individual beds within a room.",
    "[Host Church Input - Optional]\nEnter any lodging-specific notes for this participant (e.g., 'Arriving late Friday night', 'Needs extra blanket', 'Rooming with family')."
  ]];
  lodgingSheet.getRange(1, autoColCount + 1, 1, manualHeaders.length).setNotes(lodgingManualNotes);

  lodgingSheet.setFrozenRows(1);
  lodgingSheet.setColumnWidth(1, 140);
  lodgingSheet.setColumnWidth(2, 140);
  for (let i = 3; i <= allHeaders.length; i++) {
    const h = allHeaders[i - 1];
    if (h === "Gender" || h === "Age" || h === "Grade" || h === "Age Group" || h === "Status") {
      lodgingSheet.setColumnWidth(i, 110);
    } else if (h === "Arrival Date" || h === "Departure Date") {
      lodgingSheet.setColumnWidth(i, 120);
    } else if (h === "Room Assignment" || h === "Sleep Preferences & Habits" || h === "Email") {
      lodgingSheet.setColumnWidth(i, 210);
    } else {
      lodgingSheet.setColumnWidth(i, 165);
    }
  }

  if (lodgingSheet.getMaxRows() > 1) {
    const phoneColIdx = allHeaders.indexOf("Phone") + 1;
    if (phoneColIdx > 0) {
      lodgingSheet.getRange(2, phoneColIdx, lodgingSheet.getMaxRows() - 1, 1).setNumberFormat("@");
    }
    const arrDateColIdx = allHeaders.indexOf("Arrival Date") + 1;
    if (arrDateColIdx > 0) {
      lodgingSheet.getRange(2, arrDateColIdx, lodgingSheet.getMaxRows() - 1, 1).setNumberFormat("m/d/yyyy");
    }
    const depDateColIdx = allHeaders.indexOf("Departure Date") + 1;
    if (depDateColIdx > 0) {
      lodgingSheet.getRange(2, depDateColIdx, lodgingSheet.getMaxRows() - 1, 1).setNumberFormat("m/d/yyyy");
    }
  }

  // Conditional formatting for Staying at Host Church?
  const stayingColIdx = allHeaders.indexOf("Staying at Host Church?") + 1;
  if (stayingColIdx > 0 && lodgingSheet.getMaxRows() > 1) {
    const topCellA1 = lodgingSheet.getRange(2, stayingColIdx).getA1Notation();
    const stayingRange = lodgingSheet.getRange(2, stayingColIdx, lodgingSheet.getMaxRows() - 1, 1);

    const yesRule = SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied(`=REGEXMATCH(TO_TEXT(${topCellA1}), "(?i)yes|host church|主辦教會")`)
      .setBackground("#e6f4ea")
      .setFontColor("#137333")
      .setRanges([stayingRange])
      .build();

    const noRule = SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied(`=REGEXMATCH(TO_TEXT(${topCellA1}), "(?i)no|self|自行安排")`)
      .setBackground("#f1f3f4")
      .setFontColor("#5f6368")
      .setRanges([stayingRange])
      .build();

    const existingRules = lodgingSheet.getConditionalFormatRules() || [];
    existingRules.push(yesRule, noRule);
    lodgingSheet.setConditionalFormatRules(existingRules);
  }

  // Status dropdown & unassigned room highlighting on Lodging
  const statusColIdx = allHeaders.indexOf("Status") + 1;
  const roomColIdx = allHeaders.indexOf("Room Assignment") + 1;
  if (statusColIdx > 0 && lodgingSheet.getMaxRows() > 1) {
    const statusDropdown = SpreadsheetApp.newDataValidation()
      .requireValueInList(["Active", "UPDATED", "CANCELLED", "WAITLISTED"], true)
      .setAllowInvalid(true)
      .build();
    lodgingSheet.getRange(2, statusColIdx, lodgingSheet.getMaxRows() - 1, 1).setDataValidation(statusDropdown);
    lodgingSheet.getRange(1, statusColIdx).setNote(
      "[Automated / Coordinator Override]\nShows 'Active', 'UPDATED', 'WAITLISTED', or 'CANCELLED'.\n\nTip: If a participant informs the host church directly that they no longer need church lodging, you can change their Status here to 'CANCELLED' and clear their Room Assignment to immediately free up their bed on Room Inventory and Summary Dashboard."
    );
  }

  if (roomColIdx > 0 && statusColIdx > 0 && lodgingSheet.getMaxRows() > 1) {
    const stColLetter = columnToLetter(statusColIdx);
    const rmColLetter = columnToLetter(roomColIdx);
    const roomRange = lodgingSheet.getRange(2, roomColIdx, lodgingSheet.getMaxRows() - 1, 1);
    const unassignedRule = SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied(`=AND($A2<>"", $${stColLetter}2<>"CANCELLED", $${stColLetter}2<>"WAITLISTED", $${rmColLetter}2="")`)
      .setBackground("#fef7e0")
      .setFontColor("#b06000")
      .setRanges([roomRange])
      .build();
    const rules = lodgingSheet.getConditionalFormatRules() || [];
    rules.push(unassignedRule);
    lodgingSheet.setConditionalFormatRules(rules);
  }

  if (!lodgingSheet.getFilter()) {
    lodgingSheet.getRange(1, 1, lodgingSheet.getMaxRows(), allHeaders.length).createFilter();
  }

  return lodgingSheet;
}

/**
 * Helper formulas for the Printable Check-In sheet so row sorting preserves live links to Lodging and Logistics.
 */
function getCheckInRoomLookupFormula() {
  return `=IF(INDIRECT("RC[3]", FALSE)="", "", IFERROR(INDEX(FILTER(IF(Lodging!$N$2:$N<>"", Lodging!$N$2:$N & IF(Lodging!$P$2:$P<>"", " (" & Lodging!$P$2:$P & ")", ""), "⚠️ Unassigned (Needs Room)"), LOWER(TRIM(Lodging!$A$2:$A))=LOWER(TRIM(INDIRECT("RC[4]", FALSE))), LOWER(TRIM(Lodging!$B$2:$B))=LOWER(TRIM(INDIRECT("RC[3]", FALSE))), Lodging!$M$2:$M<>"CANCELLED", Lodging!$M$2:$M<>"WAITLISTED"), 1), "Self / Hotel"))`;
}

function getCheckInGroupLookupFormula() {
  return `=IF(INDIRECT("RC[2]", FALSE)="", "", IFERROR(INDEX(FILTER(INDEX(Logistics!$A$2:$ZZ, 0, MATCH("Group/Team", Logistics!$1:$1, 0)), LOWER(TRIM(Logistics!$A$2:$A))=LOWER(TRIM(INDIRECT("RC[3]", FALSE))), LOWER(TRIM(Logistics!$B$2:$B))=LOWER(TRIM(INDIRECT("RC[2]", FALSE)))), 1), ""))`;
}

/**
 * Sets up the Printable Check-In sheet formatted specifically for printing on 8.5"x11" paper
 * or using at the welcome desk on a tablet/laptop.
 */
function setupCheckInSheet(ss) {
  let checkInSheet = ss.getSheetByName("Check-In");
  if (!checkInSheet) {
    checkInSheet = ss.insertSheet("Check-In");
  } else {
    checkInSheet.clear();
  }

  const headers = [
    "Checked In",
    "Welcome Gift",
    "Last Name",
    "First Name",
    "Local Church",
    "Arrival Date & Mode",
    "Lodging / Room Assignment",
    "Group / Team",
    "Check-In Notes",
    "Email"
  ];

  checkInSheet.appendRow(headers);

  // Checkboxes and Notes (Cols 1-2, Col 9) in Host Church Yellow; Auto/Live Columns (Cols 3-8, 10) in Blue
  checkInSheet.getRange(1, 1, 1, 2).setFontWeight("bold").setBackground("#ffd966").setFontColor("black").setHorizontalAlignment("center");
  checkInSheet.getRange(1, 3, 1, 6).setFontWeight("bold").setBackground("#4a86e8").setFontColor("white");
  checkInSheet.getRange(1, 9, 1, 1).setFontWeight("bold").setBackground("#ffd966").setFontColor("black");
  checkInSheet.getRange(1, 10, 1, 1).setFontWeight("bold").setBackground("#4a86e8").setFontColor("white");

  const checkInNotes = [[
    "[Welcome Desk Checkbox]\nCheck this box on screen (or by hand on a printed sheet) when the participant arrives and checks in.",
    "[Welcome Desk Checkbox]\nCheck this box when the participant receives their welcome package, name badge, or gift.",
    "Sorted alphabetically by Last Name for fast check-in lookup.",
    "Participant's First Name.",
    "Participant's home church or fellowship.",
    "Automatically consolidates the participant's arrival date and travel mode (Flight, Train/Bus, Lodging arrival date, or Car).",
    "[Live Lookup from Lodging Tab]\nAutomatically displays the room (and bed spot) assigned on the 'Lodging' tab.\n• Shows '⚠️ Unassigned (Needs Room)' in yellow if they requested church lodging but haven't been assigned a room yet.\n• Shows 'Self / Hotel' if not staying at the host church.",
    "[Live Lookup from Logistics Tab]\nAutomatically displays the participant's fellowship Group/Team assigned on the 'Logistics' tab.",
    "[Welcome Desk Notes]\nSpace for handwritten notes on printed sheets or typed notes at the check-in table.",
    "[Internal Matching Key]\nUsed to match records accurately across family registrations. Tip: Hide Column J before printing if desired."
  ]];
  checkInSheet.getRange(1, 1, 1, headers.length).setNotes(checkInNotes);

  checkInSheet.setFrozenRows(1);
  checkInSheet.setRowHeight(1, 32);

  // Print-friendly column widths
  checkInSheet.setColumnWidth(1, 85);  // Checked In
  checkInSheet.setColumnWidth(2, 95);  // Welcome Gift
  checkInSheet.setColumnWidth(3, 125); // Last Name
  checkInSheet.setColumnWidth(4, 125); // First Name
  checkInSheet.setColumnWidth(5, 145); // Local Church
  checkInSheet.setColumnWidth(6, 175); // Arrival Date & Mode
  checkInSheet.setColumnWidth(7, 210); // Lodging / Room Assignment
  checkInSheet.setColumnWidth(8, 115); // Group / Team
  checkInSheet.setColumnWidth(9, 180); // Check-In Notes
  checkInSheet.setColumnWidth(10, 160); // Email

  const maxRows = Math.max(checkInSheet.getMaxRows(), 150);
  if (maxRows > 1) {
    const cbRule = SpreadsheetApp.newDataValidation().requireCheckbox().build();
    checkInSheet.getRange(2, 1, maxRows - 1, 2).setDataValidation(cbRule).setHorizontalAlignment("center");

    // Highlight "⚠️ Unassigned (Needs Room)" in soft orange/red and assigned church rooms in soft green
    const roomColRange = checkInSheet.getRange(2, 7, maxRows - 1, 1);
    const unassignedRule = SpreadsheetApp.newConditionalFormatRule()
      .whenTextContains("Unassigned")
      .setBackground("#fce8e6")
      .setFontColor("#c5221f")
      .setBold(true)
      .setRanges([roomColRange])
      .build();
    const selfRule = SpreadsheetApp.newConditionalFormatRule()
      .whenTextContains("Self / Hotel")
      .setBackground("#f1f3f4")
      .setFontColor("#5f6368")
      .setRanges([roomColRange])
      .build();
    const assignedRule = SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied(`=AND(G2<>"", NOT(REGEXMATCH(TO_TEXT(G2), "Unassigned|Self / Hotel")))`)
      .setBackground("#e6f4ea")
      .setFontColor("#137333")
      .setBold(true)
      .setRanges([roomColRange])
      .build();
    checkInSheet.setConditionalFormatRules([unassignedRule, selfRule, assignedRule]);
  }

  if (!checkInSheet.getFilter()) {
    checkInSheet.getRange(1, 1, checkInSheet.getMaxRows(), headers.length).createFilter();
  }

  return checkInSheet;
}

/**
 * Formats an arrival date + mode summary string for the Printable Check-In sheet.
 */
function buildArrivalSummaryText(arrDetails, arrDate, arrTime, exactLodgingDates, lodgingBefore, isCancelledOrRejected) {
  if (isCancelledOrRejected) return "CANCELLED";
  const parts = [];
  const dStr = String(arrDate || "").trim();
  const tStr = String(arrTime || "").trim();
  const modeRaw = String(arrDetails || "").toLowerCase();
  let modeLabel = "";
  if (modeRaw.includes("flight") || modeRaw.includes("飛機")) modeLabel = "Flight";
  else if (modeRaw.includes("train") || modeRaw.includes("bus") || modeRaw.includes("火車") || modeRaw.includes("巴士")) modeLabel = "Train/Bus";
  else if (modeRaw.includes("car") || modeRaw.includes("車")) modeLabel = "Car";
  else if (modeRaw.includes("need pickup") || modeRaw.includes("不需")) modeLabel = "Own Transit";

  if (dStr) {
    parts.push(tStr ? `${dStr} ${tStr}` : dStr);
  } else if (exactLodgingDates && String(exactLodgingDates).trim()) {
    parts.push(String(exactLodgingDates).trim());
  } else if (lodgingBefore && /^(yes|是)/i.test(String(lodgingBefore).trim())) {
    parts.push("Pre-Event Arrival");
  }

  if (modeLabel) {
    parts.push(`(${modeLabel})`);
  }
  return parts.join(" ") || "Standard Arrival";
}

/**
 * Sets up or preserves the Change Log sheet that records registration updates & cancellations
 * (especially when a participant cancels church lodging after a room was assigned, or changes flights).
 */
function setupChangeLogSheet(ss, preserveExisting) {
  let changeSheet = ss.getSheetByName("Change Log");
  let existingRows = [];
  if (changeSheet && preserveExisting && changeSheet.getLastRow() > 1) {
    existingRows = changeSheet.getRange(2, 1, changeSheet.getLastRow() - 1, 8).getValues();
  }

  if (!changeSheet) {
    changeSheet = ss.insertSheet("Change Log");
  } else {
    changeSheet.clear();
  }

  const headers = [
    "Reviewed?",
    "Timestamp",
    "Participant Name",
    "Email",
    "Category",
    "Change Summary (Before → After)",
    "Previous Room / Driver Impacted",
    "Host Church Action Notes"
  ];

  changeSheet.appendRow(headers);

  // Col 1 & Col 8 are Host Church Interactive (Yellow); Cols 2-7 are System Audit (Blue)
  changeSheet.getRange(1, 1, 1, 1).setFontWeight("bold").setBackground("#ffd966").setFontColor("black").setHorizontalAlignment("center");
  changeSheet.getRange(1, 2, 1, 6).setFontWeight("bold").setBackground("#4a86e8").setFontColor("white");
  changeSheet.getRange(1, 8, 1, 1).setFontWeight("bold").setBackground("#ffd966").setFontColor("black");

  const notes = [[
    "[Host Church Checkbox]\nCheck this box once your hospitality or transportation team has reviewed this registration change and adjusted any prepared room or ride.",
    "Date and time the participant updated their registration.",
    "Full name of the participant whose registration changed.",
    "Participant's email address.",
    "Area affected: 'Lodging Cancelled', 'Lodging Added', 'Lodging Updated', 'Pickup Changed', 'Drop-Off Changed', or 'Registration Cancelled'.",
    "Exact details of what changed from the previous submission to the new submission.",
    "Shows any Room Assignment, Bed/Spot, or Volunteer Driver that was already assigned to this participant before they changed their registration!",
    "[Host Church Input - Optional]\nAdd notes on follow-up taken (e.g., 'Removed welcome packet from Room 102', 'Notified Driver Bro. John')."
  ]];
  changeSheet.getRange(1, 1, 1, headers.length).setNotes(notes);
  changeSheet.setFrozenRows(1);

  changeSheet.setColumnWidth(1, 95);
  changeSheet.setColumnWidth(2, 145);
  changeSheet.setColumnWidth(3, 160);
  changeSheet.setColumnWidth(4, 180);
  changeSheet.setColumnWidth(5, 150);
  changeSheet.setColumnWidth(6, 340);
  changeSheet.setColumnWidth(7, 240);
  changeSheet.setColumnWidth(8, 220);

  const maxRows = Math.max(changeSheet.getMaxRows(), existingRows.length + 100);
  if (maxRows > 1) {
    const cbRule = SpreadsheetApp.newDataValidation().requireCheckbox().build();
    changeSheet.getRange(2, 1, maxRows - 1, 1).setDataValidation(cbRule).setHorizontalAlignment("center");

    const fullRange = changeSheet.getRange(2, 1, maxRows - 1, headers.length);
    const unreviewedRule = SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied(`=AND($B2<>"", $A2=FALSE)`)
      .setBackground("#fce8e6")
      .setFontColor("#c5221f")
      .setRanges([fullRange])
      .build();
    const reviewedRule = SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied(`=AND($B2<>"", $A2=TRUE)`)
      .setBackground("#e6f4ea")
      .setFontColor("#137333")
      .setRanges([fullRange])
      .build();
    changeSheet.setConditionalFormatRules([unreviewedRule, reviewedRule]);
  }

  if (existingRows.length > 0) {
    changeSheet.getRange(2, 1, existingRows.length, 8).setValues(existingRows);
  }

  if (!changeSheet.getFilter()) {
    changeSheet.getRange(1, 1, changeSheet.getMaxRows(), headers.length).createFilter();
  }

  return changeSheet;
}

/**
 * Appends one or more change entries to the Change Log sheet (initializing it if missing).
 */
function logRegistrationChanges(ss, changeEntries) {
  if (!changeEntries || changeEntries.length === 0) return;
  let changeSheet = ss.getSheetByName("Change Log");
  if (!changeSheet) {
    changeSheet = setupChangeLogSheet(ss, false);
  }
  const ts = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "MM/dd/yyyy h:mm a");
  const cbRule = SpreadsheetApp.newDataValidation().requireCheckbox().build();

  for (const entry of changeEntries) {
    changeSheet.appendRow([
      false,
      ts,
      entry.participantName || "",
      entry.email || "",
      entry.category || "Registration Update",
      entry.summary || "",
      entry.impactedAssignment || "None assigned yet",
      ""
    ]);
    const lastRow = changeSheet.getLastRow();
    changeSheet.getRange(lastRow, 1).setDataValidation(cbRule).setHorizontalAlignment("center");
  }
}

/**
 * Sets up or refreshes the Room Inventory sheet so host churches can paste or import
 * their buildings, rooms, gender designations, and capacities, with live capacity & occupant tracking.
 */
function setupRoomInventorySheet(ss, lodgingSheet, preserveExistingRooms) {
  let roomSheet = ss.getSheetByName("Room Inventory");
  let existingRooms = [];

  if (roomSheet && preserveExistingRooms) {
    const data = roomSheet.getDataRange().getValues();
    for (let r = 1; r < data.length; r++) {
      const bldg = String(data[r][0] || "").trim();
      const rm = String(data[r][1] || "").trim();
      const gen = String(data[r][2] || "").trim();
      const cap = data[r][3] !== "" && data[r][3] !== null ? data[r][3] : "";
      const notes = String(data[r][4] || "").trim();
      if (bldg || rm || gen || cap !== "" || notes) {
        existingRooms.push([bldg, rm, gen, cap, notes]);
      }
    }
  }

  if (!roomSheet) {
    roomSheet = ss.insertSheet("Room Inventory");
  } else {
    roomSheet.clear();
  }

  const headers = [
    "Building Name",
    "Room Name / #",
    "Gender / Designation",
    "Max Capacity",
    "Room Features / Notes",
    "Room Assignment Key",
    "Assigned Count",
    "Remaining Capacity",
    "Assigned Occupants (Live Roster)"
  ];

  roomSheet.appendRow(headers);

  // Style Host Church Input columns (A-E) in Forest Green and Automated Tracking columns (F-I) in Blue
  roomSheet.getRange(1, 1, 1, 5).setFontWeight("bold").setBackground("#137333").setFontColor("white");
  roomSheet.getRange(1, 6, 1, 4).setFontWeight("bold").setBackground("#4a86e8").setFontColor("white");
  roomSheet.setFrozenRows(1);

  // Add clear, beginner-friendly hover notes (comment boxes) on all headers (Columns A-I)
  const roomHeaderNotes = [[
    "[Host Church Input - Column A]\nEnter the name of the building, wing, or facility where this room is located.\n\nExamples:\n• Main Church\n• Education Building\n• Fellowship Hall\n• Hotel / Off-site\n\nTip: If your church only has a single building, you can leave this blank or enter 'Main Church'.",
    "[Host Church Input - Column B (Required)]\nEnter the room name, room number, or sleeping area identifier.\n\nExamples:\n• Room 101\n• Classroom 2B\n• Brothers Dorm A\n• Nursery / Cry Room\n\nOnce entered, this room will automatically appear in the 'Room Assignment' dropdown on the Lodging tab!",
    "[Host Church Input - Column C]\nClick the dropdown arrow to choose who this room is designated for:\n\n• Male / Brothers (Men & boys)\n• Female / Sisters (Women & girls)\n• Family / Couples (Families or married couples)\n• Counselors / Staff (Ministers, teachers, or event staff)\n• Flexible / Any (Can be assigned as needed)",
    "[Host Church Input - Column D (Numbers Only)]\nEnter the maximum number of people who can sleep in this room (e.g., 4, 6, 10).\n\nInclude all beds, bunks, cots, and floor mattress spots.\n\nTip: Columns G & H will automatically count how many people you assign to this room and warn you if the room goes over capacity!",
    "[Host Church Input - Column E (Optional)]\nAdd any helpful details about this room for your lodging team.\n\nExamples:\n• 1st Floor (good for seniors / mobility needs)\n• Has private bathroom\n• 2 bunk beds + 2 floor mattresses\n• Quiet area (good for light sleepers)",
    "[Automated Formula - Do Not Edit]\nAutomatically combines Building Name + Room Name (for example: 'Main Church - Room 101').\n\nThis column powers the Room Assignment dropdown menu on the 'Lodging' sheet.",
    "[Automated Formula - Do Not Edit]\nAutomatically counts how many active participants are assigned to this room on the 'Lodging' sheet.",
    "[Automated Formula - Do Not Edit]\nAutomatically calculates how many open spots are left in this room (Max Capacity minus Assigned Count):\n\n• Green = Open spots available\n• Yellow = Room is full (0 spots left)\n• Red = Over capacity! (More people assigned than Max Capacity)",
    "[Automated Formula - Do Not Edit]\nAutomatically lists the full names of everyone currently assigned to this room on the 'Lodging' sheet."
  ]];
  roomSheet.getRange(1, 1, 1, headers.length).setNotes(roomHeaderNotes);

  roomSheet.setColumnWidth(1, 160);
  roomSheet.setColumnWidth(2, 150);
  roomSheet.setColumnWidth(3, 150);
  roomSheet.setColumnWidth(4, 115);
  roomSheet.setColumnWidth(5, 220);
  roomSheet.setColumnWidth(6, 210);
  roomSheet.setColumnWidth(7, 120);
  roomSheet.setColumnWidth(8, 140);
  roomSheet.setColumnWidth(9, 340);

  // Determine Lodging column letters for Room Assignment and Status
  const targetLodgingSheet = lodgingSheet || ss.getSheetByName("Lodging");
  let roomColLetter = "N";
  let statusColLetter = "M";
  if (targetLodgingSheet && targetLodgingSheet.getLastColumn() > 0) {
    const lodgHeaders = targetLodgingSheet.getRange(1, 1, 1, targetLodgingSheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
    const rmIdx = lodgHeaders.indexOf("Room Assignment");
    const stIdx = lodgHeaders.indexOf("Status");
    if (rmIdx !== -1) roomColLetter = columnToLetter(rmIdx + 1);
    if (stIdx !== -1) statusColLetter = columnToLetter(stIdx + 1);
  }

  const formulaRowsCount = Math.max(150, existingRooms.length + 50);
  if (roomSheet.getMaxRows() < formulaRowsCount + 1) {
    roomSheet.insertRowsAfter(roomSheet.getMaxRows(), (formulaRowsCount + 1) - roomSheet.getMaxRows());
  }

  // Restore existing room inputs if any
  if (existingRooms.length > 0) {
    roomSheet.getRange(2, 1, existingRooms.length, 5).setValues(existingRooms);
  }

  // Populate live tracking formulas in Columns F-I (rows 2..formulaRowsCount+1)
  const formulas = [];
  for (let r = 2; r <= formulaRowsCount + 1; r++) {
    const keyFormula = `=IF(B${r}="", "", IF(A${r}="", B${r}, A${r} & " - " & B${r}))`;
    const countFormula = `=IF(F${r}="", "", COUNTIFS(Lodging!$${roomColLetter}$2:$${roomColLetter}, F${r}, Lodging!$${statusColLetter}$2:$${statusColLetter}, "<>CANCELLED"))`;
    const remFormula = `=IF(F${r}="", "", IF(D${r}="", "", D${r} - G${r}))`;
    const rosterFormula = `=IF(F${r}="", "", IFERROR(TEXTJOIN(", ", TRUE, FILTER(Lodging!$A$2:$A & " " & Lodging!$B$2:$B, Lodging!$${roomColLetter}$2:$${roomColLetter} = F${r}, Lodging!$${statusColLetter}$2:$${statusColLetter} <> "CANCELLED")), ""))`;
    formulas.push([keyFormula, countFormula, remFormula, rosterFormula]);
  }
  roomSheet.getRange(2, 6, formulas.length, 4).setFormulas(formulas);
  roomSheet.getRange(2, 4, formulas.length, 1).setHorizontalAlignment("center");
  roomSheet.getRange(2, 7, formulas.length, 2).setHorizontalAlignment("center");

  // Dropdown validation for Gender / Designation on Room Inventory (Column C)
  const genderRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(["Male / Brothers", "Female / Sisters", "Family / Couples", "Counselors / Staff", "Flexible / Any"], true)
    .setAllowInvalid(true)
    .build();
  roomSheet.getRange(2, 3, formulaRowsCount, 1).setDataValidation(genderRule);

  // Conditional Formatting on Remaining Capacity (Column H): Green (>0), Yellow (=0), Red (<0)
  const remRange = roomSheet.getRange(2, 8, formulaRowsCount, 1);
  const openRule = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied(`=AND(ISNUMBER(H2), H2>0)`)
    .setBackground("#e6f4ea")
    .setFontColor("#137333")
    .setRanges([remRange])
    .build();
  const fullRule = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied(`=AND(ISNUMBER(H2), H2=0)`)
    .setBackground("#fef7e0")
    .setFontColor("#b06000")
    .setRanges([remRange])
    .build();
  const overRule = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied(`=AND(ISNUMBER(H2), H2<0)`)
    .setBackground("#fce8e6")
    .setFontColor("#c5221f")
    .setBold(true)
    .setRanges([remRange])
    .build();
  roomSheet.setConditionalFormatRules([openRule, fullRule, overRule]);

  if (!roomSheet.getFilter()) {
    roomSheet.getRange(1, 1, formulaRowsCount + 1, headers.length).createFilter();
  }

  // Bind Room Assignment dropdown on Lodging sheet to Room Inventory Column F
  if (targetLodgingSheet && targetLodgingSheet.getLastColumn() > 0) {
    const lodgHeaders = targetLodgingSheet.getRange(1, 1, 1, targetLodgingSheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
    const rmIdx = lodgHeaders.indexOf("Room Assignment");
    if (rmIdx !== -1 && targetLodgingSheet.getMaxRows() > 1) {
      const keyRange = roomSheet.getRange(2, 6, formulaRowsCount, 1);
      const roomDropdownRule = SpreadsheetApp.newDataValidation()
        .requireValueInRange(keyRange, true)
        .setAllowInvalid(true)
        .build();
      targetLodgingSheet.getRange(2, rmIdx + 1, targetLodgingSheet.getMaxRows() - 1, 1).setDataValidation(roomDropdownRule);
    }
  }

  return roomSheet;
}

function setupSummaryDashboard(ss, selectedFieldNames) {
  let summarySheet = ss.getSheetByName("Summary Dashboard");
  if (!summarySheet) {
    summarySheet = ss.insertSheet("Summary Dashboard");
  } else {
    summarySheet.clear();
  }

  summarySheet.getRange("A1").setValue("Event Summary Dashboard").setFontWeight("bold").setFontSize(14);
  
  const sumData = [];

  // Helper for single match with resilient bilingual header fallback
  const cCountIfs = (name, val, zhHeader) => {
     const headerMatch = zhHeader
       ? `IFERROR(MATCH("${name}*", 'Form Responses 1'!1:1, 0), MATCH("*${zhHeader}*", 'Form Responses 1'!1:1, 0))`
       : `MATCH("${name}*", 'Form Responses 1'!1:1, 0)`;
     return `=IFERROR(COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${headerMatch}), "${val}"), 0)`;
  };

  // Helper for wildcard arrival/departure matching with priority for details header
  const cTravelMatch = (type, mode, zhMode) => {
     const zhHeader = type === 'Arrival' ? '抵達*' : '出發*';
     const headerMatch = `IFERROR(MATCH("${type} Details*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("${type}*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("${zhHeader}", 'Form Responses 1'!1:1, 0), MATCH("*${type}*", 'Form Responses 1'!1:1, 0))))`;
     const enFormula = `COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${headerMatch}), "*${mode}*")`;
     const fallback = `COUNTIF('Form Responses 1'!1:1000, "*${type === 'Arrival' ? 'arriving' : 'departing'} by ${mode}*")`;
     if (zhMode) {
       return `=IFERROR(IF(${enFormula} > 0, ${enFormula}, IFERROR(COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${headerMatch}), "*${zhMode}*"), ${fallback})), ${fallback})`;
     }
     return `=IFERROR(${enFormula}, ${fallback})`;
  };

  const hasParticipants = !!ss.getSheetByName("Participants");
  const totalFormula = hasParticipants 
    ? `="Total: " & IF(Participants!A2="No responses yet", 0, COUNTA(Participants!A2:A))`
    : `="Total: " & COUNTA('Form Responses 1'!A2:A)`;

  sumData.push(["Total Registrants", totalFormula, "", ""]);
  if (ss.getSheetByName("Change Log")) {
    sumData.push(["Unreviewed Registration Changes (Change Log)", `=IFERROR(COUNTIFS('Change Log'!B2:B, "<>", 'Change Log'!A2:A, FALSE), 0)`, "", ""]);
  }
  if (ss.getSheetByName("Check-In")) {
    sumData.push(["Checked In On-Site (Check-In)", `=IFERROR(COUNTIF('Check-In'!A2:A, TRUE), 0)`, "", ""]);
    sumData.push(["Welcome Gifts Distributed (Check-In)", `=IFERROR(COUNTIF('Check-In'!B2:B, TRUE), 0)`, "", ""]);
  }
  sumData.push(["", "", "", ""]);
  
  const names = selectedFieldNames || [];
  const hasTravel = !selectedFieldNames || selectedFieldNames.length === 0 || names.some(n => {
    const l = String(n).toLowerCase();
    return l.includes("arrival") || l.includes("departure") || l.includes("flight") || l.includes("train") || l.includes("抵達") || l.includes("出發");
  });

  if (hasTravel) {
    sumData.push(["Travel Logistics", "", "", ""]);
    sumData.push(["Arriving by Flight", cTravelMatch("Arrival", "flight", "飛機"), "", ""]);
    sumData.push(["Arriving by Train/Bus", cTravelMatch("Arrival", "train", "火車"), "", ""]);
    sumData.push(["Arriving by Car", cTravelMatch("Arrival", "car", "車"), "", ""]);
    sumData.push(["Does Not Need Pickup", cTravelMatch("Arrival", "need pickup", "不需被接送"), "", ""]);
    sumData.push(["Departing by Flight", cTravelMatch("Departure", "flight", "飛機"), "", ""]);
    sumData.push(["Departing by Train/Bus", cTravelMatch("Departure", "train", "火車"), "", ""]);
    sumData.push(["Departing by Car", cTravelMatch("Departure", "car", "車"), "", ""]);
    sumData.push(["Does Not Need Drop-off", cTravelMatch("Departure", "need drop", "不需被接送"), "", ""]);
    sumData.push(["", "", "", ""]);
  }

  const cLodgingMatch = (mode) => {
     const standardHeader = `IFERROR(MATCH("I will be staying*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("*staying*church*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("*我將住在主辦教會*", 'Form Responses 1'!1:1, 0), MATCH("*住在教會*", 'Form Responses 1'!1:1, 0))))`;
     const legacyHeader = `IFERROR(MATCH("Lodging Arrangement*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("Lodging*", 'Form Responses 1'!1:1, 0), MATCH("*住宿安排*", 'Form Responses 1'!1:1, 0)))`;
     if (mode === "Yes") {
       if (ss.getSheetByName("Lodging")) {
         return `=IFERROR(COUNTIFS(Lodging!A2:A, "<>", INDEX(Lodging!A2:ZZ, 0, MATCH("Status", Lodging!1:1, 0)), "<>CANCELLED", INDEX(Lodging!A2:ZZ, 0, MATCH("Status", Lodging!1:1, 0)), "<>WAITLISTED"), 0)`;
       }
       return `=IFERROR(IFERROR(COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${standardHeader}), "Yes*"), 0) + IFERROR(IF(COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${legacyHeader}), "*host church*") > 0, COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${legacyHeader}), "*host church*"), COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${legacyHeader}), "*主辦教會*")), 0), 0)`;
     } else {
       if (ss.getSheetByName("Logistics")) {
         const stayCol = `INDEX(Logistics!A2:ZZ, 0, MATCH("Staying at Host Church?", Logistics!1:1, 0))`;
         return `=IFERROR(COUNTIF(${stayCol}, "No*") + COUNTIF(${stayCol}, "*self*") + COUNTIF(${stayCol}, "*自行安排*"), 0)`;
       }
       return `=IFERROR(IFERROR(COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${standardHeader}), "No*"), 0) + IFERROR(IF(COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${legacyHeader}), "*self*") > 0, COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${legacyHeader}), "*self*"), COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${legacyHeader}), "*自行安排*")), 0), 0)`;
     }
  };

  const cLodgingPrePostMatch = (type) => {
     const enKey = type === "before" ? "I need lodging before" : "I need lodging after";
     const zhKey = type === "before" ? "*活動前需要住宿*" : "*活動後需要住宿*";
     const headerMatch = `IFERROR(MATCH("${enKey}*", 'Form Responses 1'!1:1, 0), MATCH("${zhKey}", 'Form Responses 1'!1:1, 0))`;
     return `=IFERROR(IF(COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${headerMatch}), "Yes*") > 0, COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${headerMatch}), "Yes*"), COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${headerMatch}), "*是*")), 0)`;
  };

  const cSleepingBagMatch = (mode) => {
     const sbHeader = `IFERROR(MATCH("Sleeping Bag*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("*Pillow*", 'Form Responses 1'!1:1, 0), MATCH("*睡袋*", 'Form Responses 1'!1:1, 0)))`;
     const enPattern = mode === "own" ? "*bring my own*" : "*borrow*";
     const zhPattern = mode === "own" ? "*自備*" : "*借*";
     const formFallback = `IFERROR(IF(COUNTIF(INDEX('Form Responses 1'!A2:ZZ, 0, ${sbHeader}), "${enPattern}") > 0, COUNTIF(INDEX('Form Responses 1'!A2:ZZ, 0, ${sbHeader}), "${enPattern}"), COUNTIF(INDEX('Form Responses 1'!A2:ZZ, 0, ${sbHeader}), "${zhPattern}")), 0)`;
     if (ss.getSheetByName("Lodging")) {
       const lodgStatusCol = `INDEX(Lodging!A2:ZZ, 0, MATCH("Status", Lodging!1:1, 0))`;
       const lodgSbCol = `INDEX(Lodging!A2:ZZ, 0, MATCH("Sleeping Bag/Pillow", Lodging!1:1, 0))`;
       const enCount = `COUNTIFS(Lodging!A2:A, "<>", ${lodgStatusCol}, "<>CANCELLED", ${lodgStatusCol}, "<>WAITLISTED", ${lodgSbCol}, "${enPattern}")`;
       const zhCount = `COUNTIFS(Lodging!A2:A, "<>", ${lodgStatusCol}, "<>CANCELLED", ${lodgStatusCol}, "<>WAITLISTED", ${lodgSbCol}, "${zhPattern}")`;
       return `=IFERROR(IF(${enCount} > 0, ${enCount}, ${zhCount}), ${formFallback})`;
     }
     return `=${formFallback}`;
  };

  const hasStaying = names.some(isStayingAtChurchField);
  const hasPreLodging = !selectedFieldNames || selectedFieldNames.length === 0 || names.some(n => {
    const l = String(n).toLowerCase();
    return l.includes("lodging before") || l.includes("活動前需要住宿");
  });
  const hasPostLodging = !selectedFieldNames || selectedFieldNames.length === 0 || names.some(n => {
    const l = String(n).toLowerCase();
    return l.includes("lodging after") || l.includes("活動後需要住宿");
  });
  const hasSleepingBag = !selectedFieldNames || selectedFieldNames.length === 0 || names.some(n => {
    const l = String(n).toLowerCase();
    return l.includes("sleeping bag") || l.includes("pillow") || l.includes("睡袋") || l.includes("枕頭");
  });
  const hasAnyLodging = hasStaying || hasPreLodging || hasPostLodging || hasSleepingBag || ss.getSheetByName("Lodging") || ss.getSheetByName("Room Inventory");

  if (hasAnyLodging) {
    sumData.push(["Lodging Needs & Room Capacity", "", "", ""]);
    if (hasStaying) {
      sumData.push(["Staying at Hosting Church", cLodgingMatch("Yes"), "", ""]);
      sumData.push(["Not Staying at Hosting Church", cLodgingMatch("No"), "", ""]);
    } else {
      sumData.push(["Staying at Hosting Church", "N/A (Not in form)", "", ""]);
      sumData.push(["Not Staying at Hosting Church", "N/A (Not in form)", "", ""]);
    }
    if (hasPreLodging) {
      sumData.push(["Lodging Before Event", cLodgingPrePostMatch("before"), "", ""]);
    }
    if (hasPostLodging) {
      sumData.push(["Lodging After Event", cLodgingPrePostMatch("after"), "", ""]);
    }
    sumData.push(["Total Room Capacity (Room Inventory)", `=IFERROR(SUM('Room Inventory'!D2:D), 0)`, "", ""]);
    sumData.push(["Assigned to Rooms", `=IFERROR(SUM('Room Inventory'!G2:G), 0)`, "", ""]);
    if (ss.getSheetByName("Lodging")) {
      sumData.push(["Awaiting Room Assignment (Unassigned on Lodging)", `=IFERROR(COUNTIFS(Lodging!A2:A, "<>", INDEX(Lodging!A2:ZZ, 0, MATCH("Status", Lodging!1:1, 0)), "<>CANCELLED", INDEX(Lodging!A2:ZZ, 0, MATCH("Status", Lodging!1:1, 0)), "<>WAITLISTED", INDEX(Lodging!A2:ZZ, 0, MATCH("Room Assignment", Lodging!1:1, 0)), ""), 0)`, "", ""]);
    }
    sumData.push(["Remaining Room Capacity", `=IFERROR(SUM('Room Inventory'!H2:H), 0)`, "", ""]);
    if (hasSleepingBag) {
      sumData.push(["Sleeping Bag/Pillow — Bringing Own", cSleepingBagMatch("own"), "", ""]);
      sumData.push(["Sleeping Bag/Pillow — Borrowing from Host Church", cSleepingBagMatch("borrow"), "", ""]);
    }
    sumData.push(["", "", "", ""]);
  }

  // Dietary & Medical
  const hasDietary = !selectedFieldNames || selectedFieldNames.length === 0 || names.some(n => {
    const l = String(n).toLowerCase();
    return l.includes("food/medicine") || l.includes("special needs") || l.includes("飲食") || l.includes("需求");
  });

  if (hasDietary) {
    sumData.push(["Dietary & Medical", "", "", ""]);
    const cNeedsMatch = (matcher, zhMatcher) => {
        const headerMatch = zhMatcher 
          ? `IFERROR(MATCH("${matcher}*", 'Form Responses 1'!1:1, 0), MATCH("*${zhMatcher}*", 'Form Responses 1'!1:1, 0))`
          : `MATCH("${matcher}*", 'Form Responses 1'!1:1, 0)`;
        const idx = `INDEX('Form Responses 1'!A2:ZZ, 0, ${headerMatch})`;
        return `=IFERROR(COUNTIFS(${idx}, "<>", ${idx}, "<>None", ${idx}, "<>None ", ${idx}, "<> None", ${idx}, "<>No", ${idx}, "<>N/A", ${idx}, "<>NA", ${idx}, "<>None.", ${idx}, "<>Thank you!", ${idx}, "<>Thank you", ${idx}, "<>*don*t need lodging*", ${idx}, "<>無", ${idx}, "<>没有", ${idx}, "<>無特殊需求"), 0)`;
    };
    sumData.push(["Has Food/Medicine Restrictions", cNeedsMatch("Food/Medicine", "飲食/藥物"), "", ""]);
    sumData.push(["Has Other Special Needs", cNeedsMatch("Other Special Needs", "特殊需求"), "", ""]);
    sumData.push(["", "", "", ""]);
  }

  // Demographics with strict prefix matching to prevent Female matching Male
  sumData.push(["Demographics", "", "", ""]);
  const cGenderCount = (gender) => {
     const headerMatch = `IFERROR(MATCH("Gender*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("*Gender*", 'Form Responses 1'!1:1, 0), MATCH("*性別*", 'Form Responses 1'!1:1, 0)))`;
     if (gender === "Male") {
        return `=IFERROR(IF(COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${headerMatch}), "Male*") > 0, COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${headerMatch}), "Male*"), COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${headerMatch}), "*男*")), 0)`;
     } else {
        return `=IFERROR(IF(COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${headerMatch}), "Female*") > 0, COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${headerMatch}), "Female*"), COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${headerMatch}), "*女*")), 0)`;
     }
  };
  sumData.push(["Males", cGenderCount("Male"), "", ""]);
  sumData.push(["Females", cGenderCount("Female"), "", ""]);
  
  if (names.some(n => n.includes("My current age group") || n.toLowerCase().includes("age group") || n.includes("年齡組別"))) {
      sumData.push(["", "", "", ""]);
      sumData.push(["Age Groups", "", "", ""]);
      const isYouthAgeGroup = names.some(n => n === "Age Group") && !names.some(n => n.includes("My current age group"));
      const ageGroups = isYouthAgeGroup
        ? ['J2', 'College', 'Post-College and Above']
        : ['12-14', '15-18', '19-25', '26-35', '36-50', '51+'];
      const agHeader = `IFERROR(MATCH("My current age group*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("*Age Group*", 'Form Responses 1'!1:1, 0), MATCH("*年齡組別*", 'Form Responses 1'!1:1, 0)))`;
      ageGroups.forEach(ag => {
         sumData.push([ag, `=IFERROR(COUNTIF(INDEX('Form Responses 1'!A:ZZ, 0, ${agHeader}), "${ag}*"), 0)`, "", ""]);
      });
  }

  // Sleep Preferences
  const hasSleepPrefs = !selectedFieldNames || selectedFieldNames.length === 0 || names.some(n => {
     const l = String(n).toLowerCase();
     return l.includes("sleep preferences") || l.includes("sleep habits") || l.includes("睡眠");
  });

  if (hasSleepPrefs) {
    sumData.push(["", "", "", ""]);
    
    const sleepPrefDefs = [
       { label: 'Light sleeper (sensitive to noise/light)', en: '*Light sleeper*', zh: '*淺眠*' },
       { label: 'Heavy sleeper', en: '*Heavy sleeper*', zh: '*深眠*' },
       { label: 'Early riser', en: '*Early riser*', zh: '*早起者*' },
       { label: 'Late sleeper', en: '*Late sleeper*', zh: '*夜貓子*', extraEn: '*Night owl*' },
       { label: 'Snorer', en: '*Snorer*', zh: '*打呼*' }
    ];
    
    const sleepHeader = `IFERROR(MATCH("Sleep Preferences*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("*Sleep Preferences*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("*睡眠偏好*", 'Form Responses 1'!1:1, 0), MATCH("*睡眠習慣*", 'Form Responses 1'!1:1, 0))))`;
    const genderHeader = `IFERROR(MATCH("Gender*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("*Gender*", 'Form Responses 1'!1:1, 0), MATCH("*性別*", 'Form Responses 1'!1:1, 0)))`;

    const prefCountIfs = (def, gender) => {
       const sleepCol = `INDEX('Form Responses 1'!A:ZZ, 0, ${sleepHeader})`;
       const genderCol = `INDEX('Form Responses 1'!A:ZZ, 0, ${genderHeader})`;
       const gValEng = gender === "Male" ? "Male*" : "Female*";
       const gValZh = gender === "Male" ? "*男*" : "*女*";
       
       const enFormula = def.extraEn
         ? `(COUNTIFS(${genderCol}, "${gValEng}", ${sleepCol}, "${def.en}") + COUNTIFS(${genderCol}, "${gValEng}", ${sleepCol}, "${def.extraEn}"))`
         : `COUNTIFS(${genderCol}, "${gValEng}", ${sleepCol}, "${def.en}")`;
         
       const zhFormula = `COUNTIFS(${genderCol}, "${gValZh}", ${sleepCol}, "${def.zh}")`;
       
       return `=IFERROR(IF(${enFormula} > 0, ${enFormula}, ${zhFormula}), 0)`;
    };
    
    sumData.push(["Sleep Preferences", "Males", "Females", "Total"]);
    sleepPrefDefs.forEach(def => {
       const rowNum = 3 + sumData.length;
       sumData.push([def.label, prefCountIfs(def, "Male"), prefCountIfs(def, "Female"), `=SUM(B${rowNum}:C${rowNum})`]);
    });
  }

  summarySheet.getRange(3, 1, sumData.length, 4).setValues(sumData);
  summarySheet.getRange(3, 1, sumData.length, 1).setFontWeight("bold");
  summarySheet.getRange(3, 2, sumData.length, 3).setHorizontalAlignment("center");
  summarySheet.setColumnWidth(1, 300);
  summarySheet.setColumnWidth(2, 100);
  summarySheet.setColumnWidth(3, 100);
  summarySheet.setColumnWidth(4, 100);
  
  for(let i = 0; i < sumData.length; i++) {
     if(sumData[i][0] && sumData[i][1] === "" && sumData[i][2] === "") {
        summarySheet.getRange(3+i, 1, 1, 4).setBackground("#f3f3f3").setFontColor("#333333");
     } else if (sumData[i][0] === "Sleep Preferences") {
        summarySheet.getRange(3+i, 1, 1, 4).setBackground("#f3f3f3").setFontColor("#333333").setFontWeight("bold");
     } else if (sumData[i][0] === "Unreviewed Registration Changes (Change Log)" || sumData[i][0] === "Awaiting Room Assignment (Unassigned on Lodging)") {
        const cell = summarySheet.getRange(3+i, 2);
        const rules = summarySheet.getConditionalFormatRules() || [];
        rules.push(
          SpreadsheetApp.newConditionalFormatRule()
            .whenNumberGreaterThan(0)
            .setBackground("#fce8e6")
            .setFontColor("#c5221f")
            .setBold(true)
            .setRanges([cell])
            .build(),
          SpreadsheetApp.newConditionalFormatRule()
            .whenNumberEqualTo(0)
            .setBackground("#e6f4ea")
            .setFontColor("#137333")
            .setRanges([cell])
            .build()
        );
        summarySheet.setConditionalFormatRules(rules);
     }
  }

  // Dynamic Right-Hand Per-Day Breakdown Panels (Cols F+)
  const hasArrivalDate = !selectedFieldNames || selectedFieldNames.length === 0 || names.some(n => {
    const l = String(n).toLowerCase();
    return l.includes("arrival date") || l.includes("抵達日期");
  });
  const hasDepartureDate = !selectedFieldNames || selectedFieldNames.length === 0 || names.some(n => {
    const l = String(n).toLowerCase();
    return l.includes("departure date") || l.includes("出發日期");
  });

  const arrDateHeader = `IFERROR(MATCH("Arrival Date*", 'Form Responses 1'!1:1, 0), MATCH("*抵達日期*", 'Form Responses 1'!1:1, 0))`;
  const depDateHeader = `IFERROR(MATCH("Departure Date*", 'Form Responses 1'!1:1, 0), MATCH("*出發日期*", 'Form Responses 1'!1:1, 0))`;
  const preHeader = `IFERROR(MATCH("I need lodging before*", 'Form Responses 1'!1:1, 0), MATCH("*活動前需要住宿*", 'Form Responses 1'!1:1, 0))`;
  const postHeader = `IFERROR(MATCH("I need lodging after*", 'Form Responses 1'!1:1, 0), MATCH("*活動後需要住宿*", 'Form Responses 1'!1:1, 0))`;
  const genHeader = `IFERROR(MATCH("Gender*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("*Gender*", 'Form Responses 1'!1:1, 0), MATCH("*性別*", 'Form Responses 1'!1:1, 0)))`;
  const arrDetHeader = `IFERROR(MATCH("Arrival Details*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("Arrival*", 'Form Responses 1'!1:1, 0), MATCH("抵達*", 'Form Responses 1'!1:1, 0)))`;
  const depDetHeader = `IFERROR(MATCH("Departure Details*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("Departure*", 'Form Responses 1'!1:1, 0), MATCH("出發*", 'Form Responses 1'!1:1, 0)))`;

  let nextCol = 6; // Start at Column F (leaves Col E as spacer)
  summarySheet.setColumnWidth(5, 30);

  const renderDailyPanel = (title, bannerBg, headerBg, headerFg, headers, colWidths, formula) => {
    const width = headers.length;
    const neededCols = nextCol + width;
    const maxCols = summarySheet.getMaxColumns();
    if (maxCols < neededCols) {
      summarySheet.insertColumnsAfter(maxCols, neededCols - maxCols);
    }
    summarySheet.getRange(3, nextCol, 1, width).merge().setValue(title)
      .setFontWeight("bold").setBackground(bannerBg).setFontColor("#ffffff").setHorizontalAlignment("center");
    summarySheet.getRange(4, nextCol, 1, width).setValues([headers])
      .setFontWeight("bold").setBackground(headerBg).setFontColor(headerFg).setHorizontalAlignment("center");
    summarySheet.getRange(5, nextCol).setFormula(formula);
    summarySheet.getRange(5, nextCol, 96, 1).setNumberFormat("m/d/yyyy (ddd)");
    if (width > 1) {
      summarySheet.getRange(5, nextCol + 1, 96, width - 1).setHorizontalAlignment("center");
    }
    colWidths.forEach((w, idx) => summarySheet.setColumnWidth(nextCol + idx, w));
    summarySheet.setColumnWidth(nextCol + width, 30);
    nextCol += width + 1;
  };

  if (hasPreLodging && hasArrivalDate) {
    const preLodgingFormula = `=IFERROR(LET(` +
      `tsCol, 'Form Responses 1'!A2:A, ` +
      `arrCol, INDEX('Form Responses 1'!A2:ZZ, 0, ${arrDateHeader}), ` +
      `preCol, INDEX('Form Responses 1'!A2:ZZ, 0, ${preHeader}), ` +
      `genCol, IFERROR(INDEX('Form Responses 1'!A2:ZZ, 0, ${genHeader}), ARRAYFORMULA(IF(tsCol="", "", ""))), ` +
      `arrNorm, ARRAYFORMULA(IF(ISNUMBER(arrCol), INT(arrCol), TRIM(arrCol & ""))), ` +
      `isNumArr, ARRAYFORMULA(ISNUMBER(arrNorm)), ` +
      `isPre, ARRAYFORMULA((tsCol<>"") * REGEXMATCH(preCol & "", "(?i)^yes|是")), ` +
      `isMale, ARRAYFORMULA(REGEXMATCH(genCol & "", "(?i)^male|男")), ` +
      `isFemale, ARRAYFORMULA(REGEXMATCH(genCol & "", "(?i)^female|女")), ` +
      `dates, IFERROR(SORT(UNIQUE(FILTER(arrNorm, isPre, isNumArr))), ""), ` +
      `hasDates, INDEX(dates, 1)<>"", ` +
      `datedRows, IF(hasDates, BYROW(dates, LAMBDA(d, HSTACK(d, SUMPRODUCT(isNumArr*(arrNorm=d)*isPre*isMale), SUMPRODUCT(isNumArr*(arrNorm=d)*isPre*isFemale), SUMPRODUCT(isNumArr*(arrNorm=d)*isPre), SUMPRODUCT(isNumArr*(arrNorm<=d)*isPre)))), ""), ` +
      `undatedCnt, SUMPRODUCT((NOT(isNumArr))*isPre), ` +
      `undatedRow, HSTACK("Date Not Specified", SUMPRODUCT((NOT(isNumArr))*isPre*isMale), SUMPRODUCT((NOT(isNumArr))*isPre*isFemale), undatedCnt, ""), ` +
      `IF(hasDates, IF(undatedCnt>0, VSTACK(datedRows, undatedRow), datedRows), IF(undatedCnt>0, undatedRow, {"No pre-event lodging", 0, 0, 0, 0}))` +
    `), {"No pre-event lodging", 0, 0, 0, 0})`;

    renderDailyPanel(
      "Pre-Event Lodging by Arrival Date",
      "#4a86e8", "#e8f0fe", "#1a73e8",
      ["Arrival Date", "Males", "Females", "Arriving", "Cumul. Beds"],
      [145, 70, 75, 75, 95],
      preLodgingFormula
    );
  }

  if (hasPostLodging && hasDepartureDate) {
    const postLodgingFormula = `=IFERROR(LET(` +
      `tsCol, 'Form Responses 1'!A2:A, ` +
      `depCol, INDEX('Form Responses 1'!A2:ZZ, 0, ${depDateHeader}), ` +
      `postCol, INDEX('Form Responses 1'!A2:ZZ, 0, ${postHeader}), ` +
      `genCol, IFERROR(INDEX('Form Responses 1'!A2:ZZ, 0, ${genHeader}), ARRAYFORMULA(IF(tsCol="", "", ""))), ` +
      `depNorm, ARRAYFORMULA(IF(ISNUMBER(depCol), INT(depCol), TRIM(depCol & ""))), ` +
      `isNumDep, ARRAYFORMULA(ISNUMBER(depNorm)), ` +
      `isPost, ARRAYFORMULA((tsCol<>"") * REGEXMATCH(postCol & "", "(?i)^yes|是")), ` +
      `isMale, ARRAYFORMULA(REGEXMATCH(genCol & "", "(?i)^male|男")), ` +
      `isFemale, ARRAYFORMULA(REGEXMATCH(genCol & "", "(?i)^female|女")), ` +
      `dates, IFERROR(SORT(UNIQUE(FILTER(depNorm, isPost, isNumDep))), ""), ` +
      `hasDates, INDEX(dates, 1)<>"", ` +
      `datedRows, IF(hasDates, BYROW(dates, LAMBDA(d, HSTACK(d, SUMPRODUCT(isNumDep*(depNorm=d)*isPost*isMale), SUMPRODUCT(isNumDep*(depNorm=d)*isPost*isFemale), SUMPRODUCT(isNumDep*(depNorm=d)*isPost), SUMPRODUCT(isNumDep*(depNorm>d)*isPost)))), ""), ` +
      `undatedCnt, SUMPRODUCT((NOT(isNumDep))*isPost), ` +
      `undatedRow, HSTACK("Date Not Specified", SUMPRODUCT((NOT(isNumDep))*isPost*isMale), SUMPRODUCT((NOT(isNumDep))*isPost*isFemale), undatedCnt, ""), ` +
      `IF(hasDates, IF(undatedCnt>0, VSTACK(datedRows, undatedRow), datedRows), IF(undatedCnt>0, undatedRow, {"No post-event lodging", 0, 0, 0, 0}))` +
    `), {"No post-event lodging", 0, 0, 0, 0})`;

    renderDailyPanel(
      "Post-Event Lodging by Departure Date",
      "#4a86e8", "#e8f0fe", "#1a73e8",
      ["Departure Date", "Males", "Females", "Departing", "Beds That Night"],
      [145, 70, 75, 80, 110],
      postLodgingFormula
    );
  }

  if (hasArrivalDate) {
    const dailyArrivalFormula = `=IFERROR(LET(` +
      `tsCol, 'Form Responses 1'!A2:A, ` +
      `arrCol, INDEX('Form Responses 1'!A2:ZZ, 0, ${arrDateHeader}), ` +
      `detCol, IFERROR(INDEX('Form Responses 1'!A2:ZZ, 0, ${arrDetHeader}), ARRAYFORMULA(IF(tsCol="", "", ""))), ` +
      `arrNorm, ARRAYFORMULA(IF(ISNUMBER(arrCol), INT(arrCol), TRIM(arrCol & ""))), ` +
      `isNumArr, ARRAYFORMULA(ISNUMBER(arrNorm)), ` +
      `isActive, ARRAYFORMULA(tsCol<>""), ` +
      `needsPickup, ARRAYFORMULA(REGEXMATCH(detCol & "", "(?i)flight|train|bus|飛機|火車|巴士")), ` +
      `dates, IFERROR(SORT(UNIQUE(FILTER(arrNorm, isActive, isNumArr))), ""), ` +
      `hasDates, INDEX(dates, 1)<>"", ` +
      `IF(hasDates, BYROW(dates, LAMBDA(d, HSTACK(d, SUMPRODUCT(isNumArr*(arrNorm=d)*isActive), SUMPRODUCT(isNumArr*(arrNorm=d)*isActive*needsPickup)))), {"No arrival dates yet", 0, 0})` +
    `), {"No arrival dates yet", 0, 0})`;

    renderDailyPanel(
      "Daily Arrival Volume",
      "#34a853", "#e6f4ea", "#137333",
      ["Arrival Date", "Total Arriving", "Need Pickup"],
      [145, 95, 95],
      dailyArrivalFormula
    );
  }

  if (hasDepartureDate) {
    const dailyDepartureFormula = `=IFERROR(LET(` +
      `tsCol, 'Form Responses 1'!A2:A, ` +
      `depCol, INDEX('Form Responses 1'!A2:ZZ, 0, ${depDateHeader}), ` +
      `detCol, IFERROR(INDEX('Form Responses 1'!A2:ZZ, 0, ${depDetHeader}), ARRAYFORMULA(IF(tsCol="", "", ""))), ` +
      `depNorm, ARRAYFORMULA(IF(ISNUMBER(depCol), INT(depCol), TRIM(depCol & ""))), ` +
      `isNumDep, ARRAYFORMULA(ISNUMBER(depNorm)), ` +
      `isActive, ARRAYFORMULA(tsCol<>""), ` +
      `needsDropoff, ARRAYFORMULA(REGEXMATCH(detCol & "", "(?i)flight|train|bus|飛機|火車|巴士")), ` +
      `dates, IFERROR(SORT(UNIQUE(FILTER(depNorm, isActive, isNumDep))), ""), ` +
      `hasDates, INDEX(dates, 1)<>"", ` +
      `IF(hasDates, BYROW(dates, LAMBDA(d, HSTACK(d, SUMPRODUCT(isNumDep*(depNorm=d)*isActive), SUMPRODUCT(isNumDep*(depNorm=d)*isActive*needsDropoff)))), {"No departure dates yet", 0, 0})` +
    `), {"No departure dates yet", 0, 0})`;

    renderDailyPanel(
      "Daily Departure Volume",
      "#34a853", "#e6f4ea", "#137333",
      ["Departure Date", "Total Departing", "Need Drop-Off"],
      [145, 105, 100],
      dailyDepartureFormula
    );
  }

  return summarySheet;
}

/**
 * Sets up a formula-driven "Daily Lodging Schedule" nightly matrix tab.
 * Lists active lodging participants (from Lodging tab if available, or Form Responses 1 as fallback)
 * and marks "✓" for each night stayed (Arrival Date <= Night < Departure Date).
 */
function setupDailyLodgingScheduleSheet(ss, selectedFieldNames) {
  const names = selectedFieldNames || [];
  const hasArrivalDate = names.length === 0 || names.some(n => {
    const l = String(n).toLowerCase();
    return l.includes("arrival date") || l.includes("抵達日期");
  });
  const hasDepartureDate = names.length === 0 || names.some(n => {
    const l = String(n).toLowerCase();
    return l.includes("departure date") || l.includes("出發日期");
  });
  if (!hasArrivalDate || !hasDepartureDate) return null;

  let schedSheet = ss.getSheetByName("Daily Lodging Schedule");
  if (!schedSheet) {
    schedSheet = ss.insertSheet("Daily Lodging Schedule");
  } else {
    schedSheet.clear();
  }

  const maxDateCols = 26; // H through AG
  const totalCols = 7 + maxDateCols; // 33 columns
  const currentMaxCols = schedSheet.getMaxColumns();
  if (currentMaxCols < totalCols) {
    schedSheet.insertColumnsAfter(currentMaxCols, totalCols - currentMaxCols);
  }

  const lodgingSheet = ss.getSheetByName("Lodging");
  let useLodgingTab = false;
  if (lodgingSheet && lodgingSheet.getLastColumn() > 0) {
    const lodgHeaders = lodgingSheet.getRange(1, 1, 1, lodgingSheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
    useLodgingTab = lodgHeaders.includes("Arrival Date") && lodgHeaders.includes("Departure Date");
  }

  // Row 1: Title & Legend
  schedSheet.getRange("A1").setValue("Daily Lodging Schedule (Nightly Roster)").setFontWeight("bold").setFontSize(14);
  schedSheet.getRange("D1").setValue("✓ = Staying that night (Arrival Date ≤ Night < Departure Date)").setFontStyle("italic").setFontColor("#5f6368").setFontSize(10);

  // Parse true event anchor dates from form headers (e.g. "I need lodging before the event (i.e. before 12/18/2026)")
  let windowStart = null;
  let windowEnd = null;
  for (let i = 0; i < names.length; i++) {
    const h = String(names[i]);
    if (!windowStart) {
      const mBefore = h.match(/before\s+(\d{1,2})\/(\d{1,2})\/(\d{4})/i);
      if (mBefore) {
        windowStart = new Date(Number(mBefore[3]), Number(mBefore[1]) - 1, Number(mBefore[2]) - 5);
      }
    }
    if (!windowEnd) {
      const mAfter = h.match(/after\s+(\d{1,2})\/(\d{1,2})\/(\d{4})/i);
      if (mAfter) {
        windowEnd = new Date(Number(mAfter[3]), Number(mAfter[1]) - 1, Number(mAfter[2]) + 5);
      }
    }
  }

  // Rows 2-3 (Cols A-B): Editable Schedule Window Controls (immune to participant typo dates)
  schedSheet.getRange("A2").setValue("Schedule Start").setFontWeight("bold").setHorizontalAlignment("right");
  schedSheet.getRange("A3").setValue("Schedule End").setFontWeight("bold").setHorizontalAlignment("right");
  if (windowStart) {
    schedSheet.getRange("B2").setValue(windowStart);
  } else {
    schedSheet.getRange("B2").setFormula(`=IFERROR(INT(MEDIAN(FILTER($F$6:$F, ISNUMBER($F$6:$F))))-5, "")`);
  }
  if (windowEnd) {
    schedSheet.getRange("B3").setValue(windowEnd);
  } else {
    schedSheet.getRange("B3").setFormula(`=IFERROR(INT(MEDIAN(FILTER($G$6:$G, ISNUMBER($G$6:$G))))+5, "")`);
  }
  schedSheet.getRange("B2:B3")
    .setBackground("#fff2cc").setFontWeight("bold").setHorizontalAlignment("center").setNumberFormat("m/d/yyyy")
    .setNote("Editable date window for the nightly calendar (Cols H–AG). Auto-anchored to event dates so participant date typos don't shift the schedule.");

  // Rows 2-4: Nightly Summary Counts
  schedSheet.getRange("G2").setValue("Total Beds Needed").setFontWeight("bold").setHorizontalAlignment("right");
  schedSheet.getRange("G3").setValue("Males").setFontWeight("bold").setHorizontalAlignment("right");
  schedSheet.getRange("G4").setValue("Females").setFontWeight("bold").setHorizontalAlignment("right");

  const totalRowFormulas = [];
  const maleRowFormulas = [];
  const femaleRowFormulas = [];
  for (let c = 8; c <= totalCols; c++) {
    const col = columnToLetter(c);
    totalRowFormulas.push(`=IF(${col}$5="", "", COUNTIF(${col}$6:${col}, "✓"))`);
    maleRowFormulas.push(`=IF(${col}$5="", "", IF(COUNTIFS(${col}$6:${col}, "✓", $B$6:$B, "Male*")>0, COUNTIFS(${col}$6:${col}, "✓", $B$6:$B, "Male*"), COUNTIFS(${col}$6:${col}, "✓", $B$6:$B, "*男*")))`);
    femaleRowFormulas.push(`=IF(${col}$5="", "", IF(COUNTIFS(${col}$6:${col}, "✓", $B$6:$B, "Female*")>0, COUNTIFS(${col}$6:${col}, "✓", $B$6:$B, "Female*"), COUNTIFS(${col}$6:${col}, "✓", $B$6:$B, "*女*")))`);
  }
  schedSheet.getRange(2, 8, 1, maxDateCols).setFormulas([totalRowFormulas])
    .setFontWeight("bold").setBackground("#e8f0fe").setFontColor("#1a73e8").setHorizontalAlignment("center");
  schedSheet.getRange(3, 8, 1, maxDateCols).setFormulas([maleRowFormulas])
    .setBackground("#f3f3f3").setHorizontalAlignment("center");
  schedSheet.getRange(4, 8, 1, maxDateCols).setFormulas([femaleRowFormulas])
    .setBackground("#f3f3f3").setHorizontalAlignment("center");

  // Row 5: Headers (A5:G5 static, H5:AG5 dynamic date sequence)
  const headers = [
    "Name", "Gender", useLodgingTab ? "Room Assignment" : "Local Church",
    "Lodging Before", "Lodging After", "Arrival Date", "Departure Date"
  ];
  schedSheet.getRange(5, 1, 1, 7).setValues([headers])
    .setFontWeight("bold").setBackground("#4a86e8").setFontColor("#ffffff").setHorizontalAlignment("center").setVerticalAlignment("middle");

  const dateSeqFormula = `=IFERROR(SEQUENCE(1, MIN(${maxDateCols}, MAX(1, INT($B$3) - INT($B$2) + 1)), INT($B$2), 1), "")`;
  schedSheet.getRange(5, 8).setFormula(dateSeqFormula);
  schedSheet.getRange(5, 8, 1, maxDateCols)
    .setNumberFormat("m/d (ddd)").setWrap(true)
    .setFontWeight("bold").setBackground("#4a86e8").setFontColor("#ffffff").setHorizontalAlignment("center").setVerticalAlignment("middle");
  schedSheet.setRowHeight(5, 36);

  // Row 6: Dynamic Participant Roster (A6:G) + Nightly Checkmark Matrix (H6:AG)
  let rosterFormula = "";
  if (useLodgingTab) {
    rosterFormula = `=IFERROR(LET(` +
      `fnCol, IFERROR(INDEX(Lodging!A2:ZZ, 0, MATCH("First Name", Lodging!1:1, 0)), ARRAYFORMULA(IF(Lodging!A2:A="", "", ""))), ` +
      `lnCol, IFERROR(INDEX(Lodging!A2:ZZ, 0, MATCH("Last Name", Lodging!1:1, 0)), ARRAYFORMULA(IF(Lodging!A2:A="", "", ""))), ` +
      `genCol, IFERROR(INDEX(Lodging!A2:ZZ, 0, MATCH("Gender", Lodging!1:1, 0)), ARRAYFORMULA(IF(Lodging!A2:A="", "", ""))), ` +
      `rmCol, IFERROR(INDEX(Lodging!A2:ZZ, 0, MATCH("Room Assignment", Lodging!1:1, 0)), ARRAYFORMULA(IF(Lodging!A2:A="", "", ""))), ` +
      `preCol, IFERROR(INDEX(Lodging!A2:ZZ, 0, MATCH("Lodging Before", Lodging!1:1, 0)), ARRAYFORMULA(IF(Lodging!A2:A="", "", ""))), ` +
      `postCol, IFERROR(INDEX(Lodging!A2:ZZ, 0, MATCH("Lodging After", Lodging!1:1, 0)), ARRAYFORMULA(IF(Lodging!A2:A="", "", ""))), ` +
      `arrCol, INDEX(Lodging!A2:ZZ, 0, MATCH("Arrival Date", Lodging!1:1, 0)), ` +
      `depCol, INDEX(Lodging!A2:ZZ, 0, MATCH("Departure Date", Lodging!1:1, 0)), ` +
      `stCol, IFERROR(INDEX(Lodging!A2:ZZ, 0, MATCH("Status", Lodging!1:1, 0)), ARRAYFORMULA(IF(Lodging!A2:A="", "", ""))), ` +
      `arrNorm, ARRAYFORMULA(IF(ISNUMBER(arrCol), INT(arrCol), IF(arrCol="", "", IFERROR(DATEVALUE(arrCol), arrCol)))), ` +
      `depNorm, ARRAYFORMULA(IF(ISNUMBER(depCol), INT(depCol), IF(depCol="", "", IFERROR(DATEVALUE(depCol), depCol)))), ` +
      `keep, ARRAYFORMULA((Lodging!A2:A<>"") * (stCol<>"CANCELLED") * (stCol<>"WAITLISTED")), ` +
      `tbl, HSTACK(ARRAYFORMULA(TRIM(fnCol & " " & lnCol)), genCol, rmCol, preCol, postCol, arrNorm, depNorm), ` +
      `SORT(FILTER(tbl, keep), 6, TRUE, 1, TRUE)` +
    `), {"No active lodging participants yet", "", "", "", "", "", ""})`;
  } else {
    const genHeader = `IFERROR(MATCH("Gender*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("*Gender*", 'Form Responses 1'!1:1, 0), MATCH("*性別*", 'Form Responses 1'!1:1, 0)))`;
    const churchHeader = `IFERROR(MATCH("Local Church*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("*Fellowship*", 'Form Responses 1'!1:1, 0), MATCH("*教會*", 'Form Responses 1'!1:1, 0)))`;
    const preHeader = `IFERROR(MATCH("I need lodging before*", 'Form Responses 1'!1:1, 0), MATCH("*活動前需要住宿*", 'Form Responses 1'!1:1, 0))`;
    const postHeader = `IFERROR(MATCH("I need lodging after*", 'Form Responses 1'!1:1, 0), MATCH("*活動後需要住宿*", 'Form Responses 1'!1:1, 0))`;
    const arrDateHeader = `IFERROR(MATCH("Arrival Date*", 'Form Responses 1'!1:1, 0), MATCH("*抵達日期*", 'Form Responses 1'!1:1, 0))`;
    const depDateHeader = `IFERROR(MATCH("Departure Date*", 'Form Responses 1'!1:1, 0), MATCH("*出發日期*", 'Form Responses 1'!1:1, 0))`;
    const stayHeader = `IFERROR(MATCH("I will be staying*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("*staying*church*", 'Form Responses 1'!1:1, 0), IFERROR(MATCH("Lodging Arrangement*", 'Form Responses 1'!1:1, 0), MATCH("*住在*教會*", 'Form Responses 1'!1:1, 0))))`;

    rosterFormula = `=IFERROR(LET(` +
      `tsCol, 'Form Responses 1'!A2:A, ` +
      `fnCol, IFERROR(INDEX('Form Responses 1'!A2:ZZ, 0, MATCH("First Name*", 'Form Responses 1'!1:1, 0)), ARRAYFORMULA(IF(tsCol="", "", ""))), ` +
      `lnCol, IFERROR(INDEX('Form Responses 1'!A2:ZZ, 0, MATCH("Last Name*", 'Form Responses 1'!1:1, 0)), ARRAYFORMULA(IF(tsCol="", "", ""))), ` +
      `genCol, IFERROR(INDEX('Form Responses 1'!A2:ZZ, 0, ${genHeader}), ARRAYFORMULA(IF(tsCol="", "", ""))), ` +
      `churchCol, IFERROR(INDEX('Form Responses 1'!A2:ZZ, 0, ${churchHeader}), ARRAYFORMULA(IF(tsCol="", "", ""))), ` +
      `preCol, IFERROR(INDEX('Form Responses 1'!A2:ZZ, 0, ${preHeader}), ARRAYFORMULA(IF(tsCol="", "", ""))), ` +
      `postCol, IFERROR(INDEX('Form Responses 1'!A2:ZZ, 0, ${postHeader}), ARRAYFORMULA(IF(tsCol="", "", ""))), ` +
      `arrCol, INDEX('Form Responses 1'!A2:ZZ, 0, ${arrDateHeader}), ` +
      `depCol, INDEX('Form Responses 1'!A2:ZZ, 0, ${depDateHeader}), ` +
      `esCol, IFERROR(INDEX('Form Responses 1'!A2:ZZ, 0, MATCH("Email Status", 'Form Responses 1'!1:1, 0)), ARRAYFORMULA(IF(tsCol="", "", ""))), ` +
      `stayCol, IFERROR(INDEX('Form Responses 1'!A2:ZZ, 0, ${stayHeader}), ARRAYFORMULA(IF(tsCol="", "", ""))), ` +
      `arrNorm, ARRAYFORMULA(IF(ISNUMBER(arrCol), INT(arrCol), IF(arrCol="", "", IFERROR(DATEVALUE(arrCol), arrCol)))), ` +
      `depNorm, ARRAYFORMULA(IF(ISNUMBER(depCol), INT(depCol), IF(depCol="", "", IFERROR(DATEVALUE(depCol), depCol)))), ` +
      `keep, ARRAYFORMULA((tsCol<>"") * (NOT(REGEXMATCH(esCol & "", "(?i)^(cancel|waitlist|reject)"))) * (NOT(REGEXMATCH(stayCol & "", "(?i)^no|self|自行安排")))), ` +
      `tbl, HSTACK(ARRAYFORMULA(TRIM(fnCol & " " & lnCol)), genCol, churchCol, preCol, postCol, arrNorm, depNorm), ` +
      `SORT(FILTER(tbl, keep), 6, TRUE, 1, TRUE)` +
    `), {"No active lodging participants yet", "", "", "", "", "", ""})`;
  }
  schedSheet.getRange("A6").setFormula(rosterFormula);

  const matrixFormula = `=IFERROR(ARRAYFORMULA(IF(($A$6:$A="")+(H$5:AG$5=""), "", IF(ISNUMBER($F$6:$F)*ISNUMBER($G$6:$G)*(INT(N($F$6:$F))<=H$5:AG$5)*(INT(N($G$6:$G))>H$5:AG$5), "✓", ""))), "")`;
  schedSheet.getRange("H6").setFormula(matrixFormula);

  // Formatting & Freezing
  schedSheet.setFrozenRows(5);
  schedSheet.setFrozenColumns(2);
  const formatRows = Math.max(100, schedSheet.getMaxRows() - 5);
  schedSheet.getRange(6, 6, formatRows, 2).setNumberFormat("m/d/yyyy").setHorizontalAlignment("center");
  schedSheet.getRange(6, 2, formatRows, 1).setHorizontalAlignment("center");
  schedSheet.getRange(6, 4, formatRows, 2).setHorizontalAlignment("center");
  schedSheet.getRange(6, 8, formatRows, maxDateCols).setHorizontalAlignment("center");

  const widths = [180, 80, 160, 105, 105, 105, 105];
  widths.forEach((w, idx) => schedSheet.setColumnWidth(idx + 1, w));
  for (let c = 8; c <= totalCols; c++) {
    schedSheet.setColumnWidth(c, 62);
  }

  const matrixRange = schedSheet.getRange(6, 8, formatRows, maxDateCols);
  const checkRule = SpreadsheetApp.newConditionalFormatRule()
    .whenTextEqualTo("✓")
    .setBackground("#e6f4ea")
    .setFontColor("#137333")
    .setBold(true)
    .setRanges([matrixRange])
    .build();
  const dateRange = schedSheet.getRange(6, 6, formatRows, 2);
  const typoRule = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied(`=AND($A6<>"", ISNUMBER(F6), OR(INT(F6)<$B$2, INT(F6)>$B$3, AND(ISNUMBER($F6), ISNUMBER($G6), INT($G6)<INT($F6))))`)
    .setBackground("#fce8e6")
    .setFontColor("#c5221f")
    .setBold(true)
    .setRanges([dateRange])
    .build();
  schedSheet.setConditionalFormatRules([checkRule, typoRule]);

  return schedSheet;
}

function setupAirportSummarySheet(ss, hasAirportFields) {
  if (!hasAirportFields) return null;

  const airportSummarySheet = ss.getSheetByName("Airport Summary") || ss.insertSheet("Airport Summary");
  airportSummarySheet.clear();
  airportSummarySheet.getRange("A1").setValue("Event Airport Summary").setFontWeight("bold").setFontSize(14);
  
  airportSummarySheet.getRange("A3").setValue("Arrivals by Airport");
  airportSummarySheet.getRange("B3").setValue("Count");
  airportSummarySheet.getRange("A3:B3").setFontWeight("bold").setBackground("#4a86e8").setFontColor("white");
  const arrCol = `MATCH("Arrival City/Airport*", 'Form Responses 1'!1:1, 0)`;
  airportSummarySheet.getRange("A4").setFormula(`=IFERROR(QUERY({'Form Responses 1'!A2:ZZ}, "SELECT Col" & ${arrCol} & ", COUNT(Col" & ${arrCol} & ") WHERE Col" & ${arrCol} & " IS NOT NULL GROUP BY Col" & ${arrCol} & " ORDER BY COUNT(Col" & ${arrCol} & ") DESC LABEL COUNT(Col" & ${arrCol} & ") ''", 0), {"No arrivals data", ""})`);
  
  airportSummarySheet.getRange("D3").setValue("Departures by Airport");
  airportSummarySheet.getRange("E3").setValue("Count");
  airportSummarySheet.getRange("D3:E3").setFontWeight("bold").setBackground("#4a86e8").setFontColor("white");
  const depCol = `MATCH("Departure City/Airport*", 'Form Responses 1'!1:1, 0)`;
  airportSummarySheet.getRange("D4").setFormula(`=IFERROR(QUERY({'Form Responses 1'!A2:ZZ}, "SELECT Col" & ${depCol} & ", COUNT(Col" & ${depCol} & ") WHERE Col" & ${depCol} & " IS NOT NULL GROUP BY Col" & ${depCol} & " ORDER BY COUNT(Col" & ${depCol} & ") DESC LABEL COUNT(Col" & ${depCol} & ") ''", 0), {"No departures data", ""})`);
  
  airportSummarySheet.setColumnWidth(1, 300);
  airportSummarySheet.setColumnWidth(2, 100);
  airportSummarySheet.setColumnWidth(3, 50);
  airportSummarySheet.setColumnWidth(4, 300);
  airportSummarySheet.setColumnWidth(5, 100);

  return airportSummarySheet;
}

function generateForm(payload) { try {
  // If not already running inside delegated Web App, check execution context
  if (!payload.isDelegatedExecution) {
    const isSheetContext = !!SpreadsheetApp.getActiveSpreadsheet();
    const activeEmail = (Session.getActiveUser().getEmail() || "").toLowerCase().trim();
    const effectiveEmail = (Session.getEffectiveUser().getEmail() || "").toLowerCase().trim();
    const requiredEmail = (payload.eventDetails.contactEmail || "us.events@tjc.org").toLowerCase().trim();
    const aliases = GmailApp.getAliases().map(alias => alias.toLowerCase().trim());
    const isMasterUser = !!(activeEmail && (activeEmail === requiredEmail || aliases.includes(requiredEmail) || activeEmail === effectiveEmail));

    const props = PropertiesService.getScriptProperties();
    const delegatedUrl = props.getProperty('DELEGATED_WEB_APP_URL');

    if (!isSheetContext) {
      // Web App Portal execution (USER_DEPLOYING + DOMAIN): already executing as Master Admin.
      const ctx = assertCallerAuthorized_();
      const allowedDomain = (props.getProperty('ALLOWED_EMAIL_DOMAIN') || '@tjc.org').toLowerCase().trim();
      const domainSuffix = allowedDomain.startsWith('@') ? allowedDomain : ('@' + allowedDomain);
      if (!ctx.email || !ctx.email.endsWith(domainSuffix)) {
        throw new Error(`Unauthorized: Signed-in account (${ctx.email || 'unknown'}) must belong to ${domainSuffix}.`);
      }
      payload.coordinatorEmail = ctx.email;
      payload.isDelegatedExecution = true;
    } else if (delegatedUrl && !isMasterUser) {
      payload.coordinatorEmail = activeEmail;
      payload.isDelegatedExecution = true;
      const secretToken = props.getProperty('WEB_APP_SECRET_TOKEN');
      if (secretToken) payload.secretToken = secretToken;
      
      let delegationError = null;

      try {
        const token = ScriptApp.getOAuthToken();
        const options = {
          method: 'post',
          contentType: 'application/json',
          headers: {
            Authorization: 'Bearer ' + token
          },
          payload: JSON.stringify(payload),
          muteHttpExceptions: true
        };
        
        const response = UrlFetchApp.fetch(delegatedUrl, options);
        const code = response.getResponseCode();
        const text = response.getContentText();
        
        if (code >= 200 && code < 300) {
          let json;
          try {
            json = JSON.parse(text);
          } catch(e) {
            throw new Error("Invalid response from delegated Web App: " + text.substring(0, 200));
          }
          if (json.status === 'success') {
            return json.result;
          } else {
            throw new Error(json.message || "Unknown error from delegated provisioner.");
          }
        } else {
          let diagnostic = "";
          if (code === 404) {
            diagnostic = " Web App deployment endpoint was not found (HTTP 404). The deployment may be inactive, outdated, or missing the Web App configuration.";
          }
          delegationError = new Error(`Delegated Service Error (HTTP ${code}):${diagnostic}\nResponse: ${text.substring(0, 200)}`);
        }
      } catch (err) {
        delegationError = err;
      }

      if (delegationError) {
        if (isMasterUser) {
          Logger.log(`Delegated Web App call failed (${delegationError.message}). Falling back to direct execution under master account ${activeEmail}.`);
          try {
            SpreadsheetApp.getActiveSpreadsheet().toast(
              `Delegated Web App endpoint unavailable. Bypassed and generating directly under ${activeEmail}.`,
              "Direct Execution Fallback",
              7
            );
          } catch(e) {}
          payload.isDelegatedExecution = false;
        } else {
          throw new Error(`${delegationError.message}\n\nTroubleshooting:\n1. To generate directly, clear 'DELEGATED_WEB_APP_URL' under 'USGA Events > Advanced Maintenance > Configure Delegated Web App URL'.\n2. To use delegated execution, re-deploy the Web App in the Apps Script Editor and update the configured URL.`);
        }
      }
    } else {
      // Direct execution mode: Verify email authorization so automated receipts are sent from us.events@tjc.org
      if (!isMasterUser) {
        throw new Error(`Authentication Error: You are logged in as ${activeEmail || "a different account"}. To generate forms via Direct Execution, you must log into the ${requiredEmail} account (or have it set as an authorized alias) so automated receipts are sent from the correct mailbox. Alternatively, an administrator can configure the Delegated Web App URL under 'USGA Events > Advanced Maintenance > Configure Delegated Web App URL' to allow coordinators to generate forms directly from their own accounts.`);
      }
    }
  }

  // 1. Create the new Form
  let formTitle = payload.eventDetails.title || 'Untitled USGA Event';
  let eventTitle = formTitle;
  
  const form = FormApp.create(formTitle);
  
  // Form Settings based on requirements
  form.setCollectEmail(true); 
  form.setRequireLogin(false); 
  form.setLimitOneResponsePerUser(false); 
  form.setAllowResponseEdits(true);
  
  const t = (text) => translateText(text, payload.languages);
  
  const hasLang = payload.languages && payload.languages.length > 0;
  const isZh = payload.languages && payload.languages.includes('zh-TW');
  
  const t_only = (text) => {
     let full = t(text);
     if (full === text) return "";
     return full.substring(text.length).trim();
  };
  
  let descLines = [];
  
  if (payload.eventDetails.description) {
    descLines.push(t(payload.eventDetails.description));
  }
  
  if (payload.eventDetails.theme) {
    let base = `𝗧𝗵𝗲𝗺𝗲: ${payload.eventDetails.theme}`;
    if (hasLang) base += `\n主題: ${t_only(payload.eventDetails.theme) || payload.eventDetails.theme}`;
    descLines.push(base);
  }
  
  if (payload.eventDetails.host) {
    const encodedHost = encodeURIComponent(payload.eventDetails.host);
    const mapsLink = `https://www.google.com/maps/search/?api=1&query=${encodedHost}`;
    let base = `𝗛𝗼𝘀𝘁 𝗖𝗵𝘂𝗿𝗰𝗵: ${payload.eventDetails.host}\n(𝗠𝗮𝗽: ${mapsLink})`;
    if (hasLang) base += `\n舉辦教會 / 地點: ${t_only(payload.eventDetails.host) || payload.eventDetails.host}\n(地圖: ${mapsLink})`;
    descLines.push(base);
  }
  
  // Ensure default registration times: 12:01 AM for start, 11:59 PM for end
  if (payload.eventDetails) {
    if (payload.eventDetails.regStartDate && !payload.eventDetails.regStartDate.includes('T')) {
      payload.eventDetails.regStartDate += 'T00:01';
    } else if (payload.eventDetails.regStartDate && payload.eventDetails.regStartDate.endsWith('T00:00')) {
      payload.eventDetails.regStartDate = payload.eventDetails.regStartDate.replace('T00:00', 'T00:01');
    }
    if (payload.eventDetails.regEndDate && !payload.eventDetails.regEndDate.includes('T')) {
      payload.eventDetails.regEndDate += 'T23:59';
    } else if (payload.eventDetails.regEndDate && payload.eventDetails.regEndDate.endsWith('T00:00')) {
      payload.eventDetails.regEndDate = payload.eventDetails.regEndDate.replace('T00:00', 'T23:59');
    }
  }
  
  const start = payload.eventDetails.startDate;
  const end = payload.eventDetails.endDate;
  const formatDt = (dtStr) => {
    if (!dtStr) return '';
    const d = parseLocalDate(dtStr);
    if (!d) return '';
    
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const yyyy = d.getFullYear();
    
    let timeStr = "";
    if (dtStr.includes('T')) {
      let hours = d.getHours();
      let minutes = d.getMinutes();
      const ampm = hours >= 12 ? 'PM' : 'AM';
      hours = hours % 12;
      hours = hours ? hours : 12; // convert 0 to 12
      minutes = minutes < 10 ? '0' + minutes : minutes;
      timeStr = `, ${hours}:${minutes} ${ampm}`;
    }
    
    return `${days[d.getDay()]}, ${mm}/${dd}/${yyyy}${timeStr}`;
  };
  
  const formatDtZh = (dtStr) => {
    if (!dtStr) return "";
    const d = parseLocalDate(dtStr);
    if (!d) return "";
    
    const days = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const yyyy = d.getFullYear();
    
    let timeStr = "";
    if (dtStr.includes('T')) {
      let hours = d.getHours();
      let minutes = d.getMinutes();
      const ampm = hours >= 12 ? '下午' : '上午';
      let displayHour = hours % 12;
      displayHour = displayHour ? displayHour : 12;
      minutes = minutes < 10 ? '0' + minutes : minutes;
      timeStr = ` ${ampm} ${displayHour}:${minutes}`;
    }
    
    return `${mm}/${dd}/${yyyy} (${days[d.getDay()]})${timeStr}`;
  };

  const formatRegDt = (dtStr) => {
    if (!dtStr) return "";
    const d = parseLocalDate(dtStr);
    if (!d) return "";
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${days[d.getDay()]}, ${mm}/${dd}/${yyyy}`;
  };
  
  const formatRegDtZh = (dtStr) => {
    if (!dtStr) return "";
    const d = parseLocalDate(dtStr);
    if (!d) return "";
    const days = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${mm}/${dd}/${yyyy} (${days[d.getDay()]})`;
  };

  
  if (start && end) {
    let base = `𝗘𝘃𝗲𝗻𝘁 𝗗𝗮𝘁𝗲𝘀: ${formatDt(start)} - ${formatDt(end)}`;
    if (hasLang) base += `\n活動日期: ${isZh ? formatDtZh(start) : formatDt(start)} - ${isZh ? formatDtZh(end) : formatDt(end)}`;
    descLines.push(base);
  } else if (start || end) {
    let base = `𝗘𝘃𝗲𝗻𝘁 𝗗𝗮𝘁𝗲: ${formatDt(start || end)}`;
    if (hasLang) base += `\n活動日期: ${isZh ? formatDtZh(start || end) : formatDt(start || end)}`;
    descLines.push(base);
  }
  
  const regStart = payload.eventDetails.regStartDate;
  const regEnd = payload.eventDetails.regEndDate;
  if (regStart || regEnd) {
    let base = `𝗥𝗲𝗴𝗶𝘀𝘁𝗿𝗮𝘁𝗶𝗼𝗻: `;
    let baseZh = `報名期間: `;
    if (regStart && regEnd) {
       base += `${formatRegDt(regStart)} - ${formatRegDt(regEnd)}`;
       baseZh += `${formatRegDtZh(regStart)} - ${formatRegDtZh(regEnd)}`;
    } else if (regStart) {
       base += `Opens ${formatRegDt(regStart)}`;
       baseZh += `開放於 ${formatRegDtZh(regStart)}`;
    } else if (regEnd) {
       base += `Closes ${formatRegDt(regEnd)}`;
       baseZh += `截止於 ${formatRegDtZh(regEnd)}`;
    }
    if (hasLang && isZh) {
       base += `\n${baseZh}`;
    }
    descLines.push(base);
  }

  if (payload.eventDetails.airports) {
    const rawAirports = payload.eventDetails.airports;
    const airportList = Array.isArray(rawAirports)
      ? rawAirports
      : String(rawAirports).split(',').map(s => s.trim()).filter(Boolean);
    const airportLabel = airportList.length > 1 ? '𝗣𝗿𝗲𝗳𝗲𝗿𝗿𝗲𝗱 𝗔𝗶𝗿𝗽𝗼𝗿𝘁𝘀:' : '𝗣𝗿𝗲𝗳𝗲𝗿𝗿𝗲𝗱 𝗔𝗶𝗿𝗽𝗼𝗿𝘁:';
    const airportStr = Array.isArray(rawAirports) ? rawAirports.join(', ') : String(rawAirports);
    let base = `${airportLabel} ${airportStr}`;
    if (hasLang) base += `\n首選機場: ${t_only(airportStr) || airportStr}`;
    descLines.push(base);
  }
  
  if (payload.eventDetails.eligibility) {
    let base = `𝗘𝗹𝗶𝗴𝗶𝗯𝗶𝗹𝗶𝘁𝘆: ${payload.eventDetails.eligibility}`;
    if (hasLang) {
       const trLabel = t_only('Eligibility');
       const trValue = t_only(payload.eventDetails.eligibility);
       base += `\n${trLabel || 'Eligibility'}: ${trValue || payload.eventDetails.eligibility}`;
    }
    descLines.push(base);
  }
  
  if (payload.eventDetails.fees) {
    let base = `𝗙𝗲𝗲𝘀: ${payload.eventDetails.fees}`;
    if (hasLang) base += `\n費用: ${payload.eventDetails.fees}`;
    descLines.push(base);
  }
  

  if (payload.eventDetails.maxAttendees) {
    let base = `𝗠𝗮𝘅𝗶𝗺𝘂𝗺 𝗔𝘁𝘁𝗲𝗻𝗱𝗲𝗲𝘀: ${payload.eventDetails.maxAttendees}`;
    if (hasLang) {
       const trLabel = t_only('Maximum Attendees') || 'Maximum Attendees';
       base += `\n${trLabel}: ${payload.eventDetails.maxAttendees}`;
    }
    descLines.push(base);
  }

  let isMinorEvent = false;
  
  if (payload.eventDetails.includesMinors !== undefined) {
    isMinorEvent = payload.eventDetails.includesMinors;
  } else {
    const minorTemplates = ['SSC', 'CYSC', 'YASC', 'SMC', 'MMP', 'NYTS', 'MVP Workshop'];
    const templateName = (payload.eventDetails && payload.eventDetails.templateName) ? payload.eventDetails.templateName : formTitle;
    isMinorEvent = minorTemplates.some(t => templateName.includes(t));
  }
  
  if (isMinorEvent) {
    const minorDisclaimer = "𝗜𝗳 𝘁𝗵𝗲 𝗲𝘃𝗲𝗻𝘁 𝗽𝗮𝗿𝘁𝗶𝗰𝗶𝗽𝗮𝗻𝘁 𝗶𝘀 𝗮 𝗺𝗶𝗻𝗼𝗿 𝘂𝗻𝗱𝗲𝗿 𝘁𝗵𝗲 𝗮𝗴𝗲 𝗼𝗳 𝟭𝟴, 𝗿𝗲𝗴𝗶𝘀𝘁𝗿𝗮𝘁𝗶𝗼𝗻 𝗺𝘂𝘀𝘁 𝗯𝗲 𝗰𝗼𝗺𝗽𝗹𝗲𝘁𝗲𝗱 𝗯𝘆 𝗮 𝗽𝗮𝗿𝗲𝗻𝘁/𝗴𝘂𝗮𝗿𝗱𝗶𝗮𝗻. 𝗧𝗵𝗲 𝗿𝗲𝗴𝗶𝘀𝘁𝗿𝗮𝗻𝘁’𝘀 𝗲𝗺𝗮𝗶𝗹 𝗮𝗱𝗱𝗿𝗲𝘀𝘀 (𝘁𝗼 𝗯𝗲 𝗲𝗻𝘁𝗲𝗿𝗲𝗱 𝗶𝗻 𝘁𝗵𝗲 “𝗘𝗺𝗮𝗶𝗹” 𝗳𝗶𝗲𝗹𝗱 𝗶𝗺𝗺𝗲𝗱𝗶𝗮𝘁𝗲𝗹𝘆 𝗯𝗲𝗹𝗼𝘄) 𝗺𝘂𝘀𝘁 𝗯𝗲 𝘁𝗵𝗮𝘁 𝗼𝗳 𝘁𝗵𝗲 𝗺𝗶𝗻𝗼𝗿 𝗽𝗮𝗿𝘁𝗶𝗰𝗶𝗽𝗮𝗻𝘁’𝘀 𝗽𝗮𝗿𝗲𝗻𝘁/𝗴𝘂𝗮𝗿𝗱𝗶𝗮𝗻.";
    let base = minorDisclaimer;
    if (hasLang) {
       base += `\n${t_only(minorDisclaimer) || minorDisclaimer}`; 
    }
    descLines.push(base);
  }
  
  form.setDescription(descLines.join('\n\n'));

  // Enforce deprecation of Birth year across all events
  payload.selectedFields = payload.selectedFields.filter(f => f.name !== 'Birth year');

  // Enforce Parent/Guardian field visibility: safely remove if NOT a minor event
  if (!isMinorEvent) {
     payload.selectedFields = payload.selectedFields.filter(f => !f.name.includes('Parent/Guardian'));
  } else {
     // Consolidate Emergency Contact Evening Phone (remove it)
     payload.selectedFields = payload.selectedFields.filter(f => f.name !== 'Emergency Contact Evening Phone');

     // Enforce Age field before Class and Grade for minor events
     let ageFieldIndex = payload.selectedFields.findIndex(f => f.name === 'Age');
     let ageField = ageFieldIndex !== -1 ? payload.selectedFields.splice(ageFieldIndex, 1)[0] : {
         name: 'Age',
         category: 'Personal & Contact Info',
         type: 'Short Answer Text',
         required: true
     };
     ageField.category = 'Personal & Contact Info';
     ageField.required = true;
     
     let insertIndex = payload.selectedFields.findIndex(f => f.name === 'Class to attend' || f.name === 'Grade (As of September)');
     if (insertIndex !== -1) {
         payload.selectedFields.splice(insertIndex, 0, ageField);
     } else {
         let lastNameIndex = payload.selectedFields.findIndex(f => f.name.includes('Last Name'));
         if (lastNameIndex !== -1) {
             payload.selectedFields.splice(lastNameIndex + 1, 0, ageField);
         } else {
             payload.selectedFields.unshift(ageField);
         }
     }

     // Enforce Parent/Guardian field directly below Age in Personal & Contact Info for minor events
     let pgIndex = payload.selectedFields.findIndex(f => f.name.includes('Parent/Guardian') && !f.name.includes('Signature'));
     let pgField = pgIndex !== -1 ? payload.selectedFields.splice(pgIndex, 1)[0] : {
         name: 'Name of Parent/Guardian (if Participant is under 18)',
         category: 'Personal & Contact Info',
         type: 'Short Answer Text',
         required: true
     };
     pgField.category = 'Personal & Contact Info';
     pgField.required = true;

     let currentAgeIndex = payload.selectedFields.indexOf(ageField);
     if (currentAgeIndex !== -1) {
         payload.selectedFields.splice(currentAgeIndex + 1, 0, pgField);
     } else {
         payload.selectedFields.push(pgField);
     }

     // Update specific field requirements for minor events
     payload.selectedFields.forEach(f => {
         if ((f.category && f.category.includes('Train/Bus')) || f.name.includes('Train/Bus')) {
             f.required = false;
         }
         if (f.name === 'Sleeping Bag/Pillow') {
             f.required = true;
         }
         if (f.name.includes('Parent/Guardian')) {
             f.required = true;
         }
     });
  }
  
  // Enforce Sleep Preferences & Habits to always be optional
  payload.selectedFields.forEach(f => {
     if (f.name.includes("Sleep Preferences & Habits")) {
         f.required = false;
     }
  });

  // Pluck out Minor's Email so we can force it into Section 1
  const minorEmailFieldIndex = payload.selectedFields.findIndex(f => f.name === 'Minor\'s Email (at least 13 years of age)');
  let minorEmailField = null;
  if (minorEmailFieldIndex !== -1) {
    minorEmailField = payload.selectedFields.splice(minorEmailFieldIndex, 1)[0];
  }

  if (isMinorEvent) {
     const fieldDef = minorEmailField || {
         name: 'Minor\'s Email (at least 13 years of age)',
         type: 'Short Answer Text',
         required: false
     };
     addFieldToForm(form, fieldDef, payload);
  }

  // 3. Add Global Data Privacy Consent
  form.addMultipleChoiceItem()
    .setTitle(t("I hereby give consent to the General Assembly of the True Jesus Church in the USA, related True Jesus Church local churches and houses of prayer, and their authorized officers, employees, volunteers, and agents (collectively, “TJC”) to collect, maintain, store and use my personal information from this form for the purposes of this event for which I'm registering and/or any related activities."))
    .setChoiceValues([
      t("Yes, I consent."),
      t("No, I do not consent.")
    ])
    .setRequired(true);

  // Lodging arrangement optionality handling:
  // Typically only the National Church Conference and Ministers Workshop allow for this lodging arrangement optionality.
  const templateName = (payload.eventDetails && payload.eventDetails.templateName) ? payload.eventDetails.templateName : formTitle;
  const isNccOrMinisters = templateName.toLowerCase().includes('ncc') || 
                           templateName.toLowerCase().includes('national church conference') ||
                           templateName.toLowerCase().includes('ministers workshop');

  const hasStayChurch = payload.selectedFields.some(f => isStayingAtChurchField(f.name));
  
  if (isNccOrMinisters) {
     // For NCC and Ministers Workshop, enforce the specific bilingual question & choices
     let stayField = payload.selectedFields.find(f => isStayingAtChurchField(f.name));
     if (!stayField) {
        payload.selectedFields.push({
            name: 'Lodging Arrangement 住宿安排',
            category: 'Lodging & Accommodation',
            type: 'Radio',
            required: true,
            options: [
              'Lodging at host church / 主辦教會安排住宿',
              'Self-arranged lodging & transit / 自行安排住行'
            ]
        });
     } else {
        stayField.name = 'Lodging Arrangement 住宿安排';
        stayField.type = 'Radio';
        stayField.required = true;
        stayField.options = [
          'Lodging at host church / 主辦教會安排住宿',
          'Self-arranged lodging & transit / 自行安排住行'
        ];
     }
  } else if (hasStayChurch) {
     // For other events where church staying was selected, ensure it is required
     const stayField = payload.selectedFields.find(f => isStayingAtChurchField(f.name));
     if (stayField) stayField.required = true;
  }
  
  const hasBefore = payload.selectedFields.some(f => f.name === 'I need lodging before the event');
  const hasAfter = payload.selectedFields.some(f => f.name === 'I need lodging after the event');

  if (!hasBefore) {
     payload.selectedFields.push({
         name: 'I need lodging before the event',
         category: 'Lodging & Accommodation',
         type: 'Radio',
         required: true,
         options: ['Yes', 'No']
     });
  } else {
     payload.selectedFields.find(f => f.name === 'I need lodging before the event').required = true;
  }
  
  if (!hasAfter) {
     payload.selectedFields.push({
         name: 'I need lodging after the event',
         category: 'Lodging & Accommodation',
         type: 'Radio',
         required: true,
         options: ['Yes', 'No']
     });
  } else {
     payload.selectedFields.find(f => f.name === 'I need lodging after the event').required = true;
  }

  const hasFood = payload.selectedFields.some(f => f.name === 'Food/Medicine Restrictions');
  const hasSpecial = payload.selectedFields.some(f => f.name === 'Other Special Needs/Accommodations (e.g., mobility assistance)');

  if (!hasFood) {
     payload.selectedFields.push({
         name: 'Food/Medicine Restrictions',
         category: 'Lodging & Accommodation',
         type: 'Paragraph',
         required: false
     });
  }
  
  if (!hasSpecial) {
     payload.selectedFields.push({
         name: 'Other Special Needs/Accommodations (e.g., mobility assistance)',
         category: 'Lodging & Accommodation',
         type: 'Paragraph',
         required: false
     });
  }

  // Auto-include Train/Bus travel logistics fields when travel details are enabled
  const hasArrDetails = payload.selectedFields.some(f => f.name === 'Arrival Details');
  if (hasArrDetails) {
    const arrTrainFields = [
      { name: 'Arrival Train/Bus Station', category: 'Arrival Train/Bus Details', type: 'Short Answer Text', required: !isMinorEvent },
      { name: 'Arrival Carrier', category: 'Arrival Train/Bus Details', type: 'Short Answer Text', required: !isMinorEvent },
      { name: 'Arrival Train/Bus Number', category: 'Arrival Train/Bus Details', type: 'Short Answer Text', required: !isMinorEvent }
    ];
    arrTrainFields.forEach(tf => {
      const existing = payload.selectedFields.find(f => f.name === tf.name);
      if (!existing) {
        payload.selectedFields.push(tf);
      } else {
        existing.category = 'Arrival Train/Bus Details';
      }
    });
  }

  const hasDepDetails = payload.selectedFields.some(f => f.name === 'Departure Details');
  if (hasDepDetails) {
    const depTrainFields = [
      { name: 'Departure Train/Bus Station', category: 'Departure Train/Bus Details', type: 'Short Answer Text', required: !isMinorEvent },
      { name: 'Departure Carrier', category: 'Departure Train/Bus Details', type: 'Short Answer Text', required: !isMinorEvent },
      { name: 'Departure Train/Bus Number', category: 'Departure Train/Bus Details', type: 'Short Answer Text', required: !isMinorEvent }
    ];
    depTrainFields.forEach(tf => {
      const existing = payload.selectedFields.find(f => f.name === tf.name);
      if (!existing) {
        payload.selectedFields.push(tf);
      } else {
        existing.category = 'Departure Train/Bus Details';
      }
    });
  }

  // Auto-branch childcare fields if present
  const hasChildcare = payload.selectedFields.some(f => f.name === 'Do you need childcare?');
  const childAgesField = payload.selectedFields.find(f => f.name === 'Please list the ages of your child(ren)');
  if (hasChildcare && childAgesField) {
    childAgesField.category = 'Childcare Information';
  }

  // 4. Group selected fields by Category
  const fieldsByCategory = {};
  payload.selectedFields.forEach(field => {
    if (field.name.toLowerCase() === 'email') return;
    
    let cat = field.category || "General";
    if (cat === "Releases & Feedback") {
       cat = "_FINAL_RELEASES_"; 
    }
    
    // Change section title for minor events
    if (isMinorEvent && cat === "Personal & Contact Info") {
       cat = "Event Participant’s Information";
    }

    if (!fieldsByCategory[cat]) {
      fieldsByCategory[cat] = [];
    }
    fieldsByCategory[cat].push(field);
  });

  const canonicalCategoryOrder = [
    "Personal & Contact Info",
    "Event Participant’s Information",
    "Event-Specific Participation",
    "Childcare Information",
    "Arrival Arrangements",
    "Arrival Flight Details",
    "Arrival Train/Bus Details",
    "Departure Arrangements",
    "Departure Flight Details",
    "Departure Train/Bus Details",
    "Other Travel Logistics",
    "Lodging & Accommodation"
  ];

  const categories = Object.keys(fieldsByCategory)
    .filter(c => c !== "_FINAL_RELEASES_")
    .sort((a, b) => {
      const idxA = canonicalCategoryOrder.indexOf(a);
      const idxB = canonicalCategoryOrder.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });

  let arrivalDetailsItem = null;
  let departureDetailsItem = null;
  let childcareItem = null;
  let childcareSection = null;
  let arrivalSection = null;
  let arrivalFlightSection = null;
  let departureSection = null;
  let departureFlightSection = null;
  let postTravelSection = null;
  let arrivalTrainSection = null;
  let departureTrainSection = null;

  categories.forEach(category => {
    const pb = form.addPageBreakItem().setTitle(t(category));
    if (category === 'Childcare Information') childcareSection = pb;
    if (category === 'Arrival Arrangements') arrivalSection = pb;
    if (category === 'Arrival Flight Details') arrivalFlightSection = pb;
    if (category === 'Departure Arrangements') departureSection = pb;
    if (category === 'Departure Flight Details') departureFlightSection = pb;
    if (category === 'Arrival Train/Bus Details' || (category.includes('Train/Bus') && category.toLowerCase().includes('arrival'))) arrivalTrainSection = pb;
    if (category === 'Departure Train/Bus Details' || (category.includes('Train/Bus') && category.toLowerCase().includes('departure'))) departureTrainSection = pb;
    
    const isTravelCategory = (
      category === 'Arrival Arrangements' ||
      category === 'Arrival Flight Details' ||
      category === 'Arrival Train/Bus Details' ||
      category === 'Departure Arrangements' ||
      category === 'Departure Flight Details' ||
      category === 'Departure Train/Bus Details' ||
      category.toLowerCase().includes('arrival') ||
      category.toLowerCase().includes('departure') ||
      category.toLowerCase().includes('travel')
    );

    if ((departureFlightSection || departureSection || departureTrainSection || arrivalFlightSection || arrivalTrainSection) && !postTravelSection && !isTravelCategory) {
       postTravelSection = pb;
    }

    fieldsByCategory[category].forEach(field => {
      const item = addFieldToForm(form, field, payload);
      if (item && field.name === 'Arrival Details' && item.getType() === FormApp.ItemType.MULTIPLE_CHOICE) arrivalDetailsItem = item;
      if (item && field.name === 'Departure Details' && item.getType() === FormApp.ItemType.MULTIPLE_CHOICE) departureDetailsItem = item;
      if (item && field.name === 'Do you need childcare?' && item.getType() === FormApp.ItemType.MULTIPLE_CHOICE) childcareItem = item;
    });
  });

  // 5. Strict enforcement: Always append Releases & Feedback last
  if (fieldsByCategory["_FINAL_RELEASES_"]) {
    const pb = form.addPageBreakItem().setTitle(t("CONSENT AND WAIVERS"))
        .setHelpText(t("IMPORTANT: I (or my child) will not be permitted to participate in the event and/or any related activities if I do not grant the \"Medical Consent and Liability Release\" for myself (or my child) for this event."));
    if (!postTravelSection) postTravelSection = pb;
        
    fieldsByCategory["_FINAL_RELEASES_"].forEach(field => {
      addFieldToForm(form, field, payload);
    });
  }

  // 6. Link Page Navigation
  const defaultNext = departureSection ? departureSection : (postTravelSection ? postTravelSection : FormApp.PageNavigationType.CONTINUE);

  // Link Childcare Page Navigation
  if (childcareItem && childcareSection) {
    const postChildcareTarget = arrivalSection ? arrivalSection : defaultNext;
    childcareSection.setGoToPage(postChildcareTarget);
    const ccChoices = [
      childcareItem.createChoice(t('Yes'), childcareSection),
      childcareItem.createChoice(t('No'), postChildcareTarget)
    ];
    childcareItem.setChoices(ccChoices);
  }
  
  if (arrivalFlightSection) {
    arrivalFlightSection.setGoToPage(defaultNext);
  }
  if (arrivalTrainSection) {
    arrivalTrainSection.setGoToPage(defaultNext);
  }

  if (arrivalDetailsItem) {
    const choices = [];
    choices.push(arrivalDetailsItem.createChoice(t('I am arriving by car'), defaultNext));
    if (arrivalFlightSection) {
      choices.push(arrivalDetailsItem.createChoice(t('I am arriving by flight'), arrivalFlightSection));
    } else {
      choices.push(arrivalDetailsItem.createChoice(t('I am arriving by flight'), defaultNext));
    }
    if (arrivalTrainSection) {
      choices.push(arrivalDetailsItem.createChoice(t('I am arriving by train/bus'), arrivalTrainSection));
    } else {
      choices.push(arrivalDetailsItem.createChoice(t('I am arriving by train/bus'), defaultNext));
    }
    choices.push(arrivalDetailsItem.createChoice(t('I do not need pickup'), defaultNext));
    arrivalDetailsItem.setChoices(choices);
  }

  const target = postTravelSection ? postTravelSection : FormApp.PageNavigationType.SUBMIT;
  
  if (departureFlightSection) {
    departureFlightSection.setGoToPage(target);
  }
  if (departureTrainSection) {
    departureTrainSection.setGoToPage(target);
  }

  if (departureDetailsItem) {
    const choices = [];
    choices.push(departureDetailsItem.createChoice(t('I am departing by car'), target));
    if (departureFlightSection) {
      choices.push(departureDetailsItem.createChoice(t('I am departing by flight'), departureFlightSection));
    } else {
      choices.push(departureDetailsItem.createChoice(t('I am departing by flight'), target));
    }
    if (departureTrainSection) {
      choices.push(departureDetailsItem.createChoice(t('I am departing by train/bus'), departureTrainSection));
    } else {
      choices.push(departureDetailsItem.createChoice(t('I am departing by train/bus'), target));
    }
    choices.push(departureDetailsItem.createChoice(t('I do not need dropoff'), target));
    
    // Custom option for USGA Ministers Workshop
    if (payload.eventDetails.templateName === 'USGA Ministers Workshop' || formTitle.toLowerCase().includes('ministers workshop')) {
      choices.push(departureDetailsItem.createChoice(t('I need a ride to the National Church Conference (NCC).'), target));
    }
    
    departureDetailsItem.setChoices(choices);
  }

  // -------------------------------------------------------------
  // V2 FEATURES: SUBFOLDER, RESPONSE SHEET, SETTINGS, & TRIGGERS
  // -------------------------------------------------------------
  
  let targetFolder = null;
  const ssId = getMasterSpreadsheet_().getId();
  const masterSheetFile = DriveApp.getFileById(ssId);
  const parents = masterSheetFile.getParents();
  
  let parentFolder = null;
  if (parents.hasNext()) {
    parentFolder = parents.next();
  } else {
    // Fallback: If Master Sheet is located at the root of a Shared Drive,
    // DriveApp cannot resolve parents via getParents(). Use the Shared Drive ID directly.
    const props = PropertiesService.getScriptProperties();
    const MASTER_SHARED_DRIVE_ID = props.getProperty('MASTER_DRIVE_FOLDER_ID') || "0AJ4t2YKTRQHWUk9PVA";
    try {
      parentFolder = DriveApp.getFolderById(MASTER_SHARED_DRIVE_ID);
    } catch (e) {
      Logger.log("Failed to resolve Shared Drive root folder: " + e.message);
    }
  }

  if (!parentFolder) {
    throw new Error("Target Folder Error: Could not locate the Master Shared Drive folder. Please verify access to the USGA Events Registration drive.");
  }

  try {
    targetFolder = parentFolder.createFolder(formTitle);
  } catch (folderErr) {
    throw new Error(`Permission Error: Could not create the folder "${formTitle}" in the Shared Drive (${folderErr.message}). Please ensure your Google account has at least "Content Manager" access to the USGA Events Registration Shared Drive.`);
  }
  
  const responseSs = SpreadsheetApp.create(formTitle + " Responses");
  const defaultSheet = responseSs.getSheets()[0];
  form.setDestination(FormApp.DestinationType.SPREADSHEET, responseSs.getId());
  
  const settingsSheet = responseSs.insertSheet("Settings");
  settingsSheet.getRange("A1:B1").setValues([["Setting", "Value"]]).setFontWeight("bold");
  settingsSheet.getRange("A2:B4").setValues([
    ["EventName", formTitle],
    ["OrgName", payload.eventDetails.orgName || "USGA"],
    ["ContactEmail", payload.eventDetails.contactEmail || "us.events@tjc.org"]
  ]);
  settingsSheet.autoResizeColumns(1, 2);
  
  const closedMsgSheet = responseSs.insertSheet("Closed Form Messages");
  
  const regStartStr = payload.eventDetails.regStartDate ? formatRegDt(payload.eventDetails.regStartDate) : '';
  const regStartStrZh = payload.eventDetails.regStartDate ? formatRegDtZh(payload.eventDetails.regStartDate) : '';
  const emailStr = payload.eventDetails.contactEmail || "us.events@tjc.org";
  
  let dateStringSheet = "";
  let dateStringZhSheet = "";
  if (start && end) {
     dateStringSheet = `Event Dates: ${formatDt(start)} - ${formatDt(end)}`;
     dateStringZhSheet = `活動日期: ${formatDtZh(start)} - ${formatDtZh(end)}`;
  } else if (start || end) {
     dateStringSheet = `Event Date: ${formatDt(start || end)}`;
     dateStringZhSheet = `活動日期: ${formatDtZh(start || end)}`;
  }

  let preMsgSheet = regStartStr ? `Registration for ${formTitle} will open on ${regStartStr}. ${dateStringSheet}\n\nIf you have any questions, please contact ${emailStr}.` : `Registration for ${formTitle} is not yet open. ${dateStringSheet}\n\nIf you have any questions, please contact ${emailStr}.`;
  let postMsgSheet = `Registration for ${formTitle} is now closed. ${dateStringSheet}\n\nIf you have any questions or require assistance, please contact ${emailStr}.`;

  if (payload.languages && payload.languages.includes('zh-TW')) {
     const preZh = regStartStrZh ? `${formTitle} 的報名將於 ${regStartStrZh} 開放。` : `${formTitle} 的報名尚未開放。`;
     preMsgSheet += `\n\n${preZh} ${dateStringZhSheet}\n\n如果您有任何問題，請聯繫 ${emailStr}。`;
     postMsgSheet += `\n\n${formTitle} 的報名現已截止。 ${dateStringZhSheet}\n\n如果您有任何問題或需要協助，請聯繫 ${emailStr}。`;
  }

  closedMsgSheet.getRange("A1:B1").setValues([["Message Type", "Message Text"]]).setFontWeight("bold").setBackground("#d9ead3");
  closedMsgSheet.getRange("A2:B2").setValues([["Pre-Registration (Opens soon)", preMsgSheet]]);
  closedMsgSheet.getRange("A3:B3").setValues([["Post-Registration (Closed)", postMsgSheet]]);
  closedMsgSheet.setColumnWidth(1, 250);
  closedMsgSheet.setColumnWidth(2, 600);
  closedMsgSheet.getRange("B2:B3").setWrap(true);
  closedMsgSheet.getRange("A1:B3").setVerticalAlignment("top");

  
  const participantsSheet = responseSs.insertSheet("Participants");
  const fnMatch = `MATCH("First Name*", 'Form Responses 1'!1:1, 0)`;
  const lnMatch = `MATCH("Last Name*", 'Form Responses 1'!1:1, 0)`;
  const lcMatch = `IFERROR(MATCH("Local Church*", 'Form Responses 1'!1:1, 0), MATCH("What fellowship*", 'Form Responses 1'!1:1, 0))`;
  const queryFormula = `={"First Name", "Last Name", "Local Church/Place of Worship"; IFERROR(UNIQUE(QUERY({'Form Responses 1'!A:ZZ}, "SELECT Col" & ${fnMatch} & ", Col" & ${lnMatch} & ", Col" & ${lcMatch} & " WHERE Col" & ${fnMatch} & " IS NOT NULL AND NOT Col" & ${fnMatch} & " starts with 'First Name' ORDER BY Col" & ${lnMatch} & " ASC", 0)), {"No responses yet", "", ""})}`;
  
  participantsSheet.getRange("A1").setFormula(queryFormula);
  participantsSheet.getRange("D1").setFormula(`="Total Participants: " & IF(A2="No responses yet", 0, COUNTA(A2:A))`);
  participantsSheet.getRange("A1:C1").setFontWeight("bold").setBackground("#4a86e8").setFontColor("white"); 
  participantsSheet.setFrozenRows(1);
  participantsSheet.getRange("D1").setFontWeight("bold").setBackground("#d9d9d9").setFontColor("black"); 
  participantsSheet.setColumnWidth(1, 150);
  participantsSheet.setColumnWidth(2, 150);
  participantsSheet.setColumnWidth(3, 250);
  participantsSheet.setColumnWidth(4, 200);
  
  // ----------------------------------------------------
  // Add Transportation, Logistics, Lodging, Room Inventory, Dashboard, and Airport Sheets
  // ----------------------------------------------------
  setupTransportationSheets(responseSs);
  
  const selectedNames = payload.selectedFields.map(f => f.name);
  setupLogisticsSheet(responseSs, selectedNames);
  const lodgingSheet = setupLodgingSheet(responseSs, selectedNames);
  setupRoomInventorySheet(responseSs, lodgingSheet, false);
  setupCheckInSheet(responseSs);
  setupChangeLogSheet(responseSs, false);
  setupSummaryDashboard(responseSs, selectedNames);
  setupDailyLodgingScheduleSheet(responseSs, selectedNames);
  
  const hasAirportFields = arrivalDetailsItem || departureSection || payload.selectedFields.some(f => f.name.includes('City/Airport'));
  setupAirportSummarySheet(responseSs, hasAirportFields);

  // Clean up the initial default blank sheet (e.g. "Sheet1")
  try {
    if (defaultSheet) {
      responseSs.deleteSheet(defaultSheet);
    }
  } catch(e) {
    // Ignore if it fails or doesn't exist
  }
  
  if (targetFolder) {
    try {
      DriveApp.getFileById(form.getId()).moveTo(targetFolder);
      DriveApp.getFileById(responseSs.getId()).moveTo(targetFolder);
    } catch (moveErr) {
      throw new Error(`File Placement Error: Successfully created the Form and Sheet, but could not move them into the "${formTitle}" folder in the Shared Drive (${moveErr.message}). Please ensure your account has at least "Content Manager" access to the USGA Events Registration Shared Drive.`);
    }

    // Create a single live Drive Shortcut to the Host Church / Coordinator Guide (if configured)
    var guideShortcutCreated = false;
    var guideShortcutUrl = "";
    try {
      const guideProps = PropertiesService.getScriptProperties();
      const guideFileId = guideProps.getProperty("HOST_CHURCH_GUIDE_FILE_ID") || "";
      if (guideFileId) {
        const guideName = guideProps.getProperty("HOST_CHURCH_GUIDE_NAME") || DEFAULT_HOST_CHURCH_GUIDE_NAME_;
        createDriveShortcut_(guideName, guideFileId, targetFolder.getId());
        guideShortcutCreated = true;
        guideShortcutUrl = "https://drive.google.com/file/d/" + guideFileId + "/view";
      }
    } catch (guideErr) {
      Logger.log("Notice: Could not create Host Church Guide shortcut in event folder: " + guideErr.message);
    }

    // Automatically grant Editor access to the coordinator and contactEmail on the new event folder
    const coordinatorEmail = payload.coordinatorEmail || Session.getActiveUser().getEmail();
    if (coordinatorEmail) {
      try {
        targetFolder.addEditor(coordinatorEmail);
        DriveApp.getFileById(form.getId()).addEditor(coordinatorEmail);
        DriveApp.getFileById(responseSs.getId()).addEditor(coordinatorEmail);
      } catch (shareErr) {
        Logger.log("Notice: Could not auto-grant editor permission to coordinator: " + shareErr.message);
      }
    }
    const contactEmail = payload.eventDetails && payload.eventDetails.contactEmail;
    if (contactEmail && contactEmail.toLowerCase() !== (coordinatorEmail || '').toLowerCase()) {
      try {
        targetFolder.addEditor(contactEmail);
        DriveApp.getFileById(form.getId()).addEditor(contactEmail);
        DriveApp.getFileById(responseSs.getId()).addEditor(contactEmail);
      } catch (shareErr) {
        Logger.log("Notice: Could not auto-grant editor permission to contactEmail: " + shareErr.message);
      }
    }
  }
  
  // Automatically create and link the Public Driver Signup Workbook in the event folder
  let publicTransportUrl = "";
  let publicTransportId = "";
  if (typeof createPublicTransportationWorkbook === "function") {
    try {
      const pubRes = createPublicTransportationWorkbook(responseSs);
      if (pubRes && pubRes.sheetUrl) {
        publicTransportUrl = pubRes.sheetUrl;
        publicTransportId = pubRes.sheetId || "";
      }
    } catch (pubErr) {
      Logger.log("Notice: Could not auto-create Public Transportation Workbook during form generation: " + pubErr.message);
    }
  }
  
  const genLock = LockService.getScriptLock();
  genLock.waitLock(30000);
  try {
    const triggers = ScriptApp.getProjectTriggers();
    let triggerExists = false;
    for (let i = 0; i < triggers.length; i++) {
      if (triggers[i].getHandlerFunction() === 'masterRespondToRegistration' && triggers[i].getTriggerSourceId() === responseSs.getId()) {
        triggerExists = true;
        break;
      }
    }
    if (!triggerExists) {
      ScriptApp.newTrigger('masterRespondToRegistration')
          .forSpreadsheet(responseSs.getId())
          .onFormSubmit()
          .create();
    }

    // Save Registration Lifecycle config (always register event in FormsToMonitor)
    const props = PropertiesService.getScriptProperties();
    let monitor = JSON.parse(props.getProperty('FormsToMonitor') || '{}');
    const parsedEventStart = payload.eventDetails.startDate ? parseLocalDate(payload.eventDetails.startDate) : null;
    const parsedEventEnd = payload.eventDetails.endDate ? parseLocalDate(payload.eventDetails.endDate) : null;
    monitor[form.getId()] = {
      title: formTitle,
      start: payload.eventDetails.regStartTimestamp || (payload.eventDetails.regStartDate ? parseLocalDate(payload.eventDetails.regStartDate).getTime() : null),
      end: payload.eventDetails.regEndTimestamp || (payload.eventDetails.regEndDate ? parseLocalDate(payload.eventDetails.regEndDate).getTime() : null),
      eventStart: parsedEventStart ? parsedEventStart.getTime() : null,
      eventEnd: parsedEventEnd ? parsedEventEnd.getTime() : null,
      isExactEnd: payload.eventDetails.regEndDate ? payload.eventDetails.regEndDate.includes('T') : false,
      max: payload.eventDetails.maxAttendees ? parseInt(payload.eventDetails.maxAttendees, 10) : null,
      contactEmail: payload.eventDetails.contactEmail || "us.events@tjc.org",
      coordinatorEmail: (payload.coordinatorEmail || Session.getActiveUser().getEmail() || "").toLowerCase().trim() || null,
      timeZone: resolveChurchTimeZone((payload.eventDetails.host || "") + " " + (payload.eventDetails.title || ""), payload.eventDetails.userTimeZone || Session.getScriptTimeZone()),
      isZh: isZh,
      sheetId: responseSs.getId(),
      pubTransId: publicTransportId || null
    };
    props.setProperty('FormsToMonitor', JSON.stringify(monitor));
      
      // Ensure cron trigger exists
      let hasCron = false;
      for (let i = 0; i < triggers.length; i++) {
        if (triggers[i].getHandlerFunction() === 'masterFormLifecycleCron') {
          hasCron = true;
          break;
        }
      }
      if (!hasCron) {
        ScriptApp.newTrigger('masterFormLifecycleCron').timeBased().everyHours(1).create();
      }
      
      // Always initialize the Google Form with the custom closed message upon creation
      const now = new Date().getTime();
      try {
        const initialClosedMsg = (monitor[form.getId()].start && now < monitor[form.getId()].start) ? preMsgSheet : postMsgSheet;
        form.setCustomClosedFormMessage(initialClosedMsg);
      } catch (e) {
        Logger.log("Could not set initial custom closed message: " + e.message);
      }

      // Evaluate initial state right now on the active form
      let shouldAccept = true;
      if (monitor[form.getId()].start && now < monitor[form.getId()].start) {
        shouldAccept = false;
      }
      const endThreshold1 = monitor[form.getId()].isExactEnd ? monitor[form.getId()].end : (monitor[form.getId()].end + 24*60*60*1000);
      if (monitor[form.getId()].end && now > endThreshold1) {
        shouldAccept = false;
      }
      // Auto-close if event itself has already started
      if (monitor[form.getId()].eventStart && now >= monitor[form.getId()].eventStart) {
        shouldAccept = false;
      }
      
      form.setAcceptingResponses(shouldAccept);
    } finally {
    genLock.releaseLock();
  }

  let masterSs = null;
  try {
    masterSs = getMasterSpreadsheet_();
  } catch (e) {
    Logger.log(`CRITICAL: Unable to open master spreadsheet: ${e.message}`);
  }
  if (masterSs) {
    appendAuditLog(masterSs, payload, form, responseSs, targetFolder);
  }

  return {
    editUrl: form.getEditUrl(),
    sheetUrl: responseSs.getUrl(),
    publishedUrl: form.getPublishedUrl(),
    folderUrl: targetFolder ? targetFolder.getUrl() : "",
    publicTransportUrl: publicTransportUrl,
    guideShortcutCreated: guideShortcutCreated,
    guideUrl: guideShortcutUrl
  };
  } catch (err) {
    throw new Error(err.message + "\nStack: " + err.stack);
  }
}

/**
 * Standardizes the Medical Consent & Liability Release entity clause in English
 * and Traditional Chinese to reference the General Assembly, related local
 * churches and houses of prayer, and their authorized personnel (collectively,
 * "TJC") without requiring per-event host church substitution. Idempotent.
 */
function standardizeMedicalConsentTextInText_(helpText) {
  if (!helpText) return helpText;
  let updated = String(helpText);

  updated = updated.replace(
    /(forever defend the General Assembly of the True Jesus Church in the USA,\s*)([^\n]+?)(,\s*and\s+(?:all\s+)?(?:its\/)?their authorized officers, employees, volunteers, and agents\s*\(collectively,?\s*[“"]TJC[”"]\))/g,
    '$1related True Jesus Church local churches and houses of prayer, and their authorized officers, employees, volunteers, and agents (collectively, “TJC”)'
  );

  updated = updated.replace(
    /(賠償及永久為真耶穌教會美國總會、)([^\n]+?)(及其各該授權之負責人、員工、志工與代理人（以下統稱「真耶穌教會」）抗辯)/g,
    '$1其相關之真耶穌教會地方教會及祈禱所，$3'
  );

  return updated;
}

/**
 * Updates Section Header items containing Medical Consent waiver text in a Google Form.
 */
function standardizeMedicalConsentTextInForm_(formId) {
  const form = FormApp.openById(formId);
  const items = form.getItems(FormApp.ItemType.SECTION_HEADER);
  let didUpdate = false;

  for (let i = 0; i < items.length; i++) {
    const sec = items[i].asSectionHeaderItem();
    const orig = sec.getHelpText() || '';
    const updated = standardizeMedicalConsentTextInText_(orig);
    if (updated !== orig) {
      sec.setHelpText(updated);
      didUpdate = true;
    }
  }

  return {
    formId: formId,
    title: form.getTitle() || formId,
    updated: didUpdate
  };
}

/**
 * Menu handler to standardize Medical Consent & Liability Release wording on a
 * specified form (by edit URL or Form ID) or across all active monitored forms.
 */
function standardizeMedicalConsentTextMenu() {
  const ui = SpreadsheetApp.getUi();
  const resp = ui.prompt(
    'Standardize Medical Consent Waiver Text',
    'Paste a Google Form edit URL or Form ID (e.g. 1lR90_AYztLTXtcBWZB9-B2Ou5kvGcYyHvj2mLjVX26Y) to update that form,\n' +
    'OR leave blank and click OK to sync from System Log and standardize all active monitored forms:',
    ui.ButtonSet.OK_CANCEL
  );

  if (resp.getSelectedButton() !== ui.Button.OK) return;

  const input = resp.getResponseText().trim();
  let targetIds = [];

  if (input) {
    if (/\/forms\/d\/e\//.test(input)) {
      ui.alert(
        'Public View Link Detected',
        'Please paste the Google Form /edit URL or Form ID (not the public /forms/d/e/... viewform link), or leave the field blank to scan all active monitored forms.',
        ui.ButtonSet.OK
      );
      return;
    }
    const match = input.match(/\/forms\/d\/(?!e\/)([a-zA-Z0-9_-]{10,})/) || input.match(/^([a-zA-Z0-9_-]{20,})$/);
    if (!match) {
      ui.alert('Invalid Input', 'Could not extract a valid Google Form ID from your input.', ui.ButtonSet.OK);
      return;
    }
    targetIds = [match[1]];
  } else {
    syncActiveEventsFromSystemLog();
    const props = PropertiesService.getScriptProperties();
    const formsToMonitor = JSON.parse(props.getProperty('FormsToMonitor') || '{}');
    targetIds = Object.keys(formsToMonitor);
    if (targetIds.length === 0) {
      ui.alert('No Active Forms Found', 'No active monitored forms were found in FormsToMonitor or System Log.', ui.ButtonSet.OK);
      return;
    }
  }

  const updatedForms = [];
  let unchangedCount = 0;
  const errors = [];

  for (let i = 0; i < targetIds.length; i++) {
    const id = targetIds[i];
    try {
      const res = standardizeMedicalConsentTextInForm_(id);
      if (res.updated) {
        updatedForms.push(`${res.title} (${res.formId})`);
      } else {
        unchangedCount++;
      }
    } catch (err) {
      errors.push(`${id}: ${err.message}`);
    }
  }

  const lines = [];
  lines.push(`Scanned ${targetIds.length} form(s).`);
  lines.push(`Updated: ${updatedForms.length}`);
  lines.push(`Already standardized / no match: ${unchangedCount}`);
  if (updatedForms.length > 0) {
    lines.push('\nUpdated Forms:\n• ' + updatedForms.join('\n• '));
  }
  if (errors.length > 0) {
    lines.push('\nErrors:\n• ' + errors.join('\n• '));
  }

  ui.alert('Standardize Medical Consent Waiver Text — Complete', lines.join('\n'), ui.ButtonSet.OK);
}

/**
 * Helper to map our dictionary types to FormApp methods.
 */
function addFieldToForm(form, field, payload) {
  // Hard override for Sleep Preferences
  if (field.name.includes("Sleep Preferences & Habits")) {
     field.required = false;
  }
  let item;
  const typeStr = field.type.toLowerCase();
  const languages = payload.languages || [];
  const airports = (payload.eventDetails && payload.eventDetails.airports) ? payload.eventDetails.airports : null;
  const t = (text) => translateText(text, languages);
  const isZh = languages.includes('zh-TW');

  if (field.name === 'I need lodging before the event' || field.name === 'I need lodging after the event') {
    const isBefore = field.name.includes('before');
    const targetDate = isBefore ? (payload.eventDetails && payload.eventDetails.startDate) : (payload.eventDetails && payload.eventDetails.endDate);
    
    let baseEn = field.name;
    let baseZh = isBefore ? '活動開始前我需要住宿' : '活動結束後我需要住宿';
    
    let translatedTitle = t(field.name);
    
    if (targetDate) {
      const d = parseLocalDate(targetDate);
      if (d) {
         d.setDate(d.getDate() + (isBefore ? -1 : 1));
         const formattedDate = `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
         const englishStr = `(i.e. ${isBefore ? 'before' : 'after'} ${formattedDate})`;
         const chineseStr = `(即 ${formattedDate} 之${isBefore ? '前' : '後'})`;
         
         if (isZh) {
             translatedTitle = `${baseEn} ${englishStr}\n${baseZh} ${chineseStr}`;
         } else {
             translatedTitle = `${translatedTitle} ${englishStr}`;
         }
      }
    }
    
    item = form.addMultipleChoiceItem().setTitle(translatedTitle);
    item.setChoiceValues([t('Yes'), t('No')]);
    item.setRequired(true);
    return item;
  }

  const tmplName = (payload.eventDetails && payload.eventDetails.templateName) ? payload.eventDetails.templateName : (payload.eventDetails && payload.eventDetails.title ? payload.eventDetails.title : '');
  const isNccOrMinistersEvent = tmplName.toLowerCase().includes('ncc') || 
                                tmplName.toLowerCase().includes('national church conference') ||
                                tmplName.toLowerCase().includes('ministers workshop');

  if (field.name === 'Lodging Arrangement 住宿安排' || 
      field.name === 'Lodging Arrangement' ||
      field.name === '住宿安排' ||
      (isNccOrMinistersEvent && isStayingAtChurchField(field.name))) {
    item = form.addMultipleChoiceItem().setTitle('Lodging Arrangement 住宿安排');
    item.setChoiceValues([
      'Lodging at host church / 主辦教會安排住宿',
      'Self-arranged lodging & transit / 自行安排住行'
    ]);
    item.setRequired(true);
    return item;
  }

  if (field.name === 'I will be staying at the hosting church.') {
    item = form.addMultipleChoiceItem().setTitle(t(field.name));
    item.setChoiceValues([t('Yes'), t('No')]);
    item.setRequired(true);
    return item;
  }

  if (field.name === 'Local Church' && payload.eventDetails && payload.eventDetails.region) {
    const regionMap = {
      'Central Region': 'Central',
      'East Region': 'East',
      'Northwest Region': 'NWR',
      'Southwest Region': 'SWR'
    };
    const regionCode = regionMap[payload.eventDetails.region] || payload.eventDetails.region;
    let regionalChurches = [];
    try {
      const airportSheet = getMasterSpreadsheet_().getSheetByName('Airport Mapping');
      if (airportSheet) {
        const data = airportSheet.getDataRange().getValues();
        for (let i = 1; i < data.length; i++) {
          if (data[i][0] && String(data[i][6]).trim() === regionCode) {
            regionalChurches.push(String(data[i][0]).trim());
          }
        }
      }
    } catch (e) {}

    if (regionalChurches.length > 0) {
      regionalChurches.sort();
      item = form.addMultipleChoiceItem().setTitle(t(field.name));
      item.setChoiceValues(regionalChurches.map(c => t(c)));
      item.showOtherOption(true);
      if (field.required) item.setRequired(true);
      return item;
    }
  }

  if (field.name === 'When is the EARLIEST you can depart for the event?') {
    let titleText = field.name;
    const startDate = payload.eventDetails && payload.eventDetails.startDate;
    if (startDate) {
      const d = parseLocalDate(startDate);
      if (d) {
        const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
        const formattedDate = `${dayNames[d.getDay()]}, ${monthNames[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
        titleText = `When is the EARLIEST you can depart for the event on ${formattedDate}?`;
      }
    }
    item = form.addMultipleChoiceItem().setTitle(t(titleText));
    const opts = (field.options && field.options.length > 0)
      ? field.options.filter(o => o !== 'Other' && o !== 'Other:')
      : ['11am', '11:30am', '12pm', '12:30pm', '1pm', '1:30pm', '2pm', '2:30pm', '3pm', '3:30pm', '4pm'];
    item.setChoiceValues(opts.map(o => t(o)));
    item.showOtherOption(true);
    if (field.required) item.setRequired(true);
    return item;
  }

  if (field.name === 'Age') {
    item = form.addTextItem().setTitle(t(field.name));
    const ageValidation = FormApp.createTextValidation()
      .setHelpText(t('Please enter a whole number between 1 and 99.'))
      .requireNumberBetween(1, 99)
      .requireWholeNumber()
      .build();
    item.setValidation(ageValidation);
    if (field.required) item.setRequired(true);
    return item;
  }

  if (field.name.includes('Parent/Guardian') && !field.name.includes('Signature')) {
    item = form.addTextItem().setTitle(t(field.name));
    item.setHelpText(t("If participant is 18 or above, enter 'N/A'."));
    item.setRequired(true);
    return item;
  }

  if (field.name === 'Minor\'s Email (at least 13 years of age)') {
    item = form.addTextItem().setTitle(t(field.name));
    item.setHelpText(t('If the event participant is a minor and at least 13 years of age, designated church personnel may communicate directly with the minor. By providing the minor’s email (below), the parent/guardian consents to the direct communication with the minor participant regarding essential event logistics, schedules, event updates, and planning details.'));
    if (field.required) item.setRequired(true);
    return item;
  }
  
  if (field.name === 'Medical Consent and Liability Release Consent') {
    let enTitle = 'Medical Consent and Liability Release';
    let zhTitle = '醫療同意與免責聲明';
    
    let enHelp = `IMPORTANT: I (or my child) will not be permitted to participate in the event and/or any related activities if I do not grant the medical consent and sign the liability release for myself (or my child) for this event.\n\nIn case of a medical emergency involving me (or my child) during the course of the event and/or any activities related to my (or my child’s) participation in the event, including without limitations, any activities during the course of my (or my child’s) lodging arranged by the hosting church of the event, whether before or after the event, I authorize designated church personnel to provide or administer reasonably necessary medications, first-aid, and basic life-saving measures, unless I have provided written notice of specific restrictions. In addition, I hereby give permission to church personnel to arrange for me (or my child) to seek medical care and attention. I also authorize medical personnel to administer any necessary and appropriate care. I fully understand and acknowledge that participation in this event and/or any related activities is voluntary and at my (or my child’s) own risk.\n\nIn consideration for being permitted to participate, I, on behalf of myself (or my child), and our next of kin, heirs, and legal representatives, promise to waive, release, discharge, hold harmless, indemnify, and forever defend the General Assembly of the True Jesus Church in the USA, related True Jesus Church local churches and houses of prayer, and their authorized officers, employees, volunteers, and agents (collectively, “TJC”), from and against any and all known or unknown, foreseen or unforeseen bodily or personal injuries, death or permanent injury, illnesses, property damage, or other losses, including all resulting consequences, expenses, costs, and attorney’s fees, arising out of or in any way associated with participation in the event and/or any related activities, whether caused by negligence or not, to the fullest extent permitted by law.\n\nI accept full personal and legal responsibility for any risks associated with participation and understand this release is binding and perpetual.\n\nI further acknowledge and agree that in the event medical costs are not fully covered by my (or my child’s) insurance, I shall bear full financial responsibility for all such uncovered expenses.`;
    
    let zhHelp = `重要聲明：本人知悉並理解，倘本人（或本人子女）未就本次活動提供醫療同意並簽署本責任免除聲明，則本人（或本人子女）將不得參與本活動及／或任何相關活動。\n\n如本人（或本人子女）在活動期間及／或參與本活動相關之任何活動中（包括但不限於活動前後，由主辦教會所安排之住宿期間所進行之任何活動）發生緊急醫療情況時，本人特此授權指定之教會人員，在未收到本人書面通知限制之情形下，提供或施行合理且必要之藥物、急救措施及基本生命維持措施。本人並進一步授權教會人員協助安排本人（或本人子女）接受醫療照護與治療，並同意授權相關醫療專業人員施行任何必要且適當之醫療處置。本人充分理解並確認，參與本活動及／或任何相關活動均屬自願，並由本人（或本人子女）自行承擔一切風險。\n\n作為允許本人（或本人子女）參與本活動之對價與條件，本人代表本人（或本人子女），以及本人及其近親、繼承人與法律代表人，特此同意放棄、免除、解除、使其不受損害，並賠償及永久為真耶穌教會美國總會、其相關之真耶穌教會地方教會及祈禱所，及其各該授權之負責人、員工、志工與代理人（以下統稱「真耶穌教會」）抗辯，使其免於承擔因本人（或本人子女）參與本活動及／或任何相關活動而產生或與之相關之一切已知或未知、可預見或不可預見之人身傷害、疾病、永久傷害、死亡、財產損失或其他任何損害或損失，以及因此所生之一切後果、費用、支出及律師費用，無論是否因過失所致，均於法律允許之最大範圍內適用。\n\n本人確認並同意，本人（或本人子女）自行承擔參與本活動之一切風險，且本免責與放棄責任之聲明具有永久效力，並對本人及相關繼受人具有法律約束力。\n\n本人並進一步確認，倘本人（或本人子女）之醫療費用未能由現有保險全額支付，本人同意自行承擔所有未獲保險理賠之醫療費用及相關支出。`;
    
    const otherLangs = languages.filter(l => l !== 'zh-TW');
    let finalTitle = translateText(enTitle, otherLangs);
    let finalHelp = translateText(enHelp, otherLangs);
    
    if (isZh) {
      finalTitle += '\n' + zhTitle;
      finalHelp += '\n\n' + zhHelp;
    }
    
    form.addSectionHeaderItem().setTitle(finalTitle).setHelpText(finalHelp);
        
    item = form.addMultipleChoiceItem().setTitle(finalTitle);
    
    let opt1En = 'Yes, I consent.';
    let opt2En = 'No, I do not grant medical consent and/or liability release for myself (or my child).';
    
    let finalOpt1 = translateText(opt1En, otherLangs);
    let finalOpt2 = translateText(opt2En, otherLangs);
    
    if (isZh) {
      finalOpt1 += ' / 是，本人同意。';
      finalOpt2 += ' / 否，本人不同意。';
    }
    
    item.setChoiceValues([finalOpt1, finalOpt2]);
    if (field.required) item.setRequired(true);
    return item;
  }
  
  if (field.name === 'General Media Release Consent') {
    let enTitle = 'General Media Release';
    let zhTitle = '媒體發布同意書';
    
    let enHelp = `Unless I expressly opt out below, I hereby grant the General Assembly of the True Jesus Church in the USA, related True Jesus Church local churches and houses of prayer, and their authorized officers, employees, volunteers, and agents (collectively, “TJC”), the absolute right and permission to copy, exhibit, use, take, alter, distribute, and/or publish my (or my child’s) likeness, name, voice, and/or image, in whole or in part, whether in composite form and/or in conjunction with my (or my child’s) name and other identifying information, in photographs, videos, or other media formats, whether now known or hereafter invented, for any lawful purpose whatsoever.\n\nI also grant TJC the same rights and permission to use any written or verbal statements or testimonies (in whole or in part) made by me (or my child) for the same lawful purposes.\n\nI hereby waive all rights, interests, claims for payment or other compensation in connection with TJC’s exercise of its rights set forth here. Additionally, I hereby release, indemnify, and agree to hold harmless TJC from any and all liability in connection with TJC’s exercise of its rights set forth herein.`;
    
    let zhHelp = `除非本人於下方明確勾選選擇退出（Opt out），本人特此同意並授權真耶穌教會美國總會（General Assembly of the True Jesus Church in the USA）、其相關之真耶穌教會地方教會及祈禱所，以及其經正式授權之幹部、員工、志工（統稱為「真耶穌教會」），享有絕對之權利與許可，就本人（或本人子女）之肖像、姓名、聲音及／或影像之全部或部分內容，不論是否以合成形式，及／或是否與本人（或本人子女）之姓名或其他可識別身分資料一併使用，得以拍攝、複製、展示、使用、修改、散布及／或發佈於照片、影片或其他任何媒體形式中，不論該媒體係現有或將來發明的，並得為任何合法目的使用。\n\n本人亦同意並授權真耶穌教會享有相同之權利與許可，得為相同之合法目的，使用本人（或本人子女）所作之任何書面或口頭陳述或見證（不論全部或部分）。\n\n本人特此放棄就真耶穌教會行使本同意書所載權利之一切權利、利益、報酬請求或任何形式之補償。此外，本人並同意免責、賠償並使真耶穌教會免於承擔任何及所有因真耶穌教會行使本同意書所載權利而產生或相關之一切責任。`;
    
    const otherLangs = languages.filter(l => l !== 'zh-TW');
    let finalTitle = translateText(enTitle, otherLangs);
    let finalHelp = translateText(enHelp, otherLangs);
    
    if (isZh) {
      finalTitle += '\n' + zhTitle;
      finalHelp += '\n\n' + zhHelp;
    }

    form.addSectionHeaderItem().setTitle(finalTitle).setHelpText(finalHelp);
        
    item = form.addMultipleChoiceItem().setTitle(finalTitle);
    
    let opt1En = 'Yes, I consent.';
    let opt2En = 'No, I choose to opt out and do not grant any General Media Release permissions as stated above. This may exclude me (or my child) from official photos, recordings, and/or media (including presentations) collected, produced or published by TJC in connection with this event. I understand this may limit my (or my child’s) participation in certain event activities where media is captured.';
    
    let finalOpt1 = translateText(opt1En, otherLangs);
    let finalOpt2 = translateText(opt2En, otherLangs);
    
    if (isZh) {
      finalOpt1 += ' / 是，本人同意。';
      finalOpt2 += ' / 本人選擇退出（Opt out），不同意提供上述任何一般媒體授權。此一選擇可能導致本人（或本人子女）不被納入真耶穌教會就本次活動所拍攝、錄製、製作或發布之官方照片、錄音、影像及／或其他媒體作品（包括影片展示）中。本人了解，此決定可能限制本人（或本人子女）參與部分涉及影像或音訊拍攝、錄製之活動。';
    }

    item.setChoiceValues([finalOpt1, finalOpt2]);
    if (field.required) item.setRequired(true);
    return item;
  }
  
  if (field.name === 'Signature by Participant/Authorized Signatory') {
    item = form.addTextItem().setTitle(t('Signature by Participant/Authorized Signatory (Parent/Guardian if Participant is under 18)'));
    item.setHelpText(t('Please type your full legal name to electronically sign this Registration Form. By placing your digital/electronic signature and/or mark below, you agree that this Registration Form may be signed electronically and that you have reviewed and hereby accept the terms of this Registration Form and the privacy policy (https://tjc.org/terms-conditions/):'));
    if (field.required) item.setRequired(true);
    return item;
  }
  
  if (field.name === 'Dress Code Agreement') {
    form.addSectionHeaderItem()
        .setTitle(t('Dress Code Agreement'))
        .setHelpText(t('Dress code is conservative church attire.\n\nThe following will be inappropriate: wild hairstyles, unnatural hair color, sleeveless/see-through/low-neckline tops, pants/skirts falling above the knee, low-risers, clothing with inappropriate/offensive pictures/words, ripped jeans, tight-fitting clothes, nail polish, and backless sandals.\n\nBy signing below, I have read and agree to the above statements.'));
        
    item = form.addMultipleChoiceItem().setTitle(t(field.name));
    item.setChoiceValues([
      t('Yes, I agree')
    ]);
    if (field.required) item.setRequired(true);
    return item;
  }  
if (field.name === 'Arrival City/Airport' || field.name === 'Departure City/Airport') {
  const airportFullNames = {
    'ATL': 'Hartsfield-Jackson Atlanta International Airport (ATL)',
    'AUS': 'Austin-Bergstrom International Airport (AUS)',
    'BOS': 'Boston Logan International Airport (BOS)',
    'BUR': 'Hollywood Burbank Airport (BUR)',
    'BWI': 'Baltimore/Washington International Airport (BWI)',
    'DAL': 'Dallas Love Field (DAL)',
    'DCA': 'Ronald Reagan Washington National Airport (DCA)',
    'DEN': 'Denver International Airport (DEN)',
    'DFW': 'Dallas/Fort Worth International Airport (DFW)',
    'EWR': 'Newark Liberty International Airport (EWR)',
    'FLL': 'Fort Lauderdale-Hollywood International Airport (FLL)',
    'HNL': 'Daniel K. Inouye International Airport (HNL)',
    'HOU': 'William P. Hobby Airport (HOU)',
    'IAD': 'Washington Dulles International Airport (IAD)',
    'IAH': 'George Bush Intercontinental Airport (IAH)',
    'JFK': 'John F. Kennedy International Airport (JFK)',
    'LAS': 'Harry Reid International Airport (LAS)',
    'LAX': 'Los Angeles International Airport (LAX)',
    'LGB': 'Long Beach Airport (LGB)',
    'LGA': 'LaGuardia Airport (LGA)',
    'MCO': 'Orlando International Airport (MCO)',
    'MDW': 'Chicago Midway International Airport (MDW)',
    'MIA': 'Miami International Airport (MIA)',
    'OAK': 'Oakland International Airport (OAK)',
    'ONT': 'Ontario International Airport (ONT)',
    'ORD': "Chicago O'Hare International Airport (ORD)",
    'PDX': 'Portland International Airport (PDX)',
    'PHL': 'Philadelphia International Airport (PHL)',
    'PHX': 'Phoenix Sky Harbor International Airport (PHX)',
    'RDU': 'Raleigh-Durham International Airport (RDU)',
    'SAN': 'San Diego International Airport (SAN)',
    'SEA': 'Seattle-Tacoma International Airport (SEA)',
    'SFB': 'Orlando Sanford International Airport (SFB)',
    'SFO': 'San Francisco International Airport (SFO)',
    'SJC': 'Norman Y. Mineta San Jose International Airport (SJC)',
    'SMF': 'Sacramento International Airport (SMF)',
    'SNA': 'John Wayne Airport (SNA)',
    'TPA': 'Tampa International Airport (TPA)',
    'TTN': 'Trenton-Mercer Airport (TTN)'
  };

  let mappedCodes = [];
  const host = (payload.eventDetails && payload.eventDetails.host) ? payload.eventDetails.host : "";
  
  try {
    const airportSheet = getMasterSpreadsheet_().getSheetByName('Airport Mapping');
    if (airportSheet) {
      const data = airportSheet.getDataRange().getValues();
      for (let i = 1; i < data.length; i++) {
        if (data[i][0] && host.toLowerCase().includes(String(data[i][0]).toLowerCase())) {
          for (let j = 1; j <= 5; j++) {
             if (data[i][j]) mappedCodes.push(String(data[i][j]).trim());
          }
          break;
        }
      }
    }
  } catch(e) {}

  let mappedFullNames = mappedCodes.map(code => airportFullNames[code] || code);
  const preferredArr = airports ? airports.split(',').map(s => s.trim()).filter(s => s !== '') : [];
  
  let finalChoices = [];

  preferredArr.forEach(pref => {
     finalChoices.push(`⭐ ${pref}`);
  });

  mappedFullNames.forEach(mapped => {
     const isPref = preferredArr.some(p => p.toLowerCase() === mapped.toLowerCase());
     if (!isPref) {
        finalChoices.push(mapped);
     }
  });

  if (finalChoices.length > 0) {
      item = form.addMultipleChoiceItem().setTitle(t(field.name));
      item.setChoiceValues(finalChoices.map(c => t(c)));
      item.showOtherOption(true);
  } else {
      item = form.addTextItem().setTitle(t(field.name));
  }
  
  if (field.required) item.setRequired(true);
  
  if (field.name === 'Arrival City/Airport') {
     item.setHelpText(t('Please select or enter the airport for your arrival flight.'));
  } else {
     item.setHelpText(t('Please select or enter the airport for your departure flight.'));
  }
  return item;
}

  if (field.name === 'Food/Medicine Restrictions') {
    item = form.addParagraphTextItem().setTitle(t(field.name));
    item.setHelpText(t('Please share any dietary restrictions, allergies, or medicines, including any special dietary needs.'));
    if (field.required) item.setRequired(true);
    return item;
  }
  else if (field.name === 'Interpretation Language') {
    item = form.addListItem().setTitle(t(field.name));
    item.setHelpText(t('If you answered Yes above, please select the language you need interpretation for.'));
    if (field.options && field.options.length > 0) {
      item.setChoiceValues(field.options.map(o => t(o)));
    }
    if (field.required) item.setRequired(true);
    return item;
  }
  else if (field.name === 'Other Special Needs/Accommodations (e.g., mobility assistance)') {
    item = form.addParagraphTextItem().setTitle(t(field.name));
    item.setHelpText(t('Please share any other special needs or accommodations required.'));
    if (field.required) item.setRequired(true);
    return item;
  }
  else if (typeStr.includes('short answer') || typeStr.includes('text') || typeStr.includes('number')) {
    item = form.addTextItem().setTitle(t(field.name));
  } 
  else if (typeStr.includes('paragraph')) {
    item = form.addParagraphTextItem().setTitle(t(field.name));
  }
  else if (typeStr.includes('dropdown')) {
    item = form.addListItem().setTitle(t(field.name));
    if (field.options && field.options.length > 0) {
      item.setChoiceValues(field.options.map(o => t(o)));
    } else {
      item.setChoiceValues([t('Option 1'), t('Option 2'), t('Option 3')]);
    }
  }
  
  else if (typeStr.includes('radio') || typeStr.includes('multiple choice')) {
    item = form.addMultipleChoiceItem().setTitle(t(field.name));
    
    const nameLower = field.name.toLowerCase();
    
    if (nameLower === 'arrival details') {
       item.setChoiceValues([t('I am arriving by car'), t('I am arriving by flight'), t('I am arriving by train/bus'), t('I do not need pickup')]);
       // These will be overwritten by navigation logic if applicable
    } else if (nameLower === 'departure details') {
       item.setChoiceValues([t('I am departing by car'), t('I am departing by flight'), t('I am departing by train/bus'), t('I do not need dropoff')]);
       // These will be overwritten by navigation logic if applicable
    } else if (field.options && field.options.length > 0) {
       let finalOptions = field.options;
       if (field.name === 'Class to attend' && payload.eventDetails && payload.eventDetails.classes && payload.eventDetails.classes.length > 0) {
          finalOptions = finalOptions.filter(opt => payload.eventDetails.classes.some(c => opt.includes(c)));
       }
       const cleanOpts = finalOptions.filter(o => o !== 'Other' && o !== 'Other:');
       if (cleanOpts.length > 0) {
          item.setChoiceValues(cleanOpts.map(o => t(o)));
       } else {
          item.setChoiceValues([t('Option 1')]); // Fallback if somehow empty
       }
       if (finalOptions.includes('Other') || finalOptions.includes('Other:')) item.showOtherOption(true);
    } else if (nameLower.includes('yes/no') || nameLower.includes('consent') || nameLower.includes('release') || nameLower.includes('pick up') || nameLower.includes('drop off')) {
       item.setChoiceValues([t('Yes'), t('No')]);
    } else if (nameLower.includes('gender')) {
       item.setChoiceValues([t('Male'), t('Female')]);
    } else {
       item.setChoiceValues([t('Option 1'), t('Option 2'), t('Option 3')]);
       item.showOtherOption(true);
    }
  }
  else if (typeStr.includes('checkbox')) {
    item = form.addCheckboxItem().setTitle(t(field.name));
    if (field.name.toLowerCase().includes('dates i will attend') && payload.eventDetails && payload.eventDetails.startDate && payload.eventDetails.endDate) {
      const dStart = parseLocalDate(payload.eventDetails.startDate);
      const dEnd = parseLocalDate(payload.eventDetails.endDate);
      if (dStart && dEnd) {
        const startDay = new Date(dStart.getFullYear(), dStart.getMonth(), dStart.getDate());
        const endDay = new Date(dEnd.getFullYear(), dEnd.getMonth(), dEnd.getDate());
        if (startDay <= endDay) {
          const dayNamesEn = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
          const dayNamesZh = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
          const monthNamesEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

          let dateChoices = [];
          let cur = new Date(startDay.getTime());
          let count = 0;
          while (cur <= endDay && count < 30) {
            const dayIdx = cur.getDay();
            const m = cur.getMonth();
            const dNum = cur.getDate();
            const enStr = `${dayNamesEn[dayIdx]}, ${monthNamesEn[m]} ${dNum}`;
            if (isZh) {
              const zhStr = `${dayNamesZh[dayIdx]} (${m + 1}月${dNum}日)`;
              dateChoices.push(`${enStr} / ${zhStr}`);
            } else {
              dateChoices.push(enStr);
            }
            cur.setDate(cur.getDate() + 1);
            count++;
          }
          if (dateChoices.length > 0) {
            item.setChoiceValues(dateChoices);
            item.setRequired(field.required === true);
            return item;
          }
        }
      }
    }
    if (field.name === 'Meals Needed' && payload.eventDetails && payload.eventDetails.startDate && payload.eventDetails.endDate) {
      const dStart = parseLocalDate(payload.eventDetails.startDate);
      const dEnd = parseLocalDate(payload.eventDetails.endDate);
      if (dStart && dEnd) {
        const startDay = new Date(dStart.getFullYear(), dStart.getMonth(), dStart.getDate());
        const endDay = new Date(dEnd.getFullYear(), dEnd.getMonth(), dEnd.getDate());
        const daySpan = Math.round((endDay - startDay) / 86400000) + 1;
        if (startDay <= endDay && daySpan >= 1 && daySpan <= 14) {
          const hasStartTime = String(payload.eventDetails.startDate).includes('T');
          const hasEndTime = String(payload.eventDetails.endDate).includes('T');
          const dayNamesEn = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
          const dayNamesZh = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
          const monthNamesEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
          const mealZhMap = { 'Breakfast': '早餐', 'Lunch': '午餐', 'Dinner': '晚餐' };

          let mealChoices = [];
          let cur = new Date(startDay.getTime());
          while (cur <= endDay) {
            const isFirst = cur.getTime() === startDay.getTime();
            const isLast = cur.getTime() === endDay.getTime();
            const mealsForDay = [];
            if (isFirst && isLast) {
              if (!hasStartTime || dStart.getHours() < 10) mealsForDay.push('Breakfast');
              if ((!hasStartTime || dStart.getHours() < 14) && (!hasEndTime || dEnd.getHours() >= 11)) mealsForDay.push('Lunch');
              if (!hasEndTime || dEnd.getHours() >= 17) mealsForDay.push('Dinner');
              if (mealsForDay.length === 0) mealsForDay.push('Breakfast', 'Lunch', 'Dinner');
            } else if (isFirst) {
              if (!hasStartTime || dStart.getHours() < 10) mealsForDay.push('Breakfast');
              if (!hasStartTime || dStart.getHours() < 15) mealsForDay.push('Lunch');
              mealsForDay.push('Dinner');
            } else if (isLast) {
              mealsForDay.push('Breakfast');
              if (!hasEndTime || dEnd.getHours() >= 11) mealsForDay.push('Lunch');
              if (!hasEndTime || dEnd.getHours() >= 17) mealsForDay.push('Dinner');
            } else {
              mealsForDay.push('Breakfast', 'Lunch', 'Dinner');
            }

            const dayIdx = cur.getDay();
            const m = cur.getMonth();
            const dNum = cur.getDate();
            mealsForDay.forEach(meal => {
              const enStr = `${dayNamesEn[dayIdx]}, ${monthNamesEn[m]} ${dNum} - ${meal}`;
              if (isZh) {
                const zhStr = `${dayNamesZh[dayIdx]} (${m + 1}月${dNum}日) - ${mealZhMap[meal]}`;
                mealChoices.push(`${enStr} / ${zhStr}`);
              } else {
                mealChoices.push(enStr);
              }
            });
            cur.setDate(cur.getDate() + 1);
          }
          if (mealChoices.length > 0) {
            mealChoices.push(t('I do not need any meals'));
            item.setChoiceValues(mealChoices);
            item.setRequired(field.required === true);
            return item;
          }
        }
      }
    }
    if (field.options && field.options.length > 0) {
       const cleanOpts = field.options.filter(o => o !== 'Other');
       if (cleanOpts.length > 0) {
          item.setChoiceValues(cleanOpts.map(o => t(o)));
       } else {
          item.setChoiceValues([t('Option 1')]);
       }
       if (field.options.includes('Other')) item.showOtherOption(true);
    } else if (field.name.includes('Sleep Preferences')) {
      item.setChoiceValues([
        t('Light sleeper (sensitive to noise/light)'),
        t('Heavy sleeper'),
        t('Early riser'),
        t('Late sleeper'),
        t('Snorer')
      ]);
    } else {
      item.setChoiceValues([t('Option 1'), t('Option 2'), t('Option 3')]);
      item.showOtherOption(true);
    }
  }
  else if (typeStr.includes('date/time')) {
    item = form.addDateTimeItem().setTitle(t(field.name));
  }
  else if (typeStr.includes('date')) {
    item = form.addDateItem().setTitle(t(field.name));
  }
  else if (typeStr.includes('time')) {
    item = form.addTimeItem().setTitle(t(field.name));
  }
  else {
    item = form.addTextItem().setTitle(t(field.name));
  }

  if (item && typeof item.setRequired === 'function') {
    item.setRequired(field.required === true);
  }

  if (item && typeof item.setHelpText === 'function') {
    const t_only = (text) => {
       let full = t(text);
       if (full === text) return "";
       return full.substring(text.length).trim();
    };
    
    const getPreferredHelpText = () => {
      if (!airports) return '';
      const baseLabel = 'Preferred Airport(s) for this event';
      const translatedLabel = t_only(baseLabel);
      if (translatedLabel) {
        return `\n\n${baseLabel} ${translatedLabel}: ${airports}`;
      } else {
        return `\n\n${t(baseLabel)}: ${airports}`;
      }
    };

    if (field.name === 'Departing City/Airport') {
      const baseHelp = 'Please enter the airport name and code where your flight originates.';
      item.setHelpText(t(baseHelp));
    } else if (field.name === 'Arrival City/Airport') {
      const baseHelp = 'Please enter the airport name and code for your arrival flight.';
      item.setHelpText(t(baseHelp) + getPreferredHelpText());
    } else if (field.name === 'Departure City/Airport') {
      const baseHelp = 'Please enter the airport name and code for your departure flight.';
      item.setHelpText(t(baseHelp) + getPreferredHelpText());
    } else if (field.name === 'Arrival Airline') {
      item.setHelpText(t('e.g.: American Airlines'));
    } else if (field.name === 'Arrival Flight Number') {
      item.setHelpText(t('e.g.: AA909'));
    }
  }
  return item;
}

/**
 * Composite key participant matcher for multi-child registration disambiguation.
 */
function matchesParticipantRecord(rowFirst, rowLast, rowEmail, targetFirst, targetLast, targetEmail) {
  const norm = (s) => (s ? String(s).trim().toLowerCase() : "");
  const rFirst = norm(rowFirst);
  const rLast = norm(rowLast);
  const rEmail = norm(rowEmail);
  const tFirst = norm(targetFirst);
  const tLast = norm(targetLast);
  const tEmail = norm(targetEmail);

  // If email matches:
  if (rEmail && tEmail && rEmail === tEmail) {
    // If both records specify a first name, compare them to distinguish multi-child registrations under parent's email
    if (rFirst && tFirst) {
      if (rLast && tLast && rLast !== tLast) return false;
      return rFirst === tFirst;
    }
    // If first name wasn't captured, check last name if available
    if (rLast && tLast) return rLast === tLast;
    return true;
  }
  return false;
}

function masterRespondToRegistration(e) {
  const lock = LockService.getScriptLock();
  try {
    const hasLock = lock.tryLock(30000);
    if (!hasLock) {
      Logger.log("masterRespondToRegistration: Aborting execution - Lock acquisition timed out after 30s.");
      return;
    }
  } catch (lockErr) {
    Logger.log("masterRespondToRegistration: Could not acquire lock: " + lockErr.message);
    return;
  }

  let editResponseUrl = "";
  let emailRecipient = "";
  let firstName = "Registrant";
  let lastName = "";
  let phone = "";
  let medicalConsent = "";
  let isRejected = false;
  let isWaitlisted = false;
  let isEdit = false;
  let maxAttendees = null;
  let settings = {
    EventName: "USGA Event",
    OrgName: "USGA",
    ContactEmail: "us.events@tjc.org"
  };
  let responseSs = null;
  let sheet = null;
  let row = 0;
  let responses = {};
  let statusColIndex = 0;

  try {
    sheet = e.range.getSheet();
    responseSs = sheet.getParent();
    row = e.range.getRow();

    const headersRow = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
    const rowData = sheet.getRange(row, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
    
    for (let i = 0; i < headersRow.length; i++) {
        responses[String(headersRow[i])] = [String(rowData[i])];
    }

    if (responses["Email Address"] && responses["Email Address"][0]) {
      emailRecipient = responses["Email Address"][0];
    }
    
    for (let header in responses) {
      let hLower = header.toLowerCase();
      let val = (responses[header] && responses[header][0]) ? String(responses[header][0]).trim() : "";
      
      if (!emailRecipient && hLower.includes("email") && !hLower.includes("minor")) {
        emailRecipient = val;
      }
      if (hLower.includes("first name") && val) {
        firstName = val;
      }
      if (hLower.includes("last name") && val) {
        lastName = val;
      }
      if (hLower.includes("phone") && !hLower.includes("emergency")) {
        phone = formatSheetTextValue(val, true);
      }
      if (hLower.includes("medical consent") || hLower.includes("liability release")) {
        medicalConsent = val;
      }
    }
    
    if (!emailRecipient) {
      for (let i = 0; i < headersRow.length; i++) {
        if (String(headersRow[i]).toLowerCase().includes("email") && !String(headersRow[i]).toLowerCase().includes("minor")) {
          emailRecipient = sheet.getRange(row, i + 1).getValue();
          break;
        }
      }
    }
    
    if (!emailRecipient) {
      if (lock.hasLock()) lock.releaseLock();
      return;
    }

    const settingsSheet = responseSs.getSheetByName("Settings");
    if (settingsSheet) {
      const settingsData = settingsSheet.getRange("A2:B4").getValues();
      settingsData.forEach(r => { settings[r[0]] = r[1]; });
    } else {
      try {
        const formUrl = responseSs.getFormUrl();
        if (formUrl) {
          settings.EventName = FormApp.openByUrl(formUrl).getTitle();
        }
      } catch(e) {}
    }

    isRejected = medicalConsent.toLowerCase().startsWith("no");

    // ----------------------------------------------------
    // Waitlist & Status Evaluation (BEFORE operational sync)
    // ----------------------------------------------------
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    statusColIndex = headers.indexOf("Email Status") + 1;
    
    let existingStatus = "";
    if (statusColIndex > 0 && row <= sheet.getLastRow()) {
      existingStatus = String(sheet.getRange(row, statusColIndex).getValue() || "").trim();
      if (existingStatus) isEdit = true;
    }

    try {
      const props = PropertiesService.getScriptProperties();
      const formsToMonitor = JSON.parse(props.getProperty('FormsToMonitor') || '{}');
      const formUrl = sheet.getFormUrl();
      if (formUrl) {
        const formId = FormApp.openByUrl(formUrl).getId();
        if (formsToMonitor[formId] && formsToMonitor[formId].max) {
          maxAttendees = formsToMonitor[formId].max;
          
          if (!isRejected) {
            if (existingStatus.includes("Confirmation")) {
              isWaitlisted = false;
            } else if (existingStatus.includes("Waitlist")) {
              isWaitlisted = true;
            } else {
              let confirmedCount = 0;
              const medColIdx = headers.findIndex(h => {
                const s = String(h).toLowerCase();
                return s.includes("medical consent") || s.includes("liability release");
              }) + 1;

              if (row > 2) {
                const priorStatuses = statusColIndex > 0 
                  ? sheet.getRange(2, statusColIndex, row - 2, 1).getValues() 
                  : [];
                const priorConsents = medColIdx > 0
                  ? sheet.getRange(2, medColIdx, row - 2, 1).getValues()
                  : [];

                for (let r = 0; r < row - 2; r++) {
                  const stat = priorStatuses[r] ? String(priorStatuses[r][0]) : "";
                  const med = priorConsents[r] ? String(priorConsents[r][0]).toLowerCase().trim() : "";
                  
                  if (med.startsWith("no") || stat.startsWith("Rejected")) continue;
                  if (stat.startsWith("Waitlist")) continue;
                  confirmedCount++;
                }
              }

              if (confirmedCount >= maxAttendees) {
                isWaitlisted = true;
              }
            }
          }
        }
      }
    } catch(err) {
      Logger.log("Error checking waitlist: " + err.message);
    }

    // Write preliminary status while under lock so concurrent submissions see our spot
    if (statusColIndex === 0) {
      statusColIndex = headers.length + 1;
      sheet.getRange(1, statusColIndex).setValue("Email Status").setFontWeight("bold");
    }
    const prelimStatus = isRejected ? "Rejected - Sending..." : (isWaitlisted ? "Waitlist - Sending..." : "Confirmed - Sending...");
    sheet.getRange(row, statusColIndex).setValue(prelimStatus);

    // ----------------------------------------------------
    // Operational Sheets Update (Pickup, Drop-Off, Logistics, Lodging, Check-In, Change Log)
    // ----------------------------------------------------
    let arrDetails = "", arrDate = "", arrTime = "", depCity = "", arrCity = "", arrAirline = "", arrFlight = "";
    let arrTrainStation = "", arrCarrier = "", arrTrainNumber = "";
    let depDetails = "", depDate = "", depTime = "", depCityOut = "", depAirline = "", depFlight = "", destCity = "";
    let depTrainStation = "", depCarrier = "", depTrainNumber = "";
    let localChurchVal = "", exactLodgingDatesVal = "", lodgingBeforeVal = "", lodgingAfterVal = "";
    const changeLogEntries = [];
    const fullParticipantName = `${firstName} ${lastName}`.trim();

    for (let header in responses) {
      let hLower = header.toLowerCase();
      let val = responses[header][0];
      
      if (hLower.includes("arrival details") || hLower.includes("arrival arrangements") || hLower.includes("arriving by")) arrDetails = val;
      else if (hLower.includes("arrival date")) arrDate = val;
      else if (hLower.includes("arrival time")) arrTime = val;
      else if (hLower.includes("departing city")) depCity = val;
      else if (hLower.includes("arrival city")) arrCity = val;
      else if (hLower.includes("arrival airline")) arrAirline = val;
      else if (hLower.includes("arrival flight number")) arrFlight = val;
      else if (hLower.includes("arrival train") || (hLower.includes("arrival") && hLower.includes("station"))) arrTrainStation = val;
      else if (hLower.includes("arrival carrier")) arrCarrier = val;
      else if (hLower.includes("arrival train/bus number") || (hLower.includes("arrival") && hLower.includes("bus number"))) arrTrainNumber = val;
      else if (hLower.includes("departure details") || hLower.includes("departure arrangements") || hLower.includes("departing by")) depDetails = val;
      else if (hLower.includes("departure date")) depDate = val;
      else if (hLower.includes("departure time")) depTime = val;
      else if (hLower.includes("departure city") && !hLower.includes("departing")) depCityOut = val;
      else if (hLower.includes("departure airline")) depAirline = val;
      else if (hLower.includes("departure flight number")) depFlight = val;
      else if (hLower.includes("destination city")) destCity = val;
      else if (hLower.includes("departure train") || (hLower.includes("departure") && hLower.includes("station"))) depTrainStation = val;
      else if (hLower.includes("departure carrier")) depCarrier = val;
      else if (hLower.includes("departure train/bus number") || (hLower.includes("departure") && hLower.includes("bus number"))) depTrainNumber = val;
      else if (hLower.includes("local church") || hLower.includes("fellowship")) localChurchVal = val;
      else if (hLower.includes("exact dates") || hLower.includes("exact lodging dates")) exactLodgingDatesVal = val;
      else if (hLower.includes("lodging before")) lodgingBeforeVal = val;
      else if (hLower.includes("lodging after")) lodgingAfterVal = val;
    }

    // Pickup Sheet
    const pickupSheet = responseSs.getSheetByName("Pickup");
    if (pickupSheet) {
      const data = pickupSheet.getDataRange().getValues();
      let foundRowIndex = -1;
      for (let i = 1; i < data.length; i++) {
        if (matchesParticipantRecord(data[i][0], data[i][1], data[i][2], firstName, lastName, emailRecipient)) {
          foundRowIndex = i + 1;
          break;
        }
      }

      const isFlightArr = arrDetails && arrDetails.toLowerCase().includes("flight");
      const isTrainArr = arrDetails && (arrDetails.toLowerCase().includes("train") || arrDetails.toLowerCase().includes("bus"));
      const needsPickup = isFlightArr || isTrainArr;
      const hasTrainBusCols = data[0].some(h => String(h).toLowerCase().includes("train/bus") || String(h).toLowerCase().includes("carrier"));
      const statusIdx = hasTrainBusCols ? 14 : (data[0][4] && String(data[0][4]).toLowerCase().includes("details") ? 11 : 10);

      if (isRejected) {
        if (foundRowIndex !== -1 && data[foundRowIndex - 1][statusIdx] !== "CANCELLED") {
          const oldDriver = String(data[foundRowIndex - 1][15] || "").trim();
          pickupSheet.getRange(foundRowIndex, statusIdx + 1).setValue("CANCELLED");
          pickupSheet.getRange(foundRowIndex, 1, 1, pickupSheet.getLastColumn())
                     .setFontLine("line-through")
                     .setBackground("#f4cccc")
                     .setFontColor("#666666");
          changeLogEntries.push({
            participantName: fullParticipantName,
            email: emailRecipient,
            category: "Pickup Cancelled",
            summary: "Registration rejected/cancelled (Medical Consent = No).",
            impactedAssignment: oldDriver ? `Assigned Driver: ${oldDriver}` : "No driver assigned"
          });
        }
      } else if (needsPickup) {
        let flightStatus = isWaitlisted ? "WAITLISTED" : "Active";
        if (foundRowIndex !== -1) {
          const oldRow = data[foundRowIndex - 1];
          let changed = false;
          if (hasTrainBusCols) {
            changed = (
              oldRow[4] !== arrDetails ||
              String(oldRow[5]) !== String(arrDate) ||
              String(oldRow[6]) !== String(arrTime) ||
              oldRow[7] !== depCity ||
              oldRow[8] !== arrCity ||
              oldRow[9] !== arrAirline ||
              oldRow[10] !== arrFlight ||
              oldRow[11] !== arrTrainStation ||
              oldRow[12] !== arrCarrier ||
              oldRow[13] !== arrTrainNumber
            );
          } else {
            let hasArrDetails = data[0][4] && String(data[0][4]).toLowerCase().includes("details");
            changed = hasArrDetails 
              ? (oldRow[4] !== arrDetails || String(oldRow[5]) !== String(arrDate) || String(oldRow[6]) !== String(arrTime) || oldRow[7] !== depCity || oldRow[8] !== arrCity || oldRow[9] !== arrAirline || oldRow[10] !== arrFlight)
              : (String(oldRow[4]) !== String(arrDate) || String(oldRow[5]) !== String(arrTime) || oldRow[6] !== depCity || oldRow[7] !== arrCity || oldRow[8] !== arrAirline || oldRow[9] !== arrFlight);
          }

          if (isWaitlisted) {
            flightStatus = "WAITLISTED";
          } else if (oldRow[statusIdx] === "CANCELLED" || oldRow[statusIdx] === "WAITLISTED") {
            flightStatus = "Active";
          } else if (changed) {
            flightStatus = "UPDATED";
            const oldDriver = String(oldRow[15] || "").trim();
            changeLogEntries.push({
              participantName: fullParticipantName,
              email: emailRecipient,
              category: "Pickup Updated",
              summary: `Arrival changed: ${oldRow[5]} ${oldRow[6]} (${oldRow[10] || oldRow[13] || "Transit"}) → ${arrDate} ${arrTime} (${arrFlight || arrTrainNumber || "Transit"})`,
              impactedAssignment: oldDriver ? `Assigned Driver: ${oldDriver}` : "No driver assigned yet"
            });
          } else {
            flightStatus = oldRow[statusIdx] || "Active";
          }
        } else if (isEdit) {
          changeLogEntries.push({
            participantName: fullParticipantName,
            email: emailRecipient,
            category: "Pickup Added",
            summary: `Added arrival pickup request: ${arrDate} ${arrTime} (${arrFlight || arrTrainNumber || arrDetails})`,
            impactedAssignment: "Needs Driver Assignment"
          });
        }

        let newRowData;
        if (hasTrainBusCols) {
          newRowData = [firstName, lastName, emailRecipient, phone, arrDetails, arrDate, arrTime, depCity, arrCity, arrAirline, arrFlight, arrTrainStation, arrCarrier, arrTrainNumber, flightStatus];
        } else {
          newRowData = [firstName, lastName, emailRecipient, phone, arrDetails, arrDate, arrTime, depCity, arrCity, arrAirline, arrFlight, flightStatus];
        }

        if (foundRowIndex !== -1) {
          pickupSheet.getRange(foundRowIndex, 1, 1, newRowData.length).setValues([newRowData]);
          const isCancelled = data[foundRowIndex - 1][statusIdx] === "CANCELLED";
          const isUpdated = flightStatus === "UPDATED";
          const isWait = flightStatus === "WAITLISTED";
          pickupSheet.getRange(foundRowIndex, 1, 1, pickupSheet.getLastColumn())
                     .setFontLine(isWait ? "none" : (isCancelled ? "none" : null))
                     .setBackground(isWait ? "#fff7e0" : (isUpdated ? "#fff2cc" : null))
                     .setFontColor(isWait ? "#b06000" : (isUpdated ? "#b45f06" : null));
        } else {
          const fullRow = buildFullTransportationRow(data[0], newRowData);
          pickupSheet.appendRow(fullRow);
          if (flightStatus === "WAITLISTED") {
            const lastRow = pickupSheet.getLastRow();
            pickupSheet.getRange(lastRow, 1, 1, pickupSheet.getLastColumn())
                       .setBackground("#fff7e0")
                       .setFontColor("#b06000");
          }
        }
      } else if (foundRowIndex !== -1 && data[foundRowIndex - 1][statusIdx] !== "CANCELLED") {
        const oldRow = data[foundRowIndex - 1];
        const oldDriver = String(oldRow[15] || "").trim();
        pickupSheet.getRange(foundRowIndex, statusIdx + 1).setValue("CANCELLED");
        pickupSheet.getRange(foundRowIndex, 1, 1, pickupSheet.getLastColumn())
                   .setFontLine("line-through")
                   .setBackground("#f4cccc")
                   .setFontColor("#666666");
        changeLogEntries.push({
          participantName: fullParticipantName,
          email: emailRecipient,
          category: "Pickup Cancelled",
          summary: `Switched arrival from pickup (${oldRow[5]} ${oldRow[6]}) to "${arrDetails || "No pickup needed"}"`,
          impactedAssignment: oldDriver ? `⚠️ Driver Assigned: ${oldDriver}` : "No driver assigned"
        });
      }

      if (pickupSheet.getLastRow() > 1) {
        pickupSheet.getRange(2, 1, pickupSheet.getLastRow() - 1, pickupSheet.getLastColumn())
                   .sort([{column: 6, ascending: true}, {column: 7, ascending: true}, {column: 9, ascending: true}]);
      }
    }

    // Drop-Off Sheet
    const dropoffSheet = responseSs.getSheetByName("Drop-Off");
    if (dropoffSheet) {
      const data = dropoffSheet.getDataRange().getValues();
      let foundRowIndex = -1;
      for (let i = 1; i < data.length; i++) {
        if (matchesParticipantRecord(data[i][0], data[i][1], data[i][2], firstName, lastName, emailRecipient)) {
          foundRowIndex = i + 1;
          break;
        }
      }

      const isFlightDep = depDetails && depDetails.toLowerCase().includes("flight");
      const isTrainDep = depDetails && (depDetails.toLowerCase().includes("train") || depDetails.toLowerCase().includes("bus"));
      const needsDropoff = isFlightDep || isTrainDep;
      const hasTrainBusCols = data[0].some(h => String(h).toLowerCase().includes("train/bus") || String(h).toLowerCase().includes("carrier"));
      const statusIdx = hasTrainBusCols ? 14 : (data[0][4] && String(data[0][4]).toLowerCase().includes("details") ? 11 : 10);

      if (isRejected) {
        if (foundRowIndex !== -1 && data[foundRowIndex - 1][statusIdx] !== "CANCELLED") {
          const oldDriver = String(data[foundRowIndex - 1][15] || "").trim();
          dropoffSheet.getRange(foundRowIndex, statusIdx + 1).setValue("CANCELLED");
          dropoffSheet.getRange(foundRowIndex, 1, 1, dropoffSheet.getLastColumn())
                     .setFontLine("line-through")
                     .setBackground("#f4cccc")
                     .setFontColor("#666666");
          changeLogEntries.push({
            participantName: fullParticipantName,
            email: emailRecipient,
            category: "Drop-Off Cancelled",
            summary: "Registration rejected/cancelled (Medical Consent = No).",
            impactedAssignment: oldDriver ? `Assigned Driver: ${oldDriver}` : "No driver assigned"
          });
        }
      } else if (needsDropoff) {
        let flightStatus = isWaitlisted ? "WAITLISTED" : "Active";
        if (foundRowIndex !== -1) {
          const oldRow = data[foundRowIndex - 1];
          let changed = false;
          if (hasTrainBusCols) {
            changed = (
              oldRow[4] !== depDetails ||
              String(oldRow[5]) !== String(depDate) ||
              String(oldRow[6]) !== String(depTime) ||
              oldRow[7] !== depCityOut ||
              oldRow[8] !== depAirline ||
              oldRow[9] !== depFlight ||
              oldRow[10] !== destCity ||
              oldRow[11] !== depTrainStation ||
              oldRow[12] !== depCarrier ||
              oldRow[13] !== depTrainNumber
            );
          } else {
            let hasDepDetails = data[0][4] && String(data[0][4]).toLowerCase().includes("details");
            changed = hasDepDetails
              ? (oldRow[4] !== depDetails || String(oldRow[5]) !== String(depDate) || String(oldRow[6]) !== String(depTime) || oldRow[7] !== depCityOut || oldRow[8] !== depAirline || oldRow[9] !== depFlight || oldRow[10] !== destCity)
              : (String(oldRow[4]) !== String(depDate) || String(oldRow[5]) !== String(depTime) || oldRow[6] !== depCityOut || oldRow[7] !== depAirline || oldRow[8] !== depFlight || oldRow[9] !== destCity);
          }

          if (isWaitlisted) {
            flightStatus = "WAITLISTED";
          } else if (oldRow[statusIdx] === "CANCELLED" || oldRow[statusIdx] === "WAITLISTED") {
            flightStatus = "Active";
          } else if (changed) {
            let ts = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "MM/dd/yy h:mm a");
            flightStatus = "Updated " + ts;
            const oldDriver = String(oldRow[15] || "").trim();
            changeLogEntries.push({
              participantName: fullParticipantName,
              email: emailRecipient,
              category: "Drop-Off Updated",
              summary: `Departure changed: ${oldRow[5]} ${oldRow[6]} (${oldRow[9] || oldRow[13] || "Transit"}) → ${depDate} ${depTime} (${depFlight || depTrainNumber || "Transit"})`,
              impactedAssignment: oldDriver ? `Assigned Driver: ${oldDriver}` : "No driver assigned yet"
            });
          } else {
            flightStatus = oldRow[statusIdx] || "Active";
          }
        } else if (isEdit) {
          changeLogEntries.push({
            participantName: fullParticipantName,
            email: emailRecipient,
            category: "Drop-Off Added",
            summary: `Added departure drop-off request: ${depDate} ${depTime} (${depFlight || depTrainNumber || depDetails})`,
            impactedAssignment: "Needs Driver Assignment"
          });
        }

        let updateData;
        if (hasTrainBusCols) {
          updateData = [firstName, lastName, emailRecipient, phone, depDetails, depDate, depTime, depCityOut, depAirline, depFlight, destCity, depTrainStation, depCarrier, depTrainNumber, flightStatus];
        } else {
          let hasDepDetails = data[0][4] && String(data[0][4]).toLowerCase().includes("details");
          updateData = hasDepDetails ? 
            [firstName, lastName, emailRecipient, phone, depDetails, depDate, depTime, depCityOut, depAirline, depFlight, destCity, flightStatus] :
            [firstName, lastName, emailRecipient, phone, depDate, depTime, depCityOut, depAirline, depFlight, destCity, flightStatus];
        }

        if (foundRowIndex !== -1) {
          dropoffSheet.getRange(foundRowIndex, 1, 1, updateData.length).setValues([updateData]);
          const isCancelled = data[foundRowIndex - 1][statusIdx] === "CANCELLED";
          const isUpdated = String(flightStatus).toUpperCase().startsWith("UPDATED");
          const isWait = flightStatus === "WAITLISTED";
          dropoffSheet.getRange(foundRowIndex, 1, 1, dropoffSheet.getLastColumn())
                     .setFontLine(isWait ? "none" : (isCancelled ? "none" : null))
                     .setBackground(isWait ? "#fff7e0" : (isUpdated ? "#fff2cc" : null))
                     .setFontColor(isWait ? "#b06000" : (isUpdated ? "#b45f06" : null));
        } else {
          const fullRow = buildFullTransportationRow(data[0], updateData);
          dropoffSheet.appendRow(fullRow);
          if (flightStatus === "WAITLISTED") {
            const lastRow = dropoffSheet.getLastRow();
            dropoffSheet.getRange(lastRow, 1, 1, dropoffSheet.getLastColumn())
                       .setBackground("#fff7e0")
                       .setFontColor("#b06000");
          }
        }
      } else if (foundRowIndex !== -1 && data[foundRowIndex - 1][statusIdx] !== "CANCELLED") {
        const oldRow = data[foundRowIndex - 1];
        const oldDriver = String(oldRow[15] || "").trim();
        dropoffSheet.getRange(foundRowIndex, statusIdx + 1).setValue("CANCELLED");
        dropoffSheet.getRange(foundRowIndex, 1, 1, dropoffSheet.getLastColumn())
                   .setFontLine("line-through")
                   .setBackground("#f4cccc") 
                   .setFontColor("#666666"); 
        changeLogEntries.push({
          participantName: fullParticipantName,
          email: emailRecipient,
          category: "Drop-Off Cancelled",
          summary: `Switched departure from drop-off (${oldRow[5]} ${oldRow[6]}) to "${depDetails || "No drop-off needed"}"`,
          impactedAssignment: oldDriver ? `⚠️ Driver Assigned: ${oldDriver}` : "No driver assigned"
        });
      }

      if (dropoffSheet.getLastRow() > 1) {
        dropoffSheet.getRange(2, 1, dropoffSheet.getLastRow() - 1, dropoffSheet.getLastColumn())
                   .sort([{column: 6, ascending: true}, {column: 7, ascending: true}, {column: 8, ascending: true}]);
      }
    }

    // Logistics Sheet
    const logisticsSheet = responseSs.getSheetByName("Logistics");
    if (logisticsSheet) {
      const logData = logisticsSheet.getDataRange().getValues();
      const logHeaders = logData[0];
      
      let foundRowIndex = -1;
      let emailColIdx = -1;
      for(let j = 0; j < logHeaders.length; j++) {
         if(logHeaders[j] === "Email") {
            emailColIdx = j;
            break;
         }
      }
      
      for (let i = 1; i < logData.length; i++) {
        const rowEmail = (emailColIdx !== -1) ? logData[i][emailColIdx] : logData[i][2];
        if (matchesParticipantRecord(logData[i][0], logData[i][1], rowEmail, firstName, lastName, emailRecipient)) {
          foundRowIndex = i + 1;
          break;
        }
      }

      const newRowData = [];
      let autoColCount = logHeaders.length;
      if (logHeaders.includes("Room Assignment")) {
         autoColCount = logHeaders.indexOf("Room Assignment");
      } else if (logHeaders.includes("Group/Team")) {
         autoColCount = logHeaders.indexOf("Group/Team");
      }

      for (let i = 0; i < autoColCount; i++) {
         const logHeader = logHeaders[i];
         let mappedValue = "";
         
         if (logHeader === "First Name") mappedValue = firstName;
         else if (logHeader === "Last Name") mappedValue = lastName;
         else if (logHeader === "Email") mappedValue = emailRecipient;
         else if (logHeader === "Phone") mappedValue = phone;
         else {
             for (const respHeader in responses) {
                 let hLower = respHeader.toLowerCase();
                 let val = responses[respHeader][0] || "";
                 if (logHeader === "Gender" && hLower.startsWith("gender")) mappedValue = val;
                 else if (logHeader === "Age" && (hLower === "age" || (hLower.startsWith("age") && !hLower.includes("group")))) mappedValue = val;
                 else if (logHeader === "Parent/Guardian" && hLower.includes("parent/guardian") && !hLower.includes("signature")) mappedValue = val;
                 else if (logHeader === "Grade" && hLower.startsWith("grade")) mappedValue = val;
                 else if (logHeader === "Age Group" && hLower.includes("age group")) mappedValue = val;
                 else if (logHeader === "Local Church/Place of Worship" && (hLower.includes("local church") || hLower.includes("fellowship"))) mappedValue = val;
                 else if (logHeader === "Staying at Host Church?" && isStayingAtChurchField(respHeader)) mappedValue = val;
                 else if (logHeader === "Lodging Before" && hLower.includes("lodging before")) mappedValue = val;
                 else if (logHeader === "Lodging After" && hLower.includes("lodging after")) mappedValue = val;
                 else if (logHeader === "Exact Lodging Dates" && (hLower.includes("exact dates") || hLower.includes("exact lodging dates"))) mappedValue = val;
                 else if (logHeader === "Sleeping Bag/Pillow" && (hLower.includes("sleeping bag") || hLower.includes("pillow"))) mappedValue = val;
                 else if (logHeader === "Food/Medicine Restrictions" && hLower.includes("food/medicine")) mappedValue = val;
                 else if (logHeader === "Sleep Preferences & Habits" && hLower.includes("sleep preferences")) mappedValue = val;
                 else if (logHeader === "Other Special Needs" && hLower.includes("other special needs")) mappedValue = val;
                 else if (logHeader === "Emergency Contact Person" && hLower.includes("emergency contact person")) mappedValue = val;
                 else if (logHeader === "Emergency Contact Relationship" && hLower.includes("emergency contact relationship")) mappedValue = val;
                 else if (logHeader === "Emergency Contact Phone" && hLower.includes("emergency contact phone") && !hLower.includes("evening")) mappedValue = formatSheetTextValue(val, true);
             }
         }
         const isPhoneCol = (logHeader === "Phone" || logHeader === "Emergency Contact Phone");
         newRowData.push(formatSheetTextValue(mappedValue, isPhoneCol));
      }

      if (foundRowIndex !== -1) {
         logisticsSheet.getRange(foundRowIndex, 1, 1, autoColCount).setValues([newRowData]);
      } else {
         const blankPadding = new Array(logHeaders.length - autoColCount).fill("");
         logisticsSheet.appendRow([...newRowData, ...blankPadding]);
      }

      if (logisticsSheet.getLastRow() > 1) {
         logisticsSheet.getRange(2, 1, logisticsSheet.getLastRow() - 1, logisticsSheet.getLastColumn())
                       .sort([{column: 2, ascending: true}]);
      }
    }

    // Lodging Sheet
    const lodgingSheet = responseSs.getSheetByName("Lodging");
    if (lodgingSheet) {
      const lodgData = lodgingSheet.getDataRange().getValues();
      const lodgHeaders = lodgData[0].map(h => String(h).trim());

      let foundLodgRowIndex = -1;
      const lodgEmailIdx = lodgHeaders.indexOf("Email");
      for (let i = 1; i < lodgData.length; i++) {
        const rowEmail = (lodgEmailIdx !== -1) ? lodgData[i][lodgEmailIdx] : lodgData[i][2];
        if (matchesParticipantRecord(lodgData[i][0], lodgData[i][1], rowEmail, firstName, lastName, emailRecipient)) {
          foundLodgRowIndex = i + 1;
          break;
        }
      }

      let hasStayingField = false;
      let stayingVal = "";
      for (const respHeader in responses) {
        if (isStayingAtChurchField(respHeader)) {
          hasStayingField = true;
          stayingVal = responses[respHeader][0] || "";
          break;
        }
      }
      const needsLodging = hasStayingField ? isStayingAtChurchResponse(stayingVal) : true;
      const statusIdx = lodgHeaders.indexOf("Status");
      const roomAssignIdx = lodgHeaders.indexOf("Room Assignment");
      const bedSpotIdx = lodgHeaders.indexOf("Bed / Spot");
      const lodgNotesIdx = lodgHeaders.indexOf("Lodging Notes");
      let lodgAutoColCount = lodgHeaders.length;
      if (lodgHeaders.includes("Room Assignment")) {
        lodgAutoColCount = lodgHeaders.indexOf("Room Assignment");
      }

      if (isRejected) {
        if (foundLodgRowIndex !== -1 && statusIdx !== -1 && lodgData[foundLodgRowIndex - 1][statusIdx] !== "CANCELLED") {
          const oldRow = lodgData[foundLodgRowIndex - 1];
          const prevRoom = roomAssignIdx !== -1 ? String(oldRow[roomAssignIdx] || "").trim() : "";
          const prevBed = bedSpotIdx !== -1 ? String(oldRow[bedSpotIdx] || "").trim() : "";
          const prevNotes = lodgNotesIdx !== -1 ? String(oldRow[lodgNotesIdx] || "").trim() : "";
          const tsShort = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "MM/dd");

          lodgingSheet.getRange(foundLodgRowIndex, statusIdx + 1).setValue("CANCELLED");
          if (prevRoom && roomAssignIdx !== -1) {
            lodgingSheet.getRange(foundLodgRowIndex, roomAssignIdx + 1).setValue("");
            if (bedSpotIdx !== -1) lodgingSheet.getRange(foundLodgRowIndex, bedSpotIdx + 1).setValue("");
            if (lodgNotesIdx !== -1) {
              const releaseNote = `[Cancelled on ${tsShort} — Previously assigned to: ${prevRoom}${prevBed ? " (" + prevBed + ")" : ""}]`;
              lodgingSheet.getRange(foundLodgRowIndex, lodgNotesIdx + 1).setValue(prevNotes ? `${releaseNote} ${prevNotes}` : releaseNote);
            }
          }
          lodgingSheet.getRange(foundLodgRowIndex, 1, 1, lodgingSheet.getLastColumn())
                      .setFontLine("line-through")
                      .setBackground("#f4cccc")
                      .setFontColor("#666666");
          changeLogEntries.push({
            participantName: fullParticipantName,
            email: emailRecipient,
            category: "Lodging Cancelled",
            summary: "Registration rejected/cancelled (Medical Consent = No).",
            impactedAssignment: prevRoom ? `⚠️ Room Released: ${prevRoom}${prevBed ? " (" + prevBed + ")" : ""}` : "No room assigned"
          });
        }
      } else if (needsLodging) {
        const newLodgRowData = [];
        for (let i = 0; i < lodgAutoColCount; i++) {
          const lHeader = lodgHeaders[i];
          if (lHeader === "Status") {
            newLodgRowData.push(isWaitlisted ? "WAITLISTED" : "Active");
            continue;
          }
          let mappedValue = "";
          if (lHeader === "First Name") mappedValue = firstName;
          else if (lHeader === "Last Name") mappedValue = lastName;
          else if (lHeader === "Email") mappedValue = emailRecipient;
          else if (lHeader === "Phone") mappedValue = phone;
          else {
            for (const respHeader in responses) {
              let hLower = respHeader.toLowerCase();
              let val = responses[respHeader][0] || "";
              if (lHeader === "Gender" && hLower.startsWith("gender")) mappedValue = val;
              else if (lHeader === "Age" && (hLower === "age" || (hLower.startsWith("age") && !hLower.includes("group")))) mappedValue = val;
              else if (lHeader === "Parent/Guardian" && hLower.includes("parent/guardian") && !hLower.includes("signature")) mappedValue = val;
              else if (lHeader === "Grade" && hLower.startsWith("grade")) mappedValue = val;
              else if (lHeader === "Age Group" && hLower.includes("age group")) mappedValue = val;
              else if (lHeader === "Local Church/Place of Worship" && (hLower.includes("local church") || hLower.includes("fellowship"))) mappedValue = val;
              else if (lHeader === "Staying at Host Church?" && isStayingAtChurchField(respHeader)) mappedValue = val;
              else if (lHeader === "Arrival Date" && (hLower.includes("arrival date") || hLower.includes("抵達日期"))) mappedValue = val;
              else if (lHeader === "Departure Date" && (hLower.includes("departure date") || hLower.includes("出發日期"))) mappedValue = val;
              else if (lHeader === "Lodging Before" && hLower.includes("lodging before")) mappedValue = val;
              else if (lHeader === "Lodging After" && hLower.includes("lodging after")) mappedValue = val;
              else if (lHeader === "Exact Lodging Dates" && (hLower.includes("exact dates") || hLower.includes("exact lodging dates"))) mappedValue = val;
              else if (lHeader === "Sleeping Bag/Pillow" && (hLower.includes("sleeping bag") || hLower.includes("pillow"))) mappedValue = val;
              else if (lHeader === "Sleep Preferences & Habits" && hLower.includes("sleep preferences")) mappedValue = val;
              else if (lHeader === "Other Special Needs" && hLower.includes("other special needs")) mappedValue = val;
            }
          }
          const isPhoneCol = (lHeader === "Phone");
          newLodgRowData.push(formatSheetTextValue(mappedValue, isPhoneCol));
        }

        let lodgStatus = isWaitlisted ? "WAITLISTED" : "Active";
        if (foundLodgRowIndex !== -1 && statusIdx !== -1) {
          const oldRow = lodgData[foundLodgRowIndex - 1];
          const watchHeaders = ["Arrival Date", "Departure Date", "Lodging Before", "Lodging After", "Exact Lodging Dates", "Sleeping Bag/Pillow", "Sleep Preferences & Habits", "Other Special Needs"];
          let changed = false;
          const changedDiffs = [];
          for (const wh of watchHeaders) {
            const idx = lodgHeaders.indexOf(wh);
            if (idx !== -1 && idx < lodgAutoColCount) {
              const oldValStr = String(oldRow[idx] || "").trim();
              const newValStr = String(newLodgRowData[idx] || "").trim();
              if (oldValStr !== newValStr) {
                changed = true;
                changedDiffs.push(`${wh}: "${oldValStr || "None"}" → "${newValStr || "None"}"`);
              }
            }
          }
          const prevRoom = roomAssignIdx !== -1 ? String(oldRow[roomAssignIdx] || "").trim() : "";
          const prevBed = bedSpotIdx !== -1 ? String(oldRow[bedSpotIdx] || "").trim() : "";

          if (isWaitlisted) {
            lodgStatus = "WAITLISTED";
          } else if (oldRow[statusIdx] === "CANCELLED" || oldRow[statusIdx] === "WAITLISTED") {
            lodgStatus = "Active";
            if (oldRow[statusIdx] === "CANCELLED") {
              changeLogEntries.push({
                participantName: fullParticipantName,
                email: emailRecipient,
                category: "Lodging Re-Requested",
                summary: "Participant switched back to requesting Host Church Lodging.",
                impactedAssignment: "Needs Room Assignment"
              });
            }
          } else if (changed) {
            lodgStatus = "UPDATED";
            changeLogEntries.push({
              participantName: fullParticipantName,
              email: emailRecipient,
              category: "Lodging Updated",
              summary: changedDiffs.join("; "),
              impactedAssignment: prevRoom ? `Assigned Room: ${prevRoom}${prevBed ? " (" + prevBed + ")" : ""}` : "Unassigned"
            });
          } else {
            lodgStatus = oldRow[statusIdx] || "Active";
          }
        } else if (isEdit) {
          changeLogEntries.push({
            participantName: fullParticipantName,
            email: emailRecipient,
            category: "Lodging Added",
            summary: `Switched from Self-Arranged to Host Church Lodging (${stayingVal || "Yes"}).`,
            impactedAssignment: "Needs Room Assignment"
          });
        }
        if (statusIdx !== -1 && statusIdx < lodgAutoColCount) {
          newLodgRowData[statusIdx] = lodgStatus;
        }

        if (foundLodgRowIndex !== -1) {
          lodgingSheet.getRange(foundLodgRowIndex, 1, 1, lodgAutoColCount).setValues([newLodgRowData]);
          const isCancelled = statusIdx !== -1 && lodgData[foundLodgRowIndex - 1][statusIdx] === "CANCELLED";
          const isUpdated = lodgStatus === "UPDATED";
          const isWait = lodgStatus === "WAITLISTED";
          lodgingSheet.getRange(foundLodgRowIndex, 1, 1, lodgingSheet.getLastColumn())
                      .setFontLine(isWait ? "none" : (isCancelled ? "none" : null))
                      .setBackground(isWait ? "#fff7e0" : (isUpdated ? "#fff2cc" : null))
                      .setFontColor(isWait ? "#b06000" : (isUpdated ? "#b45f06" : null));
        } else {
          const manualColCount = lodgHeaders.length - lodgAutoColCount;
          const manualPadding = new Array(manualColCount).fill("");
          const bldgOffset = lodgHeaders.indexOf("Building") - lodgAutoColCount;
          if (bldgOffset >= 0 && bldgOffset < manualPadding.length) {
            manualPadding[bldgOffset] = getBuildingLookupFormula();
          }
          lodgingSheet.appendRow([...newLodgRowData, ...manualPadding]);
          if (lodgStatus === "WAITLISTED") {
            const lastRow = lodgingSheet.getLastRow();
            lodgingSheet.getRange(lastRow, 1, 1, lodgingSheet.getLastColumn())
                        .setBackground("#fff7e0")
                        .setFontColor("#b06000");
          }
        }
      } else if (foundLodgRowIndex !== -1 && statusIdx !== -1 && lodgData[foundLodgRowIndex - 1][statusIdx] !== "CANCELLED") {
        // Enhancement B & C: Participant switched from Host Church Lodging to Self-Arranged
        const oldRow = lodgData[foundLodgRowIndex - 1];
        const prevRoom = roomAssignIdx !== -1 ? String(oldRow[roomAssignIdx] || "").trim() : "";
        const prevBed = bedSpotIdx !== -1 ? String(oldRow[bedSpotIdx] || "").trim() : "";
        const prevNotes = lodgNotesIdx !== -1 ? String(oldRow[lodgNotesIdx] || "").trim() : "";
        const tsShort = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "MM/dd");

        lodgingSheet.getRange(foundLodgRowIndex, statusIdx + 1).setValue("CANCELLED");
        if (prevRoom && roomAssignIdx !== -1) {
          // Clear Room Assignment & Bed/Spot so dropdown is clean and record previous room in Lodging Notes
          lodgingSheet.getRange(foundLodgRowIndex, roomAssignIdx + 1).setValue("");
          if (bedSpotIdx !== -1) lodgingSheet.getRange(foundLodgRowIndex, bedSpotIdx + 1).setValue("");
          if (lodgNotesIdx !== -1) {
            const releaseNote = `[Cancelled Church Lodging on ${tsShort} — Previously assigned to: ${prevRoom}${prevBed ? " (" + prevBed + ")" : ""}]`;
            lodgingSheet.getRange(foundLodgRowIndex, lodgNotesIdx + 1).setValue(prevNotes ? `${releaseNote} ${prevNotes}` : releaseNote);
          }
        } else if (lodgNotesIdx !== -1) {
          const releaseNote = `[Switched to Self-Arranged Lodging on ${tsShort}]`;
          if (!prevNotes.includes(releaseNote)) {
            lodgingSheet.getRange(foundLodgRowIndex, lodgNotesIdx + 1).setValue(prevNotes ? `${releaseNote} ${prevNotes}` : releaseNote);
          }
        }
        lodgingSheet.getRange(foundLodgRowIndex, 1, 1, lodgingSheet.getLastColumn())
                    .setFontLine("line-through")
                    .setBackground("#f4cccc")
                    .setFontColor("#666666");
        changeLogEntries.push({
          participantName: fullParticipantName,
          email: emailRecipient,
          category: "Lodging Cancelled",
          summary: `Switched from Host Church Lodging to "${stayingVal || "Self-Arranged Lodging"}".`,
          impactedAssignment: prevRoom ? `⚠️ Room Released: ${prevRoom}${prevBed ? " (" + prevBed + ")" : ""}` : "No room was assigned yet"
        });
      }

      if (lodgingSheet.getLastRow() > 1) {
        lodgingSheet.getRange(2, 1, lodgingSheet.getLastRow() - 1, lodgingSheet.getLastColumn())
                    .sort([{column: 2, ascending: true}]);
      }
    }

    // Printable Check-In Sheet Update
    const checkInSheet = responseSs.getSheetByName("Check-In");
    if (checkInSheet) {
      const ciData = checkInSheet.getDataRange().getValues();
      let foundCiRow = -1;
      for (let i = 1; i < ciData.length; i++) {
        // Col 4 = First Name (idx 3), Col 3 = Last Name (idx 2), Col 10 = Email (idx 9)
        if (matchesParticipantRecord(ciData[i][3], ciData[i][2], ciData[i][9], firstName, lastName, emailRecipient)) {
          foundCiRow = i + 1;
          break;
        }
      }
      const arrivalSummary = buildArrivalSummaryText(arrDetails, arrDate, arrTime, exactLodgingDatesVal, lodgingBeforeVal, isRejected);
      if (foundCiRow !== -1) {
        // Update Columns C..F (Last Name, First Name, Local Church, Arrival Date & Mode) and Col J (Email) while preserving Checkboxes (A, B), Formulas (G, H), and Notes (I)
        checkInSheet.getRange(foundCiRow, 3, 1, 4).setValues([[lastName, firstName, localChurchVal, arrivalSummary]]);
        checkInSheet.getRange(foundCiRow, 10).setValue(emailRecipient);
        if (isRejected) {
          checkInSheet.getRange(foundCiRow, 1, 1, 10).setFontLine("line-through").setBackground("#f4cccc").setFontColor("#666666");
        }
      } else if (!isRejected && !isWaitlisted) {
        const cbRule = SpreadsheetApp.newDataValidation().requireCheckbox().build();
        checkInSheet.appendRow([
          false,
          false,
          lastName,
          firstName,
          localChurchVal,
          arrivalSummary,
          getCheckInRoomLookupFormula(),
          getCheckInGroupLookupFormula(),
          "",
          emailRecipient
        ]);
        const newCiRow = checkInSheet.getLastRow();
        checkInSheet.getRange(newCiRow, 1, 1, 2).setDataValidation(cbRule).setHorizontalAlignment("center");
      }
      if (checkInSheet.getLastRow() > 1) {
        checkInSheet.getRange(2, 1, checkInSheet.getLastRow() - 1, checkInSheet.getLastColumn())
                    .sort([{column: 3, ascending: true}, {column: 4, ascending: true}]);
      }
    }

    // Record any registration changes to Change Log (Enhancement C)
    if (changeLogEntries.length > 0) {
      logRegistrationChanges(responseSs, changeLogEntries);
    }

    // Public transport sync only for confirmed, non-rejected registrants
    if (!isRejected && !isWaitlisted) {
      try {
        if (typeof getTransportationSettings === "function" && typeof syncTransportation === "function") {
          const isFlightArr = arrDetails && arrDetails.toLowerCase().includes("flight");
          const isTrainArr = arrDetails && (arrDetails.toLowerCase().includes("train") || arrDetails.toLowerCase().includes("bus"));
          const isFlightDep = depDetails && depDetails.toLowerCase().includes("flight");
          const isTrainDep = depDetails && (depDetails.toLowerCase().includes("train") || depDetails.toLowerCase().includes("bus"));
          const needsTransport = isFlightArr || isTrainArr || isFlightDep || isTrainDep;

          if (needsTransport) {
            const tSettings = getTransportationSettings(responseSs);
            if (tSettings && tSettings.publicTransportSheetId) {
              syncTransportation(responseSs, {
                isLightweight: true,
                lockTimeoutMs: 3000,
                failSilentlyOnLock: true
              });
            }
          }
        }
      } catch (tErr) {
        Logger.log("Automated public transportation sync deferred/skipped: " + tErr.message);
      }
    }

    SpreadsheetApp.flush();
  } catch (err) {
    Logger.log("Error in masterRespondToRegistration sheet processing: " + err.message);
  } finally {
    if (lock.hasLock()) {
      lock.releaseLock();
    }
  }

  // ----------------------------------------------------
  // Outside Lock: Fetch edit response URL and send email
  // ----------------------------------------------------
  try {
    const rawEventName = (settings.EventName || "USGA Event").trim();
    // Strip trailing "Registration" or "Registration Form" to obtain the core event name
    const cleanEventName = rawEventName.replace(/\s+(?:registration(?:\s+form)?|form)$/i, "").trim() || rawEventName;
    // Ensure "Registration" is appended exactly once for confirmation/waitlist subject lines
    const eventRegTitle = /\bregistration$/i.test(rawEventName) ? rawEventName : `${cleanEventName} Registration`;

    let subject = isEdit ? `Update Confirmation: ${eventRegTitle}` : `Confirmation: ${eventRegTitle}`;
    if (isRejected) {
      subject = `Registration Not Accepted for ${cleanEventName}`;
    } else if (isWaitlisted) {
      subject = isEdit ? `Update Waitlist: ${eventRegTitle}` : `Waitlist: ${eventRegTitle}`;
    }

    const commonStyles = `style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.6; color: #2c3e50;"`;
    const signature = `<p ${commonStyles}>In Christ,<br><span style="color: #2980b9; font-weight: bold;">${settings.OrgName}</span></p>`;

    let logoBlob = null;
    let logoHtml = "";
    try {
      const logoId = PropertiesService.getScriptProperties().getProperty('ORGANIZATION_LOGO_ID') || "1KltAMA0tXmJeeam2pg_omUjMvD5_un-d";
      logoBlob = DriveApp.getFileById(logoId).getBlob();
      logoHtml = `<img src="cid:usgaLogo" alt="${settings.OrgName} Logo" style="max-width: 150px; height: auto; margin-bottom: 20px;">`;
    } catch (err) {
      Logger.log("Could not load logo: " + err.message);
    }

    const rejectionContent = `
      <h2 style="color: #c0392b;">Registration Not Accepted</h2>
      <p>Thank you for your interest in the <strong>${cleanEventName}</strong>.</p>
      <p>However, because you selected <strong>'No'</strong> for the <em>Medical Consent and Liability Release</em>, we cannot process your registration at this time.</p>
      <p>Participation requires a signed release for safety and insurance purposes. If this was a mistake, please resubmit the form or contact the coordinators.</p>`;

    const editNotice = isEdit ? `<p><em style="color: #e67e22;"><strong>Note:</strong> This is an update to your existing registration.</em></p>` : "";
    const successContent = `
      ${editNotice}
      <p>Hallelujah! This email confirms that we have successfully received your registration for the <strong>${cleanEventName}</strong>.</p>
      <p>We look forward to seeing you! Keep an eye on your inbox for further updates regarding schedules and logistics.</p>`;

    const waitlistContent = `
      <h2 style="color: #e67e22;">You're on the Waitlist</h2>
      <p>Thank you for your interest in the <strong>${cleanEventName}</strong>.</p>
      <p>At this time, we have reached the maximum capacity of <strong>${maxAttendees}</strong> attendees for this event, so your registration has been placed on the waitlist.</p>
      <p>If a spot opens up, the coordinators will contact you directly to confirm your attendance. Thank you for your patience and understanding!</p>`;

    let bodyContent = successContent;
    if (isRejected) bodyContent = rejectionContent;
    else if (isWaitlisted) bodyContent = waitlistContent;

    // Fast-path: Check trigger event object directly
    if (e && e.response && typeof e.response.getEditResponseUrl === 'function') {
      try {
        editResponseUrl = e.response.getEditResponseUrl();
      } catch (evtErr) {
        Logger.log("Could not read editResponseUrl directly from event object: " + evtErr.message);
      }
    }

    let form = null;
    if (!editResponseUrl) {
      try {
        const formUrl = responseSs.getFormUrl();
        form = FormApp.openByUrl(formUrl);
        
        // Pre-index item titles once to eliminate N*M RPC calls
        const itemTitleMap = new Map();
        form.getItems().forEach(it => {
          itemTitleMap.set(it.getId(), it.getTitle().toLowerCase());
        });

        const formResponses = form.getResponses();
        const searchLimit = Math.max(0, formResponses.length - 15);
        for (let i = formResponses.length - 1; i >= searchLimit; i--) {
          const formResponse = formResponses[i];
          const formEmail = formResponse.getRespondentEmail() || "";
          let typedEmail = "";
          let respFirstName = "";
          let respLastName = "";
          
          const itemResponses = formResponse.getItemResponses();
          for (let j = 0; j < itemResponses.length; j++) {
            const it = itemResponses[j].getItem();
            const itemTitle = itemTitleMap.get(it.getId()) || it.getTitle().toLowerCase();
            const respVal = String(itemResponses[j].getResponse() || "").trim();
            if (itemTitle.includes("email") && !itemTitle.includes("minor")) {
              typedEmail = respVal;
            }
            if (itemTitle.includes("first name")) {
              respFirstName = respVal;
            }
            if (itemTitle.includes("last name")) {
              respLastName = respVal;
            }
          }
          
          const emailMatches = (formEmail && formEmail.toLowerCase() === emailRecipient.toLowerCase()) || 
                               (typedEmail && typedEmail.toLowerCase() === emailRecipient.toLowerCase());
          const nameMatches = (!respFirstName || !firstName || respFirstName.toLowerCase() === firstName.toLowerCase()) &&
                              (!respLastName || !lastName || respLastName.toLowerCase() === lastName.toLowerCase());

          if (emailMatches && nameMatches) {
            editResponseUrl = formResponse.getEditResponseUrl();
            break; 
          }
        }
      } catch (e) {
        Logger.log("Could not open form or fetch edit URL: " + e);
      }
    }
    
    let editButtonHtml = "";
    if (editResponseUrl && !isRejected) {
       editButtonHtml = `
         <div style="margin: 25px 0; text-align: center;">
           <a href="${editResponseUrl}" style="background-color: #2980b9; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 4px; font-weight: bold; display: inline-block;">
             Edit Your Registration
           </a>
         </div>
       `;
    }

    let responseSummaryHtml = editButtonHtml + `
      <div style="margin-top: 30px; padding: 20px; background-color: #f9f9f9; border-left: 4px solid #2980b9; border-radius: 4px;">
        <h3 style="margin-top: 0; color: #2c3e50; font-size: 16px;">Your Submission Details:</h3>
        <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
    `;

    if (form) {
      if (responses["Email Address"] && responses["Email Address"][0]) {
        responseSummaryHtml += `
            <tr>
              <td style="padding: 8px 0; border-bottom: 1px solid #eaeaea; width: 45%; color: #7f8c8d; vertical-align: top; padding-right: 15px;"><strong>Email Address</strong></td>
              <td style="padding: 8px 0; border-bottom: 1px solid #eaeaea; color: #2c3e50; vertical-align: top;">${responses["Email Address"][0]}</td>
            </tr>
        `;
      }

      const items = form.getItems();
      let currentSectionTitle = "";
      let currentSectionHelpText = "";

      items.forEach(item => {
        const type = item.getType();
        const title = item.getTitle();
        
        if (type === FormApp.ItemType.SECTION_HEADER || type === FormApp.ItemType.PAGE_BREAK) {
          currentSectionTitle = title;
          currentSectionHelpText = item.getHelpText();
          return; 
        }
        
        if (responses[title] && responses[title][0]) {
          const answer = responses[title][0];
          const safeHeader = title.replace(/</g, "&lt;").replace(/>/g, "&gt;");
          const safeAnswer = String(answer).replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
          
          if (title.includes("Consent") && (currentSectionTitle.includes("Medical Consent") || currentSectionTitle.includes("Media Release"))) {
              const safeHelpText = currentSectionHelpText.replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
              responseSummaryHtml += `
                <tr>
                  <td colspan="2" style="padding: 15px 0 5px 0; border-bottom: none; color: #2c3e50; font-size: 12px; font-style: italic;">
                    <strong>${currentSectionTitle}</strong><br>
                    ${safeHelpText}
                  </td>
                </tr>
              `;
          }

          responseSummaryHtml += `
            <tr>
              <td style="padding: 8px 0; border-bottom: 1px solid #eaeaea; width: 45%; color: #7f8c8d; vertical-align: top; padding-right: 15px;"><strong>${safeHeader}</strong></td>
              <td style="padding: 8px 0; border-bottom: 1px solid #eaeaea; color: #2c3e50; vertical-align: top;">${safeAnswer}</td>
            </tr>
          `;
        }
      });
    } else {
      const ignoredHeaders = ["Timestamp", "Email Address"];
      for (let header in responses) {
        if (ignoredHeaders.includes(header)) continue;
        const answer = responses[header][0];
        if (answer) {
          const safeHeader = header.replace(/</g, "&lt;").replace(/>/g, "&gt;");
          const safeAnswer = String(answer).replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>");
          responseSummaryHtml += `
            <tr>
              <td style="padding: 8px 0; border-bottom: 1px solid #eaeaea; width: 45%; color: #7f8c8d; vertical-align: top; padding-right: 15px;"><strong>${safeHeader}</strong></td>
              <td style="padding: 8px 0; border-bottom: 1px solid #eaeaea; color: #2c3e50; vertical-align: top;">${safeAnswer}</td>
            </tr>
          `;
        }
      }
    }
    
    responseSummaryHtml += `</table></div>`;

    const htmlBody = `
      <div ${commonStyles}>
        ${logoHtml}
        <p>Hi ${firstName},</p>
        ${bodyContent}
        ${responseSummaryHtml}
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;">
        ${signature}
      </div>`;

    let statusText = "";
    const timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "MM/dd/yyyy HH:mm:ss");

    const remainingQuota = MailApp.getRemainingDailyQuota();
    if (remainingQuota < 1) {
      Logger.log("WARNING: Daily email quota reached (0 remaining). Confirmation email deferred.");
      statusText = `Quota Exceeded - Pending Dispatch (${timestamp})`;
      if (sheet && row > 0 && statusColIndex > 0) {
        sheet.getRange(row, statusColIndex).setValue(statusText);
      }
      return;
    }
    
    try {
      let gmailOptions = {
        from: settings.ContactEmail,
        name: settings.OrgName,
        replyTo: settings.ContactEmail,
        htmlBody: htmlBody
      };
      if (logoBlob) gmailOptions.inlineImages = { usgaLogo: logoBlob };
      
      GmailApp.sendEmail(emailRecipient, subject, "", gmailOptions);
      if (isRejected) {
        statusText = `Rejected Sent (${timestamp})`;
      } else if (isWaitlisted) {
        statusText = `Waitlist Sent (${timestamp})`;
      } else {
        statusText = `Confirmation Sent (${timestamp})`;
      }
      
    } catch (err) {
      const gErr = err.message || String(err);
      Logger.log("GmailApp send failed, trying MailApp fallback: " + gErr);
      try {
        let mailOptions = {
          to: emailRecipient,
          subject: subject,
          htmlBody: htmlBody,
          name: settings.OrgName,
          replyTo: settings.ContactEmail
        };
        if (logoBlob) mailOptions.inlineImages = { usgaLogo: logoBlob };
        
        MailApp.sendEmail(mailOptions);
        if (isRejected) {
          statusText = `Rejected Sent [Fallback MailApp] (${timestamp})`;
        } else if (isWaitlisted) {
          statusText = `Waitlist Sent [Fallback MailApp] (${timestamp})`;
        } else {
          statusText = `Confirmation Sent [Fallback MailApp] (${timestamp})`;
        }
      } catch (fallbackErr) {
        const mErr = fallbackErr.message || String(fallbackErr);
        Logger.log("MailApp fallback also failed: " + mErr);
        statusText = `Delivery Failed: ${mErr.substring(0, 80)} (${timestamp})`;
      }
    }

    if (sheet && row > 0 && statusColIndex > 0) {
      sheet.getRange(row, statusColIndex).setValue(statusText);
    }
  } catch (outerErr) {
    Logger.log("masterRespondToRegistration post-processing error: " + outerErr.message);
  }
}

function testEmailVersions() {
  const testEmail = "david.liou@tjc.org";
  const testName = "Test User";

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let settings = {
    EventName: "Sample USGA Event",
    OrgName: "USGA",
    ContactEmail: "us.events@tjc.org"
  };
  const settingsSheet = ss.getSheetByName("Settings");
  if (settingsSheet) {
    const settingsData = settingsSheet.getRange("A2:B4").getValues();
    settingsData.forEach(row => { settings[row[0]] = row[1]; });
  }

  const rawEventName = (settings.EventName || "Sample USGA Event").trim();
  const cleanEventName = rawEventName.replace(/\s+(?:registration(?:\s+form)?|form)$/i, "").trim() || rawEventName;

  let logoBlob = null;
  let logoHtml = "";
  try {
    const logoId = PropertiesService.getScriptProperties().getProperty('ORGANIZATION_LOGO_ID') || "1KltAMA0tXmJeeam2pg_omUjMvD5_un-d";
    logoBlob = DriveApp.getFileById(logoId).getBlob();
    logoHtml = `<img src="cid:usgaLogo" alt="${settings.OrgName} Logo" style="max-width: 150px; height: auto; margin-bottom: 20px;">`;
  } catch (e) {
    Logger.log("Could not load logo: " + e.message);
  }

  const commonStyles = `style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; line-height: 1.6; color: #2c3e50;"`;
  const signature = `<p ${commonStyles}>In Christ,<br><span style="color: #2980b9; font-weight: bold;">${settings.OrgName}</span></p>`;

  const rejectionContent = `
    <h2 style="color: #c0392b;">Registration Not Processed</h2>
    <p>Thank you for your interest in the <strong>${cleanEventName}</strong>.</p>
    <p>However, because you selected <strong>'No'</strong> for the <u>Medical Consent and Liability Release</u>, we are unable to process your registration at this time.</p>
    <p>For safety and insurance purposes, participation requires this signed release. If this was a mistake, please resubmit the form or contact the coordinators.</p>`;

  const successContent = `
    <p>Hallelujah! This email confirms that we have successfully received your registration for the <strong>${cleanEventName}</strong>.</p>
    <p>We look forward to seeing you! Keep an eye on your inbox for further updates regarding schedules and travel.</p>`;

  const waitlistContent = `
    <h2 style="color: #e67e22;">You're on the Waitlist</h2>
    <p>Thank you for your interest in the <strong>${cleanEventName}</strong>.</p>
    <p>At this time, we have reached the maximum capacity of attendees for this event, so your registration has been placed on the waitlist.</p>
    <p>If a spot opens up, the coordinators will contact you directly to confirm your attendance. Thank you for your patience and understanding!</p>`;

  let successOptions = {
    name: settings.OrgName,
    htmlBody: `<div ${commonStyles}>${logoHtml}<p>Hi ${testName},</p>${successContent}<hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;">${signature}</div>`
  };
  
  if (logoBlob) successOptions.inlineImages = { usgaLogo: logoBlob };
  
  try {
    successOptions.from = "us.events@tjc.org";
    GmailApp.sendEmail(testEmail, `TEST: Confirmation for ${cleanEventName}`, "", successOptions);
  } catch (err) {
    delete successOptions.from;
    successOptions.to = testEmail;
    successOptions.subject = `TEST: Confirmation for ${cleanEventName}`;
    MailApp.sendEmail(successOptions);
  }

  let rejectionOptions = {
    name: settings.OrgName,
    htmlBody: `<div ${commonStyles}>${logoHtml}<p>Hi ${testName},</p>${rejectionContent}<hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;">${signature}</div>`
  };
  
  if (logoBlob) rejectionOptions.inlineImages = { usgaLogo: logoBlob };
  
  try {
    rejectionOptions.from = "us.events@tjc.org";
    GmailApp.sendEmail(testEmail, `TEST: Registration Not Processed for ${cleanEventName}`, "", rejectionOptions);
  } catch (err) {
    delete rejectionOptions.from;
    rejectionOptions.to = testEmail;
    rejectionOptions.subject = `TEST: Registration Not Processed for ${cleanEventName}`;
    MailApp.sendEmail(rejectionOptions);
  }

  let waitlistOptions = {
    name: settings.OrgName,
    htmlBody: `<div ${commonStyles}>${logoHtml}<p>Hi ${testName},</p>${waitlistContent}<hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;">${signature}</div>`
  };
  
  if (logoBlob) waitlistOptions.inlineImages = { usgaLogo: logoBlob };
  
  try {
    waitlistOptions.from = "us.events@tjc.org";
    GmailApp.sendEmail(testEmail, `TEST: Waitlist for ${cleanEventName}`, "", waitlistOptions);
  } catch (err) {
    delete waitlistOptions.from;
    waitlistOptions.to = testEmail;
    waitlistOptions.subject = `TEST: Waitlist for ${cleanEventName}`;
    MailApp.sendEmail(waitlistOptions);
  }

  Logger.log("Test emails sent to " + testEmail);
}

function appendAuditLog(ss, payload, form, responseSs, targetFolder) {
  try {
    let logSheet = ss.getSheetByName("System Log");
    let headers = [];
    if (!logSheet) {
      logSheet = ss.insertSheet("System Log");
      headers = ["Timestamp", "Template Name", "Event Year", "Coordinator", "Event Title", "Send-As Mailbox", "Form URL", "Response Sheet URL", "Drive Folder URL", "Fields Included", "Archive Status", "Registration Open", "Registration Close", "Event Start Date", "Event End Date"];
      logSheet.appendRow(headers);
      logSheet.getRange("A1:N1").setFontWeight("bold").setBackground("#f3f3f3");
      logSheet.setFrozenRows(1);
    } else {
      headers = logSheet.getRange(1, 1, 1, logSheet.getLastColumn()).getValues()[0];
      if (headers.indexOf("Template Name") === -1) {
        logSheet.insertColumnAfter(1);
        logSheet.getRange("B1").setValue("Template Name");
        headers = logSheet.getRange(1, 1, 1, logSheet.getLastColumn()).getValues()[0];
      }
      if (headers.indexOf("Event Year") === -1) {
        logSheet.insertColumnAfter(2); 
        logSheet.getRange("C1").setValue("Event Year");
        headers = logSheet.getRange(1, 1, 1, logSheet.getLastColumn()).getValues()[0];
      }
      if (headers.indexOf("Drive Folder URL") === -1) {
        const respIdx = headers.indexOf("Response Sheet URL");
        if (respIdx !== -1) {
          logSheet.insertColumnAfter(respIdx + 1);
          logSheet.getRange(1, respIdx + 2).setValue("Drive Folder URL");
        } else {
          logSheet.insertColumnAfter(headers.length);
          logSheet.getRange(1, headers.length + 1).setValue("Drive Folder URL");
        }
        headers = logSheet.getRange(1, 1, 1, logSheet.getLastColumn()).getValues()[0];
      }
      const requiredNewHeaders = ["Archive Status", "Registration Open", "Registration Close", "Event Start Date", "Event End Date"];
      requiredNewHeaders.forEach(reqH => {
        if (headers.indexOf(reqH) === -1) {
          logSheet.insertColumnAfter(headers.length);
          logSheet.getRange(1, headers.length + 1).setValue(reqH);
          headers.push(reqH);
        }
      });
      logSheet.getRange(1, 1, 1, headers.length).setFontWeight("bold").setBackground("#f3f3f3");
    }

    const timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "MM/dd/yyyy HH:mm:ss");
    const coordinator = payload.coordinatorEmail || Session.getActiveUser().getEmail();
    const templateName = payload.eventDetails.templateName || "Unknown Template";
    const eventYear = payload.eventDetails.year || "";
    const eventTitle = payload.eventDetails.title;
    const sendAs = payload.eventDetails.contactEmail;
    const fieldNames = payload.selectedFields.map(f => f.name).join(", ");

    const rowData = new Array(headers.length).fill("");
    rowData[headers.indexOf("Timestamp")] = timestamp;
    rowData[headers.indexOf("Template Name")] = templateName;
    rowData[headers.indexOf("Event Year")] = eventYear;
    rowData[headers.indexOf("Coordinator")] = coordinator;
    rowData[headers.indexOf("Event Title")] = eventTitle;
    rowData[headers.indexOf("Send-As Mailbox")] = sendAs;
    rowData[headers.indexOf("Form URL")] = form.getPublishedUrl();
    rowData[headers.indexOf("Response Sheet URL")] = responseSs.getUrl();
    if (headers.indexOf("Drive Folder URL") !== -1) {
      rowData[headers.indexOf("Drive Folder URL")] = targetFolder ? targetFolder.getUrl() : "";
    }
    rowData[headers.indexOf("Fields Included")] = fieldNames;
    if (headers.indexOf("Archive Status") !== -1) {
      rowData[headers.indexOf("Archive Status")] = "";
    }
    if (headers.indexOf("Registration Open") !== -1) {
      rowData[headers.indexOf("Registration Open")] = formatLogDate(payload.eventDetails.regStartDate);
    }
    if (headers.indexOf("Registration Close") !== -1) {
      rowData[headers.indexOf("Registration Close")] = formatLogDate(payload.eventDetails.regEndDate);
    }
    if (headers.indexOf("Event Start Date") !== -1) {
      rowData[headers.indexOf("Event Start Date")] = formatLogDate(payload.eventDetails.startDate);
    }
    if (headers.indexOf("Event End Date") !== -1) {
      rowData[headers.indexOf("Event End Date")] = formatLogDate(payload.eventDetails.endDate);
    }

    logSheet.appendRow(rowData);
  } catch(e) {
    Logger.log("Failed to write to System Log: " + e.message);
  }
}

// =======================================================================
// SYSTEM MAINTENANCE
// =======================================================================

function cleanupDeadTriggers() {
  const ui = SpreadsheetApp.getUi();
  const triggers = ScriptApp.getProjectTriggers();
  let deletedCount = 0;
  let activeCount = 0;
  let cronCount = 0;
  let dashCronCount = 0;
  let transportCronCount = 0;
  
  for (let i = 0; i < triggers.length; i++) {
    const trigger = triggers[i];
    const handler = trigger.getHandlerFunction();
    if (handler === 'masterFormLifecycleCron') {
      cronCount++;
      if (cronCount > 1) {
        ScriptApp.deleteTrigger(trigger);
        deletedCount++;
        continue;
      }
    } else if (handler === 'refreshMasterEventDashboard') {
      dashCronCount++;
      if (dashCronCount > 1) {
        ScriptApp.deleteTrigger(trigger);
        deletedCount++;
        continue;
      }
    } else if (handler === 'backgroundTransportationSync') {
      transportCronCount++;
      if (transportCronCount > 1) {
        ScriptApp.deleteTrigger(trigger);
        deletedCount++;
        continue;
      }
    }
    const sourceId = trigger.getTriggerSourceId();
    if (sourceId) {
      try {
        SpreadsheetApp.openById(sourceId);
        activeCount++;
      } catch (e) {
        ScriptApp.deleteTrigger(trigger);
        deletedCount++;
      }
    }
  }
  
  ui.alert('Trigger Cleanup Complete', 
    `Deleted ${deletedCount} dead/duplicate triggers.\nThere are ${activeCount} active event triggers remaining.`, 
    ui.ButtonSet.OK);
}

function deleteAllTriggers() {
  const ui = SpreadsheetApp.getUi();
  const response = ui.alert('WARNING: Delete ALL Triggers?', 
    'This will delete ALL email automation triggers for EVERY form you have generated so far and clear monitored event records. Only do this if you are testing and want a fresh start. Continue?', 
    ui.ButtonSet.YES_NO);
    
  if (response !== ui.Button.YES) return;

  const triggers = ScriptApp.getProjectTriggers();
  for (let i = 0; i < triggers.length; i++) {
    ScriptApp.deleteTrigger(triggers[i]);
  }
  
  PropertiesService.getScriptProperties().deleteProperty('FormsToMonitor');

  ui.alert('Success', `Deleted all ${triggers.length} triggers and cleared monitored events. You can now generate new forms.`, ui.ButtonSet.OK);
}

// =======================================================================
// INITIAL SETUP FUNCTIONS
// =======================================================================

function runSetup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ui = SpreadsheetApp.getUi();
  
  const response = ui.alert('Setup USGA Configuration', 
    'This will create/overwrite the "Field Dictionary" and "Templates" tabs in this Google Sheet. Continue?', 
    ui.ButtonSet.YES_NO);
    
  if (response !== ui.Button.YES) return;

  setupFieldDictionary(ss);
  setupTemplates(ss);
  try { CacheService.getScriptCache().remove("USGA_CONFIG_DATA_V3"); } catch (e) {}
  setupAirportMapping(ss);
  if (!ss.getSheetByName('Authorized Users')) {
    setupAuthorizedUsersSheet(ss);
  }
  
  ui.alert('Success', 'Configuration sheets have been successfully created!', ui.ButtonSet.OK);
}

function setupAirportMapping(ss) {
  let sheet = ss.getSheetByName('Airport Mapping');
  if (!sheet) {
    sheet = ss.insertSheet('Airport Mapping');
  }
  sheet.clear();

  const data = [
    ['Hosting Church', 'Airport 1', 'Airport 2', 'Airport 3', 'Airport 4', 'Airport 5', 'Region'],
    ['Atlanta', 'ATL', '', '', '', '', 'East'],
    ['Austin', 'AUS', '', '', '', '', 'Central'],
    ['Baldwin Park', 'ONT', 'LAX', 'BUR', 'SNA', 'LGB', 'SWR'],
    ['Boston', 'BOS', '', '', '', '', 'East'],
    ['Brooklyn', 'JFK', 'LGA', 'EWR', '', '', 'East'],
    ['Canoga Park', 'BUR', 'LAX', '', '', '', 'SWR'],
    ['Cerritos', 'LAX', 'BUR', 'LGB', 'SNA', 'ONT', 'SWR'],
    ['Chicago', 'ORD', 'MDW', '', '', '', 'Central'],
    ['Dallas', 'DFW', 'DAL', '', '', '', 'Central'],
    ['Denver', 'DEN', '', '', '', '', 'SWR'],
    ['East Bay', 'OAK', 'SFO', 'SJC', '', '', 'NWR'],
    ['Elizabeth', 'EWR', 'LGA', 'JFK', '', '', 'East'],
    ['Flushing', 'JFK', 'LGA', 'EWR', '', '', 'East'],
    ['Garden Grove', 'SNA', 'LGB', 'LAX', 'ONT', '', 'SWR'],
    ['Glendale', 'BUR', 'LAX', '', '', '', 'SWR'],
    ['Hillsborough', 'EWR', 'TTN', 'PHL', 'JFK', 'LGA', 'East'],
    ['Honolulu', 'HNL', '', '', '', '', 'HI'],
    ['Houston', 'IAH', 'HOU', '', '', '', 'Central'],
    ['Irvine', 'SNA', 'LAX', 'LGB', 'ONT', '', 'SWR'],
    ['Manhattan', 'JFK', 'LGA', 'EWR', '', '', 'East'],
    ['Miami', 'MIA', 'FLL', '', '', '', 'East'],
    ['Ontario', 'ONT', 'LAX', 'SNA', '', '', 'SWR'],
    ['Orlando', 'MCO', 'SFB', '', '', '', 'East'],
    ['Philadelphia', 'PHL', 'EWR', '', '', '', 'East'],
    ['Phoenix', 'PHX', '', '', '', '', 'SWR'],
    ['Portland', 'PDX', '', '', '', '', 'NWR'],
    ['Queens', 'JFK', 'LGA', 'EWR', '', '', 'East'],
    ['Raleigh', 'RDU', '', '', '', '', 'East'],
    ['Sacramento', 'SMF', 'SFO', 'OAK', '', '', 'NWR'],
    ['San Diego', 'SAN', '', '', '', '', 'SWR'],
    ['Pacifica', 'SFO', 'OAK', 'SJC', '', '', 'NWR'],
    ['San Jose', 'SJC', 'SFO', 'OAK', '', '', 'NWR'],
    ['Seattle', 'SEA', '', '', '', '', 'NWR'],
    ['Tampa', 'TPA', '', '', '', '', 'East'],
    ['Washington DC', 'IAD', 'DCA', 'BWI', '', '', 'East']
  ];

  sheet.getRange(1, 1, data.length, data[0].length).setValues(data);
  sheet.getRange("A1:G1").setFontWeight("bold").setBackground("#d9ead3");
  sheet.setFrozenRows(1);
  sheet.autoResizeColumns(1, 7);
}

function setupFieldDictionary(ss) {
  let sheet = ss.getSheetByName('Field Dictionary');
  if (!sheet) {
    sheet = ss.insertSheet('Field Dictionary');
  }
  sheet.clear();
  
  const data = [
    ['Category', 'Field Name', 'Input Type', 'Required']
  ];
  
  const dictionary = [
    ['Personal & Contact Info', 'First Name', 'Short Answer Text', true],
    ['Personal & Contact Info', 'Last Name', 'Short Answer Text', true],
    ['Personal & Contact Info', 'Other Name / Chinese Name', 'Short Answer Text', false],
    ['Personal & Contact Info', 'Email', 'Short Answer Text', true],
    ['Personal & Contact Info', 'Phone', 'Short Answer Text', true],
    ['Personal & Contact Info', 'Gender', 'Radio', true, 'Male', 'Female'],
    ['Personal & Contact Info', 'Age', 'Short Answer Text', true],
    ['Personal & Contact Info', 'My current age group', 'Radio', true, '12-14', '15-18', '19-25', '26-35', '36-50', '51+'],
    ['Personal & Contact Info', 'Age Group', 'Radio', true, 'J2', 'College', 'Post-College and Above', 'Other'],
    ['Personal & Contact Info', 'Local Church', 'Short Answer Text', true],
    ['Personal & Contact Info', 'Primary Language', 'Radio', true, 'English', 'Mandarin', 'Cantonese', 'Spanish', 'Japanese', 'Korean', 'French', 'German', 'Italian', 'Portuguese', 'Russian', 'Arabic', 'Hindi', 'Bengali', 'Thai', 'Vietnamese', 'Indonesian', 'Tagalog', 'Dutch', 'Polish', 'Turkish', 'Greek', 'Other'],
    ['Personal & Contact Info', 'Secondary Language', 'Dropdown', false, 'None', 'English', 'Mandarin', 'Cantonese', 'Spanish', 'Japanese', 'Korean', 'French', 'German', 'Italian', 'Portuguese', 'Russian', 'Arabic', 'Hindi', 'Bengali', 'Thai', 'Vietnamese', 'Indonesian', 'Tagalog', 'Dutch', 'Polish', 'Turkish', 'Greek', 'Other'],
    ['Personal & Contact Info', 'My language preference', 'Checkboxes', true, 'English', 'Mandarin', 'Cantonese', 'Spanish', 'Japanese', 'Korean', 'French', 'German', 'Italian', 'Portuguese', 'Russian', 'Arabic', 'Hindi', 'Bengali', 'Thai', 'Vietnamese', 'Indonesian', 'Tagalog', 'Dutch', 'Polish', 'Turkish', 'Greek', 'Other'],
    ['Personal & Contact Info', 'I am a baptized member of the True Jesus Church', 'Radio', true, 'Yes', 'No'],
    ['Personal & Contact Info', 'I have received the Holy Spirit', 'Radio', true, 'Yes', 'No'],

    ['Personal & Contact Info', 'Class to attend', 'Radio', true, 'E2 (Grades 4 to 6)', 'J1 (Grades 7 to 9)', 'J2 (Grades 10 to 12)'],
    ['Personal & Contact Info', 'Grade (As of September)', 'Short Answer Text', true],
    ['Personal & Contact Info', 'Minor\'s Email (at least 13 years of age)', 'Short Answer Text', false],
    ['Personal & Contact Info', 'Name of Parent/Guardian (if Participant is under 18)', 'Short Answer Text', true],
    ['Personal & Contact Info', 'Emergency Contact Person', 'Short Answer Text', true],
    ['Personal & Contact Info', 'Emergency Contact Relationship', 'Short Answer Text', true],
    ['Personal & Contact Info', 'Emergency Contact Phone', 'Short Answer Text', true],
    ['Personal & Contact Info', 'Emergency Contact Evening Phone', 'Short Answer Text', false],
    
    ['Event-Specific Participation', 'Dress Code Agreement', 'Radio', true, 'Yes, I agree'],
    ['Event-Specific Participation', 'I will attend...', 'Dropdown', true, 'In Person', 'Online', 'Attendance tentatively unsure'],
    ['Event-Specific Participation', 'Attendance commitment', 'Radio', true, 'Full time', 'Part time'],
    ['Event-Specific Participation', 'Dates I will attend', 'Checkboxes', true, 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    ['Event-Specific Participation', 'Meals Needed', 'Checkboxes', true, 'Friday Dinner', 'Saturday Breakfast', 'Saturday Lunch', 'Saturday Dinner', 'Sunday Breakfast', 'Sunday Lunch', 'I do not need any meals'],
    ['Event-Specific Participation', 'Are you in: College/Working', 'Checkboxes', true, 'College', 'Working', 'Other'],
    ['Event-Specific Participation', 'What year are you in college?', 'Dropdown', true, 'Freshman', 'Sophomore', 'Junior', 'Senior', 'Graduate Student', 'Other'],
    ['Event-Specific Participation', 'What is your current work status?', 'Checkboxes', true, 'Full-time', 'Part-time', 'Self-employed', 'Unemployed', 'Student'],
    ['Event-Specific Participation', 'Participant can help with the following', 'Checkboxes', false, 'Audio/Visual', 'Cleaning', 'Cooking', 'Hymn Leading', 'Interpretation', 'Pianist', 'Testimony', 'Other'],
    ['Event-Specific Participation', 'Do you need someone to interpret for you in class?', 'Radio', false, 'Yes', 'No'],
    ['Event-Specific Participation', 'Interpretation Language', 'Dropdown', false, 'English', 'Mandarin', 'Cantonese', 'Spanish', 'Japanese', 'Korean', 'French', 'German', 'Italian', 'Portuguese', 'Russian', 'Arabic', 'Hindi', 'Bengali', 'Thai', 'Vietnamese', 'Indonesian', 'Tagalog', 'Dutch', 'Polish', 'Turkish', 'Greek', 'Other'],
    ['Event-Specific Participation', 'Have you led Bible study before?', 'Radio', false, 'Yes', 'No'],
    ['Event-Specific Participation', 'Share a testimony', 'Radio', false, 'Yes', 'No'],
    ['Event-Specific Participation', 'Project/Elective selection', 'Checkboxes', true, 'Elective A', 'Elective B', 'Elective C'],
    ['Event-Specific Participation', 'Second project choice', 'Radio', false, 'Elective A', 'Elective B', 'Elective C'],
    ['Event-Specific Participation', 'Explain your choices / Essay', 'Paragraph', true],
    ['Event-Specific Participation', 'Indicate any relevant skills you may have', 'Paragraph', false],
    ['Event-Specific Participation', 'Share an experience in servitude', 'Paragraph', false],
    ['Event-Specific Participation', 'Voice part(s)', 'Checkboxes', false, 'Soprano', 'Alto', 'Tenor', 'Bass'],
    ['Event-Specific Participation', 'List instrument you will bring', 'Short Answer Text', false],
    ['Event-Specific Participation', 'T-shirt size', 'Radio', true, 'XS', 'S', 'M', 'L', 'XL', 'XXL'],
    ['Event-Specific Participation', 'I am familiar with Zoom', 'Radio', true, 'Yes', 'No'],
    ['Event-Specific Participation', 'I would like to attend Zoom training', 'Radio', false, 'Yes', 'No'],
    ['Event-Specific Participation', 'I can help with Zoom holy work', 'Checkboxes', false, 'Host', 'Co-Host', 'Translation'],
    ['Event-Specific Participation', 'Is this your first time attending?', 'Radio', true, 'Yes', 'No'],
    ['Event-Specific Participation', 'What fellowship are you representing?', 'Short Answer Text', true],
    ['Event-Specific Participation', 'Current/future role in youth ministry', 'Checkboxes', true, 'Religious Education Teacher', 'Youth Coordinator', 'Counselor', 'Other'],
    ['Event-Specific Participation', 'I\'m a (Delegate/Observer)', 'Dropdown', true, 'Delegate', 'Observer'],
    ['Event-Specific Participation', 'Completed ___ years of NATS', 'Dropdown', true, '0', '1', '2', '3', '4+'],
    ['Event-Specific Participation', 'Class A/B preference', 'Radio', true, 'Class A', 'Class B'],
    ['Event-Specific Participation', 'Which class(es) do you currently teach?', 'Checkboxes', true, 'Kindergarten', 'Elementary 1', 'Elementary 2', 'Junior 1', 'Junior 2', 'Senior'],
    ['Event-Specific Participation', 'Do you need childcare?', 'Radio', true, 'Yes', 'No'],
    ['Event-Specific Participation', 'Please list the ages of your child(ren)', 'Short Answer Text', false],

    ['Arrival Arrangements', 'Arrival Details', 'Multiple choice', true, 'I am arriving by car', 'I am arriving by flight', 'I am arriving by train/bus', 'I do not need pickup'],
    ['Arrival Arrangements', 'Arrival Date', 'Date', true],
    ['Arrival Arrangements', 'Arrival Time', 'Time', true],

    ['Arrival Flight Details', 'Departing City/Airport', 'Short Answer Text', true],
    ['Arrival Flight Details', 'Arrival City/Airport', 'Short Answer Text', true],
    ['Arrival Flight Details', 'Arrival Airline', 'Short Answer Text', true],
    ['Arrival Flight Details', 'Arrival Flight Number', 'Short Answer Text', true],
    ['Arrival Flight Details', 'The individuals will be arriving on the same flight', 'Paragraph', false],

    ['Arrival Train/Bus Details', 'Arrival Train/Bus Station', 'Short Answer Text', true],
    ['Arrival Train/Bus Details', 'Arrival Carrier', 'Short Answer Text', true],
    ['Arrival Train/Bus Details', 'Arrival Train/Bus Number', 'Short Answer Text', true],

    ['Departure Arrangements', 'Departure Details', 'Multiple choice', true, 'I am departing by car', 'I am departing by flight', 'I am departing by train/bus', 'I do not need dropoff'],
    ['Departure Arrangements', 'Departure Date', 'Date', true],
    ['Departure Arrangements', 'Departure Time', 'Time', true],

    ['Departure Flight Details', 'Departure City/Airport', 'Short Answer Text', true],
    ['Departure Flight Details', 'Destination City/Airport', 'Short Answer Text', true],
    ['Departure Flight Details', 'Departure Airline', 'Short Answer Text', true],
    ['Departure Flight Details', 'Departure Flight Number', 'Short Answer Text', true],
    ['Departure Flight Details', 'The individuals will be departing on the same flight', 'Paragraph', false],

    ['Departure Train/Bus Details', 'Departure Train/Bus Station', 'Short Answer Text', true],
    ['Departure Train/Bus Details', 'Departure Carrier', 'Short Answer Text', true],
    ['Departure Train/Bus Details', 'Departure Train/Bus Number', 'Short Answer Text', true],
    
    ['Other Travel Logistics', 'My train/bus information', 'Paragraph', false],
    ['Other Travel Logistics', 'I will arrange my own ride (additional notes)', 'Paragraph', false],
    ['Other Travel Logistics', 'Will you need a ride to the event?', 'Radio', true, 'Yes', 'I will arrange my own transportation'],
    ['Other Travel Logistics', 'Will you need a ride back from the event?', 'Radio', true, 'Yes', 'I will arrange my own transportation'],
    ['Other Travel Logistics', 'When is the EARLIEST you can depart for the event?', 'Radio', false, '11am', '11:30am', '12pm', '12:30pm', '1pm', '1:30pm', '2pm', '2:30pm', '3pm', '3:30pm', '4pm', 'Other'],
    ['Other Travel Logistics', 'Are you able and willing to help as a driver?', 'Radio', false, 'Yes, and I am at least 25 years old.', 'Yes, but I am under 25 years old.', 'No, I am not able to.'],
    ['Other Travel Logistics', 'Return Trip Availability', 'Radio', false, 'I need to be back by 8pm.', 'I can be back by 10pm.', 'Other'],
    ['Other Travel Logistics', 'Will you need local transportation to off-site fellowship venue(s)?', 'Radio', true, 'Yes', 'No', 'I will arrange my own ride'],

    ['Lodging & Accommodation', 'Lodging Arrangement 住宿安排', 'Radio', true, 'Lodging at host church / 主辦教會安排住宿', 'Self-arranged lodging & transit / 自行安排住行'],
    ['Lodging & Accommodation', 'I will be staying at the hosting church.', 'Radio', true, 'Yes', 'No'],
    ['Lodging & Accommodation', 'Specify exact dates of arrival/departure for lodging', 'Paragraph', false],
    ['Lodging & Accommodation', 'I need lodging before the event', 'Radio', true, 'Yes', 'No'],
    ['Lodging & Accommodation', 'I need lodging after the event', 'Radio', true, 'Yes', 'No'],
    ['Lodging & Accommodation', 'Sleeping Bag/Pillow', 'Radio', false, 'I will bring my own.', 'I need to borrow from the hosting church.'],
    ['Lodging & Accommodation', 'Sleep Preferences & Habits (select all that apply)', 'Checkboxes', false, 'Light sleeper (sensitive to noise/light)', 'Heavy sleeper', 'Early riser', 'Late sleeper', 'Snorer'],
    ['Lodging & Accommodation', 'Food/Medicine Restrictions', 'Paragraph', false],
    ['Lodging & Accommodation', 'Information of accompanying family member', 'Paragraph', false],
    ['Lodging & Accommodation', 'If your need for lodging is not related to an event at the host church', 'Paragraph', false],
    ['Lodging & Accommodation', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'Paragraph', false],

    ['Releases & Feedback', 'Medical Consent and Liability Release Consent', 'Radio', true, 'Yes', 'No'],
    ['Releases & Feedback', 'General Media Release Consent', 'Radio', true, 'Yes', 'No'],
    ['Releases & Feedback', 'Signature by Participant/Authorized Signatory', 'Short Answer Text', true],
    ['Releases & Feedback', 'Additional Comments', 'Paragraph', false]
  ];
  
  const maxCols = Math.max(data[0].length, ...dictionary.map(row => row.length));
  
  while (data[0].length < maxCols) {
    data[0].push("Choice " + (data[0].length - 3));
  }
  
  dictionary.forEach(row => {
    const paddedRow = [...row];
    while (paddedRow.length < maxCols) {
      paddedRow.push("");
    }
    data.push(paddedRow);
  });
  
  sheet.getRange(1, 1, data.length, maxCols).setValues(data);
  sheet.getRange(1, 1, 1, maxCols).setFontWeight("bold").setBackground("#f3f3f3");
  sheet.autoResizeColumns(1, 4);
}

function setupTemplates(ss) {
  let sheet = ss.getSheetByName('Templates');
  if (!sheet) {
    sheet = ss.insertSheet('Templates');
  }
  sheet.clear();
  
  const data = [
    ['Event Name', 'Field 1', 'Field 2', 'Field 3', 'Field 4', 'Field 5', 'Field 6', 'Field 7', 'Field 8', 'Field 9', 'Field 10', 'Field 11', 'Field 12', 'Field 13', 'Field 14', 'Field 15', 'Field 16', 'Field 17', 'Field 18', 'Field 19', 'Field 20', 'Field 21', 'Field 22', 'Field 23', 'Field 24', 'Field 25']
  ];
  
  const templates = [
    ['Online National Sacred Music Workshop', 'First Name', 'Last Name', 'Email', 'Local Church', 'I am a baptized member of the True Jesus Church', 'I have received the Holy Spirit', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'I need lodging before the event', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'I need lodging after the event'],
    ['National Evangelical Workers\' Workshop (NEWW)', 'First Name', 'Last Name', 'Email', 'Phone', 'Gender', 'Local Church', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'I will attend...', 'Participant can help with the following', 'Arrival Details', 'Arrival Date', 'Arrival Time', 'Departing City/Airport', 'Arrival City/Airport', 'Arrival Airline', 'Arrival Flight Number', 'Arrival Train/Bus Station', 'Arrival Carrier', 'Arrival Train/Bus Number', 'Departure Details', 'Departure Date', 'Departure Time', 'Departure City/Airport', 'Destination City/Airport', 'Departure Airline', 'Departure Flight Number', 'Departure Train/Bus Station', 'Departure Carrier', 'Departure Train/Bus Number', 'I need lodging before the event', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'I need lodging after the event'],
    ['Online National Adult Theological Seminar (OATS)', 'First Name', 'Last Name', 'Email', 'I am a baptized member of the True Jesus Church', 'I have received the Holy Spirit', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'I will attend...', 'I need lodging before the event', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'I need lodging after the event'],
    ['National Marriage Coordinators\' Workshop (NMCW)', 'First Name', 'Last Name', 'Local Church', 'Phone', 'Email', 'Gender', 'I am a baptized member of the True Jesus Church', 'I have received the Holy Spirit', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'Arrival Details', 'Arrival Date', 'Arrival Time', 'Departing City/Airport', 'Arrival City/Airport', 'Arrival Airline', 'Arrival Flight Number', 'Arrival Train/Bus Station', 'Arrival Carrier', 'Arrival Train/Bus Number', 'Departure Details', 'Departure Date', 'Departure Time', 'Departure City/Airport', 'Destination City/Airport', 'Departure Airline', 'Departure Flight Number', 'Departure Train/Bus Station', 'Departure Carrier', 'Departure Train/Bus Number', 'I need lodging before the event', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'I need lodging after the event'],
    ['Sacred Music Camp (SMC)', 'First Name', 'Last Name', 'Age', 'Email', 'Minor\'s Email (at least 13 years of age)', 'Phone', 'Gender', 'Local Church', 'I am a baptized member of the True Jesus Church', 'I have received the Holy Spirit', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'I need lodging before the event', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'I need lodging after the event', 'Dress Code Agreement', 'Name of Parent/Guardian (if Participant is under 18)'],
    ['Music Ministry Program (MMP)', 'First Name', 'Last Name', 'Age', 'Email', 'Minor\'s Email (at least 13 years of age)', 'Phone', 'Gender', 'Local Church', 'I am a baptized member of the True Jesus Church', 'I have received the Holy Spirit', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'Participant can help with the following', 'Arrival Details', 'Departure Details', 'I need lodging before the event', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'I need lodging after the event', 'Dress Code Agreement', 'Name of Parent/Guardian (if Participant is under 18)'],
    ['Ministry Volunteer Program (MVP) Workshop', 'First Name', 'Last Name', 'Age', 'Gender', 'Email', 'Minor\'s Email (at least 13 years of age)', 'Phone', 'Local Church', 'I am a baptized member of the True Jesus Church', 'I have received the Holy Spirit', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'Arrival Details', 'Arrival Date', 'Arrival Time', 'Departing City/Airport', 'Arrival City/Airport', 'Arrival Airline', 'Arrival Flight Number', 'Arrival Train/Bus Station', 'Arrival Carrier', 'Arrival Train/Bus Number', 'Departure Details', 'Departure Date', 'Departure Time', 'Departure City/Airport', 'Destination City/Airport', 'Departure Airline', 'Departure Flight Number', 'Departure Train/Bus Station', 'Departure Carrier', 'Departure Train/Bus Number', 'I need lodging before the event', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'I need lodging after the event', 'Dress Code Agreement', 'Name of Parent/Guardian (if Participant is under 18)'],
    ['National Youth Theological Seminar (NYTS) - All Years', 'First Name', 'Last Name', 'Age', 'Email', 'Minor\'s Email (at least 13 years of age)', 'Phone', 'Gender', 'Local Church', 'I am a baptized member of the True Jesus Church', 'I have received the Holy Spirit', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'Participant can help with the following', 'Arrival Details', 'Arrival Date', 'Arrival Time', 'Departing City/Airport', 'Arrival City/Airport', 'Arrival Airline', 'Arrival Flight Number', 'Arrival Train/Bus Station', 'Arrival Carrier', 'Arrival Train/Bus Number', 'Departure Details', 'Departure Date', 'Departure Time', 'Departure City/Airport', 'Destination City/Airport', 'Departure Airline', 'Departure Flight Number', 'Departure Train/Bus Station', 'Departure Carrier', 'Departure Train/Bus Number', 'I need lodging before the event', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'I need lodging after the event', 'I will be staying at the hosting church.', 'Dress Code Agreement', 'Name of Parent/Guardian (if Participant is under 18)'],
    ['Pioneer Volunteer Ministry Program (PMVP)', 'First Name', 'Last Name', 'Email', 'Phone', 'Gender', 'Local Church', 'I am a baptized member of the True Jesus Church', 'I have received the Holy Spirit', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'Participant can help with the following', 'Arrival Details', 'Arrival Date', 'Arrival Time', 'Departing City/Airport', 'Arrival City/Airport', 'Arrival Airline', 'Arrival Flight Number', 'Arrival Train/Bus Station', 'Arrival Carrier', 'Arrival Train/Bus Number', 'Departure Details', 'Departure Date', 'Departure Time', 'Departure City/Airport', 'Destination City/Airport', 'Departure Airline', 'Departure Flight Number', 'Departure Train/Bus Station', 'Departure Carrier', 'Departure Train/Bus Number', 'I need lodging before the event', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'I need lodging after the event', 'I will be staying at the hosting church.'],
    ['National Youth Servitude Training (NYST)', 'First Name', 'Last Name', 'Email', 'Phone', 'Gender', 'Local Church', 'I am a baptized member of the True Jesus Church', 'I have received the Holy Spirit', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'Participant can help with the following', 'Arrival Details', 'Arrival Date', 'Arrival Time', 'Departing City/Airport', 'Arrival City/Airport', 'Arrival Airline', 'Arrival Flight Number', 'Arrival Train/Bus Station', 'Arrival Carrier', 'Arrival Train/Bus Number', 'Departure Details', 'Departure Date', 'Departure Time', 'Departure City/Airport', 'Destination City/Airport', 'Departure Airline', 'Departure Flight Number', 'Departure Train/Bus Station', 'Departure Carrier', 'Departure Train/Bus Number', 'I need lodging before the event', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'I need lodging after the event'],
    ['National Youth Fellowship (NYF)', 'First Name', 'Last Name', 'Email', 'Gender', 'Local Church', 'I am a baptized member of the True Jesus Church', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'Are you in: College/Working', 'Participant can help with the following', 'I need lodging before the event', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'I need lodging after the event', 'Medical Consent and Liability Release Consent', 'Departing City/Airport', 'Arrival City/Airport', 'Arrival Date', 'Arrival Time', 'Arrival Airline', 'Arrival Flight Number', 'Departure Date', 'Departure Time', 'Departure City/Airport', 'Destination City/Airport', 'Departure Airline', 'Departure Flight Number'],
    ['USGA Ministers Workshop', 'First Name', 'Last Name', 'Email', 'Phone', 'Gender', 'Local Church', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'Arrival Details', 'Arrival Date', 'Arrival Time', 'Departing City/Airport', 'Arrival City/Airport', 'Arrival Airline', 'Arrival Flight Number', 'Arrival Train/Bus Station', 'Arrival Carrier', 'Arrival Train/Bus Number', 'Departure Details', 'Departure Date', 'Departure Time', 'Departure City/Airport', 'Destination City/Airport', 'Departure Airline', 'Departure Flight Number', 'Departure Train/Bus Station', 'Departure Carrier', 'Departure Train/Bus Number', 'I need lodging before the event', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'I need lodging after the event', 'Lodging Arrangement 住宿安排'],
    ['National Adult Theological Seminar (NATS)', 'First Name', 'Last Name', 'Email', 'Gender', 'Local Church', 'I am a baptized member of the True Jesus Church', 'I have received the Holy Spirit', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'Participant can help with the following', 'Arrival Details', 'Arrival Date', 'Arrival Time', 'Departing City/Airport', 'Arrival City/Airport', 'Arrival Airline', 'Arrival Flight Number', 'Arrival Train/Bus Station', 'Arrival Carrier', 'Arrival Train/Bus Number', 'Departure Details', 'Departure Date', 'Departure Time', 'Departure City/Airport', 'Destination City/Airport', 'Departure Airline', 'Departure Flight Number', 'Departure Train/Bus Station', 'Departure Carrier', 'Departure Train/Bus Number', 'I need lodging before the event', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'I need lodging after the event', 'I will be staying at the hosting church.'],
    ['National Church Conference (NCC)', 'First Name', 'Last Name', 'Local Church', 'Email', 'Phone', 'Gender', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'Arrival Details', 'Arrival Date', 'Arrival Time', 'Departing City/Airport', 'Arrival City/Airport', 'Arrival Airline', 'Arrival Flight Number', 'Arrival Train/Bus Station', 'Arrival Carrier', 'Arrival Train/Bus Number', 'Departure Details', 'Departure Date', 'Departure Time', 'Departure City/Airport', 'Destination City/Airport', 'Departure Airline', 'Departure Flight Number', 'Departure Train/Bus Station', 'Departure Carrier', 'Departure Train/Bus Number', 'I need lodging before the event', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'I need lodging after the event', 'Lodging Arrangement 住宿安排'],
    ['Student Spiritual Convocation (SSC)', 'First Name', 'Last Name', 'Class to attend', 'Grade (As of September)', 'Gender', 'Local Church', 'Age', 'Name of Parent/Guardian (if Participant is under 18)', 'Email', 'Minor\'s Email (at least 13 years of age)', 'I am a baptized member of the True Jesus Church', 'I have received the Holy Spirit', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'Participant can help with the following', 'Do you need someone to interpret for you in class?', 'Interpretation Language', 'Sleeping Bag/Pillow', 'Arrival Details', 'Arrival Date', 'Arrival Time', 'Departing City/Airport', 'Arrival City/Airport', 'Arrival Airline', 'Arrival Flight Number', 'Arrival Train/Bus Station', 'Arrival Carrier', 'Arrival Train/Bus Number', 'Departure Details', 'Departure Date', 'Departure Time', 'Departure City/Airport', 'Destination City/Airport', 'Departure Airline', 'Departure Flight Number', 'Departure Train/Bus Station', 'Departure Carrier', 'Departure Train/Bus Number', 'I need lodging before the event', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'I need lodging after the event', 'Dress Code Agreement', 'General Media Release Consent', 'Medical Consent and Liability Release Consent', 'Signature by Participant/Authorized Signatory'],
    ['Young Adult Spiritual Convocation (YASC)', 'First Name', 'Last Name', 'Age', 'Email', 'Minor\'s Email (at least 13 years of age)', 'Phone', 'Gender', 'Local Church', 'I am a baptized member of the True Jesus Church', 'I have received the Holy Spirit', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'Are you in: College/Working', 'Participant can help with the following', 'Arrival Details', 'Arrival Date', 'Arrival Time', 'Departing City/Airport', 'Arrival City/Airport', 'Arrival Airline', 'Arrival Flight Number', 'Arrival Train/Bus Station', 'Arrival Carrier', 'Arrival Train/Bus Number', 'Departure Details', 'Departure Date', 'Departure Time', 'Departure City/Airport', 'Destination City/Airport', 'Departure Airline', 'Departure Flight Number', 'Departure Train/Bus Station', 'Departure Carrier', 'Departure Train/Bus Number', 'I need lodging before the event', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'I need lodging after the event', 'I will be staying at the hosting church.', 'Dress Code Agreement', 'Name of Parent/Guardian (if Participant is under 18)'],
    ['College Youth Spiritual Convocation (CYSC)', 'First Name', 'Last Name', 'Age', 'Email', 'Minor\'s Email (at least 13 years of age)', 'Phone', 'Gender', 'Local Church', 'I am a baptized member of the True Jesus Church', 'I have received the Holy Spirit', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'Participant can help with the following', 'Arrival Details', 'Arrival Date', 'Arrival Time', 'Departing City/Airport', 'Arrival City/Airport', 'Arrival Airline', 'Arrival Flight Number', 'Arrival Train/Bus Station', 'Arrival Carrier', 'Arrival Train/Bus Number', 'Departure Details', 'Departure Date', 'Departure Time', 'Departure City/Airport', 'Destination City/Airport', 'Departure Airline', 'Departure Flight Number', 'Departure Train/Bus Station', 'Departure Carrier', 'Departure Train/Bus Number', 'I need lodging before the event', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'I need lodging after the event', 'Dress Code Agreement', 'Name of Parent/Guardian (if Participant is under 18)'],
    ['Religious Education Teachers Workshop (RETW)', 'First Name', 'Last Name', 'Email', 'Phone', 'Gender', 'Local Church', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'Which class(es) do you currently teach?', 'Dates I will attend', 'Participant can help with the following', 'Do you need childcare?', 'Please list the ages of your child(ren)', 'Arrival Details', 'Arrival Date', 'Arrival Time', 'Departing City/Airport', 'Arrival City/Airport', 'Arrival Airline', 'Arrival Flight Number', 'Arrival Train/Bus Station', 'Arrival Carrier', 'Arrival Train/Bus Number', 'Departure Details', 'Departure Date', 'Departure Time', 'Departure City/Airport', 'Destination City/Airport', 'Departure Airline', 'Departure Flight Number', 'Departure Train/Bus Station', 'Departure Carrier', 'Departure Train/Bus Number', 'I will be staying at the hosting church.', 'Specify exact dates of arrival/departure for lodging', 'I need lodging before the event', 'I need lodging after the event', 'Sleeping Bag/Pillow', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'General Media Release Consent', 'Medical Consent and Liability Release Consent', 'Signature by Participant/Authorized Signatory'],
    ['Youth Visitation', 'First Name', 'Last Name', 'Email', 'Phone', 'Gender', 'Local Church', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'Will you need a ride to the event?', 'Will you need a ride back from the event?', 'When is the EARLIEST you can depart for the event?', 'Are you able and willing to help as a driver?', 'Return Trip Availability', 'Food/Medicine Restrictions', 'Additional Comments', 'General Media Release Consent', 'Medical Consent and Liability Release Consent', 'Signature by Participant/Authorized Signatory'],
    ['Regional Youth Fellowship', 'First Name', 'Last Name', 'Email', 'Phone', 'Gender', 'Age Group', 'Local Church', 'Emergency Contact Person', 'Emergency Contact Relationship', 'Emergency Contact Phone', 'Voice part(s)', 'Dates I will attend', 'Meals Needed', 'Arrival Details', 'Arrival Date', 'Arrival Time', 'Departing City/Airport', 'Arrival City/Airport', 'Arrival Airline', 'Arrival Flight Number', 'Arrival Train/Bus Station', 'Arrival Carrier', 'Arrival Train/Bus Number', 'Departure Details', 'Departure Date', 'Departure Time', 'Departure City/Airport', 'Destination City/Airport', 'Departure Airline', 'Departure Flight Number', 'Departure Train/Bus Station', 'Departure Carrier', 'Departure Train/Bus Number', 'Will you need local transportation to off-site fellowship venue(s)?', 'I will be staying at the hosting church.', 'I need lodging before the event', 'I need lodging after the event', 'Sleeping Bag/Pillow', 'Sleep Preferences & Habits (select all that apply)', 'Food/Medicine Restrictions', 'Other Special Needs/Accommodations (e.g., mobility assistance)', 'General Media Release Consent', 'Medical Consent and Liability Release Consent', 'Signature by Participant/Authorized Signatory', 'Additional Comments']
  ];
  
  let maxCols = data[0].length;
  templates.forEach(t => {
    if (t.length > maxCols) maxCols = t.length;
  });
  
  while (data[0].length < maxCols) {
    data[0].push(`Field ${data[0].length}`);
  }
  
  templates.forEach(t => {
    while (t.length < maxCols) t.push('');
    data.push(t);
  });
  
  sheet.getRange(1, 1, data.length, maxCols).setValues(data);
  sheet.getRange(1, 1, 1, maxCols).setFontWeight("bold").setBackground("#f3f3f3");
  sheet.autoResizeColumns(1, maxCols);
}

const _translationCache = {};

function translateText(text, targetLanguages) {
  if (!targetLanguages || targetLanguages.length === 0 || !text) return text;
  
  const overrides = {
    'zh-TW': {
      'Registration Deadline': '報名截止',
      'Eligibility': '參與者',
      'Ordained ministers and spouses.': '聖職人員及其配偶',
      'Ordained ministers and spouses': '聖職人員及其配偶',
      'I am arriving by car': '我搭車/自行開車抵達',
      'I am arriving by flight': '我搭乘飛機抵達',
      'I am arriving by train/bus': '我搭乘火車/巴士抵達',
      'I do not need pickup': '我不需被接送',
      'I do not need pick up': '我不需被接送',
      'I am departing by car': '我搭車/自行開車出發',
      'I am departing by flight': '我搭乘飛機出發',
      'I am departing by train/bus': '我搭乘火車/巴士出發',
      'I do not need dropoff': '我不需被接送',
      'I do not need drop off': '我不需被接送',
      'National Church Conference (NCC)': '全國代表大會(NCC)',
      'NCC': '全國代表大會',
      'Snorer': '會打呼',
      'Late sleeper': '夜貓子',
      'Late sleeper ': '夜貓子',
      'Local Church': '所屬教會',
      'Arrival Arrangements': '抵達安排',
      'Arrival Flight Details': '抵達航班詳情',
      'Arrival Train/Bus Details': '搭乘火車/巴士抵達詳情',
      'Arrival Train Details': '搭乘火車抵達詳情',
      'Departure Arrangements': '出發安排',
      'Departure Flight Details': '出發航班詳情',
      'Departure Train/Bus Details': '搭乘火車/巴士出發詳情',
      'Departure Train Details': '搭乘火車出發詳情',
      'Arrival Train/Bus Station': '抵達火車/公車站',
      'Arrival Train Station': '抵達火車站',
      'Departure Train/Bus Station': '出發火車/公車站',
      'Departure Train Station': '出發火車站',
      'Arrival Carrier': '抵達客運/鐵路公司',
      'Departure Carrier': '出發客運/鐵路公司',
      'Arrival Train/Bus Number': '抵達車次/班次',
      'Arrival Train Number': '抵達車次/班次',
      'Departure Train/Bus Number': '出發車次/班次',
      'Departure Train Number': '出發車次/班次',
      'I am arriving by train': '我搭乘火車抵達',
      'I am departing by train': '我搭乘火車出發',
      'Come and See': '你們來看',
      'Other Special Needs/Accommodations (e.g., mobility assistance)': '其他活動期間之特殊需求或協助事項 (例如：行動輔助)',
      'Age': '年齡',
      'Name of Parent/Guardian (if Participant is under 18)': '家長/監護人姓名（若參加者未滿18歲）',
      "If participant is 18 or above, enter 'N/A'.": '若參加者年滿 18 歲以上，請填寫「N/A」。',
      "If participant is 18 or over, enter 'N/A'.": '若參加者年滿 18 歲以上，請填寫「N/A」。',
      "If participant is over 18, enter 'N/A'.": '若參加者年滿 18 歲以上，請填寫「N/A」。',
      'If participant is over 18, submit N/A.': '若參加者年滿 18 歲以上，請填寫「N/A」。',
      'Please enter a whole number between 1 and 99.': '請輸入 1 到 99 之間的整數。',
      'Yes': '是',
      'No': '否',
      'First Name': '名',
      'Last Name': '姓氏',
      'Email': '電子郵件',
      'Email Address': '電子郵件地址',
      'Phone Number': '電話號碼',
      'Phone': '電話號碼',
      'Gender': '性別',
      'Male': '男',
      'Female': '女',
      'Grade': '年級',
      'Grade (As of September)': '年級（截至九月）',
      'My current age group': '我的年齡組別',
      'Age Group': '年齡組別',
      'What fellowship': '所屬團契',
      'Lodging Arrangement 住宿安排': 'Lodging Arrangement 住宿安排',
      'Lodging Arrangement': '住宿安排',
      'Lodging at host church / 主辦教會安排住宿': 'Lodging at host church / 主辦教會安排住宿',
      'Self-arranged lodging & transit / 自行安排住行': 'Self-arranged lodging & transit / 自行安排住行',
      'I will be staying at the hosting church.': '我將住在主辦教會。',
      'I need lodging before the event': '活動前需要住宿',
      'I need lodging after the event': '活動後需要住宿',
      'Food/Medicine Restrictions': '飲食/藥物限制',
      'Sleep Preferences & Habits': '睡眠習慣與偏好',
      'Sleep Preferences & Habits (select all that apply)': '睡眠偏好與習慣（可複選）',
      'Light sleeper (sensitive to noise/light)': '淺眠（對聲音/光線敏感）',
      'Heavy sleeper': '深眠',
      'Early riser': '早起者',
      'Emergency Contact Person': '緊急聯絡人',
      'Emergency Contact Relationship': '緊急聯絡人關係',
      'Emergency Contact Phone': '緊急聯絡人電話',
      'Arrival Date': '抵達日期',
      'Arrival Time': '抵達時間',
      'Departure Date': '出發日期',
      'Departure Time': '出發時間',
      'Departing City/Airport': '出發城市/機場',
      'Arrival City/Airport': '抵達城市/機場',
      'Arrival Airline': '抵達航空公司',
      'Arrival Flight Number': '抵達航班編號',
      'Departure City/Airport': '出發城市/機場',
      'Departure Airline': '出發航空公司',
      'Departure Flight Number': '出發航班編號',
      'Destination City/Airport': '目的地城市/機場',
      'Medical Consent and Liability Release': '醫療同意與責任豁免',
      'Media Release': '媒體影音使用授權',
      'Submit': '提交',
      'Registration Start Date': '報名開始日期',
      'Registration End Date': '報名截止日期',
      'Maximum Attendees': '人數上限',
      'Contact Email': '聯絡信箱',
      'Fees': '費用',
      'Event Year': '活動年度',
      'Season': '季節',
      'Region': '教區',
      'Host Church': '主辦教會',
      'Theme': '主題',
      'Central Region': '中區',
      'East Region': '東區',
      'Northwest Region': '西北區',
      'Southwest Region': '西南區',
      'Regional Youth Fellowship': '區域青年團契',
      'Post-College and Above': '大專以上／社青',
      'Meals Needed': '餐點需求',
      'Friday Dinner': '週五晚餐',
      'Saturday Breakfast': '週六早餐',
      'Saturday Lunch': '週六午餐',
      'Saturday Dinner': '週六晚餐',
      'Sunday Breakfast': '週日早餐',
      'Sunday Lunch': '週日午餐',
      'I do not need any meals': '我不需要任何餐點',
      'Will you need local transportation to off-site fellowship venue(s)?': '活動期間是否需要往返會外團契場地的當地接駁交通？',
      'I will arrange my own ride': '我將自行安排交通',
      'Additional Comments': '其他補充說明'
    }
  };
  
  let result = text;
  for (let i = 0; i < targetLanguages.length; i++) {
    try {
      const lang = targetLanguages[i];
      const cacheKey = `${lang}:${text}`;
      if (_translationCache[cacheKey]) {
        if (_translationCache[cacheKey] !== text) {
          result += " " + _translationCache[cacheKey];
        }
        continue;
      }

      let translated = '';
      const cleanText = text.trim();
      if (overrides[lang] && overrides[lang][cleanText]) {
         translated = overrides[lang][cleanText];
      } else {
         if (cleanText === '𝗜𝗳 𝘁𝗵𝗲 𝗲𝘃𝗲𝗻𝘁 𝗽𝗮𝗿𝘁𝗶𝗰𝗶𝗽𝗮𝗻𝘁 𝗶𝘀 𝗮 𝗺𝗶𝗻𝗼𝗿 𝘂𝗻𝗱𝗲𝗿 𝘁𝗵𝗲 𝗮𝗴𝗲 𝗼𝗳 𝟭𝟴, 𝗿𝗲𝗴𝗶𝘀𝘁𝗿𝗮𝘁𝗶𝗼𝗻 𝗺𝘂𝘀𝘁 𝗯𝗲 𝗰𝗼𝗺𝗽𝗹𝗲𝘁𝗲𝗱 𝗯𝘆 𝗮 𝗽𝗮𝗿𝗲𝗻𝘁/𝗴𝘂𝗮𝗿𝗱𝗶𝗮𝗻. 𝗧𝗵𝗲 𝗿𝗲𝗴𝗶𝘀𝘁𝗿𝗮𝗻𝘁’𝘀 𝗲𝗺𝗮𝗶𝗹 𝗮𝗱𝗱𝗿𝗲𝘀𝘀 (𝘁𝗼 𝗯𝗲 𝗲𝗻𝘁𝗲𝗿𝗲𝗱 𝗶𝗻 𝘁𝗵𝗲 “𝗘𝗺𝗮𝗶𝗹” 𝗳𝗶𝗲𝗹𝗱 𝗶𝗺𝗺𝗲𝗱𝗶𝗮𝘁𝗲𝗹𝘆 𝗯𝗲𝗹𝗼𝘄) 𝗺𝘂𝘀𝘁 𝗯𝗲 𝘁𝗵𝗮𝘁 𝗼𝗳 𝘁𝗵𝗲 𝗺𝗶𝗻𝗼𝗿 𝗽𝗮𝗿𝘁𝗶𝗰𝗶𝗽𝗮𝗻𝘁’𝘀 𝗽𝗮𝗿𝗲𝗻𝘁/𝗴𝘂𝗮𝗿𝗱𝗶𝗮𝗻.') {
             const plainText = 'If the event participant is a minor under the age of 18, registration must be completed by a parent/guardian. The registrant’s email address (to be entered in the “Email” field immediately below) must be that of the minor participant’s parent/guardian.';
             translated = LanguageApp.translate(plainText, 'en', lang);
         } else {
             translated = LanguageApp.translate(text, 'en', lang);
         }
         
         if (lang === 'zh-TW') {
            translated = translated.replace(/National Church Conference \(NCC\)/gi, '全國代表大會(NCC)');
            translated = translated.replace(/National Church Conference/gi, '全國代表大會');
            translated = translated.replace(/NCC/g, '全國代表大會');
            translated = translated.replace(/Snorer/gi, '會打呼');
            translated = translated.replace(/Late sleeper/gi, '夜貓子');
            translated = translated.replace(/I do not need pickup/gi, '我不需被接送');
            translated = translated.replace(/I do not need dropoff/gi, '我不需被接送');
         }
      }
      
      _translationCache[cacheKey] = translated;
      
      if (translated && translated !== text) {
        result += " " + translated;
      }
    } catch (e) {
      Logger.log("Translation failed for " + targetLanguages[i] + ": " + e.message);
    }
  }
  return result;
}

function runFieldAudit() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const dictSheet = ss.getSheetByName('Field Dictionary');
  const logSheet = ss.getSheetByName('System Log');
  
  if (!dictSheet || !logSheet) {
    SpreadsheetApp.getUi().alert("Error: Missing 'Field Dictionary' or 'System Log' tabs.");
    return;
  }
  
  const dictData = dictSheet.getDataRange().getValues();
  const knownFields = new Set();
  
  for (let i = 1; i < dictData.length; i++) {
    const fieldName = dictData[i][1];
    if (fieldName) {
      knownFields.add(fieldName.toString().toLowerCase().trim());
    }
  }
  
  knownFields.add("i hereby give consent to the general assembly");
  knownFields.add("medical consent and liability release consent");
  knownFields.add("medical consent and liability release");
  knownFields.add("general media release consent");
  knownFields.add("general media release");
  knownFields.add("signature by participant");
  knownFields.add("other special needs/accommodations (e.g., mobility assistance)");
  knownFields.add("consent and waivers");
  
  const logData = logSheet.getDataRange().getValues();
  const formUrls = [];
  const headers = logData[0];
  let formUrlIndex = -1;
  let eventTitleIndex = -1;
  for (let j = 0; j < headers.length; j++) {
    if (headers[j] === "Form URL") formUrlIndex = j;
    if (headers[j] === "Event Title") eventTitleIndex = j;
  }
  
  if (formUrlIndex === -1) {
    SpreadsheetApp.getUi().alert("Error: 'Form URL' column not found in System Log.");
    return;
  }
  
  for (let i = 1; i < logData.length; i++) {
    const url = logData[i][formUrlIndex];
    if (url && url.toString().includes('docs.google.com/forms')) {
      formUrls.push({
        url: url,
        title: eventTitleIndex !== -1 ? logData[i][eventTitleIndex] : "Unknown Event"
      });
    }
  }
  
  if (formUrls.length === 0) {
    SpreadsheetApp.getUi().alert("No generated forms found in the System Log.");
    return;
  }
  
  SpreadsheetApp.getActiveSpreadsheet().toast("Scanning " + formUrls.length + " forms. This may take a minute...", "Field Audit Started");
  
  const newFieldsMap = {}; 
  
  formUrls.forEach(formObj => {
    try {
      const form = FormApp.openByUrl(formObj.url);
      const items = form.getItems();
      
      items.forEach(item => {
        const type = item.getType();
        if (type === FormApp.ItemType.PAGE_BREAK || type === FormApp.ItemType.SECTION_HEADER || type === FormApp.ItemType.IMAGE || type === FormApp.ItemType.VIDEO) {
           return;
        }
        
        const title = item.getTitle();
        if (!title) return;
        
        const lowerTitle = title.toLowerCase().trim();
        
        let isKnown = false;
        for (let knownField of knownFields) {
          if (lowerTitle.startsWith(knownField) || lowerTitle.includes(knownField)) {
            isKnown = true;
            break;
          }
        }
        
        if (!isKnown) {
          if (!newFieldsMap[lowerTitle]) {
            newFieldsMap[lowerTitle] = {
              originalTitle: title,
              type: type.toString(),
              forms: new Set()
            };
          }
          newFieldsMap[lowerTitle].forms.add(formObj.url);
        }
      });
    } catch (e) {
      Logger.log("Failed to open form: " + formObj.url + " Error: " + e.message);
    }
  });
  
  const newFieldKeys = Object.keys(newFieldsMap);
  if (newFieldKeys.length === 0) {
    SpreadsheetApp.getUi().alert("Audit Complete!\n\nNo new custom fields were found across your forms.");
    return;
  }
  
  let pendingSheet = ss.getSheetByName("Pending Fields");
  if (!pendingSheet) {
    pendingSheet = ss.insertSheet("Pending Fields");
    pendingSheet.appendRow(["Date Discovered", "Question Title", "Question Type", "Found In Form URLs"]);
    pendingSheet.getRange("A1:D1").setFontWeight("bold").setBackground("#f3f3f3");
    pendingSheet.setFrozenRows(1);
    pendingSheet.setColumnWidth(2, 300);
    pendingSheet.setColumnWidth(4, 400);
  }
  
  const today = new Date();
  const formattedDate = (today.getMonth() + 1) + "/" + today.getDate() + "/" + today.getFullYear();
  
  const rowsToAppend = [];
  newFieldKeys.forEach(key => {
    const data = newFieldsMap[key];
    const urlsArray = Array.from(data.forms);
    const urlsString = urlsArray.join("\n");
    rowsToAppend.push([
      formattedDate,
      data.originalTitle,
      data.type,
      urlsString
    ]);
  });
  
  if (rowsToAppend.length > 0) {
    pendingSheet.getRange(pendingSheet.getLastRow() + 1, 1, rowsToAppend.length, 4).setValues(rowsToAppend);
  }
  
  SpreadsheetApp.getUi().alert(`Field Audit Complete!\n\nDiscovered ${newFieldKeys.length} new custom fields.\nThey have been logged in the "Pending Fields" tab for your review.`);
}


/**
 * Cron job that runs every hour to open/close forms based on Registration Start/End dates.
 */
function masterFormLifecycleCron() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    Logger.log("masterFormLifecycleCron is already running in another instance.");
    return;
  }
  try {
    const props = PropertiesService.getScriptProperties();
    const formsToMonitor = JSON.parse(props.getProperty('FormsToMonitor') || '{}');
    const now = new Date().getTime();
    let changed = false;
    const concludedIds = [];

    // Cache project triggers once to avoid redundant API quota usage
    const allTriggers = ScriptApp.getProjectTriggers();

    for (const formId in formsToMonitor) {
      const config = formsToMonitor[formId];
      try {
        // Event has concluded (end of event day + 1 day): archive after the loop.
        // Form is already closed by the registration/event-start rules, so no re-close.
        if (isEventConcluded_(config, now)) {
          concludedIds.push(formId);
          continue;
        }
        const form = FormApp.openById(formId);
        
        // Automated Closing Check: If registration end date has passed, ensure form is closed but keep in monitoring
        const archiveThreshold = config.end ? (config.end + 3 * 24 * 60 * 60 * 1000) : null;
        if (archiveThreshold && now > archiveThreshold) {
          if (form.isAcceptingResponses()) {
            Logger.log(`Auto-closing ended registration (Form ID: ${formId})`);
            try {
              form.setAcceptingResponses(false);
            } catch(e) {}
          }
          config.isAutoClosed = true;
        }

        // Trigger Quota Management [V3.0.3]: Keep onFormSubmit triggers active until the event concludes
        // (archiveMonitoredEventInternal_ releases the trigger 1 day after eventEnd).
        // Only fall back to Registration Close + 14 days when eventEnd is not configured.
        const triggerReleaseThreshold = (!config.eventEnd && config.end) ? (config.end + 14 * 24 * 60 * 60 * 1000) : null;
        if (triggerReleaseThreshold && now > triggerReleaseThreshold && !config.triggerReleased) {
          let targetSheetId = config.sheetId;
          if (!targetSheetId) {
            try { targetSheetId = form.getDestinationId(); } catch(e) {}
          }
          if (targetSheetId) {
            for (let i = 0; i < allTriggers.length; i++) {
              const trig = allTriggers[i];
              if (trig.getHandlerFunction() === 'masterRespondToRegistration' && trig.getTriggerSourceId() === targetSheetId) {
                try {
                  ScriptApp.deleteTrigger(trig);
                  Logger.log(`Auto-released trigger for past event spreadsheet ${targetSheetId}`);
                } catch(trigErr) {
                  Logger.log(`Error releasing trigger: ${trigErr.message}`);
                }
              }
            }
          }
          config.triggerReleased = true;
          changed = true;
        }

        const isAccepting = form.isAcceptingResponses();
        let shouldAccept = true;
        
        // If today is strictly BEFORE the start date
        if (config.start && now < config.start) {
          shouldAccept = false;
        }
        
        // If today is strictly AFTER the end date (we add 24 hours for legacy date-only forms, but use exact time if provided)
        const endThreshold = config.isExactEnd ? config.end : (config.end + 24*60*60*1000);
        if (config.end && now > endThreshold) {
          shouldAccept = false;
        }

        // Automatic closure when the event itself begins
        if (config.eventStart && now >= config.eventStart) {
          shouldAccept = false;
        }
        
        if (isAccepting !== shouldAccept) {
          form.setAcceptingResponses(shouldAccept);
          if (!shouldAccept) {
            try {
              const destId = form.getDestinationId();
              if (destId) {
                const respSs = SpreadsheetApp.openById(destId);
                const closedSheet = respSs.getSheetByName("Closed Form Messages");
                if (closedSheet) {
                  const msg = (config.start && now < config.start) ? closedSheet.getRange("B2").getValue() : closedSheet.getRange("B3").getValue();
                  if (msg) form.setCustomClosedFormMessage(msg);
                }
              }
            } catch (err) {
              Logger.log("Could not update closed form message: " + err.message);
            }
          }
        }
      } catch (e) {
        const errMsg = String(e.message || e).toLowerCase();
        // Only delete from monitoring if Google explicitly confirms the form no longer exists
        if (errMsg.includes("not found") || errMsg.includes("invalid item id") || errMsg.includes("no item with the given id")) {
          Logger.log(`Form ${formId} permanently deleted or invalid. Removing from monitoring.`);
          delete formsToMonitor[formId];
          changed = true;
        } else {
          Logger.log(`Transient error contacting Form ${formId} (${e.message}). Retaining in monitoring.`);
        }
      }
    }
    
    if (changed) {
      props.setProperty('FormsToMonitor', JSON.stringify(formsToMonitor));
    }

    // Archive events that have concluded (marks "Archived" in System Log, releases trigger)
    concludedIds.forEach(function(id) {
      try {
        archiveMonitoredEventInternal_(id, { skipClose: true });
        Logger.log(`Auto-archived concluded event (Form ID: ${id})`);
      } catch (archErr) {
        Logger.log(`Failed to auto-archive ${id}: ${archErr.message}`);
      }
    });

    // Reconcile any concluded System Log rows whose Archive Status is still blank
    reconcileConcludedSystemLogRows_(props, now);
  } finally {
    lock.releaseLock();
  }
}

function parseLocalDate(dtString) {
  if (!dtString) return null;
  
  if (dtString.includes('T')) {
    const [datePart, timePart] = dtString.split('T');
    const [y, m, d] = datePart.split('-');
    const [hr, min] = timePart.split(':');
    return new Date(y, m - 1, d, hr, min);
  } else if (dtString.includes('-')) {
    const parts = dtString.split("-");
    if (parts.length === 3) {
      return new Date(parts[0], parts[1] - 1, parts[2]);
    }
  }
  
  // Fallback for native formats like "9/1/2026"
  const fallback = new Date(dtString);
  if (!isNaN(fallback.getTime())) {
     return fallback;
  }
  return null;
}


// ==========================================
// HISTORICAL FORMS AUDIT TOOL
// ==========================================

function setupAuditSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName('Historical Forms Audit');
  if (!sheet) {
    sheet = ss.insertSheet('Historical Forms Audit');
    const headers = [
      'Form URL (Paste Here)', 
      'Form Title (Auto)', 
      'Baseline Template Description (Paste expected baseline here)', 
      'Extracted Description (Auto)', 
      'Differences (Red = Custom/Unique)'
    ];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#d9ead3');
    sheet.setColumnWidth(1, 250);
    sheet.setColumnWidth(2, 200);
    sheet.setColumnWidth(3, 350);
    sheet.setColumnWidth(4, 350);
    sheet.setColumnWidth(5, 400);
    sheet.getRange(2, 3).setValue("Theme: [Theme]\nDates: [Dates]\n\n[Add your generic baseline template text here to compare against]");
  }
  ss.setActiveSheet(sheet);
}

function runAudit() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Historical Forms Audit');
  if (!sheet) {
    SpreadsheetApp.getUi().alert('Audit sheet not found. Please run Setup Audit Sheet first.');
    return;
  }
  
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    const formUrl = data[i][0];
    const baselineDesc = data[i][2] || "";
    
    if (!formUrl || !formUrl.includes('forms.google.com')) continue;
    
    try {
      const form = FormApp.openByUrl(formUrl);
      const title = form.getTitle();
      const extractedDesc = form.getDescription() || "";
      
      // Update Title and Extracted Desc
      sheet.getRange(i + 1, 2).setValue(title);
      sheet.getRange(i + 1, 4).setValue(extractedDesc);
      
      // Compute Differences
      if (baselineDesc) {
        const richText = computeDiffRichText(baselineDesc, extractedDesc);
        sheet.getRange(i + 1, 5).setRichTextValue(richText);
      } else {
        sheet.getRange(i + 1, 5).setValue(extractedDesc); // No baseline to compare
      }
      
    } catch (e) {
      sheet.getRange(i + 1, 2).setValue("Error: " + e.message);
    }
  }
}

function computeDiffRichText(baselineStr, extractedStr) {
  const builder = SpreadsheetApp.newRichTextValue();
  builder.setText(extractedStr);
  
  const defaultStyle = SpreadsheetApp.newTextStyle().setForegroundColor("#000000").build();
  const highlightStyle = SpreadsheetApp.newTextStyle().setForegroundColor("#FF0000").setBold(true).build();
  
  builder.setTextStyle(0, extractedStr.length, defaultStyle);
  
  // Split into lines for comparison
  const extractedLines = extractedStr.split('\n');
  const baselineLines = baselineStr.split('\n');
  
  let currentIndex = 0;
  for (let i = 0; i < extractedLines.length; i++) {
    const line = extractedLines[i];
    const lineLength = line.length;
    const trimmedLine = line.trim();
    
    if (trimmedLine.length > 0) {
      let found = false;
      // Simple heuristic: if the line exists in baseline, or baseline contains this line
      for (let j = 0; j < baselineLines.length; j++) {
        const bTrimmed = baselineLines[j].trim();
        // Allow partial matches for things like "Theme: " where the extracted has "Theme: 2026 NCC"
        if (bTrimmed && (trimmedLine.includes(bTrimmed) || bTrimmed.includes(trimmedLine))) {
          found = true;
          break;
        }
      }
      
      if (!found) {
        builder.setTextStyle(currentIndex, currentIndex + lineLength, highlightStyle);
      }
    }
    
    currentIndex += lineLength + 1; // +1 for the \n
  }
  
  return builder.build();
}

// ==========================================
// TARGET EVENT SPREADSHEET RESOLVER
// ==========================================

/**
 * Returns column letter given 1-based column index (e.g. 1 -> A, 8 -> H).
 */
function getColumnLetter(colIndex) {
  let temp = colIndex;
  let letter = '';
  while (temp > 0) {
    let mod = (temp - 1) % 26;
    letter = String.fromCharCode(65 + mod) + letter;
    temp = Math.floor((temp - mod) / 26);
  }
  return letter;
}

/**
 * Queries the Sheets REST API via UrlFetchApp to extract underlying URIs from Google Drive smart chips.
 *
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {string} sheetName
 * @param {number} startRow
 * @param {number} endRow
 * @param {number} col
 * @returns {Object<number, string>} Map of rowNumber -> URI
 */
function fetchSmartChipUrlsFromSheetsApi(ss, sheetName, startRow, endRow, col) {
  const urlMap = {};
  if (!ss || startRow > endRow || col < 1) return urlMap;

  try {
    const ssId = ss.getId();
    const colLetter = getColumnLetter(col);
    const rangeA1 = `'${sheetName.replace(/'/g, "''")}'!${colLetter}${startRow}:${colLetter}${endRow}`;
    const endpoint = `https://sheets.googleapis.com/v4/spreadsheets/${ssId}?ranges=${encodeURIComponent(rangeA1)}&fields=sheets(data(rowData(values(hyperlink,chipRuns))))`;

    const token = ScriptApp.getOAuthToken();
    const res = UrlFetchApp.fetch(endpoint, {
      headers: { Authorization: "Bearer " + token },
      muteHttpExceptions: true
    });

    if (res.getResponseCode() === 200) {
      const data = JSON.parse(res.getContentText());
      const rowData = data.sheets?.[0]?.data?.[0]?.rowData;
      if (rowData && Array.isArray(rowData)) {
        for (let i = 0; i < rowData.length; i++) {
          const rowNum = startRow + i;
          const cellVals = rowData[i]?.values?.[0];
          if (cellVals) {
            if (cellVals.hyperlink && cellVals.hyperlink.startsWith("http")) {
              urlMap[rowNum] = cellVals.hyperlink;
            } else if (cellVals.chipRuns && Array.isArray(cellVals.chipRuns)) {
              for (const run of cellVals.chipRuns) {
                const uri = run.chip?.richLinkProperties?.uri;
                if (uri && uri.startsWith("http")) {
                  urlMap[rowNum] = uri;
                  break;
                }
              }
            }
          }
        }
      }
    } else {
      Logger.log("fetchSmartChipUrlsFromSheetsApi non-200 code: " + res.getResponseCode());
    }
  } catch (e) {
    Logger.log("fetchSmartChipUrlsFromSheetsApi exception: " + e.message);
  }
  return urlMap;
}

/**
 * Robustly resolves the target event response spreadsheet URL from a System Log row.
 * Handles Smart Chips, plain URLs, Drive file name searches across all shared drives, and folder lookups.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} logSheet
 * @param {number} rowNum
 * @param {Object} rowContext (headers, rowVals, urlMap)
 * @returns {string}
 */
function resolveUrlFromRowData(logSheet, rowNum, rowContext) {
  const { headers, rowVals, urlMap } = rowContext;

  // 1. Direct from Sheets API Smart Chip Map
  if (urlMap && urlMap[rowNum]) {
    return urlMap[rowNum];
  }

  const respSsUrlIdx = headers.indexOf("Response Sheet URL");
  const folderUrlIdx = headers.indexOf("Drive Folder URL");
  const titleIdx = headers.indexOf("Event Title");
  const templateIdx = headers.indexOf("Template Name");

  // 2. RichText link from cell
  if (respSsUrlIdx !== -1) {
    try {
      const cell = logSheet.getRange(rowNum, respSsUrlIdx + 1);
      const rtUrl = extractSheetUrlFromCell(cell);
      if (rtUrl && rtUrl.startsWith("http")) {
        return rtUrl;
      }
    } catch (e) {}
  }

  // 3. String value if raw URL
  const cellVal = (respSsUrlIdx !== -1 && rowVals[respSsUrlIdx]) ? String(rowVals[respSsUrlIdx]).trim() : "";
  if (cellVal.startsWith("http://") || cellVal.startsWith("https://") || cellVal.includes("/spreadsheets/d/")) {
    return cellVal;
  }

  // 4. If cellVal is a file name (Smart Chip display text), search Drive across My Drive and Shared Drives
  if (cellVal) {
    try {
      const cleanName = cellVal.replace(/'/g, "\\'");
      const searchRes = DriveApp.searchFiles(`title = '${cleanName}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`);
      if (searchRes.hasNext()) {
        return searchRes.next().getUrl();
      }
      const filesAny = DriveApp.searchFiles(`title = '${cleanName}' and trashed = false`);
      if (filesAny.hasNext()) {
        return filesAny.next().getUrl();
      }
      const files = DriveApp.getFilesByName(cellVal);
      if (files.hasNext()) {
        return files.next().getUrl();
      }
    } catch (e) {
      Logger.log("Drive file search error: " + e.message);
    }
  }

  // 5. Search inside the Drive Folder listed in Column I
  const folderVal = (folderUrlIdx !== -1 && rowVals[folderUrlIdx]) ? String(rowVals[folderUrlIdx]).trim() : "";
  if (folderVal) {
    let folder = null;
    const folderMatch = folderVal.match(/\/folders\/([a-zA-Z0-9_-]+)/);
    try {
      if (folderMatch) {
        folder = DriveApp.getFolderById(folderMatch[1]);
      } else {
        const cleanFolder = folderVal.replace(/'/g, "\\'");
        const folderSearch = DriveApp.searchFolders(`title = '${cleanFolder}' and trashed = false`);
        if (folderSearch.hasNext()) {
          folder = folderSearch.next();
        } else {
          const folders = DriveApp.getFoldersByName(folderVal);
          if (folders.hasNext()) folder = folders.next();
        }
      }
      if (folder) {
        const sheetFiles = folder.getFilesByType(MimeType.GOOGLE_SHEETS);
        if (sheetFiles.hasNext()) {
          return sheetFiles.next().getUrl();
        }
      }
    } catch (e) {
      Logger.log("Drive folder lookup error: " + e.message);
    }
  }

  // 6. Match from cached PropertiesService FormsToMonitor
  try {
    const props = PropertiesService.getScriptProperties();
    const formsToMonitor = JSON.parse(props.getProperty('FormsToMonitor') || '{}');
    const evTitle = (titleIdx !== -1 && rowVals[titleIdx]) ? String(rowVals[titleIdx]).trim().toLowerCase() : "";
    const tmplName = (templateIdx !== -1 && rowVals[templateIdx]) ? String(rowVals[templateIdx]).trim().toLowerCase() : "";

    for (const fId in formsToMonitor) {
      const cfg = formsToMonitor[fId];
      const cfgTitle = String(cfg.title || "").toLowerCase();
      if ((evTitle && cfgTitle === evTitle) || (tmplName && cfgTitle.includes(tmplName))) {
        if (cfg.sheetUrl) return cfg.sheetUrl;
        if (cfg.sheetId) return `https://docs.google.com/spreadsheets/d/${cfg.sheetId}/edit`;
      }
    }
  } catch (e) {}

  return "";
}

/**
 * Extracts a valid spreadsheet URL or ID from a spreadsheet cell.
 * Robustly inspects RichText links (Smart Chips & Hyperlinks), formulas, and plain values.
 *
 * @param {GoogleAppsScript.Spreadsheet.Range} cell
 * @returns {string}
 */
function extractSheetUrlFromCell(cell) {
  if (!cell) return "";

  // 1. Inspect RichTextValue (handles Google Drive Smart Chips & formatted hyperlinks)
  try {
    const rt = cell.getRichTextValue();
    if (rt) {
      const linkUrl = rt.getLinkUrl();
      if (linkUrl && linkUrl.startsWith("http")) return linkUrl.trim();
      const runs = rt.getRuns();
      if (runs && runs.length > 0) {
        for (let i = 0; i < runs.length; i++) {
          const runUrl = runs[i].getLinkUrl();
          if (runUrl && runUrl.startsWith("http")) return runUrl.trim();
        }
      }
    }
  } catch (e) {
    Logger.log("extractSheetUrlFromCell richText check error: " + e.message);
  }

  // 2. Inspect Formula for =HYPERLINK("...", "...")
  try {
    const formula = cell.getFormula();
    if (formula) {
      const match = formula.match(/HYPERLINK\(\s*"([^"]+)"/i);
      if (match && match[1]) return match[1].trim();
    }
  } catch (e) {}

  // 3. Inspect plain string value
  const val = String(cell.getValue() || "").trim();
  if (val.startsWith("http://") || val.startsWith("https://")) {
    return val;
  }

  return "";
}

/**
 * Robustly opens a Google Spreadsheet given a URL, edit link, or standalone Sheet ID.
 *
 * @param {string} urlOrId
 * @returns {GoogleAppsScript.Spreadsheet.Spreadsheet}
 */
function openSpreadsheetFromUrlOrId(urlOrId) {
  if (!urlOrId) return null;
  const str = String(urlOrId).trim();
  const match = str.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (match && match[1]) {
    return SpreadsheetApp.openById(match[1]);
  }
  if (str.length > 25 && !str.includes("/") && !str.includes(" ")) {
    return SpreadsheetApp.openById(str);
  }
  return SpreadsheetApp.openByUrl(str);
}

/**
 * Retrieves event metadata from a specific row in the System Log.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} logSheet
 * @param {number} row
 * @param {Object<number, string>} [cachedUrlMap]
 * @returns {{row: number, title: string, template: string, year: string, coordinator: string, sheetUrl: string}|null}
 */
function getEventFromSystemLogRow(logSheet, row, cachedUrlMap) {
  if (!logSheet || row < 2) return null;
  const numCols = logSheet.getLastColumn();
  if (numCols < 1) return null;

  const headers = logSheet.getRange(1, 1, 1, numCols).getValues()[0].map(h => String(h || "").trim());
  const rowVals = logSheet.getRange(row, 1, 1, numCols).getValues()[0];

  const titleIdx = headers.indexOf("Event Title");
  const templateIdx = headers.indexOf("Template Name");
  const yearIdx = headers.indexOf("Event Year");
  const coordIdx = headers.indexOf("Coordinator");
  const respSsUrlIdx = headers.indexOf("Response Sheet URL");

  let urlMap = cachedUrlMap || null;
  if (!urlMap && respSsUrlIdx !== -1) {
    urlMap = fetchSmartChipUrlsFromSheetsApi(logSheet.getParent(), logSheet.getName(), row, row, respSsUrlIdx + 1);
  }

  const sheetUrl = resolveUrlFromRowData(logSheet, row, {
    headers: headers,
    rowVals: rowVals,
    urlMap: urlMap
  });

  const title = (titleIdx !== -1 && rowVals[titleIdx]) ? String(rowVals[titleIdx]).trim() :
                ((templateIdx !== -1 && rowVals[templateIdx]) ? String(rowVals[templateIdx]).trim() : `Event at Row ${row}`);
  const template = (templateIdx !== -1 && rowVals[templateIdx]) ? String(rowVals[templateIdx]).trim() : "";
  const year = (yearIdx !== -1 && rowVals[yearIdx]) ? String(rowVals[yearIdx]).trim() : "";
  const coordinator = (coordIdx !== -1 && rowVals[coordIdx]) ? String(rowVals[coordIdx]).trim() : "";

  return {
    row: row,
    title: title,
    template: template,
    year: year,
    coordinator: coordinator,
    sheetUrl: sheetUrl
  };
}

/**
 * Retrieves all active (non-archived) events with response sheet URLs from the System Log.
 *
 * @returns {Array<{row: number, title: string, template: string, year: string, coordinator: string, sheetUrl: string}>}
 */
function getEventsFromSystemLog() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const logSheet = ss.getSheetByName("System Log");
  if (!logSheet || logSheet.getLastRow() < 2) return [];

  const lastRow = logSheet.getLastRow();
  const lastCol = logSheet.getLastColumn();
  const numRows = lastRow - 1;
  const headers = logSheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h || "").trim());

  const titleIdx = headers.indexOf("Event Title");
  const templateIdx = headers.indexOf("Template Name");
  const yearIdx = headers.indexOf("Event Year");
  const coordIdx = headers.indexOf("Coordinator");
  const respSsUrlIdx = headers.indexOf("Response Sheet URL");
  const archiveStatusIdx = headers.indexOf("Archive Status");

  if (respSsUrlIdx === -1) return [];

  const urlMap = fetchSmartChipUrlsFromSheetsApi(ss, logSheet.getName(), 2, lastRow, respSsUrlIdx + 1);
  const values = logSheet.getRange(2, 1, numRows, lastCol).getValues();

  const events = [];
  for (let i = 0; i < numRows; i++) {
    const rowNum = i + 2;
    const row = values[i];

    if (archiveStatusIdx !== -1 && String(row[archiveStatusIdx]).toLowerCase().trim() === "archived") {
      continue;
    }

    const sheetUrl = resolveUrlFromRowData(logSheet, rowNum, {
      headers: headers,
      rowVals: row,
      urlMap: urlMap
    });

    if (!sheetUrl) continue;

    const title = (titleIdx !== -1 && row[titleIdx]) ? String(row[titleIdx]).trim() :
                  ((templateIdx !== -1 && row[templateIdx]) ? String(row[templateIdx]).trim() : `Event at Row ${rowNum}`);
    const template = (templateIdx !== -1 && row[templateIdx]) ? String(row[templateIdx]).trim() : "";
    const year = (yearIdx !== -1 && row[yearIdx]) ? String(row[yearIdx]).trim() : "";
    const coordinator = (coordIdx !== -1 && row[coordIdx]) ? String(row[coordIdx]).trim() : "";

    events.push({
      row: rowNum,
      title: title,
      template: template,
      year: year,
      coordinator: coordinator,
      sheetUrl: sheetUrl
    });
  }

  return events;
}

/**
 * Intelligent hybrid resolver for target event spreadsheets across all Advanced Maintenance and
 * Transportation menu actions.
 *
 * 1. Active Event Sheet: If currently inside an event responses sheet, uses it directly.
 * 2. Active Row Detection: If viewing the System Log, automatically detects the highlighted row's event and prompts to confirm.
 * 3. Smart Picker Fallback: If not on an event row, presents a numbered list of events from the System Log (or allows pasting a custom URL).
 *
 * @param {GoogleAppsScript.Base.Ui} ui
 * @param {string} actionTitle Name of the action being performed (e.g. "Rebuild Summary Dashboard")
 * @returns {GoogleAppsScript.Spreadsheet.Spreadsheet|null} Target spreadsheet or null if aborted
 */
function resolveTargetEventSpreadsheet(ui, actionTitle) {
  const activeSs = SpreadsheetApp.getActiveSpreadsheet();

  // 1. Direct execution inside an Event Response Sheet
  if (activeSs && !activeSs.getSheetByName("System Log") && !activeSs.getSheetByName("Templates") &&
      (activeSs.getSheetByName("Form Responses 1") || activeSs.getSheetByName("Pickup") || activeSs.getSheetByName("Drop-Off") || activeSs.getSheetByName("Summary Dashboard"))) {
    return activeSs;
  }

  // 2. Context-Aware Active Row Detection on "System Log"
  const activeSheet = activeSs ? activeSs.getActiveSheet() : null;
  if (activeSheet && activeSheet.getName() === "System Log") {
    const selectedRow = activeSheet.getActiveRange().getRow();
    if (selectedRow >= 2 && selectedRow <= activeSheet.getLastRow()) {
      const activeEvent = getEventFromSystemLogRow(activeSheet, selectedRow);
      if (activeEvent && activeEvent.sheetUrl) {
        const choice = ui.alert(
          actionTitle,
          `Target Event Detected (System Log Row ${selectedRow}):\n\n` +
          `• Event: ${activeEvent.title}\n` +
          (activeEvent.template ? `• Template: ${activeEvent.template}\n` : "") +
          (activeEvent.coordinator ? `• Coordinator: ${activeEvent.coordinator}\n` : "") +
          `\nDo you want to run "${actionTitle}" on this event's response sheet?\n\n` +
          `• Click YES to proceed with this event.\n` +
          `• Click NO to select a different event from the list.\n` +
          `• Click CANCEL to abort.`,
          ui.ButtonSet.YES_NO_CANCEL
        );

        if (choice === ui.Button.YES) {
          try {
            return openSpreadsheetFromUrlOrId(activeEvent.sheetUrl);
          } catch (e) {
            ui.alert("Error", `Could not open spreadsheet for "${activeEvent.title}": ${e.message}`, ui.ButtonSet.OK);
            return null;
          }
        } else if (choice === ui.Button.CANCEL) {
          return null;
        }
        // If choice === NO, fall through to picker below!
      }
    }
  }

  // 3. Smart Event Picker Fallback
  const events = getEventsFromSystemLog();
  if (events.length > 0) {
    let listText = "";
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      const yrText = ev.year ? ` [${ev.year}]` : "";
      listText += `${i + 1}. [Row ${ev.row}] ${ev.title}${yrText}\n`;
    }

    const prompt = ui.prompt(
      actionTitle,
      `Choose an event by entering its number (1-${events.length}), or paste any Google Sheet URL:\n\n` +
      listText +
      `\nEnter number (1-${events.length}) or paste URL:`,
      ui.ButtonSet.OK_CANCEL
    );

    if (prompt.getSelectedButton() !== ui.Button.OK) return null;
    const input = prompt.getResponseText().trim();
    if (!input) return null;

    // Check if input is a number matching one of the events
    const num = parseInt(input, 10);
    if (!isNaN(num) && num >= 1 && num <= events.length && String(num) === input) {
      const selectedEvent = events[num - 1];
      try {
        return openSpreadsheetFromUrlOrId(selectedEvent.sheetUrl);
      } catch (e) {
        ui.alert("Error", `Could not open spreadsheet for "${selectedEvent.title}": ${e.message}`, ui.ButtonSet.OK);
        return null;
      }
    }

    // Otherwise treat as URL or Sheet ID
    try {
      return openSpreadsheetFromUrlOrId(input);
    } catch (err) {
      ui.alert("Error", "Could not open spreadsheet. Please check the URL/ID or entered number: " + err.message, ui.ButtonSet.OK);
      return null;
    }
  }

  // 4. Default fallback if System Log has no events
  const defaultPrompt = ui.prompt(
    actionTitle,
    "Enter the Google Sheet URL of the Event Response Spreadsheet:",
    ui.ButtonSet.OK_CANCEL
  );
  if (defaultPrompt.getSelectedButton() !== ui.Button.OK) return null;
  const rawUrl = defaultPrompt.getResponseText().trim();
  if (!rawUrl) return null;

  try {
    return openSpreadsheetFromUrlOrId(rawUrl);
  } catch (err) {
    ui.alert("Error", "Could not open spreadsheet. Please check the URL and permissions: " + err.message, ui.ButtonSet.OK);
    return null;
  }
}

// ==========================================
// V2 UPGRADE TOOL
// ==========================================

function upgradeExistingSheet() {
  const ui = SpreadsheetApp.getUi();
  const ss = resolveTargetEventSpreadsheet(ui, 'Upgrade Existing Sheet (Full Sync)');
  if (!ss) return;
  
  const responsesSheet = ss.getSheetByName('Form Responses 1');
  if (!responsesSheet) {
    ui.alert('Error', `Could not find "Form Responses 1" tab in "${ss.getName()}". Is this a valid Google Forms response sheet?`, ui.ButtonSet.OK);
    return;
  }
  
  const confirm = ui.alert('Confirm Upgrade', `Found spreadsheet: "${ss.getName()}".\n\nThis will backup the old Logistics/Pickup/Drop-Off sheets, generate dedicated Lodging & Room Inventory tabs, create a new Summary Dashboard, and fully resync all historical data. Continue?`, ui.ButtonSet.YES_NO);
  if (confirm !== ui.Button.YES) return;
  
  // 1. Rename Old Sheets & Save Existing Manual Data from Logistics and Lodging
  const savedLogisticsData = {};
  const currentLogSheet = ss.getSheetByName('Logistics');
  if (currentLogSheet) {
    const oldValues = currentLogSheet.getDataRange().getValues();
    if (oldValues.length > 1) {
      const oldH = oldValues[0].map(h => String(h).trim());
      const oldEmailIdx = oldH.indexOf('Email');
      const oldFirstIdx = oldH.indexOf('First Name');
      const oldLastIdx = oldH.indexOf('Last Name');
      const oldRoomIdx = oldH.indexOf('Room Assignment');
      const oldGroupIdx = oldH.indexOf('Group/Team');
      const oldNotesIdx = oldH.indexOf('Notes');
      
      for (let r = 1; r < oldValues.length; r++) {
        const row = oldValues[r];
        const email = oldEmailIdx !== -1 ? String(row[oldEmailIdx] || '').trim().toLowerCase() : '';
        const nameKey = (oldFirstIdx !== -1 && oldLastIdx !== -1) ? 
          `${String(row[oldFirstIdx] || '').trim().toLowerCase()}_${String(row[oldLastIdx] || '').trim().toLowerCase()}` : '';
        const entry = {
          room: oldRoomIdx !== -1 ? row[oldRoomIdx] : '',
          building: '',
          bedSpot: '',
          lodgingNotes: '',
          group: oldGroupIdx !== -1 ? row[oldGroupIdx] : '',
          notes: oldNotesIdx !== -1 ? row[oldNotesIdx] : ''
        };
        if (email) savedLogisticsData[email] = entry;
        if (nameKey) savedLogisticsData[nameKey] = entry;
      }
    }
  }

  const currentLodgSheet = ss.getSheetByName('Lodging');
  if (currentLodgSheet) {
    const oldLodgValues = currentLodgSheet.getDataRange().getValues();
    if (oldLodgValues.length > 1) {
      const oldH = oldLodgValues[0].map(h => String(h).trim());
      const oldEmailIdx = oldH.indexOf('Email');
      const oldFirstIdx = oldH.indexOf('First Name');
      const oldLastIdx = oldH.indexOf('Last Name');
      const oldRoomIdx = oldH.indexOf('Room Assignment');
      const oldBldgIdx = oldH.indexOf('Building');
      const oldBedIdx = oldH.indexOf('Bed / Spot');
      const oldLodgNotesIdx = oldH.indexOf('Lodging Notes');

      for (let r = 1; r < oldLodgValues.length; r++) {
        const row = oldLodgValues[r];
        const email = oldEmailIdx !== -1 ? String(row[oldEmailIdx] || '').trim().toLowerCase() : '';
        const nameKey = (oldFirstIdx !== -1 && oldLastIdx !== -1) ? 
          `${String(row[oldFirstIdx] || '').trim().toLowerCase()}_${String(row[oldLastIdx] || '').trim().toLowerCase()}` : '';
        const existing = (email && savedLogisticsData[email]) || (nameKey && savedLogisticsData[nameKey]) || { room: '', building: '', bedSpot: '', lodgingNotes: '', group: '', notes: '' };
        if (oldRoomIdx !== -1 && row[oldRoomIdx]) existing.room = row[oldRoomIdx];
        if (oldBldgIdx !== -1 && row[oldBldgIdx]) existing.building = row[oldBldgIdx];
        if (oldBedIdx !== -1 && row[oldBedIdx]) existing.bedSpot = row[oldBedIdx];
        if (oldLodgNotesIdx !== -1 && row[oldLodgNotesIdx]) existing.lodgingNotes = row[oldLodgNotesIdx];
        if (email) savedLogisticsData[email] = existing;
        if (nameKey) savedLogisticsData[nameKey] = existing;
      }
    }
  }

  const oldNames = ['Logistics', 'Lodging', 'Daily Lodging Schedule', 'Pickup', 'Drop-Off', 'Summary Dashboard', 'Airport Summary'];
  oldNames.forEach(name => {
    const s = ss.getSheetByName(name);
    if (s) {
       let backupName = name + '_Old';
       let counter = 1;
       while (ss.getSheetByName(backupName)) {
         backupName = name + '_Old_' + counter;
         counter++;
       }
       s.setName(backupName);
    }
  });
  
  // 2. Read headers to determine what questions were asked
  const headers = responsesSheet.getRange(1, 1, 1, responsesSheet.getLastColumn()).getDisplayValues()[0];
  const selectedNames = [];
  headers.forEach(h => {
     if (h) selectedNames.push(h);
  });
  
  // 3. Create Summary Dashboard
  setupSummaryDashboard(ss, selectedNames);
  setupDailyLodgingScheduleSheet(ss, selectedNames);

  // 4. Create Pickup & Drop-Off Sheets
  const { pickupSheet, dropoffSheet } = setupTransportationSheets(ss);
  const pickupHeaders = pickupSheet.getRange(1, 1, 1, pickupSheet.getLastColumn()).getValues()[0];
  const dropoffHeaders = dropoffSheet.getRange(1, 1, 1, dropoffSheet.getLastColumn()).getValues()[0];

  // 5. Create Streamlined Logistics Sheet
  const logisticsSheet = setupLogisticsSheet(ss, selectedNames);
  const logHeaders = logisticsSheet.getRange(1, 1, 1, logisticsSheet.getLastColumn()).getValues()[0];
  const autoColCount = logHeaders.indexOf("Group/Team") !== -1 ? logHeaders.indexOf("Group/Team") : (logHeaders.length - 2);

  // 6. Create Dedicated Lodging & Room Inventory Sheets (preserving any existing Room Inventory rows)
  const lodgingSheet = setupLodgingSheet(ss, selectedNames);
  setupRoomInventorySheet(ss, lodgingSheet, true);
  const lodgHeaders = lodgingSheet.getRange(1, 1, 1, lodgingSheet.getLastColumn()).getValues()[0];
  const lodgAutoColCount = lodgHeaders.indexOf("Room Assignment") !== -1 ? lodgHeaders.indexOf("Room Assignment") : (lodgHeaders.length - 4);
  const hasStayingQuestion = selectedNames.some(isStayingAtChurchField);

  // 7. Loop through all responses and run masterRespondToRegistration-style logic
  const responseData = responsesSheet.getDataRange().getDisplayValues();
  const pickupRows = [];
  const dropoffRows = [];
  const logisticsRows = [];
  const lodgingRows = [];
  
  const syncResponses = (headersRow, rowData) => {
      const responses = {};
      for (let i = 0; i < headersRow.length; i++) {
          responses[String(headersRow[i])] = [String(rowData[i])];
      }
      
      let emailRecipient = "";
      let firstName = "Registrant";
      let lastName = "", phone = "", arrDetails = "", arrDate = "", arrTime = "", depCity = "", arrCity = "", arrAirline = "", arrFlight = "";
      let depDetails = "", depDate = "", depTime = "", depCityOut = "", depAirline = "", depFlight = "", destCity = "";
      let arrTrainStation = "", arrCarrier = "", arrTrainNumber = "";
      let depTrainStation = "", depCarrier = "", depTrainNumber = "";

      if (responses["Email Address"] && responses["Email Address"][0]) {
        emailRecipient = responses["Email Address"][0];
      }
      for (let header in responses) {
        let hLower = header.toLowerCase();
        let val = responses[header][0];
        
        if (!emailRecipient && hLower.includes("email") && !hLower.includes("minor")) {
           emailRecipient = val;
        }
        if (hLower.includes("first name")) { if (val) firstName = val; }
        else if (hLower.includes("last name")) lastName = val;
        else if (hLower.includes("phone") && !hLower.includes("emergency")) phone = formatSheetTextValue(val, true);
        else if (hLower.includes("arrival details") || hLower.includes("arrival arrangements") || hLower.includes("arriving by")) arrDetails = val;
        else if (hLower.includes("arrival date")) arrDate = val;
        else if (hLower.includes("arrival time")) arrTime = val;
        else if (hLower.includes("departing city")) depCity = val;
        else if (hLower.includes("arrival city")) arrCity = val;
        else if (hLower.includes("arrival airline")) arrAirline = val;
        else if (hLower.includes("arrival flight number")) arrFlight = val;
        else if (hLower.includes("arrival train") || (hLower.includes("arrival") && hLower.includes("station"))) arrTrainStation = val;
        else if (hLower.includes("arrival carrier")) arrCarrier = val;
        else if (hLower.includes("arrival train/bus number") || (hLower.includes("arrival") && hLower.includes("bus number"))) arrTrainNumber = val;
        else if (hLower.includes("departure details") || hLower.includes("departure arrangements") || hLower.includes("departing by")) depDetails = val;
        else if (hLower.includes("departure date")) depDate = val;
        else if (hLower.includes("departure time")) depTime = val;
        else if (hLower.includes("departure city") && !hLower.includes("departing")) depCityOut = val;
        else if (hLower.includes("departure airline")) depAirline = val;
        else if (hLower.includes("departure flight number")) depFlight = val;
        else if (hLower.includes("destination city")) destCity = val;
        else if (hLower.includes("departure train") || (hLower.includes("departure") && hLower.includes("station"))) depTrainStation = val;
        else if (hLower.includes("departure carrier")) depCarrier = val;
        else if (hLower.includes("departure train/bus number") || (hLower.includes("departure") && hLower.includes("bus number"))) depTrainNumber = val;
      }
      
      if (!emailRecipient) return;
      
      // Pickup Sync
      const isFlightArr = arrDetails && arrDetails.toLowerCase().includes("flight");
      const isTrainArr = arrDetails && (arrDetails.toLowerCase().includes("train") || arrDetails.toLowerCase().includes("bus"));
      if (isFlightArr || isTrainArr) {
          const newRowData = [firstName, lastName, emailRecipient, phone, arrDetails, arrDate, arrTime, depCity, arrCity, arrAirline, arrFlight, arrTrainStation, arrCarrier, arrTrainNumber, "Active", "", ""];
          pickupRows.push(buildFullTransportationRow(pickupHeaders, newRowData, "Unassigned"));
      }
      
      // Drop-Off Sync
      const isFlightDep = depDetails && depDetails.toLowerCase().includes("flight");
      const isTrainDep = depDetails && (depDetails.toLowerCase().includes("train") || depDetails.toLowerCase().includes("bus"));
      if (isFlightDep || isTrainDep) {
          const updateData = [firstName, lastName, emailRecipient, phone, depDetails, depDate, depTime, depCityOut, depAirline, depFlight, destCity, depTrainStation, depCarrier, depTrainNumber, "Active", "", ""];
          dropoffRows.push(buildFullTransportationRow(dropoffHeaders, updateData, "Unassigned"));
      }
      
      // Logistics Sync
      const newLogRowData = [];
      let stayingAnswer = "";
      for (let i = 0; i < autoColCount; i++) {
           const logHeader = logHeaders[i];
           let mappedValue = "";
           if (logHeader === "First Name") mappedValue = firstName;
           else if (logHeader === "Last Name") mappedValue = lastName;
           else if (logHeader === "Email") mappedValue = emailRecipient;
           else if (logHeader === "Phone") mappedValue = phone;
           else {
               for (const respHeader in responses) {
                   let hLower = respHeader.toLowerCase();
                   let val = responses[respHeader][0] || "";
                   if (isStayingAtChurchField(respHeader) && val) stayingAnswer = val;
                   if (logHeader === "Gender" && hLower.startsWith("gender")) mappedValue = val;
                   else if (logHeader === "Age" && (hLower === "age" || (hLower.startsWith("age") && !hLower.includes("group")))) mappedValue = val;
                   else if (logHeader === "Parent/Guardian" && hLower.includes("parent/guardian") && !hLower.includes("signature")) mappedValue = val;
                   else if (logHeader === "Grade" && hLower.startsWith("grade")) mappedValue = val;
                   else if (logHeader === "Age Group" && hLower.includes("age group")) mappedValue = val;
                   else if (logHeader === "Local Church/Place of Worship" && (hLower.includes("local church") || hLower.includes("fellowship"))) mappedValue = val;
                   else if (logHeader === "Staying at Host Church?" && isStayingAtChurchField(respHeader)) mappedValue = val;
                   else if (logHeader === "Food/Medicine Restrictions" && hLower.includes("food/medicine")) mappedValue = val;
                   else if (logHeader === "Other Special Needs" && hLower.includes("other special needs")) mappedValue = val;
                   else if (logHeader === "Emergency Contact Person" && hLower.includes("emergency contact person")) mappedValue = val;
                   else if (logHeader === "Emergency Contact Relationship" && hLower.includes("emergency contact relationship")) mappedValue = val;
                   else if (logHeader === "Emergency Contact Phone" && hLower.includes("emergency contact phone") && !hLower.includes("evening")) mappedValue = formatSheetTextValue(val, true);
               }
           }
           const isPhoneCol = (logHeader === "Phone" || logHeader === "Emergency Contact Phone");
           newLogRowData.push(formatSheetTextValue(mappedValue, isPhoneCol));
      }
      const keyEmail = emailRecipient.toLowerCase().trim();
      const keyName = `${firstName.toLowerCase().trim()}_${lastName.toLowerCase().trim()}`;
      const saved = savedLogisticsData[keyEmail] || savedLogisticsData[keyName] || { room: "", building: "", bedSpot: "", lodgingNotes: "", group: "", notes: "" };
      const manualData = [saved.group || "", saved.notes || ""];
      logisticsRows.push([...newLogRowData, ...manualData]);

      // Dedicated Lodging Sync (only participants staying at host church)
      if (!stayingAnswer) {
        for (const respHeader in responses) {
          if (isStayingAtChurchField(respHeader)) {
            stayingAnswer = responses[respHeader][0] || "";
            break;
          }
        }
      }
      const needsLodging = hasStayingQuestion ? isStayingAtChurchResponse(stayingAnswer) : true;
      if (needsLodging) {
        const newLodgRowData = [];
        for (let i = 0; i < lodgAutoColCount; i++) {
          const lHeader = lodgHeaders[i];
          if (lHeader === "Status") {
            newLodgRowData.push("Active");
            continue;
          }
          let mappedValue = "";
          if (lHeader === "First Name") mappedValue = firstName;
          else if (lHeader === "Last Name") mappedValue = lastName;
          else if (lHeader === "Email") mappedValue = emailRecipient;
          else if (lHeader === "Phone") mappedValue = phone;
          else {
            for (const respHeader in responses) {
              let hLower = respHeader.toLowerCase();
              let val = responses[respHeader][0] || "";
              if (lHeader === "Gender" && hLower.startsWith("gender")) mappedValue = val;
              else if (lHeader === "Age" && (hLower === "age" || (hLower.startsWith("age") && !hLower.includes("group")))) mappedValue = val;
              else if (lHeader === "Parent/Guardian" && hLower.includes("parent/guardian") && !hLower.includes("signature")) mappedValue = val;
              else if (lHeader === "Grade" && hLower.startsWith("grade")) mappedValue = val;
              else if (lHeader === "Age Group" && hLower.includes("age group")) mappedValue = val;
              else if (lHeader === "Local Church/Place of Worship" && (hLower.includes("local church") || hLower.includes("fellowship"))) mappedValue = val;
              else if (lHeader === "Staying at Host Church?" && isStayingAtChurchField(respHeader)) mappedValue = val;
              else if (lHeader === "Arrival Date" && (hLower.includes("arrival date") || hLower.includes("抵達日期"))) mappedValue = val;
              else if (lHeader === "Departure Date" && (hLower.includes("departure date") || hLower.includes("出發日期"))) mappedValue = val;
              else if (lHeader === "Lodging Before" && hLower.includes("lodging before")) mappedValue = val;
              else if (lHeader === "Lodging After" && hLower.includes("lodging after")) mappedValue = val;
              else if (lHeader === "Exact Lodging Dates" && (hLower.includes("exact dates") || hLower.includes("exact lodging dates"))) mappedValue = val;
              else if (lHeader === "Sleeping Bag/Pillow" && (hLower.includes("sleeping bag") || hLower.includes("pillow"))) mappedValue = val;
              else if (lHeader === "Sleep Preferences & Habits" && hLower.includes("sleep preferences")) mappedValue = val;
              else if (lHeader === "Other Special Needs" && hLower.includes("other special needs")) mappedValue = val;
            }
          }
          const isPhoneCol = (lHeader === "Phone");
          newLodgRowData.push(formatSheetTextValue(mappedValue, isPhoneCol));
        }
        const bldgCell = getBuildingLookupFormula();
        const lodgManual = [saved.room || "", bldgCell, saved.bedSpot || "", saved.lodgingNotes || ""];
        lodgingRows.push([...newLodgRowData, ...lodgManual]);
      }
  };
  
  if (responseData.length > 1) {
    const hRow = responseData[0];
    for (let i = 1; i < responseData.length; i++) {
       syncResponses(hRow, responseData[i]);
    }
  }

  // Batch write all accumulated rows to avoid sequential appendRow quota/timeout limits
  if (pickupRows.length > 0) {
    pickupSheet.getRange(2, 1, pickupRows.length, pickupRows[0].length).setValues(pickupRows);
  }
  if (dropoffRows.length > 0) {
    dropoffSheet.getRange(2, 1, dropoffRows.length, dropoffRows[0].length).setValues(dropoffRows);
  }
  if (logisticsRows.length > 0) {
    logisticsSheet.getRange(2, 1, logisticsRows.length, logisticsRows[0].length).setValues(logisticsRows);
  }
  if (lodgingRows.length > 0) {
    lodgingSheet.getRange(2, 1, lodgingRows.length, lodgingRows[0].length).setValues(lodgingRows);
  }
  
  // Sort
  if (pickupSheet.getLastRow() > 1) {
     pickupSheet.getRange(2, 1, pickupSheet.getLastRow() - 1, pickupSheet.getLastColumn()).sort([{column: 6, ascending: true}, {column: 7, ascending: true}, {column: 9, ascending: true}]);
  }
  if (dropoffSheet.getLastRow() > 1) {
     dropoffSheet.getRange(2, 1, dropoffSheet.getLastRow() - 1, dropoffSheet.getLastColumn()).sort([{column: 6, ascending: true}, {column: 7, ascending: true}, {column: 8, ascending: true}]);
  }
  if (logisticsSheet.getLastRow() > 1) {
     logisticsSheet.getRange(2, 1, logisticsSheet.getLastRow() - 1, logisticsSheet.getLastColumn()).sort([{column: 2, ascending: true}]);
  }
  if (lodgingSheet.getLastRow() > 1) {
     lodgingSheet.getRange(2, 1, lodgingSheet.getLastRow() - 1, lodgingSheet.getLastColumn()).sort([{column: 2, ascending: true}]);
  }

  // 8. Set up Printable Check-In & Change Log Sheets and refresh Summary Dashboard
  syncCheckInAndChangeLogForSheet(ss);

  // 9. Create Airport Summary Sheet
  const hasAirport = selectedNames.some(n => n.includes("Arrival City/Airport") || n.includes("Departure City/Airport") || n.includes("Arrival Details") || n.includes("Departure Details"));
  setupAirportSummarySheet(ss, hasAirport);

  ui.alert('Success', 'Spreadsheet successfully upgraded with dedicated Lodging, Room Inventory, Printable Check-In, and Change Log tabs!', ui.ButtonSet.OK);
}

/**
 * Menu handler to non-destructively set up or synchronize the dedicated Lodging and Room Inventory tabs
 * on an existing event response spreadsheet, migrating any existing room assignments from Logistics.
 */
function syncLodgingAndRoomsMenu() {
  const ui = SpreadsheetApp.getUi();
  const targetSs = resolveTargetEventSpreadsheet(ui, 'Setup / Sync Lodging & Room Inventory Tabs');
  if (!targetSs) return;

  const result = syncLodgingAndRoomsForSheet(targetSs);
  if (result.success) {
    ui.alert('Success', result.message, ui.ButtonSet.OK);
  } else {
    ui.alert('Error', result.message, ui.ButtonSet.OK);
  }
}

/**
 * Sidebar handler to set up / sync Lodging and Room Inventory tabs for a monitored event by formId.
 */
function syncLodgingAndRoomsByFormId(formId) {
  if (!formId) throw new Error("No event selected.");
  assertCallerCanAccessEvent_(formId);
  const props = PropertiesService.getScriptProperties();
  const formsToMonitor = JSON.parse(props.getProperty('FormsToMonitor') || '{}');
  const cfg = formsToMonitor[formId];
  let sheetUrl = cfg && cfg.sheetUrl ? cfg.sheetUrl : "";
  if (!sheetUrl) {
    const form = FormApp.openById(formId);
    const destId = form.getDestinationId();
    if (!destId) throw new Error("No linked response spreadsheet found for this event.");
    const targetSs = SpreadsheetApp.openById(destId);
    return syncLodgingAndRoomsForSheet(targetSs);
  }
  const targetSs = SpreadsheetApp.openByUrl(sheetUrl);
  return syncLodgingAndRoomsForSheet(targetSs);
}

/**
 * Sidebar handler to rebuild Summary Dashboard for a monitored event by formId.
 */
function rebuildSummaryDashboardByFormId(formId) {
  if (!formId) throw new Error("No event selected.");
  assertCallerCanAccessEvent_(formId);
  const props = PropertiesService.getScriptProperties();
  const formsToMonitor = JSON.parse(props.getProperty('FormsToMonitor') || '{}');
  const cfg = formsToMonitor[formId];
  let sheetUrl = cfg && cfg.sheetUrl ? cfg.sheetUrl : "";
  let targetSs;
  if (sheetUrl) {
    targetSs = openSpreadsheetFromUrlOrId(sheetUrl);
  } else {
    const form = FormApp.openById(formId);
    const destId = form.getDestinationId();
    if (!destId) throw new Error("No linked response spreadsheet found for this event.");
    targetSs = SpreadsheetApp.openById(destId);
  }

  const responsesSheet = targetSs.getSheetByName("Form Responses 1");
  if (!responsesSheet) {
    throw new Error(`Could not find "Form Responses 1" tab in "${targetSs.getName()}".`);
  }

  const respData = responsesSheet.getDataRange().getDisplayValues();
  const selectedNames = respData.length > 0 ? respData[0].map(h => String(h).trim()).filter(Boolean) : [];
  setupSummaryDashboard(targetSs, selectedNames);
  setupDailyLodgingScheduleSheet(targetSs, selectedNames);
  return { success: true, message: `Successfully rebuilt the "Summary Dashboard" tab for "${targetSs.getName()}"!` };
}

/**
 * Core non-destructive initializer/synchronizer for Lodging & Room Inventory tabs.
 * Preserves existing Room Inventory rows and migrates any Room Assignments from Logistics or Lodging.
 */
function syncLodgingAndRoomsForSheet(targetSs) {
  const responsesSheet = targetSs.getSheetByName("Form Responses 1");
  if (!responsesSheet) {
    return { success: false, message: 'Could not find "Form Responses 1" tab in this spreadsheet.' };
  }

  const respData = responsesSheet.getDataRange().getDisplayValues();
  if (respData.length < 1) {
    return { success: false, message: 'The "Form Responses 1" sheet contains no headers.' };
  }

  const selectedNames = respData[0].map(h => String(h).trim()).filter(Boolean);
  const hasStayingQuestion = selectedNames.some(isStayingAtChurchField);

  // Preserve any existing room assignments from Logistics and/or Lodging
  const savedLodgingMap = {};
  const existingLogSheet = targetSs.getSheetByName("Logistics");
  if (existingLogSheet && existingLogSheet.getLastRow() > 1) {
    const lVals = existingLogSheet.getDataRange().getValues();
    const lH = lVals[0].map(h => String(h).trim());
    const emailIdx = lH.indexOf("Email");
    const firstIdx = lH.indexOf("First Name");
    const lastIdx = lH.indexOf("Last Name");
    const roomIdx = lH.indexOf("Room Assignment");
    const notesIdx = lH.indexOf("Notes");

    for (let r = 1; r < lVals.length; r++) {
      const row = lVals[r];
      const emailKey = emailIdx !== -1 ? String(row[emailIdx] || "").trim().toLowerCase() : "";
      const nameKey = (firstIdx !== -1 && lastIdx !== -1) ?
        `${String(row[firstIdx] || "").trim().toLowerCase()}_${String(row[lastIdx] || "").trim().toLowerCase()}` : "";
      const entry = {
        room: roomIdx !== -1 ? String(row[roomIdx] || "").trim() : "",
        building: "",
        bedSpot: "",
        lodgingNotes: notesIdx !== -1 ? String(row[notesIdx] || "").trim() : ""
      };
      if (emailKey) savedLodgingMap[emailKey] = entry;
      if (nameKey) savedLodgingMap[nameKey] = entry;
    }
  }

  const existingLodgSheet = targetSs.getSheetByName("Lodging");
  if (existingLodgSheet && existingLodgSheet.getLastRow() > 1) {
    const ldVals = existingLodgSheet.getDataRange().getValues();
    const ldH = ldVals[0].map(h => String(h).trim());
    const emailIdx = ldH.indexOf("Email");
    const firstIdx = ldH.indexOf("First Name");
    const lastIdx = ldH.indexOf("Last Name");
    const roomIdx = ldH.indexOf("Room Assignment");
    const bldgIdx = ldH.indexOf("Building");
    const bedIdx = ldH.indexOf("Bed / Spot");
    const notesIdx = ldH.indexOf("Lodging Notes");

    for (let r = 1; r < ldVals.length; r++) {
      const row = ldVals[r];
      const emailKey = emailIdx !== -1 ? String(row[emailIdx] || "").trim().toLowerCase() : "";
      const nameKey = (firstIdx !== -1 && lastIdx !== -1) ?
        `${String(row[firstIdx] || "").trim().toLowerCase()}_${String(row[lastIdx] || "").trim().toLowerCase()}` : "";
      const prev = (emailKey && savedLodgingMap[emailKey]) || (nameKey && savedLodgingMap[nameKey]) || { room: "", building: "", bedSpot: "", lodgingNotes: "" };
      if (roomIdx !== -1 && row[roomIdx]) prev.room = String(row[roomIdx]).trim();
      if (bldgIdx !== -1 && row[bldgIdx]) prev.building = String(row[bldgIdx]).trim();
      if (bedIdx !== -1 && row[bedIdx]) prev.bedSpot = String(row[bedIdx]).trim();
      if (notesIdx !== -1 && row[notesIdx]) prev.lodgingNotes = String(row[notesIdx]).trim();
      if (emailKey) savedLodgingMap[emailKey] = prev;
      if (nameKey) savedLodgingMap[nameKey] = prev;
    }
  }

  // Create/Rebuild Lodging and Room Inventory (preserving any rooms already in Room Inventory)
  const lodgingSheet = setupLodgingSheet(targetSs, selectedNames);
  const roomSheet = setupRoomInventorySheet(targetSs, lodgingSheet, true);
  const lodgHeaders = lodgingSheet.getRange(1, 1, 1, lodgingSheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
  const lodgAutoColCount = lodgHeaders.indexOf("Room Assignment") !== -1 ? lodgHeaders.indexOf("Room Assignment") : (lodgHeaders.length - 4);

  let lodgingCount = 0;
  let migratedRoomCount = 0;
  const lodgRows = [];

  if (respData.length > 1) {
    const hRow = respData[0];
    for (let r = 1; r < respData.length; r++) {
      const rowData = respData[r];
      const responses = {};
      for (let i = 0; i < hRow.length; i++) {
        responses[String(hRow[i])] = [String(rowData[i])];
      }

      let emailRecipient = (responses["Email Address"] && responses["Email Address"][0]) ? responses["Email Address"][0] : "";
      let firstName = "Registrant", lastName = "", phone = "", stayingAnswer = "";

      for (const header in responses) {
        const hLower = header.toLowerCase();
        const val = responses[header][0] || "";
        if (!emailRecipient && hLower.includes("email") && !hLower.includes("minor")) emailRecipient = val;
        if (hLower.includes("first name") && val) firstName = val;
        else if (hLower.includes("last name")) lastName = val;
        else if (hLower.includes("phone") && !hLower.includes("emergency")) phone = formatSheetTextValue(val, true);
        if (isStayingAtChurchField(header) && val) stayingAnswer = val;
      }

      if (!emailRecipient && firstName === "Registrant" && !lastName) continue;

      const needsLodging = hasStayingQuestion ? isStayingAtChurchResponse(stayingAnswer) : true;
      if (!needsLodging) continue;

      const newLodgRowData = [];
      for (let i = 0; i < lodgAutoColCount; i++) {
        const lHeader = lodgHeaders[i];
        if (lHeader === "Status") {
          newLodgRowData.push("Active");
          continue;
        }
        let mappedValue = "";
        if (lHeader === "First Name") mappedValue = firstName;
        else if (lHeader === "Last Name") mappedValue = lastName;
        else if (lHeader === "Email") mappedValue = emailRecipient;
        else if (lHeader === "Phone") mappedValue = phone;
        else {
          for (const respHeader in responses) {
            const hLower = respHeader.toLowerCase();
            const val = responses[respHeader][0] || "";
            if (lHeader === "Gender" && hLower.startsWith("gender")) mappedValue = val;
            else if (lHeader === "Age" && (hLower === "age" || (hLower.startsWith("age") && !hLower.includes("group")))) mappedValue = val;
            else if (lHeader === "Parent/Guardian" && hLower.includes("parent/guardian") && !hLower.includes("signature")) mappedValue = val;
            else if (lHeader === "Grade" && hLower.startsWith("grade")) mappedValue = val;
            else if (lHeader === "Age Group" && hLower.includes("age group")) mappedValue = val;
            else if (lHeader === "Local Church/Place of Worship" && (hLower.includes("local church") || hLower.includes("fellowship"))) mappedValue = val;
            else if (lHeader === "Staying at Host Church?" && isStayingAtChurchField(respHeader)) mappedValue = val;
            else if (lHeader === "Arrival Date" && (hLower.includes("arrival date") || hLower.includes("抵達日期"))) mappedValue = val;
            else if (lHeader === "Departure Date" && (hLower.includes("departure date") || hLower.includes("出發日期"))) mappedValue = val;
            else if (lHeader === "Lodging Before" && hLower.includes("lodging before")) mappedValue = val;
            else if (lHeader === "Lodging After" && hLower.includes("lodging after")) mappedValue = val;
            else if (lHeader === "Exact Lodging Dates" && (hLower.includes("exact dates") || hLower.includes("exact lodging dates"))) mappedValue = val;
            else if (lHeader === "Sleeping Bag/Pillow" && (hLower.includes("sleeping bag") || hLower.includes("pillow"))) mappedValue = val;
            else if (lHeader === "Sleep Preferences & Habits" && hLower.includes("sleep preferences")) mappedValue = val;
            else if (lHeader === "Other Special Needs" && hLower.includes("other special needs")) mappedValue = val;
          }
        }
        newLodgRowData.push(formatSheetTextValue(mappedValue, lHeader === "Phone"));
      }

      const keyEmail = emailRecipient.toLowerCase().trim();
      const keyName = `${firstName.toLowerCase().trim()}_${lastName.toLowerCase().trim()}`;
      const saved = savedLodgingMap[keyName] || savedLodgingMap[keyEmail] || { room: "", building: "", bedSpot: "", lodgingNotes: "" };
      if (saved.room) migratedRoomCount++;

      const bldgCell = getBuildingLookupFormula();
      lodgRows.push([...newLodgRowData, saved.room || "", bldgCell, saved.bedSpot || "", saved.lodgingNotes || ""]);
      lodgingCount++;
    }
  }

  if (lodgRows.length > 0) {
    lodgingSheet.getRange(2, 1, lodgRows.length, lodgRows[0].length).setValues(lodgRows);
  }

  if (lodgingSheet.getLastRow() > 1) {
    lodgingSheet.getRange(2, 1, lodgingSheet.getLastRow() - 1, lodgingSheet.getLastColumn())
                .sort([{column: 2, ascending: true}]);
  }

  // Also set up / sync Printable Check-In and Change Log tabs
  const checkInRes = syncCheckInAndChangeLogForSheet(targetSs);

  // Refresh Summary Dashboard so Room Inventory, Check-In, and Change Log metrics are included
  setupSummaryDashboard(targetSs, selectedNames);
  setupDailyLodgingScheduleSheet(targetSs, selectedNames);

  return {
    success: true,
    lodgingCount: lodgingCount,
    migratedRoomCount: migratedRoomCount,
    checkInCount: checkInRes.checkInCount || 0,
    message: `Successfully set up & synchronized the "Lodging", "Room Inventory", "Check-In", and "Change Log" sheets!\n\n• Synced ${lodgingCount} church-lodging participant(s) to "Lodging".\n• Preserved/migrated ${migratedRoomCount} room assignment(s).\n• Synced ${checkInRes.checkInCount || 0} attendee(s) to the printable "Check-In" sheet.\n• Linked "Room Assignment" dropdowns, live capacity formulas, and "Change Log" tracking.`
  };
}

/**
 * Menu handler to set up or synchronize the Printable Check-In and Change Log tabs on an existing event sheet.
 */
function syncCheckInAndChangeLogMenu() {
  const ui = SpreadsheetApp.getUi();
  const targetSs = resolveTargetEventSpreadsheet(ui, 'Setup / Sync Printable Check-In & Change Log Tabs');
  if (!targetSs) return;

  const result = syncCheckInAndChangeLogForSheet(targetSs);
  if (result.success) {
    ui.alert('Success', result.message, ui.ButtonSet.OK);
  } else {
    ui.alert('Error', result.message, ui.ButtonSet.OK);
  }
}

/**
 * Core non-destructive initializer/synchronizer for the Printable Check-In and Change Log tabs.
 * Preserves existing Checked In / Welcome Gift checkboxes, Check-In Notes, and Change Log history.
 */
function syncCheckInAndChangeLogForSheet(targetSs) {
  const responsesSheet = targetSs.getSheetByName("Form Responses 1");
  if (!responsesSheet) {
    return { success: false, message: 'Could not find "Form Responses 1" tab in this spreadsheet.' };
  }

  const respData = responsesSheet.getDataRange().getDisplayValues();
  if (respData.length < 1) {
    return { success: false, message: 'The "Form Responses 1" sheet contains no headers.' };
  }

  const selectedNames = respData[0].map(h => String(h).trim()).filter(Boolean);

  // Preserve any existing check-in checkboxes & notes
  const savedCheckInMap = {};
  const existingCiSheet = targetSs.getSheetByName("Check-In");
  if (existingCiSheet && existingCiSheet.getLastRow() > 1) {
    const ciVals = existingCiSheet.getDataRange().getValues();
    for (let r = 1; r < ciVals.length; r++) {
      const row = ciVals[r];
      const lName = String(row[2] || "").trim().toLowerCase();
      const fName = String(row[3] || "").trim().toLowerCase();
      const email = String(row[9] || "").trim().toLowerCase();
      const nameKey = `${fName}_${lName}`;
      const entry = {
        checkedIn: row[0] === true,
        welcomeGift: row[1] === true,
        notes: String(row[8] || "").trim()
      };
      if (email && fName) savedCheckInMap[`${email}_${nameKey}`] = entry;
      if (nameKey) savedCheckInMap[nameKey] = entry;
    }
  }

  const checkInSheet = setupCheckInSheet(targetSs);
  setupChangeLogSheet(targetSs, true);

  // Deduplicate Form Responses 1 so if a participant submitted or edited, the latest active record is used
  const participantRecords = [];
  const recordIndexMap = {};

  if (respData.length > 1) {
    const hRow = respData[0];
    for (let r = 1; r < respData.length; r++) {
      const rowData = respData[r];
      const responses = {};
      for (let i = 0; i < hRow.length; i++) {
        responses[String(hRow[i])] = [String(rowData[i])];
      }

      let emailRecipient = (responses["Email Address"] && responses["Email Address"][0]) ? responses["Email Address"][0] : "";
      let firstName = "Registrant", lastName = "", localChurch = "", arrDetails = "", arrDate = "", arrTime = "";
      let exactLodgingDates = "", lodgingBefore = "", medicalConsent = "", emailStatus = "";

      for (const header in responses) {
        const hLower = header.toLowerCase();
        const val = String(responses[header][0] || "").trim();
        if (!emailRecipient && hLower.includes("email") && !hLower.includes("minor") && hLower !== "email status") emailRecipient = val;
        if (hLower.includes("first name") && val) firstName = val;
        else if (hLower.includes("last name")) lastName = val;
        else if (hLower.includes("local church") || hLower.includes("fellowship")) localChurch = val;
        else if (hLower.includes("arrival details") || hLower.includes("arrival arrangements") || hLower.includes("arriving by")) arrDetails = val;
        else if (hLower.includes("arrival date")) arrDate = val;
        else if (hLower.includes("arrival time")) arrTime = val;
        else if (hLower.includes("exact dates") || hLower.includes("exact lodging dates")) exactLodgingDates = val;
        else if (hLower.includes("lodging before")) lodgingBefore = val;
        else if (hLower.includes("medical consent") || hLower.includes("liability release")) medicalConsent = val;
        else if (hLower === "email status") emailStatus = val;
      }

      if (!emailRecipient && firstName === "Registrant" && !lastName) continue;
      if (medicalConsent.toLowerCase().startsWith("no") || emailStatus.startsWith("Rejected") || emailStatus.startsWith("Waitlist")) continue;

      const compositeKey = `${emailRecipient.toLowerCase().trim()}_${firstName.toLowerCase().trim()}_${lastName.toLowerCase().trim()}`;
      const arrivalSummary = buildArrivalSummaryText(arrDetails, arrDate, arrTime, exactLodgingDates, lodgingBefore, false);
      const nameKey = `${firstName.toLowerCase().trim()}_${lastName.toLowerCase().trim()}`;
      const saved = savedCheckInMap[`${emailRecipient.toLowerCase().trim()}_${nameKey}`] || savedCheckInMap[nameKey] || { checkedIn: false, welcomeGift: false, notes: "" };

      const ciRow = [
        saved.checkedIn,
        saved.welcomeGift,
        lastName,
        firstName,
        localChurch,
        arrivalSummary,
        getCheckInRoomLookupFormula(),
        getCheckInGroupLookupFormula(),
        saved.notes,
        emailRecipient
      ];

      if (recordIndexMap[compositeKey] !== undefined) {
        participantRecords[recordIndexMap[compositeKey]] = ciRow;
      } else {
        recordIndexMap[compositeKey] = participantRecords.length;
        participantRecords.push(ciRow);
      }
    }
  }

  // Sort alphabetically by Last Name (col idx 2), then First Name (col idx 3)
  participantRecords.sort((a, b) => {
    const cmpLast = String(a[2] || "").localeCompare(String(b[2] || ""));
    if (cmpLast !== 0) return cmpLast;
    return String(a[3] || "").localeCompare(String(b[3] || ""));
  });

  if (participantRecords.length > 0) {
    checkInSheet.getRange(2, 1, participantRecords.length, participantRecords[0].length).setValues(participantRecords);
    const cbRule = SpreadsheetApp.newDataValidation().requireCheckbox().build();
    checkInSheet.getRange(2, 1, participantRecords.length, 2).setDataValidation(cbRule).setHorizontalAlignment("center");
    // Set generous 28px row height for easy handwritten or tablet check-in
    checkInSheet.setRowHeights(2, participantRecords.length, 28);
  }

  setupSummaryDashboard(targetSs, selectedNames);

  return {
    success: true,
    checkInCount: participantRecords.length,
    message: `Successfully set up & synchronized the Printable "Check-In" (${participantRecords.length} attendees) and "Change Log" tabs!`
  };
}

/**
 * Menu handler to import a host church's separate room/building sheet into an event's Room Inventory tab.
 */
function importHostChurchRoomsMenu() {
  const ui = SpreadsheetApp.getUi();
  const targetSs = resolveTargetEventSpreadsheet(ui, 'Import Host Church Rooms (Step 1: Event Sheet)');
  if (!targetSs) return;

  const sourcePrompt = ui.prompt(
    'Import Host Church Rooms (Step 2: Host Room Sheet)',
    `Target Event Sheet: "${targetSs.getName()}"\n\nEnter the Google Sheet URL of the Host Church Room List (or paste the same Event Sheet URL if they copied their room tab into the workbook):\n\nOptional: To specify a tab name, append #TabName at the end.`,
    ui.ButtonSet.OK_CANCEL
  );
  if (sourcePrompt.getSelectedButton() !== ui.Button.OK) return;
  const sourceInput = sourcePrompt.getResponseText().trim();
  if (!sourceInput) return;

  let sourceUrl = sourceInput;
  let tabName = "";
  if (sourceInput.includes("#") && !sourceInput.includes("#gid=")) {
    const parts = sourceInput.split("#");
    sourceUrl = parts[0].trim();
    tabName = parts.slice(1).join("#").trim();
  }

  try {
    const result = importHostChurchRoomsToSheet(targetSs, sourceUrl, tabName);
    if (result.success) {
      ui.alert('Success', result.message, ui.ButtonSet.OK);
    } else {
      ui.alert('Notice', result.message, ui.ButtonSet.OK);
    }
  } catch (err) {
    ui.alert('Error', 'Could not import rooms: ' + err.message, ui.ButtonSet.OK);
  }
}

/**
 * Sidebar handler to import host church rooms into a monitored event's Room Inventory tab.
 */
function importHostChurchRoomsForEvent(formId, sourceUrlInput) {
  if (!formId) throw new Error("No event selected.");
  assertCallerCanAccessEvent_(formId);
  if (!sourceUrlInput || !String(sourceUrlInput).trim()) {
    throw new Error("Please enter the Google Sheet URL (or tab name) of the Host Church's room sheet.");
  }

  const props = PropertiesService.getScriptProperties();
  const formsToMonitor = JSON.parse(props.getProperty('FormsToMonitor') || '{}');
  const cfg = formsToMonitor[formId];
  let targetSs;
  if (cfg && cfg.sheetUrl) {
    targetSs = SpreadsheetApp.openByUrl(cfg.sheetUrl);
  } else {
    const form = FormApp.openById(formId);
    const destId = form.getDestinationId();
    if (!destId) throw new Error("No linked response spreadsheet found for this event.");
    targetSs = SpreadsheetApp.openById(destId);
  }

  let raw = String(sourceUrlInput).trim();
  let sourceUrl = raw;
  let tabName = "";
  if (!raw.startsWith("http")) {
    // Treated as a tab name inside the target event spreadsheet itself
    sourceUrl = targetSs.getUrl();
    tabName = raw;
  } else if (raw.includes("#") && !raw.includes("#gid=")) {
    const parts = raw.split("#");
    sourceUrl = parts[0].trim();
    tabName = parts.slice(1).join("#").trim();
  }

  return importHostChurchRoomsToSheet(targetSs, sourceUrl, tabName);
}

/**
 * Parses a host church's room spreadsheet/tab (matching Building, Room Name, Gender/Type, Capacity, Notes)
 * and populates the event spreadsheet's Room Inventory tab + Lodging dropdowns.
 */
function importHostChurchRoomsToSheet(targetSs, sourceUrl, optionalTabName) {
  const sourceSs = (sourceUrl && sourceUrl !== targetSs.getUrl()) ? SpreadsheetApp.openByUrl(sourceUrl) : targetSs;
  const systemSheetNames = new Set([
    "Form Responses 1", "Participants", "Logistics", "Lodging", "Daily Lodging Schedule", "Room Inventory",
    "Pickup", "Drop-Off", "Summary Dashboard", "Airport Summary", "System Log"
  ]);

  let sourceSheet = null;
  if (optionalTabName) {
    sourceSheet = sourceSs.getSheetByName(optionalTabName);
    if (!sourceSheet) {
      return { success: false, message: `Could not find a sheet tab named "${optionalTabName}" in "${sourceSs.getName()}".` };
    }
  } else if (sourceUrl && sourceUrl.includes("#gid=")) {
    const gidMatch = sourceUrl.match(/[#&?]gid=([0-9]+)/);
    if (gidMatch) {
      const targetGid = Number(gidMatch[1]);
      sourceSheet = sourceSs.getSheets().find(s => s.getSheetId() === targetGid) || null;
    }
  }

  if (!sourceSheet) {
    const allSheets = sourceSs.getSheets();
    if (sourceSs.getId() === targetSs.getId()) {
      sourceSheet = allSheets.find(s => !systemSheetNames.has(s.getName()) && !s.getName().endsWith("_Old")) || null;
      if (!sourceSheet) {
        return {
          success: false,
          message: `No external room sheet tab was found inside "${targetSs.getName()}". Please provide the URL of the Host Church's room spreadsheet, or specify the tab name.`
        };
      }
    } else {
      sourceSheet = allSheets[0];
    }
  }

  const data = sourceSheet.getDataRange().getDisplayValues();
  if (data.length < 2) {
    return { success: false, message: `The sheet "${sourceSheet.getName()}" does not contain any room rows to import.` };
  }

  // Locate header row within the first 10 rows
  let headerRowIdx = 0;
  let bldgIdx = -1, roomIdx = -1, genderIdx = -1, capIdx = -1, notesIdx = -1;

  for (let r = 0; r < Math.min(10, data.length); r++) {
    const row = data[r].map(c => String(c || "").trim().toLowerCase());
    const foundRoom = row.findIndex(c => c.includes("room") || c === "rm" || c.includes("dorm") || c.includes("classroom") || c.includes("房") || c.includes("室"));
    const foundBldg = row.findIndex((c, idx) => idx !== foundRoom && (c.includes("building") || c.includes("bldg") || c.includes("hall") || c.includes("facility") || c.includes("wing") || c.includes("location") || c.includes("棟") || c.includes("大樓") || c.includes("建築")));
    const foundCap = row.findIndex(c => c.includes("cap") || c.includes("max") || c.includes("bed") || c.includes("spot") || c.includes("limit") || c.includes("occupan") || c.includes("人數") || c.includes("容量") || c.includes("床"));

    if (foundRoom !== -1 || (foundBldg !== -1 && foundCap !== -1)) {
      headerRowIdx = r;
      roomIdx = foundRoom;
      bldgIdx = foundBldg;
      capIdx = foundCap;
      genderIdx = row.findIndex((c, idx) => idx !== roomIdx && idx !== bldgIdx && idx !== capIdx && (c.includes("gender") || c.includes("sex") || c.includes("type") || c.includes("group") || c.includes("designat") || c.includes("brother") || c.includes("sister") || c.includes("男") || c.includes("女") || c.includes("性別")));
      notesIdx = row.findIndex((c, idx) => idx !== roomIdx && idx !== bldgIdx && idx !== capIdx && idx !== genderIdx && (c.includes("note") || c.includes("feature") || c.includes("desc") || c.includes("floor") || c.includes("bath") || c.includes("remark") || c.includes("備註") || c.includes("說明")));
      break;
    }
  }

  // Fallback positional mapping if headers are unconventional
  if (roomIdx === -1 && bldgIdx === -1) {
    if (data[0].length >= 2) {
      bldgIdx = 0;
      roomIdx = 1;
      if (data[0].length >= 3) capIdx = 2;
      if (data[0].length >= 4) notesIdx = 3;
    } else {
      roomIdx = 0;
    }
  } else if (roomIdx === -1 && bldgIdx !== -1) {
    roomIdx = (bldgIdx === 0 && data[headerRowIdx].length > 1) ? 1 : 0;
  }

  const importedRooms = [];
  const buildingsSet = new Set();

  for (let r = headerRowIdx + 1; r < data.length; r++) {
    const row = data[r];
    const bldg = bldgIdx !== -1 ? String(row[bldgIdx] || "").trim() : "";
    const rm = roomIdx !== -1 ? String(row[roomIdx] || "").trim() : "";
    const gen = genderIdx !== -1 ? String(row[genderIdx] || "").trim() : "";
    const rawCap = capIdx !== -1 ? String(row[capIdx] || "").trim() : "";
    const notes = notesIdx !== -1 ? String(row[notesIdx] || "").trim() : "";

    if (!rm && !bldg) continue;
    if (rm.toLowerCase() === "total" || bldg.toLowerCase() === "total") continue;

    let parsedCap = "";
    if (rawCap) {
      const numMatch = rawCap.match(/\d+/);
      parsedCap = numMatch ? Number(numMatch[0]) : rawCap;
    }

    if (bldg) buildingsSet.add(bldg);
    importedRooms.push([bldg, rm || bldg, gen, parsedCap, notes]);
  }

  if (importedRooms.length === 0) {
    return { success: false, message: `No valid room records were found in "${sourceSheet.getName()}".` };
  }

  // Ensure Lodging sheet exists (or initialize it via syncLodgingAndRoomsForSheet if missing)
  let lodgingSheet = targetSs.getSheetByName("Lodging");
  if (!lodgingSheet) {
    syncLodgingAndRoomsForSheet(targetSs);
    lodgingSheet = targetSs.getSheetByName("Lodging");
  }

  // Rebuild Room Inventory with the newly imported rooms
  const roomSheet = setupRoomInventorySheet(targetSs, lodgingSheet, false);
  if (roomSheet.getMaxRows() < importedRooms.length + 20) {
    roomSheet.insertRowsAfter(roomSheet.getMaxRows(), (importedRooms.length + 20) - roomSheet.getMaxRows());
  }
  roomSheet.getRange(2, 1, importedRooms.length, 5).setValues(importedRooms);
  // Re-run setupRoomInventorySheet with preserveExistingRooms=true to ensure formulas cover all imported rows
  setupRoomInventorySheet(targetSs, lodgingSheet, true);

  return {
    success: true,
    importedCount: importedRooms.length,
    buildingCount: buildingsSet.size,
    message: `Successfully imported ${importedRooms.length} room(s)${buildingsSet.size > 0 ? ` across ${buildingsSet.size} building(s)` : ''} from "${sourceSheet.getName()}" into "Room Inventory"!\n\nThe "Room Assignment" dropdown on the "Lodging" tab is now linked to your imported rooms.`
  };
}

/**
 * Safely adds and synchronizes the "Staying at Host Church?" column in the Logistics tab
 * of an existing event response spreadsheet without overwriting room assignments or notes,
 * and repairs any international phone number #ERROR! formula parse errors across tabs.
 */
function syncLogisticsStayingAtChurchMenu() {
  const ui = SpreadsheetApp.getUi();
  const targetSs = resolveTargetEventSpreadsheet(ui, 'Sync Logistics "Staying at Church" Column');
  if (!targetSs) return;
  
  const result = syncLogisticsStayingAtChurchColumn(targetSs);
  if (result.success) {
    ui.alert('Success', result.message, ui.ButtonSet.OK);
  } else {
    ui.alert('Notice', result.message, ui.ButtonSet.OK);
  }
}

function syncLogisticsStayingAtChurchColumn(targetSs) {
  const responsesSheet = targetSs.getSheetByName("Form Responses 1");
  if (!responsesSheet) {
    return { success: false, message: 'Could not find "Form Responses 1" tab in this spreadsheet.' };
  }
  
  const respData = responsesSheet.getDataRange().getDisplayValues();
  if (respData.length < 1) {
    return { success: false, message: 'The "Form Responses 1" sheet contains no data.' };
  }
  
  const respHeaders = respData[0].map(h => String(h).trim());
  
  // Find staying at church / lodging column
  let lodgingColIdx = -1;
  let matchedRespHeader = "";
  for (let c = 0; c < respHeaders.length; c++) {
    if (isStayingAtChurchField(respHeaders[c])) {
      lodgingColIdx = c;
      matchedRespHeader = respHeaders[c];
      break;
    }
  }
  
  // Build lookup map from Form Responses 1 (including Phone and Emergency Contact Phone for #ERROR! repair)
  let emailColIdx = respHeaders.findIndex(h => h.toLowerCase().includes("email") && !h.toLowerCase().includes("minor"));
  if (emailColIdx === -1) emailColIdx = respHeaders.indexOf("Email Address");
  const firstColIdx = respHeaders.findIndex(h => h.toLowerCase().includes("first name"));
  const lastColIdx = respHeaders.findIndex(h => h.toLowerCase().includes("last name"));
  const phoneColIdx = respHeaders.findIndex(h => h.toLowerCase().includes("phone") && !h.toLowerCase().includes("emergency"));
  const emgPhoneColIdx = respHeaders.findIndex(h => h.toLowerCase().includes("emergency contact phone") && !h.toLowerCase().includes("evening"));
  
  const lodgingLookup = {};
  const phoneLookup = {};
  const emgPhoneLookup = {};
  for (let r = 1; r < respData.length; r++) {
    const row = respData[r];
    const val = lodgingColIdx !== -1 ? String(row[lodgingColIdx] || "").trim() : "";
    const phoneVal = phoneColIdx !== -1 ? String(row[phoneColIdx] || "").trim() : "";
    const emgPhoneVal = emgPhoneColIdx !== -1 ? String(row[emgPhoneColIdx] || "").trim() : "";
    
    const emailKey = (emailColIdx !== -1 && row[emailColIdx]) ? String(row[emailColIdx]).trim().toLowerCase() : "";
    const nameKey = (firstColIdx !== -1 && lastColIdx !== -1 && (row[firstColIdx] || row[lastColIdx])) ?
      `${String(row[firstColIdx] || "").trim().toLowerCase()}_${String(row[lastColIdx] || "").trim().toLowerCase()}` : "";

    if (val) {
      if (emailKey) lodgingLookup[emailKey] = val;
      if (nameKey) lodgingLookup[nameKey] = val;
    }
    if (phoneVal) {
      if (emailKey) phoneLookup[emailKey] = phoneVal;
      if (nameKey) phoneLookup[nameKey] = phoneVal;
    }
    if (emgPhoneVal) {
      if (emailKey) emgPhoneLookup[emailKey] = emgPhoneVal;
      if (nameKey) emgPhoneLookup[nameKey] = emgPhoneVal;
    }
  }

  // Always repair Phone Number column in Pickup and Drop-Off sheets if present
  ["Pickup", "Drop-Off"].forEach(tName => {
    const tSheet = targetSs.getSheetByName(tName);
    if (tSheet && tSheet.getLastRow() > 1) {
      const tData = tSheet.getDataRange().getValues();
      const tPhoneUpdate = [];
      for (let r = 1; r < tData.length; r++) {
        const tEmail = String(tData[r][2] || "").trim().toLowerCase();
        const tNameKey = `${String(tData[r][0] || "").trim().toLowerCase()}_${String(tData[r][1] || "").trim().toLowerCase()}`;
        const cleanPhone = phoneLookup[tEmail] || phoneLookup[tNameKey] || String(tData[r][3] || "");
        tPhoneUpdate.push([formatSheetTextValue(cleanPhone, true)]);
      }
      if (tPhoneUpdate.length > 0) {
        tSheet.getRange(2, 4, tSheet.getMaxRows() - 1, 1).setNumberFormat("@");
        tSheet.getRange(2, 4, tPhoneUpdate.length, 1).setValues(tPhoneUpdate);
      }
    }
  });
  
  // Get or initialize Logistics sheet
  let logisticsSheet = targetSs.getSheetByName("Logistics");
  if (!logisticsSheet) {
    logisticsSheet = setupLogisticsSheet(targetSs, respHeaders);
    return { 
      success: true, 
      message: `Created a new "Logistics" sheet with Plain Text phone formatting.` 
    };
  }
  
  const logData = logisticsSheet.getDataRange().getValues();
  let logHeaders = logData[0].map(h => String(h).trim());

  // Always repair Phone & Emergency Contact Phone in Logistics even if no Staying at Church question exists
  const logEmailIdx = logHeaders.indexOf("Email");
  const logFirstIdx = logHeaders.indexOf("First Name");
  const logLastIdx = logHeaders.indexOf("Last Name");
  const logPhoneIdx = logHeaders.indexOf("Phone");
  const logEmgPhoneIdx = logHeaders.indexOf("Emergency Contact Phone");

  if (logData.length > 1) {
    const phoneColToUpdate = [];
    const emgPhoneColToUpdate = [];
    for (let r = 1; r < logData.length; r++) {
      const row = logData[r];
      const email = logEmailIdx !== -1 ? String(row[logEmailIdx] || "").trim().toLowerCase() : "";
      const nameKey = (logFirstIdx !== -1 && logLastIdx !== -1) ? 
        `${String(row[logFirstIdx] || "").trim().toLowerCase()}_${String(row[logLastIdx] || "").trim().toLowerCase()}` : "";
      if (logPhoneIdx !== -1) {
        const cleanPhone = phoneLookup[email] || phoneLookup[nameKey] || String(row[logPhoneIdx] || "");
        phoneColToUpdate.push([formatSheetTextValue(cleanPhone, true)]);
      }
      if (logEmgPhoneIdx !== -1) {
        const cleanEmgPhone = emgPhoneLookup[email] || emgPhoneLookup[nameKey] || String(row[logEmgPhoneIdx] || "");
        emgPhoneColToUpdate.push([formatSheetTextValue(cleanEmgPhone, true)]);
      }
    }
    if (logPhoneIdx !== -1 && phoneColToUpdate.length > 0) {
      logisticsSheet.getRange(2, logPhoneIdx + 1, logisticsSheet.getMaxRows() - 1, 1).setNumberFormat("@");
      logisticsSheet.getRange(2, logPhoneIdx + 1, phoneColToUpdate.length, 1).setValues(phoneColToUpdate);
    }
    if (logEmgPhoneIdx !== -1 && emgPhoneColToUpdate.length > 0) {
      logisticsSheet.getRange(2, logEmgPhoneIdx + 1, logisticsSheet.getMaxRows() - 1, 1).setNumberFormat("@");
      logisticsSheet.getRange(2, logEmgPhoneIdx + 1, emgPhoneColToUpdate.length, 1).setValues(emgPhoneColToUpdate);
    }
  }

  if (lodgingColIdx === -1) {
    return { 
      success: true, 
      message: 'Synchronized and repaired all Phone / Emergency Contact Phone numbers across Logistics, Pickup, and Drop-Off tabs as Plain Text.\n\n(Note: No "Staying at church" question was found in "Form Responses 1", so no church-stay column was added.)' 
    };
  }

  let targetColIdx = logHeaders.indexOf("Staying at Host Church?");
  
  if (targetColIdx === -1) {
    // Determine insertion position (before "Lodging Before", or before "Room Assignment", or at autoColCount)
    let insertBeforeCol = logHeaders.indexOf("Lodging Before");
    if (insertBeforeCol === -1) insertBeforeCol = logHeaders.indexOf("Room Assignment");
    if (insertBeforeCol === -1) insertBeforeCol = logHeaders.length; // fallback
    
    // insertColumnBefore is 1-indexed
    logisticsSheet.insertColumnBefore(insertBeforeCol + 1);
    targetColIdx = insertBeforeCol;
    
    // Set header
    const headerCell = logisticsSheet.getRange(1, targetColIdx + 1);
    headerCell.setValue("Staying at Host Church?")
              .setFontWeight("bold")
              .setBackground("#4a86e8")
              .setFontColor("white");
    logisticsSheet.setColumnWidth(targetColIdx + 1, 200);
    
    // Refresh logHeaders
    logHeaders = logisticsSheet.getRange(1, 1, 1, logisticsSheet.getLastColumn()).getValues()[0].map(h => String(h).trim());
  }
  
  let updatedCount = 0;
  if (logData.length > 1) {
    const colToUpdate = [];
    for (let r = 1; r < logData.length; r++) {
      const row = logData[r];
      const email = logEmailIdx !== -1 ? String(row[logEmailIdx] || "").trim().toLowerCase() : "";
      const nameKey = (logFirstIdx !== -1 && logLastIdx !== -1) ? 
        `${String(row[logFirstIdx] || "").trim().toLowerCase()}_${String(row[logLastIdx] || "").trim().toLowerCase()}` : "";
      
      const val = lodgingLookup[email] || lodgingLookup[nameKey] || "";
      colToUpdate.push([val]);
      if (val) updatedCount++;
    }
    
    if (colToUpdate.length > 0) {
      logisticsSheet.getRange(2, targetColIdx + 1, colToUpdate.length, 1).setValues(colToUpdate);
    }
  }
  
  // Apply conditional formatting
  if (logisticsSheet.getMaxRows() > 1) {
    const topCellA1 = logisticsSheet.getRange(2, targetColIdx + 1).getA1Notation();
    const stayingRange = logisticsSheet.getRange(2, targetColIdx + 1, logisticsSheet.getMaxRows() - 1, 1);
    
    const yesRule = SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied(`=REGEXMATCH(TO_TEXT(${topCellA1}), "(?i)yes|host church|主辦教會")`)
      .setBackground("#e6f4ea")
      .setFontColor("#137333")
      .setRanges([stayingRange])
      .build();
      
    const noRule = SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied(`=REGEXMATCH(TO_TEXT(${topCellA1}), "(?i)no|self|自行安排")`)
      .setBackground("#f1f3f4")
      .setFontColor("#5f6368")
      .setRanges([stayingRange])
      .build();
      
    const existingRules = logisticsSheet.getConditionalFormatRules() || [];
    existingRules.push(yesRule, noRule);
    logisticsSheet.setConditionalFormatRules(existingRules);
  }
  
  // Re-apply filter
  try {
    if (logisticsSheet.getFilter()) {
      logisticsSheet.getFilter().remove();
    }
    logisticsSheet.getRange(1, 1, Math.max(logisticsSheet.getLastRow(), 2), logisticsSheet.getLastColumn()).createFilter();
  } catch(e) {
    Logger.log("Notice reapplying filter: " + e.message);
  }
  
  return {
    success: true,
    message: `Successfully synchronized "Staying at Host Church?" into the Logistics sheet for ${updatedCount} participant records!\n\nQuestion matched: "${matchedRespHeader}"\nExisting room assignments, groups, and notes were preserved.`
  };
}

// =======================================================================
// DELEGATED WEB APP PROVISIONER (OPTION A)
// =======================================================================

/**
 * Web App HTTP POST endpoint.
 * When deployed as "Execute as: Me", this runs under the Master Admin identity,
 * allowing subfolder creation in the Shared Drive root and automatic permission
 * delegation to event coordinators without granting them Content Manager rights
 * over the entire Shared Drive.
 */
/**
 * Web App GET endpoint. Provides health check and diagnostic status.
 */
/**
 * Web App GET endpoint. Serves the USGA Event Registration Portal (WebAppUI.html),
 * or returns JSON health status when ?health=1 or ?format=json is passed.
 */
function doGet(e) {
  if (e && e.parameter && (e.parameter.health === '1' || e.parameter.format === 'json')) {
    return ContentService.createTextOutput(JSON.stringify({
      service: "USGA Event Registration Portal & Delegated Execution API",
      status: "online",
      timestamp: new Date().toISOString()
    })).setMimeType(ContentService.MimeType.JSON);
  }

  const ctx = getWebAppContext();
  const template = HtmlService.createTemplateFromFile('WebAppUI');
  template.userContextJson = JSON.stringify(ctx);
  template.defaultLogoUrl = ctx.defaultLogoUrl;
  return template.evaluate()
    .setTitle('USGA Event Registration Portal')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Web App HTTP POST endpoint.
 * When deployed as "Execute as: Me", this runs under the Master Admin identity,
 * allowing subfolder creation in the Shared Drive root and automatic permission
 * delegation to event coordinators without granting them Content Manager rights
 * over the entire Shared Drive.
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error("Invalid request: No payload received.");
    }
    const payload = JSON.parse(e.postData.contents);

    // Web App Security Check: Verify caller authorization
    const props = PropertiesService.getScriptProperties();
    const sharedSecret = props.getProperty('WEB_APP_SECRET_TOKEN');
    const allowedDomain = (props.getProperty('ALLOWED_EMAIL_DOMAIN') || '@tjc.org').toLowerCase().trim();
    const domainSuffix = allowedDomain.startsWith('@') ? allowedDomain : ('@' + allowedDomain);

    // 1. Mandatory secret token validation
    if (!sharedSecret) {
      Logger.log("WARNING: WEB_APP_SECRET_TOKEN is not configured in Script Properties. Rejecting request.");
      return ContentService.createTextOutput(JSON.stringify({
        status: 'error',
        message: 'Web App delegation is unconfigured. WEB_APP_SECRET_TOKEN must be set in Script Properties.'
      })).setMimeType(ContentService.MimeType.JSON);
    }
    const incomingSecret = (e.parameter && e.parameter.token) || payload.secretToken;
    if (!incomingSecret || incomingSecret !== sharedSecret) {
      return ContentService.createTextOutput(JSON.stringify({
        status: 'error',
        message: 'Unauthorized: Missing or invalid secret token.'
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 2. Validate coordinator identity
    const sessionCaller = Session.getActiveUser().getEmail().toLowerCase().trim();
    const coordEmail = String(payload.coordinatorEmail || sessionCaller || "").trim().toLowerCase();
    if (!coordEmail) {
      throw new Error("Unauthorized: Coordinator email is missing.");
    }
    if (!coordEmail.endsWith(domainSuffix)) {
      throw new Error(`Unauthorized: Coordinator email (${coordEmail}) must belong to ${domainSuffix}`);
    }
    payload.coordinatorEmail = coordEmail;

    payload.isDelegatedExecution = true;
    const result = generateForm(payload);
    return ContentService.createTextOutput(JSON.stringify({
      status: 'success',
      result: result
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    Logger.log("doPost Error: " + (err.stack || err.message));
    return ContentService.createTextOutput(JSON.stringify({
      status: 'error',
      message: err.message || "An internal error occurred during delegated form generation."
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Configuration dialog to store or clear the Delegated Web App URL.
 */
function configureDelegatedWebApp() {
  const ui = SpreadsheetApp.getUi();
  const props = PropertiesService.getScriptProperties();
  const currentUrl = props.getProperty('DELEGATED_WEB_APP_URL') || '';
  
  const prompt = ui.prompt(
    'Configure Delegated Web App URL',
    `Enter the Web App deployment URL (Execute as: Me) to enable delegated execution without requiring coordinators to have Shared Drive Content Manager permissions.\n\nCurrent URL: ${currentUrl || '(Not configured)'}\n\nPaste new URL (or leave blank to clear):`,
    ui.ButtonSet.OK_CANCEL
  );
  
  if (prompt.getSelectedButton() === ui.Button.OK) {
    const val = prompt.getResponseText().trim();
    if (val) {
      props.setProperty('DELEGATED_WEB_APP_URL', val);
      ui.alert('Success', 'Delegated Web App URL configured successfully! Event generations will now run with delegated admin permissions and automatically grant folder-level Editor access to coordinators.', ui.ButtonSet.OK);
    } else {
      props.deleteProperty('DELEGATED_WEB_APP_URL');
      ui.alert('Updated', 'Delegated Web App URL cleared. System reverted to standard direct execution.', ui.ButtonSet.OK);
    }
  }
}

/**
 * Menu handler to refresh/rebuild only the Summary Dashboard tab for an event spreadsheet
 * using the latest robust formulas without modifying or wiping other tabs.
 */
function rebuildSummaryDashboardMenu() {
  const ui = SpreadsheetApp.getUi();
  const targetSs = resolveTargetEventSpreadsheet(ui, 'Rebuild Summary Dashboard for Event Sheet');
  if (!targetSs) return;

  const responsesSheet = targetSs.getSheetByName("Form Responses 1");
  if (!responsesSheet) {
    ui.alert('Error', `Could not find "Form Responses 1" tab in "${targetSs.getName()}".`, ui.ButtonSet.OK);
    return;
  }

  const respData = responsesSheet.getDataRange().getDisplayValues();
  const selectedNames = respData.length > 0 ? respData[0].map(h => String(h).trim()).filter(Boolean) : [];

  setupSummaryDashboard(targetSs, selectedNames);
  setupDailyLodgingScheduleSheet(targetSs, selectedNames);
  ui.alert('Success', `Successfully rebuilt the "Summary Dashboard" tab for "${targetSs.getName()}" with modern resilient formulas!`, ui.ButtonSet.OK);
}


// =======================================================================
// MASTER EVENT REGISTRATION DASHBOARD (NON-INTERFERING)
// =======================================================================

const DASHBOARD_SHEET_NAME_ = "Dashboard";
const DASHBOARD_ARCHIVE_CACHE_KEY_ = "DASHBOARD_ARCHIVE_CACHE_V2";
const DASHBOARD_LOCK_TS_KEY_ = "DASHBOARD_REFRESH_LOCK_TS";
const DASHBOARD_LOCK_TTL_MS_ = 5 * 60 * 1000; // 5-minute stale lock expiry

/**
 * Menu wrapper to manually refresh the Master Event Dashboard with UI feedback.
 */
function refreshMasterEventDashboardMenu() {
  const ui = SpreadsheetApp.getUi();
  const result = refreshMasterEventDashboard();
  if (result && result.skipped) {
    ui.alert('Dashboard Refresh In Progress', 'Another dashboard refresh is currently running. Please wait a moment and try again.', ui.ButtonSet.OK);
    return;
  }
  if (result && result.error) {
    ui.alert('Dashboard Refresh Error', result.error, ui.ButtonSet.OK);
    return;
  }
  ui.alert(
    'Dashboard Refreshed',
    `Updated "${DASHBOARD_SHEET_NAME_}" with ${result.activeCount} active/upcoming and ${result.archivedCount} archived events.`,
    ui.ButtonSet.OK
  );
}

/**
 * Installs a single 6-hour time-based trigger for refreshMasterEventDashboard.
 * Infrequent compared to TransportationSync (15 min) and Lifecycle Cron (1 hr)
 * and removes any duplicate dashboard triggers first.
 */
function installDashboardTriggerMenu() {
  const ui = SpreadsheetApp.getUi();
  const triggers = ScriptApp.getProjectTriggers();
  let removed = 0;
  for (let i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'refreshMasterEventDashboard') {
      ScriptApp.deleteTrigger(triggers[i]);
      removed++;
    }
  }
  ScriptApp.newTrigger('refreshMasterEventDashboard')
    .timeBased()
    .everyHours(6)
    .create();

  ui.alert(
    'Dashboard Auto-Refresh Installed',
    `Configured "refreshMasterEventDashboard" to run automatically every 6 hours.${removed > 0 ? ` (Replaced ${removed} existing trigger(s).)` : ''}`,
    ui.ButtonSet.OK
  );
}

/**
 * Clears the archived event snapshot cache and immediately rebuilds the Dashboard.
 */
function resetDashboardArchiveCacheMenu() {
  const ui = SpreadsheetApp.getUi();
  clearDashboardArchiveCache_(PropertiesService.getScriptProperties());
  const result = refreshMasterEventDashboard();
  if (result && result.error) {
    ui.alert('Dashboard Rebuild Error', result.error, ui.ButtonSet.OK);
    return;
  }
  ui.alert(
    'Dashboard Rebuilt',
    `Cleared archived event cache and rebuilt "${DASHBOARD_SHEET_NAME_}" (${result.activeCount} active/upcoming, ${result.archivedCount} archived).`,
    ui.ButtonSet.OK
  );
}

/**
 * Main entry point (called manually or by 6-hour time-based trigger) to refresh
 * the Master Event Registration Dashboard in the master workbook.
 *
 * Non-interference guarantees:
 *  - Never acquires LockService.getScriptLock(), so form submissions, lifecycle cron,
 *    and transportation sync are never blocked.
 *  - Strictly read-only on System Log, FormsToMonitor, and all event Forms/Response Sheets.
 *  - Caches finalized metrics for Archived events so historical sheets are never re-opened.
 */
function refreshMasterEventDashboard() {
  const props = PropertiesService.getScriptProperties();
  const nowMs = Date.now();

  // Lightweight property-based mutex to prevent overlapping dashboard runs
  const existingLockTs = Number(props.getProperty(DASHBOARD_LOCK_TS_KEY_) || "0");
  if (existingLockTs && (nowMs - existingLockTs) < DASHBOARD_LOCK_TTL_MS_) {
    Logger.log("refreshMasterEventDashboard skipped: another refresh is in progress.");
    return { skipped: true };
  }
  props.setProperty(DASHBOARD_LOCK_TS_KEY_, String(nowMs));

  try {
    let masterSs = SpreadsheetApp.getActiveSpreadsheet();
    if (!masterSs) {
      const masterId = props.getProperty('MASTER_SPREADSHEET_ID') || "1ZfdmYXN82Mtj3fginstI6aItvvBQNsNoj08s6hCNKF0";
      masterSs = SpreadsheetApp.openById(masterId);
    }
    if (!masterSs) {
      return { error: "Could not open master spreadsheet." };
    }

    const logSheet = masterSs.getSheetByName("System Log");
    if (!logSheet || logSheet.getLastRow() <= 1) {
      return { error: "No event records found in 'System Log'." };
    }

    const logData = logSheet.getDataRange().getValues();
    const headers = logData[0].map(h => String(h).trim());

    const colIdx = {
      timestamp: headers.indexOf("Timestamp"),
      templateName: headers.indexOf("Template Name"),
      eventYear: headers.indexOf("Event Year"),
      coordinator: headers.indexOf("Coordinator"),
      eventTitle: headers.indexOf("Event Title"),
      sendAs: headers.indexOf("Send-As Mailbox"),
      formUrl: headers.indexOf("Form URL"),
      respUrl: headers.indexOf("Response Sheet URL"),
      folderUrl: headers.indexOf("Drive Folder URL"),
      archiveStatus: headers.indexOf("Archive Status"),
      regOpen: headers.indexOf("Registration Open"),
      regClose: headers.indexOf("Registration Close"),
      eventStart: headers.indexOf("Event Start Date"),
      eventEnd: headers.indexOf("Event End Date")
    };

    // Extract Smart Chip URLs from System Log (read-only)
    const respUrlMap = colIdx.respUrl !== -1
      ? fetchSmartChipUrlsFromSheetsApi(masterSs, "System Log", 2, logData.length, colIdx.respUrl + 1)
      : {};
    const folderUrlMap = colIdx.folderUrl !== -1
      ? fetchSmartChipUrlsFromSheetsApi(masterSs, "System Log", 2, logData.length, colIdx.folderUrl + 1)
      : {};
    const formUrlMap = colIdx.formUrl !== -1
      ? fetchSmartChipUrlsFromSheetsApi(masterSs, "System Log", 2, logData.length, colIdx.formUrl + 1)
      : {};

    // Read FormsToMonitor read-only for capacity caps (max) and resolved form IDs
    const formsToMonitor = JSON.parse(props.getProperty('FormsToMonitor') || '{}');
    const monitorBySheetId = {};
    const monitorByTitle = {};
    for (const fId in formsToMonitor) {
      const cfg = formsToMonitor[fId] || {};
      const cfgSheetId = cfg.sheetId || extractDriveIdFromUrl_(cfg.sheetUrl, "spreadsheet");
      if (cfgSheetId) monitorBySheetId[cfgSheetId] = { formId: fId, config: cfg };
      if (cfg.title) monitorByTitle[String(cfg.title).trim().toLowerCase()] = { formId: fId, config: cfg };
    }

    const archiveCache = loadDashboardArchiveCache_(props);
    let archiveCacheDirty = false;

    const tz = masterSs.getSpreadsheetTimeZone() || Session.getScriptTimeZone();
    const activeEvents = [];
    const archivedEvents = [];

    for (let r = 1; r < logData.length; r++) {
      const row = logData[r];
      const rawTitle = colIdx.eventTitle !== -1 ? String(row[colIdx.eventTitle] || "").trim() : "";
      const templateName = colIdx.templateName !== -1 ? String(row[colIdx.templateName] || "").trim() : "";
      if (!rawTitle && !templateName) continue;

      const eventTitle = (rawTitle && !rawTitle.includes("@")) ? rawTitle : (templateName || `Event ${r}`);
      const eventYear = colIdx.eventYear !== -1 ? String(row[colIdx.eventYear] || "").trim() : "";
      const sendAs = colIdx.sendAs !== -1 ? String(row[colIdx.sendAs] || "").trim() : "";
      const coordFallback = colIdx.coordinator !== -1 ? String(row[colIdx.coordinator] || "").trim() : "";
      const coordinator = sendAs || coordFallback || "us.events@tjc.org";

      const rawFormUrl = colIdx.formUrl !== -1 ? String(row[colIdx.formUrl] || "").trim() : "";
      const formUrl = formUrlMap[r + 1] || rawFormUrl;

      const rawRespUrl = colIdx.respUrl !== -1 ? String(row[colIdx.respUrl] || "").trim() : "";
      let respUrl = respUrlMap[r + 1] || "";
      if (!respUrl || !respUrl.startsWith("http")) {
        if (colIdx.respUrl !== -1) {
          respUrl = extractSheetUrlFromCell(logSheet.getRange(r + 1, colIdx.respUrl + 1)) || respUrl;
        }
      }
      if (!respUrl || !respUrl.startsWith("http")) {
        respUrl = resolveUrlFromRowData(logSheet, r + 1, {
          headers: headers,
          rowVals: row,
          urlMap: respUrlMap
        }) || rawRespUrl;
      }
      let sheetId = extractDriveIdFromUrl_(respUrl, "spreadsheet");

      const monitorEntryPre = (sheetId && monitorBySheetId[sheetId])
        || monitorByTitle[eventTitle.toLowerCase()]
        || null;
      if (!sheetId && monitorEntryPre && monitorEntryPre.config && monitorEntryPre.config.sheetId) {
        sheetId = monitorEntryPre.config.sheetId;
      }

      const rawFolderUrl = colIdx.folderUrl !== -1 ? String(row[colIdx.folderUrl] || "").trim() : "";
      let folderUrl = folderUrlMap[r + 1] || "";
      if (!folderUrl || !folderUrl.startsWith("http")) {
        if (colIdx.folderUrl !== -1) {
          folderUrl = extractSheetUrlFromCell(logSheet.getRange(r + 1, colIdx.folderUrl + 1)) || folderUrl;
        }
      }
      if ((!folderUrl || !folderUrl.startsWith("http")) && sheetId) {
        try {
          const parents = DriveApp.getFileById(sheetId).getParents();
          if (parents.hasNext()) {
            folderUrl = parents.next().getUrl();
          }
        } catch (pErr) {}
      }
      if ((!folderUrl || !folderUrl.startsWith("http")) && rawFolderUrl) {
        if (rawFolderUrl.startsWith("http")) {
          folderUrl = rawFolderUrl;
        } else {
          try {
            const cleanFolderName = rawFolderUrl.replace(/'/g, "\\'");
            const folders = DriveApp.searchFolders(`title = '${cleanFolderName}' and trashed = false`);
            if (folders.hasNext()) {
              folderUrl = folders.next().getUrl();
            }
          } catch (fSearchErr) {}
        }
      }
      if (folderUrl && !String(folderUrl).startsWith("http")) {
        folderUrl = "";
      }

      const archiveStatusVal = colIdx.archiveStatus !== -1 ? String(row[colIdx.archiveStatus] || "").trim().toLowerCase() : "";
      const isArchived = archiveStatusVal === "archived";

      const regOpenMs = colIdx.regOpen !== -1 ? parseLogDateToTimestamp(row[colIdx.regOpen]) : null;
      const regCloseMs = colIdx.regClose !== -1 ? parseLogDateToTimestamp(row[colIdx.regClose]) : null;
      const evStartMs = colIdx.eventStart !== -1 ? parseLogDateToTimestamp(row[colIdx.eventStart]) : null;
      const evEndMs = colIdx.eventEnd !== -1 ? parseLogDateToTimestamp(row[colIdx.eventEnd]) : null;

      const region = inferDashboardRegion_(eventTitle);
      const eventDatesStr = formatDashboardDateRange_(evStartMs, evEndMs, tz);
      const inferredYear = eventYear || (evStartMs ? Utilities.formatDate(new Date(evStartMs), tz, "yyyy") : "");

      if (isArchived) {
        const cacheKey = sheetId || `row_${r}_${eventTitle}`;
        let cached = archiveCache[cacheKey];
        if (!cached) {
          const metrics = sheetId ? readEventSheetMetrics_(sheetId) : emptyEventMetrics_();
          cached = {
            title: eventTitle,
            type: templateName,
            year: inferredYear,
            region: region,
            coordinator: coordinator,
            eventDates: eventDatesStr,
            evEndMs: evEndMs || evStartMs || 0,
            active: metrics.active,
            checkedIn: metrics.checkedIn,
            cancelled: metrics.cancelled,
            needsPickup: metrics.needsPickup,
            dietaryMedical: metrics.dietaryMedical,
            folderUrl: folderUrl
          };
          if (sheetId && metrics.metricsOk) {
            archiveCache[cacheKey] = cached;
            archiveCacheDirty = true;
          }
        } else {
          // Keep metadata fresh from System Log without re-opening external sheets
          cached.title = eventTitle;
          cached.type = templateName;
          cached.year = inferredYear;
          cached.region = region;
          cached.coordinator = coordinator;
          cached.eventDates = eventDatesStr;
          cached.evEndMs = evEndMs || evStartMs || 0;
          if (folderUrl) cached.folderUrl = folderUrl;
        }
        archivedEvents.push(cached);
        continue;
      }

      // Active / Upcoming event: resolve monitor config & live metrics
      const monitorEntry = (sheetId && monitorBySheetId[sheetId])
        || monitorByTitle[eventTitle.toLowerCase()]
        || null;
      const formId = (monitorEntry && monitorEntry.formId) || extractDriveIdFromUrl_(formUrl, "form");
      const monCfg = (monitorEntry && monitorEntry.config) || {};
      const maxCap = (monCfg.max && Number(monCfg.max) > 0) ? Number(monCfg.max) : null;

      const metrics = sheetId ? readEventSheetMetrics_(sheetId) : emptyEventMetrics_();

      // Check live Google Form acceptance status (read-only)
      let formAccepting = null;
      if (formId) {
        try {
          formAccepting = FormApp.openById(formId).isAcceptingResponses();
        } catch (fErr) {
          formAccepting = null;
        }
      }

      const effRegOpen = regOpenMs || monCfg.start || null;
      const effRegClose = regCloseMs || monCfg.end || null;
      const effEvStart = evStartMs || monCfg.eventStart || null;
      const effEvEnd = evEndMs || monCfg.eventEnd || null;

      const statusInfo = computeActiveEventStatus_(
        nowMs, effRegOpen, effRegClose, effEvStart, effEvEnd,
        metrics.active, maxCap, formAccepting
      );

      const capacityStr = maxCap
        ? `${metrics.active} / ${maxCap} (${Math.round((metrics.active / maxCap) * 100)}%)`
        : "Unlimited";

      activeEvents.push({
        title: eventTitle,
        type: templateName,
        region: region,
        coordinator: coordinator,
        status: statusInfo.status,
        regOpenStr: effRegOpen ? Utilities.formatDate(new Date(effRegOpen), tz, "MM/dd/yyyy") : "—",
        regCloseStr: effRegClose ? Utilities.formatDate(new Date(effRegClose), tz, "MM/dd/yyyy") : "—",
        daysLeftReg: computeDaysDeltaLabel_(nowMs, effRegClose, true),
        eventDatesStr: formatDashboardDateRange_(effEvStart, effEvEnd, tz),
        daysToEvent: computeDaysDeltaLabel_(nowMs, effEvStart, false),
        active: metrics.active,
        cancelled: metrics.cancelled,
        waitlisted: metrics.waitlisted,
        capacityStr: capacityStr,
        needsPickup: metrics.needsPickup,
        unassignedLodging: metrics.unassignedLodging !== null ? metrics.unassignedLodging : "N/A",
        dietaryMedical: metrics.dietaryMedical,
        formHealth: statusInfo.formHealth,
        folderUrl: folderUrl,
        sortKey: effRegClose || effEvStart || Number.MAX_SAFE_INTEGER
      });
    }

    if (archiveCacheDirty) {
      saveDashboardArchiveCache_(props, archiveCache);
    }

    // Sort active events by soonest registration close / event start; archived newest first
    activeEvents.sort((a, b) => a.sortKey - b.sortKey);
    archivedEvents.sort((a, b) => (b.evEndMs || 0) - (a.evEndMs || 0));

    renderMasterDashboardSheet_(masterSs, activeEvents, archivedEvents, nowMs, tz);

    return {
      activeCount: activeEvents.length,
      archivedCount: archivedEvents.length
    };
  } catch (err) {
    Logger.log("refreshMasterEventDashboard error: " + (err.stack || err.message));
    return { error: err.message };
  } finally {
    props.deleteProperty(DASHBOARD_LOCK_TS_KEY_);
  }
}

/**
 * Renders the Dashboard sheet cleanly with KPI cards, Active Events,
 * Historical/Archived Events, and Year-over-Year & Regional Rollups.
 */
function renderMasterDashboardSheet_(masterSs, activeEvents, archivedEvents, nowMs, tz) {
  let dash = masterSs.getSheetByName(DASHBOARD_SHEET_NAME_);
  if (!dash) {
    dash = masterSs.insertSheet(DASHBOARD_SHEET_NAME_);
    // Place Dashboard first only on initial creation so background cron never steals focus
    masterSs.setActiveSheet(dash);
    masterSs.moveActiveSheet(1);
  }

  dash.setFrozenColumns(0);
  if (dash.getMaxRows() > 0 && dash.getMaxColumns() > 0) {
    dash.getRange(1, 1, dash.getMaxRows(), dash.getMaxColumns()).breakApart();
  }
  dash.clear();
  dash.clearConditionalFormatRules();

  const TOTAL_COLS = 19; // A..S

  // --- Row 1: Title Banner ---
  dash.getRange(1, 1, 1, TOTAL_COLS).merge()
    .setValue("USGA Event Registration Master Dashboard")
    .setBackground("#1c4587")
    .setFontColor("#ffffff")
    .setFontWeight("bold")
    .setFontSize(14)
    .setVerticalAlignment("middle")
    .setHorizontalAlignment("left");
  dash.setRowHeight(1, 36);

  // --- Row 2: Refresh Info Bar ---
  const refreshedAt = Utilities.formatDate(new Date(nowMs), tz, "MMM d, yyyy h:mm a z");
  dash.getRange(2, 1, 1, TOTAL_COLS).merge()
    .setValue(`Last Refreshed: ${refreshedAt}   |   Auto-Refresh: Every 6 Hours   |   Manual Refresh: USGA Events → Refresh Event Dashboard`)
    .setBackground("#e8f0fe")
    .setFontColor("#1c4587")
    .setFontStyle("italic")
    .setFontSize(10)
    .setVerticalAlignment("middle");
  dash.setRowHeight(2, 24);
  dash.setRowHeight(3, 10);

  // --- Rows 4-5: Top-Level KPI Summary Cards (6 cards x 3 cols = Cols A..R) ---
  let openNow = 0;
  let openingSoon = 0;
  let preEventClosed = 0;
  let totalActiveRegs = 0;
  for (let i = 0; i < activeEvents.length; i++) {
    const ev = activeEvents[i];
    totalActiveRegs += (Number(ev.active) || 0);
    if (ev.status === "Open" || ev.status === "Closing Soon (≤7d)" || ev.status === "Full / Waitlist") {
      openNow++;
    } else if (ev.status === "Scheduled") {
      openingSoon++;
    } else if (ev.status === "Reg Closed (Pre-Event)" || ev.status === "In Progress") {
      preEventClosed++;
    }
  }

  const currentYear = Utilities.formatDate(new Date(nowMs), tz, "yyyy");
  let archivedYtd = 0;
  let totalHistoricalRegs = 0;
  for (let i = 0; i < archivedEvents.length; i++) {
    const ar = archivedEvents[i];
    totalHistoricalRegs += (Number(ar.active) || 0);
    if (String(ar.year) === currentYear) archivedYtd++;
  }

  const kpis = [
    { label: "Open Now", value: openNow, bg: "#e6f4ea", fg: "#137333" },
    { label: "Opening Soon", value: openingSoon, bg: "#e8f0fe", fg: "#1967d2" },
    { label: "Pre-Event (Reg Closed)", value: preEventClosed, bg: "#fef7e0", fg: "#b06000" },
    { label: "Total Active Registrants", value: totalActiveRegs, bg: "#f3e8fd", fg: "#7627bb" },
    { label: "Archived Events (YTD / All-Time)", value: `${archivedYtd} / ${archivedEvents.length}`, bg: "#f1f3f4", fg: "#3c4043" },
    { label: "Total Historical Participants", value: totalHistoricalRegs, bg: "#e4f7fb", fg: "#007b83" }
  ];

  dash.setRowHeight(4, 22);
  dash.setRowHeight(5, 32);
  for (let k = 0; k < kpis.length; k++) {
    const startCol = 1 + k * 3;
    const card = kpis[k];
    dash.getRange(4, startCol, 1, 3).merge()
      .setValue(card.label)
      .setBackground(card.bg)
      .setFontColor("#5f6368")
      .setFontWeight("bold")
      .setFontSize(9)
      .setHorizontalAlignment("center")
      .setVerticalAlignment("middle");
    dash.getRange(5, startCol, 1, 3).merge()
      .setValue(card.value)
      .setBackground(card.bg)
      .setFontColor(card.fg)
      .setFontWeight("bold")
      .setFontSize(16)
      .setHorizontalAlignment("center")
      .setVerticalAlignment("middle");
    dash.getRange(4, startCol, 2, 3).setBorder(true, true, true, true, false, false, "#dadce0", SpreadsheetApp.BorderStyle.SOLID);
  }

  let curRow = 7;

  // --- Section 2: Active & Upcoming Events ---
  dash.getRange(curRow, 1, 1, TOTAL_COLS).merge()
    .setValue(`Active & Upcoming Events (${activeEvents.length})`)
    .setBackground("#d2e3fc")
    .setFontColor("#174ea6")
    .setFontWeight("bold")
    .setFontSize(11)
    .setVerticalAlignment("middle");
  dash.setRowHeight(curRow, 26);
  curRow++;

  const activeHeaders = [
    "Event Title", "Event Type", "Region", "Coordinator", "Status",
    "Reg Open", "Reg Close", "Days Left (Reg)", "Event Dates", "Days to Event",
    "Active Registrants", "Cancelled", "Waitlisted", "Capacity (% Full)",
    "Needs Pickup", "Unassigned Lodging", "Dietary / Medical", "Form Health", "Drive Folder"
  ];
  const activeHeaderRow = curRow;
  dash.getRange(curRow, 1, 1, activeHeaders.length)
    .setValues([activeHeaders])
    .setBackground("#3c4043")
    .setFontColor("#ffffff")
    .setFontWeight("bold")
    .setHorizontalAlignment("center")
    .setVerticalAlignment("middle")
    .setWrap(true);
  dash.setRowHeight(curRow, 28);
  curRow++;

  const activeDataStartRow = curRow;
  if (activeEvents.length === 0) {
    dash.getRange(curRow, 1, 1, activeHeaders.length).merge()
      .setValue("No active or upcoming events found in System Log.")
      .setFontStyle("italic")
      .setFontColor("#5f6368");
    curRow++;
  } else {
    const activeRows = activeEvents.map(ev => [
      ev.title,
      ev.type,
      ev.region,
      ev.coordinator,
      ev.status,
      ev.regOpenStr,
      ev.regCloseStr,
      ev.daysLeftReg,
      ev.eventDatesStr,
      ev.daysToEvent,
      ev.active,
      ev.cancelled,
      ev.waitlisted,
      ev.capacityStr,
      ev.needsPickup,
      ev.unassignedLodging,
      ev.dietaryMedical,
      ev.formHealth,
      (ev.folderUrl && String(ev.folderUrl).startsWith("http")) ? `=HYPERLINK("${ev.folderUrl}", "Open Folder")` : ""
    ]);
    const activeRange = dash.getRange(curRow, 1, activeRows.length, activeHeaders.length);
    activeRange.setValues(activeRows).setVerticalAlignment("middle");

    // Alternating row shading & alignment
    for (let i = 0; i < activeRows.length; i++) {
      if (i % 2 === 1) {
        dash.getRange(curRow + i, 1, 1, activeHeaders.length).setBackground("#f8f9fa");
      }
    }
    dash.getRange(curRow, 1, activeRows.length, 1).setWrap(true);
    dash.getRange(curRow, 3, activeRows.length, 1).setHorizontalAlignment("center");
    dash.getRange(curRow, 5, activeRows.length, 14).setHorizontalAlignment("center");
    dash.getRange(curRow, 19, activeRows.length, 1).setHorizontalAlignment("center");
    activeRange.setBorder(true, true, true, true, true, true, "#e0e0e0", SpreadsheetApp.BorderStyle.SOLID);
    curRow += activeRows.length;
  }
  const activeDataEndRow = Math.max(activeDataStartRow, curRow - 1);

  curRow += 1; // Spacer

  // --- Section 3: Historical / Archived Events ---
  const archHeaders = [
    "Event Title", "Event Type", "Year", "Region", "Coordinator",
    "Status", "Event Dates", "Final Registrants", "Checked In",
    "Cancelled", "Cancel Rate", "Needs Pickup", "Dietary / Medical", "Drive Folder"
  ];
  dash.getRange(curRow, 1, 1, archHeaders.length).merge()
    .setValue(`Historical / Archived Events (${archivedEvents.length})`)
    .setBackground("#e8eaed")
    .setFontColor("#3c4043")
    .setFontWeight("bold")
    .setFontSize(11)
    .setVerticalAlignment("middle");
  dash.setRowHeight(curRow, 26);
  curRow++;

  dash.getRange(curRow, 1, 1, archHeaders.length)
    .setValues([archHeaders])
    .setBackground("#5f6368")
    .setFontColor("#ffffff")
    .setFontWeight("bold")
    .setHorizontalAlignment("center")
    .setVerticalAlignment("middle")
    .setWrap(true);
  dash.setRowHeight(curRow, 28);
  curRow++;

  if (archivedEvents.length === 0) {
    dash.getRange(curRow, 1, 1, archHeaders.length).merge()
      .setValue("No archived events yet.")
      .setFontStyle("italic")
      .setFontColor("#5f6368");
    curRow++;
  } else {
    const archRows = archivedEvents.map(ar => {
      const denom = (Number(ar.active) || 0) + (Number(ar.cancelled) || 0);
      const cancelRate = denom > 0 ? (Number(ar.cancelled) || 0) / denom : 0;
      return [
        ar.title,
        ar.type,
        ar.year,
        ar.region,
        ar.coordinator,
        "Archived",
        ar.eventDates,
        ar.active,
        ar.checkedIn !== null && ar.checkedIn !== undefined ? ar.checkedIn : "N/A",
        ar.cancelled,
        cancelRate,
        ar.needsPickup,
        ar.dietaryMedical,
        (ar.folderUrl && String(ar.folderUrl).startsWith("http")) ? `=HYPERLINK("${ar.folderUrl}", "Open Folder")` : ""
      ];
    });
    const archRange = dash.getRange(curRow, 1, archRows.length, archHeaders.length);
    archRange.setValues(archRows).setVerticalAlignment("middle");
    for (let i = 0; i < archRows.length; i++) {
      if (i % 2 === 1) {
        dash.getRange(curRow + i, 1, 1, archHeaders.length).setBackground("#f8f9fa");
      }
    }
    dash.getRange(curRow, 1, archRows.length, 1).setWrap(true);
    dash.getRange(curRow, 3, archRows.length, 12).setHorizontalAlignment("center");
    dash.getRange(curRow, 11, archRows.length, 1).setNumberFormat("0.0%");
    archRange.setBorder(true, true, true, true, true, true, "#e0e0e0", SpreadsheetApp.BorderStyle.SOLID);
    curRow += archRows.length;
  }

  curRow += 1; // Spacer

  // --- Section 4: Year-over-Year & Regional Rollups ---
  const allForRollup = activeEvents.map(e => ({
    year: currentYearFromDates_(e.eventDatesStr, currentYear),
    type: e.type || "Other",
    region: e.region || "Other",
    participants: Number(e.active) || 0
  })).concat(archivedEvents.map(a => ({
    year: a.year || currentYear,
    type: a.type || "Other",
    region: a.region || "Other",
    participants: Number(a.active) || 0
  })));

  const yearTypeMap = {};
  const regionMap = {};
  for (let i = 0; i < allForRollup.length; i++) {
    const item = allForRollup[i];
    const ytKey = `${item.year}||${item.type}`;
    if (!yearTypeMap[ytKey]) {
      yearTypeMap[ytKey] = { year: item.year, type: item.type, events: 0, participants: 0 };
    }
    yearTypeMap[ytKey].events++;
    yearTypeMap[ytKey].participants += item.participants;

    if (!regionMap[item.region]) {
      regionMap[item.region] = { region: item.region, events: 0, participants: 0 };
    }
    regionMap[item.region].events++;
    regionMap[item.region].participants += item.participants;
  }

  const ytRows = Object.values(yearTypeMap)
    .sort((a, b) => String(b.year).localeCompare(String(a.year)) || a.type.localeCompare(b.type))
    .map(x => [x.year, x.type, x.events, x.participants]);

  const regRows = Object.values(regionMap)
    .sort((a, b) => b.participants - a.participants || a.region.localeCompare(b.region))
    .map(x => [x.region, x.events, x.participants]);

  // Left rollup: Year & Event Type (Cols A..D)
  dash.getRange(curRow, 1, 1, 4).merge()
    .setValue("Rollup by Year & Event Type (All Events)")
    .setBackground("#d2e3fc")
    .setFontColor("#174ea6")
    .setFontWeight("bold");
  // Right rollup: Region (Cols F..H)
  dash.getRange(curRow, 6, 1, 3).merge()
    .setValue("Rollup by Region (All Events)")
    .setBackground("#d2e3fc")
    .setFontColor("#174ea6")
    .setFontWeight("bold");
  dash.setRowHeight(curRow, 24);
  curRow++;

  dash.getRange(curRow, 1, 1, 4)
    .setValues([["Year", "Event Type", "Events", "Total Participants"]])
    .setBackground("#3c4043").setFontColor("#ffffff").setFontWeight("bold").setHorizontalAlignment("center");
  dash.getRange(curRow, 6, 1, 3)
    .setValues([["Region", "Events", "Total Participants"]])
    .setBackground("#3c4043").setFontColor("#ffffff").setFontWeight("bold").setHorizontalAlignment("center");
  curRow++;

  if (ytRows.length > 0) {
    const ytRange = dash.getRange(curRow, 1, ytRows.length, 4);
    ytRange.setValues(ytRows).setBorder(true, true, true, true, true, true, "#e0e0e0", SpreadsheetApp.BorderStyle.SOLID);
    dash.getRange(curRow, 1, ytRows.length, 1).setHorizontalAlignment("center");
    dash.getRange(curRow, 3, ytRows.length, 2).setHorizontalAlignment("center");
  }
  if (regRows.length > 0) {
    const regRange = dash.getRange(curRow, 6, regRows.length, 3);
    regRange.setValues(regRows).setBorder(true, true, true, true, true, true, "#e0e0e0", SpreadsheetApp.BorderStyle.SOLID);
    dash.getRange(curRow, 6, regRows.length, 3).setHorizontalAlignment("center");
  }

  // --- Conditional Formatting on Active Status (Col E) & Form Health (Col R) ---
  if (activeEvents.length > 0) {
    const statusRange = dash.getRange(activeDataStartRow, 5, activeEvents.length, 1);
    const healthRange = dash.getRange(activeDataStartRow, 18, activeEvents.length, 1);
    const rules = [
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo("Open").setBackground("#e6f4ea").setFontColor("#137333").setBold(true).setRanges([statusRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith("Closing Soon").setBackground("#fef7e0").setFontColor("#b06000").setBold(true).setRanges([statusRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo("Full / Waitlist").setBackground("#fce8e6").setFontColor("#c5221f").setBold(true).setRanges([statusRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo("Scheduled").setBackground("#e8f0fe").setFontColor("#1967d2").setBold(true).setRanges([statusRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo("In Progress").setBackground("#f3e8fd").setFontColor("#7627bb").setBold(true).setRanges([statusRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith("Reg Closed").setBackground("#f1f3f4").setFontColor("#5f6368").setBold(true).setRanges([statusRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith("OK").setBackground("#e6f4ea").setFontColor("#137333").setRanges([healthRange]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith("⚠️").setBackground("#fce8e6").setFontColor("#c5221f").setBold(true).setRanges([healthRange]).build()
    ];
    dash.setConditionalFormatRules(rules);
  }

  // --- Column Widths & Freeze ---
  const colWidths = [270, 210, 80, 175, 145, 95, 95, 95, 130, 95, 95, 80, 80, 125, 95, 110, 105, 155, 105];
  for (let c = 0; c < colWidths.length; c++) {
    dash.setColumnWidth(c + 1, colWidths[c]);
  }
  dash.setFrozenRows(2);
}

/**
 * Reads participant, logistics, lodging, dietary, and check-in metrics from
 * an individual event's Response Spreadsheet (strictly read-only).
 */
function readEventSheetMetrics_(responseSheetId) {
  const result = emptyEventMetrics_();
  try {
    const respSs = SpreadsheetApp.openById(responseSheetId);
    result.metricsOk = true;

    // 1. Summary Dashboard metrics
    const sumSheet = respSs.getSheetByName("Summary Dashboard");
    let hasSummaryTotal = false;
    let pickupSum = 0;
    let dietarySum = 0;

    if (sumSheet && sumSheet.getLastRow() > 0) {
      const sumVals = sumSheet.getDataRange().getValues();
      for (let r = 0; r < sumVals.length; r++) {
        const label = String(sumVals[r][0] || "").trim().toLowerCase();
        const rawVal = sumVals[r][1];
        if (!label) continue;

        if (label === "total registrants") {
          const parsed = parseMetricInt_(rawVal);
          if (parsed !== null) {
            result.active = parsed;
            hasSummaryTotal = true;
          }
        } else if (label === "arriving by flight" || label === "arriving by train/bus") {
          pickupSum += (parseMetricInt_(rawVal) || 0);
        } else if (label.startsWith("awaiting room assignment")) {
          result.unassignedLodging = parseMetricInt_(rawVal);
        } else if (label === "has food/medicine restrictions" || label === "has other special needs") {
          dietarySum += (parseMetricInt_(rawVal) || 0);
        } else if (label.startsWith("checked in on-site")) {
          result.checkedIn = parseMetricInt_(rawVal);
        }
      }
    }
    result.needsPickup = pickupSum;
    result.dietaryMedical = dietarySum;

    // 2. Form Responses 1 for Waitlisted / Cancelled counts (and Active fallback)
    const formRespSheet = respSs.getSheetByName("Form Responses 1");
    if (formRespSheet && formRespSheet.getLastRow() > 1) {
      const lastRow = formRespSheet.getLastRow();
      const lastCol = formRespSheet.getLastColumn();
      const headers = formRespSheet.getRange(1, 1, 1, lastCol).getValues()[0].map(h => String(h).trim().toLowerCase());
      const emailStatusIdx = headers.indexOf("email status");
      const timestamps = formRespSheet.getRange(2, 1, lastRow - 1, 1).getValues();
      const statuses = emailStatusIdx !== -1
        ? formRespSheet.getRange(2, emailStatusIdx + 1, lastRow - 1, 1).getValues()
        : [];

      let nonEmptyRows = 0;
      for (let i = 0; i < timestamps.length; i++) {
        if (!timestamps[i][0]) continue;
        nonEmptyRows++;
        const st = statuses[i] ? String(statuses[i][0] || "").trim().toLowerCase() : "";
        if (st.startsWith("waitlist")) {
          result.waitlisted++;
        } else if (st.includes("cancel") || st.startsWith("reject")) {
          result.cancelled++;
        }
      }
      if (!hasSummaryTotal) {
        result.active = Math.max(0, nonEmptyRows - result.waitlisted - result.cancelled);
      }
    }

    // 3. Check-In fallback if Summary Dashboard didn't include Checked In On-Site
    if (result.checkedIn === null) {
      const checkInSheet = respSs.getSheetByName("Check-In");
      if (checkInSheet && checkInSheet.getLastRow() > 1) {
        const vals = checkInSheet.getRange(2, 1, checkInSheet.getLastRow() - 1, 1).getValues();
        let checked = 0;
        for (let i = 0; i < vals.length; i++) {
          if (vals[i][0] === true) checked++;
        }
        result.checkedIn = checked;
      }
    }
  } catch (e) {
    Logger.log(`readEventSheetMetrics_ error for ${responseSheetId}: ${e.message}`);
  }
  return result;
}

function emptyEventMetrics_() {
  return {
    metricsOk: false,
    active: 0,
    cancelled: 0,
    waitlisted: 0,
    needsPickup: 0,
    unassignedLodging: null,
    dietaryMedical: 0,
    checkedIn: null
  };
}

function parseMetricInt_(val) {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val === "number" && !isNaN(val)) return Math.round(val);
  const str = String(val).replace(/^Total:\s*/i, "").trim();
  if (!str || /n\/a/i.test(str)) return null;
  const n = Number(str.replace(/,/g, ""));
  return isNaN(n) ? null : Math.round(n);
}

function extractDriveIdFromUrl_(url, kind) {
  if (!url) return null;
  const s = String(url);
  if (kind === "spreadsheet") {
    const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    return m ? m[1] : null;
  }
  if (kind === "folder") {
    const m = s.match(/\/folders\/([a-zA-Z0-9_-]+)/);
    return m ? m[1] : null;
  }
  if (kind === "form") {
    const m = s.match(/\/forms\/d\/([a-zA-Z0-9_-]+)/);
    return (m && m[1] !== "e") ? m[1] : null;
  }
  return null;
}

function inferDashboardRegion_(title) {
  const t = String(title || "").toLowerCase();
  if (/\bsouthwest\b|\bswr\b/.test(t)) return "SWR";
  if (/\bnorthwest\b|\bnwr\b/.test(t)) return "NWR";
  if (/\beast\b/.test(t)) return "East";
  if (/\bwest\b/.test(t)) return "West";
  if (/\bcentral\b/.test(t)) return "Central";
  if (/\bhawaii\b|\bhonolulu\b/.test(t)) return "HI";
  return "National";
}

function formatDashboardDateRange_(startMs, endMs, tz) {
  if (!startMs && !endMs) return "—";
  if (startMs && !endMs) return Utilities.formatDate(new Date(startMs), tz, "MM/dd/yyyy");
  if (!startMs && endMs) return Utilities.formatDate(new Date(endMs), tz, "MM/dd/yyyy");
  const s = Utilities.formatDate(new Date(startMs), tz, "MM/dd");
  const e = Utilities.formatDate(new Date(endMs), tz, "MM/dd/yyyy");
  return `${s} – ${e}`;
}

function computeDaysDeltaLabel_(nowMs, targetMs, isRegWindow) {
  if (!targetMs) return "—";
  const diffDays = Math.ceil((targetMs - nowMs) / (24 * 60 * 60 * 1000));
  if (diffDays > 0) return `${diffDays}d`;
  if (diffDays === 0) return "Today";
  return isRegWindow ? "Closed" : "Started";
}

function computeActiveEventStatus_(nowMs, regOpenMs, regCloseMs, evStartMs, evEndMs, activeCount, maxCap, formAccepting) {
  let status = "Open";
  let shouldBeOpen = true;

  if (evStartMs && nowMs >= evStartMs && (!evEndMs || nowMs <= evEndMs + 24 * 60 * 60 * 1000)) {
    status = "In Progress";
    shouldBeOpen = false;
  } else if (regOpenMs && nowMs < regOpenMs) {
    status = "Scheduled";
    shouldBeOpen = false;
  } else if ((regCloseMs && nowMs > regCloseMs) || (evStartMs && nowMs >= evStartMs)) {
    status = "Reg Closed (Pre-Event)";
    shouldBeOpen = false;
  } else if (maxCap && activeCount >= maxCap) {
    status = "Full / Waitlist";
    shouldBeOpen = true;
  } else if (regCloseMs && (regCloseMs - nowMs) <= 7 * 24 * 60 * 60 * 1000) {
    status = "Closing Soon (≤7d)";
    shouldBeOpen = true;
  }

  let formHealth = "⚠️ Form Unavailable";
  if (formAccepting === true) {
    formHealth = shouldBeOpen ? "OK (Open)" : "⚠️ Still Open Past Close";
  } else if (formAccepting === false) {
    formHealth = !shouldBeOpen ? "OK (Closed)" : "⚠️ Closed Early";
  }

  return { status, formHealth };
}

function currentYearFromDates_(datesStr, fallbackYear) {
  const m = String(datesStr || "").match(/(20\d{2})/);
  return m ? m[1] : fallbackYear;
}

function loadDashboardArchiveCache_(props) {
  try {
    const raw = props.getProperty(DASHBOARD_ARCHIVE_CACHE_KEY_);
    if (raw) return JSON.parse(raw);
    const chunkCount = Number(props.getProperty(`${DASHBOARD_ARCHIVE_CACHE_KEY_}_CHUNKS`) || "0");
    if (chunkCount > 0) {
      let combined = "";
      for (let i = 0; i < chunkCount; i++) {
        combined += (props.getProperty(`${DASHBOARD_ARCHIVE_CACHE_KEY_}_${i}`) || "");
      }
      return combined ? JSON.parse(combined) : {};
    }
  } catch (e) {
    Logger.log("loadDashboardArchiveCache_ error: " + e.message);
  }
  return {};
}

function saveDashboardArchiveCache_(props, cacheObj) {
  const serialized = JSON.stringify(cacheObj || {});
  clearDashboardArchiveCache_(props);
  if (serialized.length <= 8000) {
    props.setProperty(DASHBOARD_ARCHIVE_CACHE_KEY_, serialized);
    return;
  }
  const chunkSize = 8000;
  const chunks = Math.ceil(serialized.length / chunkSize);
  for (let i = 0; i < chunks; i++) {
    props.setProperty(`${DASHBOARD_ARCHIVE_CACHE_KEY_}_${i}`, serialized.slice(i * chunkSize, (i + 1) * chunkSize));
  }
  props.setProperty(`${DASHBOARD_ARCHIVE_CACHE_KEY_}_CHUNKS`, String(chunks));
}

function clearDashboardArchiveCache_(props) {
  props.deleteProperty(DASHBOARD_ARCHIVE_CACHE_KEY_);
  const chunkCount = Number(props.getProperty(`${DASHBOARD_ARCHIVE_CACHE_KEY_}_CHUNKS`) || "0");
  for (let i = 0; i < chunkCount; i++) {
    props.deleteProperty(`${DASHBOARD_ARCHIVE_CACHE_KEY_}_${i}`);
  }
  props.deleteProperty(`${DASHBOARD_ARCHIVE_CACHE_KEY_}_CHUNKS`);
}
