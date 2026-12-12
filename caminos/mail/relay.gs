/**
 * Email relay for caminos/src/mail.ts: a Google Apps Script web app that sends with MailApp from a Gmail account.
 * This file is kept here for reference; it is pasted into script.google.com by hand.
 *
 * Setup:
 *  1. In the Gmail account that will send, open script.google.com and create a new project.
 *  2. Paste this whole file over the default Code.gs.
 *  3. Project Settings > Script properties > add RELAY_SECRET with the same value as MAIL_RELAY_SECRET
 *     (a long random string; it is only on the server and here, never in git).
 *  4. In the editor, select authorize and press Run once; accept the permission to send email.
 *  5. Deploy > New deployment > type Web app, Execute as: Me, Who has access: Anyone.
 *  6. Copy the /exec URL into MAIL_RELAY_URL on the server (.env.local, or Railway variables).
 *  7. After any edit: Deploy > Manage deployments > edit (pencil) > Version: New version > Deploy.
 *     The URL stays the same.
 *
 * Request (POST, JSON): { secret, to: [1-3 addresses], subject, body, htmlBody?, name?, replyTo? }
 * Answer (JSON): { ok: true, remaining } or { ok: false, error } with error one of
 * unauthorized, bad_request, send_failed. Errors never carry exception text or addresses.
 */

function doPost(e) {
  var data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch (err) {
    return reply_({ ok: false, error: "bad_request" });
  }
  if (!data || typeof data !== "object") return reply_({ ok: false, error: "bad_request" });

  var expected = PropertiesService.getScriptProperties().getProperty("RELAY_SECRET");
  if (!expected || typeof data.secret !== "string" || !sameString_(data.secret, expected)) {
    return reply_({ ok: false, error: "unauthorized" });
  }

  if (!validMessage_(data)) return reply_({ ok: false, error: "bad_request" });

  try {
    var message = { to: data.to.join(","), subject: data.subject, body: data.body };
    if (data.htmlBody) message.htmlBody = data.htmlBody;
    if (data.name) message.name = data.name;
    if (data.replyTo) message.replyTo = data.replyTo;
    MailApp.sendEmail(message);
    return reply_({ ok: true, remaining: MailApp.getRemainingDailyQuota() });
  } catch (err) {
    return reply_({ ok: false, error: "send_failed" });
  }
}

function doGet() {
  return reply_({ ok: false, error: "post_only" });
}

/** Run once from the editor so Google asks for the permission to send email. */
function authorize() {
  MailApp.getRemainingDailyQuota();
}

function validMessage_(d) {
  if (!Array.isArray(d.to) || d.to.length < 1 || d.to.length > 3) return false;
  for (var i = 0; i < d.to.length; i++) {
    if (typeof d.to[i] !== "string" || d.to[i].indexOf("@") < 0) return false;
  }
  if (typeof d.subject !== "string" || d.subject.length < 1 || d.subject.length > 200) return false;
  if (typeof d.body !== "string" || d.body.length > 20000) return false;
  if (d.htmlBody !== undefined && (typeof d.htmlBody !== "string" || d.htmlBody.length > 60000)) return false;
  if (d.name !== undefined && typeof d.name !== "string") return false;
  if (d.replyTo !== undefined && typeof d.replyTo !== "string") return false;
  return true;
}

/** Constant-time comparison: equal length, then XOR over every char code. */
function sameString_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
