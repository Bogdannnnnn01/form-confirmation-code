/**
 * Form confirmation code (Google Forms + Sheets + Apps Script).
 *
 * Each response gets a random confirmation code in the "Submission Code" column. The person
 * opens the web app, types the private key ("CheieProprie") they chose in the form, and sees
 * their code, which they send to the person in charge as proof they filled in the form.
 *
 * Fixed 2026-12-09:
 *   - the code goes on the row of THIS response (e.range), not "the last row", so two people
 *     submitting at the same moment can't swap or lose codes;
 *   - codes come from Utilities.getUuid() (a secure random source), not Math.random();
 *   - guessing is slowed down: after too many wrong keys in a short time, lookups pause for
 *     everyone for a few minutes (the web app can't tell visitors apart, so the pause is global);
 *   - a key chosen by more than one person shows no code (it would show someone else's).
 *
 * Triggers: onFormSubmit = "From spreadsheet → On form submit". Deploy doGet as a web app.
 */

const SHEET_NAME = "RaspunsuriFormular";
const KEY_HEADER = "CheieProprie";
const CODE_HEADER = "Submission Code";
const CODE_LENGTH = 8;

// At most MAX_FAILED_LOOKUPS wrong keys per PAUSE_SECONDS; after that, lookups wait.
const MAX_FAILED_LOOKUPS = 20;
const PAUSE_SECONDS = 600;

// 32 characters, no look-alikes (no I, O, 0, 1). 256 is a multiple of 32, so byte % 32 has no bias.
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateCode_(len) {
  let out = "";
  while (out.length < len) {
    const hex = Utilities.getUuid().replace(/-/g, "");
    for (let i = 0; i + 2 <= hex.length && out.length < len; i += 2) {
      // Bytes 6 and 8 hold the UUID's fixed version/variant bits; skip them.
      if (i === 12 || i === 16) continue;
      out += CODE_CHARS[parseInt(hex.substr(i, 2), 16) % CODE_CHARS.length];
    }
  }
  return out;
}

function ensureColumn_(sheet, headerName) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  let col = headers.indexOf(headerName) + 1;
  if (col === 0) {
    col = sheet.getLastColumn() + 1;
    sheet.getRange(1, col).setValue(headerName);
  }
  return col;
}

function onFormSubmit(e) {
  // The row of THIS response. Two responses at the same moment each get their own row.
  const sheet = e.range.getSheet();
  const row = e.range.getRow();

  // A lock so two responses can't both add the code column at once.
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const codeCol = ensureColumn_(sheet, CODE_HEADER);
    const cell = sheet.getRange(row, codeCol);
    if (!cell.getValue()) cell.setValue(generateCode_(CODE_LENGTH));
  } finally {
    lock.releaseLock();
  }
}

/** true while lookups are paused because of too many wrong keys. */
function isPaused_() {
  return CacheService.getScriptCache().get("paused") === "1";
}

/** Count a wrong key; pause everyone once there are too many in the window. */
function recordFailedLookup_() {
  const cache = CacheService.getScriptCache();
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const fails = Number(cache.get("fails") || 0) + 1;
    cache.put("fails", String(fails), PAUSE_SECONDS);
    if (fails >= MAX_FAILED_LOOKUPS) {
      cache.put("paused", "1", PAUSE_SECONDS);
      cache.remove("fails");
    }
  } finally {
    lock.releaseLock();
  }
}

/** The code for a key: { code } or { none: true } or { shared: true }. */
function findCode_(key) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  const keyCol = headers.indexOf(KEY_HEADER);
  const codeCol = headers.indexOf(CODE_HEADER);
  if (keyCol === -1 || codeCol === -1) return { none: true };

  const wanted = key.toLowerCase();
  const codes = [];
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][keyCol]).trim().toLowerCase() === wanted) codes.push(String(data[i][codeCol]).trim());
  }
  if (codes.length === 0) return { none: true };
  if (codes.length > 1) return { shared: true };
  return codes[0] ? { code: codes[0] } : { none: true };
}

function page_(body) {
  return HtmlService.createHtmlOutput(
    "<html><head><base target='_top'><meta charset='utf-8'></head>" +
    "<body style='font-family:Arial;padding:30px;'>" + body + "</body></html>"
  );
}

function doGet(e) {
  const key = e && e.parameter && e.parameter.key ? String(e.parameter.key).trim() : "";

  if (!key) {
    const appUrl = ScriptApp.getService().getUrl();
    return page_(
      "<h2>Obține codul tău de confirmare</h2>" +
      "<label for='keyInput'>Cheia proprie</label><br><br>" +
      "<input id='keyInput' style='width:300px;padding:8px;' autocomplete='off' required><br><br>" +
      "<button type='button' onclick='goToCode()'>Afișează codul</button>" +
      "<script>" +
      "function goToCode(){" +
      "  var key = document.getElementById('keyInput').value.trim();" +
      "  if (!key) return;" +
      "  window.top.location.href = " + JSON.stringify(appUrl) + " + '?key=' + encodeURIComponent(key);" +
      "}" +
      "</script>"
    );
  }

  if (isPaused_()) {
    return page_(
      "<h2>Prea multe încercări</h2>" +
      "<p>Au fost introduse prea multe chei greșite. Încearcă din nou peste 10 minute.</p>"
    );
  }

  const found = findCode_(key);

  if (found.code) {
    // The code is made only of CODE_CHARS, so it is safe to put in the page as it is.
    return page_(
      "<h2>Codul tău este:</h2>" +
      "<div style='font-size:36px;font-weight:bold;'>" + found.code + "</div>"
    );
  }

  if (found.shared) {
    return page_(
      "<h2>Cheia nu este unică</h2>" +
      "<p>Mai multe persoane au ales aceeași cheie proprie, așa că nu putem afișa codul. " +
      "Contactează responsabilul din unitatea ta.</p>"
    );
  }

  recordFailedLookup_();
  return page_(
    "<h2>Nu s-a găsit niciun cod</h2>" +
    "<p>Verifică cheia proprie și încearcă din nou.</p>"
  );
}
