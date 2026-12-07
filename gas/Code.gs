/**
 * Secret Santa – Spread the Surprise
 * Google Apps Script Backend (Single Central Google Spreadsheet)
 *
 * Zero-Cost Setup Instructions:
 *   1. Open your ONE central Google Spreadsheet -> Extensions -> Apps Script.
 *   2. Paste this entire file into Code.gs and save.
 *   3. In Project Settings -> Script Properties, add:
 *        - GAS_SHARED_SECRET: copy the auto-generated secret from your app's Analytics page
 *        - SPREADSHEET_ID: (optional when this script is bound to your spreadsheet via Extensions -> Apps Script)
 *   4. Click Deploy -> New deployment -> Web app:
 *        - Execute as: Me
 *        - Who has access: Anyone
 *   5. Copy the Web App URL into your app's Analytics page and click Verify & Connect.
 *      All 7 spreadsheet tabs initialize automatically on first connection!
 */

var TABS = {
  GAMES: 'Games',
  PARTICIPANTS: 'Participants',
  BUDGET_VOTES: 'BudgetVotes',
  ASSIGNMENTS: 'Assignments',
  ACTIVITY_LOGS: 'ActivityLogs',
  ANALYTICS: 'Analytics',
  CONFIGURATION: 'Configuration',
};

var HEADERS = {
  Games: [
    'eventId',
    'eventName',
    'eventType',
    'description',
    'exchangeDate',
    'currency',
    'suggestedMinBudget',
    'suggestedMaxBudget',
    'finalMinBudget',
    'finalMaxBudget',
    'budgetFinalized',
    'hostName',
    'hostEmail',
    'hostAuthMethod',
    'hostParticipates',
    'hostTokenHash',
    'status',
    'drawnAt',
    'createdAt',
    'updatedAt',
  ],
  Participants: [
    'participantId',
    'eventId',
    'fullName',
    'normalizedName',
    'isHost',
    'participantTokenHash',
    'revealCompleted',
    'revealCompletedAt',
    'joinedAt',
  ],
  BudgetVotes: [
    'voteId',
    'eventId',
    'participantId',
    'choice',
    'suggestedMin',
    'suggestedMax',
    'votedAt',
  ],
  Assignments: [
    'assignmentId',
    'eventId',
    'giverId',
    'recipientId',
    'createdAt',
  ],
  ActivityLogs: [
    'logId',
    'eventId',
    'actorType',
    'action',
    'detail',
    'createdAt',
  ],
  Analytics: [
    'periodKey',
    'monthKey',
    'visitors',
    'uniqueVisitorHashesJson',
    'eventsCreated',
    'participantsJoined',
    'drawsCompleted',
  ],
  Configuration: ['key', 'value', 'updatedAt'],
};

var ALLOWED_EVENT_TYPES = [
  'Family',
  'Friends',
  'Office / Team',
  'Community / Club',
  'Other',
];

var ALLOWED_VOTE_CHOICES = ['ACCEPT', 'SUGGEST', 'SKIP'];

function getSpreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id && id.trim()) {
    return SpreadsheetApp.openById(id.trim());
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    return active;
  }
  throw {
    status: 500,
    message:
      'No spreadsheet found. Open this script from Extensions -> Apps Script inside your Google Sheet, or set SPREADSHEET_ID in Script Properties.',
  };
}

function ensureTabsInitialized_(ss) {
  Object.keys(HEADERS).forEach(function (tabName) {
    var sheet = ss.getSheetByName(tabName);
    if (!sheet) {
      sheet = ss.insertSheet(tabName);
    }
    var cols = HEADERS[tabName];
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, cols.length).setValues([cols]);
      sheet.setFrozenRows(1);
    }
  });
}

/**
 * Optional manual runner; also runs automatically on first Web App connection.
 */
function setupCentralSpreadsheet() {
  var ss = getSpreadsheet_();
  ensureTabsInitialized_(ss);
  return { ok: true, spreadsheetName: ss.getName(), tabs: Object.keys(HEADERS) };
}

function doGet() {
  return jsonResponse_({ ok: true, service: 'Secret Santa GAS Backend' });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var rawContents =
      e && e.postData && typeof e.postData.contents === 'string'
        ? e.postData.contents
        : '{}';
    var body = JSON.parse(rawContents);
    var expectedSecret =
      PropertiesService.getScriptProperties().getProperty('GAS_SHARED_SECRET');

    if (
      !expectedSecret ||
      !body ||
      typeof body.sharedSecret !== 'string' ||
      !constantTimeEquals_(body.sharedSecret, expectedSecret)
    ) {
      return jsonResponse_({
        ok: false,
        status: 403,
        error: 'Forbidden: GAS_SHARED_SECRET mismatch.',
      });
    }

    var action = String(body.action || '');
    var payload = body.payload && typeof body.payload === 'object' ? body.payload : {};
    var ss = getSpreadsheet_();
    ensureTabsInitialized_(ss);

    switch (action) {
      case 'ping':
        return jsonResponse_({
          ok: true,
          data: { connected: true, spreadsheetName: ss.getName() },
        });
      case 'recordVisit':
        return jsonResponse_({ ok: true, data: handleRecordVisit_(ss, payload) });
      case 'requestOtp':
        return jsonResponse_({ ok: true, data: handleRequestOtp_(payload) });
      case 'verifyOtp':
        return jsonResponse_({ ok: true, data: handleVerifyOtp_(payload) });
      case 'listHostEvents':
        return jsonResponse_({ ok: true, data: handleListHostEvents_(ss, payload) });
      case 'createEvent':
        return jsonResponse_({ ok: true, data: handleCreateEvent_(ss, payload) });
      case 'getPublicEvent':
        return jsonResponse_({ ok: true, data: handleGetPublicEvent_(ss, payload) });
      case 'joinEvent':
        return jsonResponse_({ ok: true, data: handleJoinEvent_(ss, payload) });
      case 'getParticipantHub':
        return jsonResponse_({ ok: true, data: handleGetParticipantHub_(ss, payload) });
      case 'submitBudgetVote':
        return jsonResponse_({ ok: true, data: handleSubmitBudgetVote_(ss, payload) });
      case 'markRevealDone':
        return jsonResponse_({ ok: true, data: handleMarkRevealDone_(ss, payload) });
      case 'getHostDashboard':
        return jsonResponse_({ ok: true, data: handleGetHostDashboard_(ss, payload) });
      case 'finalizeBudget':
        return jsonResponse_({ ok: true, data: handleFinalizeBudget_(ss, payload) });
      case 'setHostParticipation':
        return jsonResponse_({ ok: true, data: handleSetHostParticipation_(ss, payload) });
      case 'startDraw':
        return jsonResponse_({ ok: true, data: handleStartDraw_(ss, payload) });
      case 'deleteEvent':
        return jsonResponse_({ ok: true, data: handleDeleteEvent_(ss, payload) });
      case 'getOwnerAnalytics':
        return jsonResponse_({ ok: true, data: handleGetOwnerAnalytics_(ss) });
      default:
        return jsonResponse_({
          ok: false,
          status: 400,
          error: 'Unknown action: ' + action,
        });
    }
  } catch (err) {
    return jsonResponse_({
      ok: false,
      status: err && err.status ? err.status : 400,
      error: err && err.message ? err.message : 'Apps Script error',
    });
  } finally {
    lock.releaseLock();
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function constantTimeEquals_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function sha256Hex_(input) {
  var raw = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(input),
    Utilities.Charset.UTF_8
  );
  return raw
    .map(function (b) {
      var v = (b < 0 ? b + 256 : b).toString(16);
      return v.length === 1 ? '0' + v : v;
    })
    .join('');
}

function randomToken_(prefix) {
  return (
    prefix +
    '_' +
    Utilities.getUuid().replace(/-/g, '') +
    Utilities.getUuid().replace(/-/g, '').slice(0, 8)
  );
}

function generateEventId_(games) {
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (var attempt = 0; attempt < 25; attempt++) {
    var code = 'EVT-';
    for (var i = 0; i < 6; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    var exists = games.some(function (g) {
      return String(g.eventId).toUpperCase() === code;
    });
    if (!exists) return code;
  }
  return 'EVT-' + Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase();
}

function normalizeName_(raw) {
  var display = String(raw || '').trim().replace(/\s+/g, ' ');
  return { display: display, normalized: display.toLowerCase() };
}

function validateParticipantName_(raw, fieldLabel) {
  var label = fieldLabel || 'Name';
  var norm = normalizeName_(raw);
  if (!norm.display) {
    throw { status: 400, message: 'Please enter ' + label.toLowerCase() + '.' };
  }
  if (norm.display.length < 2) {
    throw { status: 400, message: label + ' must be at least 2 characters long.' };
  }
  if (norm.display.length > 80) {
    throw { status: 400, message: label + ' must be 80 characters or fewer.' };
  }
  return norm;
}

function isValidEmail_(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim().toLowerCase());
}

function normalizeEmail_(email) {
  return String(email || '').trim().toLowerCase();
}

function parseBool_(val) {
  return val === true || String(val).toUpperCase() === 'TRUE';
}

function formatYmd_(val, ss) {
  if (val === null || val === undefined || val === '') return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    var tz = ss ? ss.getSpreadsheetTimeZone() : 'UTC';
    return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
  }
  var s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  var parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return s;
}

function formatMonthKey_(val, ss) {
  if (val === null || val === undefined || val === '') return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    var tz = ss ? ss.getSpreadsheetTimeZone() : 'UTC';
    return Utilities.formatDate(val, tz, 'yyyy-MM');
  }
  var s = String(val).trim();
  if (/^\d{4}-\d{2}/.test(s)) return s.slice(0, 7);
  var parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 7);
  }
  return s;
}

function formatIso_(val) {
  if (val === null || val === undefined || val === '') return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return val.toISOString();
  }
  return String(val).trim();
}

/**
 * Prevent Google Sheets formula evaluation and preserve date-like text keys verbatim.
 */
function sanitizeCellForSheet_(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') {
    if (
      /^[=+\-@\t\r]/.test(val) ||
      /^\d{4}-\d{2}(-\d{2})?$/.test(val)
    ) {
      return "'" + val;
    }
  }
  return val;
}

function readObjects_(ss, tabName) {
  var sheet = ss.getSheetByName(tabName);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      obj[headers[c]] = values[r][c];
    }
    obj._rowIndex = r + 1;
    rows.push(obj);
  }
  return rows;
}

function appendObject_(ss, tabName, obj) {
  var sheet = ss.getSheetByName(tabName);
  var cols = HEADERS[tabName];
  var row = cols.map(function (h) {
    return sanitizeCellForSheet_(
      obj[h] !== undefined && obj[h] !== null ? obj[h] : ''
    );
  });
  sheet.appendRow(row);
}

function updateRowObject_(ss, tabName, rowIndex, obj) {
  var sheet = ss.getSheetByName(tabName);
  var cols = HEADERS[tabName];
  var row = cols.map(function (h) {
    return sanitizeCellForSheet_(
      obj[h] !== undefined && obj[h] !== null ? obj[h] : ''
    );
  });
  sheet.getRange(rowIndex, 1, 1, cols.length).setValues([row]);
}

function deleteRowsWhere_(ss, tabName, predicate) {
  var sheet = ss.getSheetByName(tabName);
  var rows = readObjects_(ss, tabName);
  for (var i = rows.length - 1; i >= 0; i--) {
    if (predicate(rows[i])) {
      sheet.deleteRow(rows[i]._rowIndex);
    }
  }
}

function addActivityLog_(ss, eventId, actorType, action, detail) {
  appendObject_(ss, TABS.ACTIVITY_LOGS, {
    logId: 'LOG-' + Utilities.getUuid().replace(/-/g, '').slice(0, 12),
    eventId: eventId,
    actorType: actorType,
    action: action,
    detail: detail,
    createdAt: new Date().toISOString(),
  });
}

function handleRequestOtp_(payload) {
  var email = normalizeEmail_(payload.email);
  if (!isValidEmail_(email)) {
    throw { status: 400, message: 'Please enter a valid email address.' };
  }
  var cache = CacheService.getScriptCache();
  var emailHash = sha256Hex_(email);
  var throttleKey = 'otp_throttle_' + emailHash;
  if (cache.get(throttleKey)) {
    throw {
      status: 429,
      message: 'Please wait 30 seconds before requesting another verification code.',
    };
  }
  var code = String(Math.floor(100000 + Math.random() * 900000));
  var salt = Utilities.getUuid();
  cache.put(
    'otp_' + emailHash,
    JSON.stringify({
      salt: salt,
      hash: sha256Hex_(salt + ':' + code),
      attempts: 0,
    }),
    600
  );
  cache.put(throttleKey, '1', 30);

  MailApp.sendEmail({
    to: email,
    subject: 'Your Secret Santa Verification Code',
    body:
      'Your Secret Santa host verification code is: ' +
      code +
      '\n\nThis code expires in 10 minutes. If you did not request this, you can safely ignore this email.',
  });

  return { expiresInMinutes: 10 };
}

function handleVerifyOtp_(payload) {
  var email = normalizeEmail_(payload.email);
  var code = String(payload.code || '').trim();
  if (!isValidEmail_(email)) {
    throw { status: 400, message: 'Please enter a valid email address.' };
  }
  if (!code) {
    throw { status: 400, message: 'Please enter the 6-digit verification code.' };
  }

  var cache = CacheService.getScriptCache();
  var key = 'otp_' + sha256Hex_(email);
  var raw = cache.get(key);
  if (!raw) {
    throw {
      status: 400,
      message: 'No verification code found or code expired. Request a new code.',
    };
  }
  var data = JSON.parse(raw);
  data.attempts = (data.attempts || 0) + 1;
  if (data.attempts > 5) {
    cache.remove(key);
    throw {
      status: 429,
      message: 'Too many incorrect attempts. Please request a new verification code.',
    };
  }
  var actualHash = sha256Hex_(data.salt + ':' + code);
  if (!constantTimeEquals_(actualHash, String(data.hash || ''))) {
    cache.put(key, JSON.stringify(data), 600);
    throw { status: 401, message: 'Incorrect verification code.' };
  }
  cache.remove(key);
  return { email: email, name: email.split('@')[0] };
}

function incrementAnalytics_(ss, field, visitorHash) {
  var now = new Date();
  var periodKey = now.toISOString().slice(0, 10);
  var monthKey = periodKey.slice(0, 7);
  var rows = readObjects_(ss, TABS.ANALYTICS);
  var bucket = null;
  for (var i = 0; i < rows.length; i++) {
    if (formatYmd_(rows[i].periodKey, ss) === periodKey) {
      bucket = rows[i];
      break;
    }
  }
  if (!bucket) {
    bucket = {
      periodKey: periodKey,
      monthKey: monthKey,
      visitors: 0,
      uniqueVisitorHashesJson: '[]',
      eventsCreated: 0,
      participantsJoined: 0,
      drawsCompleted: 0,
    };
    if (field) bucket[field] = 1;
    if (visitorHash) bucket.uniqueVisitorHashesJson = JSON.stringify([visitorHash]);
    appendObject_(ss, TABS.ANALYTICS, bucket);
    return;
  }
  bucket.periodKey = periodKey;
  bucket.monthKey = monthKey;
  if (field) bucket[field] = Number(bucket[field] || 0) + 1;
  if (visitorHash) {
    var set = [];
    try {
      set = JSON.parse(bucket.uniqueVisitorHashesJson || '[]');
    } catch (ignore) {
      set = [];
    }
    if (set.indexOf(visitorHash) === -1) set.push(visitorHash);
    bucket.uniqueVisitorHashesJson = JSON.stringify(set);
  }
  updateRowObject_(ss, TABS.ANALYTICS, bucket._rowIndex, bucket);
}

function handleRecordVisit_(ss, payload) {
  var clean = String(payload.visitorId || '').trim().slice(0, 128);
  if (!clean) return { ok: true };
  incrementAnalytics_(ss, 'visitors', sha256Hex_(clean));
  return { ok: true };
}

function toPublicSummary_(ss, game, participantCount) {
  return {
    eventId: String(game.eventId),
    eventName: String(game.eventName),
    eventType: String(game.eventType || 'Friends'),
    description: String(game.description || ''),
    exchangeDate: formatYmd_(game.exchangeDate, ss),
    currency: String(game.currency || 'USD'),
    suggestedMinBudget: Number(game.suggestedMinBudget),
    suggestedMaxBudget: Number(game.suggestedMaxBudget),
    finalMinBudget:
      game.finalMinBudget === '' || game.finalMinBudget === null || game.finalMinBudget === undefined
        ? null
        : Number(game.finalMinBudget),
    finalMaxBudget:
      game.finalMaxBudget === '' || game.finalMaxBudget === null || game.finalMaxBudget === undefined
        ? null
        : Number(game.finalMaxBudget),
    budgetFinalized: parseBool_(game.budgetFinalized),
    hostName: String(game.hostName),
    status: String(game.status || 'OPEN'),
    participantCount: participantCount,
    createdAt: formatIso_(game.createdAt),
  };
}

function handleCreateEvent_(ss, payload) {
  var hostNorm = validateParticipantName_(payload.hostName, 'Host name');
  var eventType = ALLOWED_EVENT_TYPES.indexOf(payload.eventType) !== -1
    ? payload.eventType
    : 'Friends';
  var rawEventName = String(payload.eventName || '').trim();
  var eventName = rawEventName || (eventType === 'Other' ? (hostNorm.display + "'s Secret Santa") : (eventType + ' Secret Santa'));
  if (eventName.length < 2 || eventName.length > 120) {
    throw {
      status: 400,
      message: 'Event name must be between 2 and 120 characters.',
    };
  }
  var exchangeDate = String(payload.exchangeDate || '').trim();
  if (!exchangeDate) {
    throw { status: 400, message: 'Exchange date is required.' };
  }
  var minBudget = Number(payload.suggestedMinBudget);
  var maxBudget = Number(payload.suggestedMaxBudget);
  if (
    !isFinite(minBudget) ||
    !isFinite(maxBudget) ||
    minBudget < 0 ||
    maxBudget < minBudget
  ) {
    throw { status: 400, message: 'Invalid suggested gift budget range.' };
  }

  var eventType = ALLOWED_EVENT_TYPES.indexOf(payload.eventType) !== -1
    ? payload.eventType
    : 'Friends';
  var description = String(payload.description || '').trim().slice(0, 500);
  var currency = (String(payload.currency || 'USD').trim().toUpperCase().slice(0, 6)) || 'USD';
  var authMethod =
    payload.authMethod === 'google' || payload.authMethod === 'email_otp'
      ? payload.authMethod
      : 'guest';
  var hostEmail =
    authMethod !== 'guest' && payload.hostEmail && isValidEmail_(payload.hostEmail)
      ? normalizeEmail_(payload.hostEmail)
      : '';

  var games = readObjects_(ss, TABS.GAMES);
  var eventId = generateEventId_(games);
  var hostToken = randomToken_('htok');
  var now = new Date().toISOString();
  var hostParticipates = Boolean(payload.hostParticipates);

  var game = {
    eventId: eventId,
    eventName: eventName,
    eventType: eventType,
    description: description,
    exchangeDate: exchangeDate,
    currency: currency,
    suggestedMinBudget: minBudget,
    suggestedMaxBudget: maxBudget,
    finalMinBudget: '',
    finalMaxBudget: '',
    budgetFinalized: false,
    hostName: hostNorm.display,
    hostEmail: hostEmail,
    hostAuthMethod: authMethod,
    hostParticipates: hostParticipates,
    hostTokenHash: sha256Hex_(hostToken),
    status: 'OPEN',
    drawnAt: '',
    createdAt: now,
    updatedAt: now,
  };

  appendObject_(ss, TABS.GAMES, game);
  incrementAnalytics_(ss, 'eventsCreated', null);

  var hostParticipantToken = null;
  if (hostParticipates) {
    hostParticipantToken = randomToken_('ptok');
    appendObject_(ss, TABS.PARTICIPANTS, {
      participantId: 'PAR-' + Utilities.getUuid().replace(/-/g, '').slice(0, 12),
      eventId: eventId,
      fullName: hostNorm.display,
      normalizedName: hostNorm.normalized,
      isHost: true,
      participantTokenHash: sha256Hex_(hostParticipantToken),
      revealCompleted: false,
      revealCompletedAt: '',
      joinedAt: now,
    });
    incrementAnalytics_(ss, 'participantsJoined', null);
  }

  addActivityLog_(
    ss,
    eventId,
    'HOST',
    'EVENT_CREATED',
    'Event "' +
      eventName +
      '" created (' +
      (hostParticipates ? 'host participates' : 'organiser only') +
      ').'
  );

  return {
    event: toPublicSummary_(ss, game, hostParticipates ? 1 : 0),
    hostToken: hostToken,
    hostParticipantToken: hostParticipantToken,
  };
}

function handleGetPublicEvent_(ss, payload) {
  var id = String(payload.eventId || '').trim().toUpperCase();
  if (!id) throw { status: 404, message: 'Secret Santa event not found.' };
  var games = readObjects_(ss, TABS.GAMES);
  var game = games.filter(function (g) {
    return String(g.eventId).toUpperCase() === id;
  })[0];
  if (!game) throw { status: 404, message: 'Secret Santa event not found.' };
  var participants = readObjects_(ss, TABS.PARTICIPANTS).filter(function (p) {
    return p.eventId === game.eventId;
  });
  return toPublicSummary_(ss, game, participants.length);
}

function handleListHostEvents_(ss, payload) {
  var email = normalizeEmail_(payload.email);
  if (!email) return [];
  var games = readObjects_(ss, TABS.GAMES).filter(function (g) {
    return normalizeEmail_(g.hostEmail) === email;
  });
  var participants = readObjects_(ss, TABS.PARTICIPANTS);
  return games
    .sort(function (a, b) {
      return formatIso_(b.createdAt).localeCompare(formatIso_(a.createdAt));
    })
    .map(function (g) {
      var count = participants.filter(function (p) {
        return p.eventId === g.eventId;
      }).length;
      var summary = toPublicSummary_(ss, g, count);
      summary.hostParticipates = parseBool_(g.hostParticipates);
      summary.hostAuthMethod = String(g.hostAuthMethod || 'guest');
      summary.drawnAt = g.drawnAt ? formatIso_(g.drawnAt) : null;
      return summary;
    });
}

function handleJoinEvent_(ss, payload) {
  var id = String(payload.eventId || '').trim().toUpperCase();
  var norm = validateParticipantName_(payload.fullName, 'Name');
  if (!id) throw { status: 404, message: 'Secret Santa event not found.' };

  var games = readObjects_(ss, TABS.GAMES);
  var game = games.filter(function (g) {
    return String(g.eventId).toUpperCase() === id;
  })[0];
  if (!game) throw { status: 404, message: 'Secret Santa event not found.' };
  if (game.status !== 'OPEN') {
    throw {
      status: 409,
      message: 'Registration is closed because the draw has already completed.',
    };
  }

  var participants = readObjects_(ss, TABS.PARTICIPANTS).filter(function (p) {
    return p.eventId === game.eventId;
  });
  var duplicate = participants.filter(function (p) {
    return String(p.normalizedName || '').trim().toLowerCase() === norm.normalized;
  })[0];
  if (duplicate) {
    throw {
      status: 409,
      message: "You're already participating in this Secret Santa event!",
    };
  }

  var token = randomToken_('ptok');
  var now = new Date().toISOString();
  var participant = {
    participantId: 'PAR-' + Utilities.getUuid().replace(/-/g, '').slice(0, 12),
    eventId: game.eventId,
    fullName: norm.display,
    normalizedName: norm.normalized,
    isHost: false,
    participantTokenHash: sha256Hex_(token),
    revealCompleted: false,
    revealCompletedAt: '',
    joinedAt: now,
  };
  appendObject_(ss, TABS.PARTICIPANTS, participant);
  incrementAnalytics_(ss, 'participantsJoined', null);
  addActivityLog_(
    ss,
    game.eventId,
    'PARTICIPANT',
    'PARTICIPANT_JOINED',
    participant.fullName + ' joined the event.'
  );

  return {
    participant: {
      participantId: participant.participantId,
      fullName: participant.fullName,
      joinedAt: participant.joinedAt,
    },
    participantToken: token,
    event: toPublicSummary_(ss, game, participants.length + 1),
  };
}

function findParticipant_(ss, eventId, token) {
  var id = String(eventId || '').trim().toUpperCase();
  var rawToken = String(token || '').trim();
  if (!id) throw { status: 404, message: 'Event not found.' };
  var game = readObjects_(ss, TABS.GAMES).filter(function (g) {
    return String(g.eventId).toUpperCase() === id;
  })[0];
  if (!game) throw { status: 404, message: 'Event not found.' };
  if (!rawToken) {
    throw { status: 403, message: 'Invalid or unauthorized participant link.' };
  }

  var hash = sha256Hex_(rawToken);
  var allParticipants = readObjects_(ss, TABS.PARTICIPANTS).filter(function (p) {
    return p.eventId === game.eventId;
  });
  var participant = allParticipants.filter(function (p) {
    return constantTimeEquals_(String(p.participantTokenHash || ''), hash);
  })[0];
  if (!participant) {
    throw { status: 403, message: 'Invalid or unauthorized participant link.' };
  }
  return { game: game, participant: participant, allParticipants: allParticipants };
}

function buildParticipantHub_(ss, ctx) {
  var allVotes = readObjects_(ss, TABS.BUDGET_VOTES).filter(function (v) {
    return v.eventId === ctx.game.eventId;
  });
  var vMap = {};
  allVotes.forEach(function (v) {
    vMap[v.participantId] = v;
  });
  var vote = vMap[ctx.participant.participantId] || null;

  var acceptCount = 0;
  var suggestCount = 0;
  var skipCount = 0;
  var suggestions = [];

  ctx.allParticipants.forEach(function (p) {
    var v = vMap[p.participantId];
    if (!v) return;
    if (v.choice === 'ACCEPT') acceptCount++;
    else if (v.choice === 'SKIP') skipCount++;
    else if (v.choice === 'SUGGEST') {
      suggestCount++;
      if (
        v.suggestedMin !== '' &&
        v.suggestedMin !== null &&
        v.suggestedMin !== undefined &&
        v.suggestedMax !== '' &&
        v.suggestedMax !== null &&
        v.suggestedMax !== undefined
      ) {
        suggestions.push({
          suggestedMin: Number(v.suggestedMin),
          suggestedMax: Number(v.suggestedMax),
        });
      }
    }
  });

  var assignment = null;
  if (ctx.game.status === 'DRAWN') {
    var rec = readObjects_(ss, TABS.ASSIGNMENTS).filter(function (a) {
      return (
        a.eventId === ctx.game.eventId &&
        a.giverId === ctx.participant.participantId
      );
    })[0];
    if (rec) {
      var target = ctx.allParticipants.filter(function (p) {
        return p.participantId === rec.recipientId;
      })[0];
      if (target) {
        assignment = {
          recipientName: String(target.fullName),
          drawnAt: formatIso_(ctx.game.drawnAt || rec.createdAt),
        };
      }
    }
  }

  return {
    event: toPublicSummary_(ss, ctx.game, ctx.allParticipants.length),
    participant: {
      participantId: String(ctx.participant.participantId),
      fullName: String(ctx.participant.fullName),
      isHost: parseBool_(ctx.participant.isHost),
      revealCompleted: parseBool_(ctx.participant.revealCompleted),
      revealCompletedAt: ctx.participant.revealCompletedAt
        ? formatIso_(ctx.participant.revealCompletedAt)
        : null,
      joinedAt: formatIso_(ctx.participant.joinedAt),
    },
    myVote: vote
      ? {
          choice: String(vote.choice),
          suggestedMin:
            vote.suggestedMin === '' || vote.suggestedMin === null || vote.suggestedMin === undefined
              ? null
              : Number(vote.suggestedMin),
          suggestedMax:
            vote.suggestedMax === '' || vote.suggestedMax === null || vote.suggestedMax === undefined
              ? null
              : Number(vote.suggestedMax),
          votedAt: formatIso_(vote.votedAt),
        }
      : null,
    budgetSummary: {
      totalParticipants: ctx.allParticipants.length,
      votedCount: acceptCount + suggestCount + skipCount,
      acceptCount: acceptCount,
      suggestCount: suggestCount,
      skipCount: skipCount,
      pendingCount: Math.max(
        0,
        ctx.allParticipants.length - (acceptCount + suggestCount + skipCount)
      ),
      suggestions: suggestions,
    },
    assignment: assignment,
  };
}

function handleGetParticipantHub_(ss, payload) {
  var ctx = findParticipant_(ss, payload.eventId, payload.participantToken);
  return buildParticipantHub_(ss, ctx);
}

function handleSubmitBudgetVote_(ss, payload) {
  var choice = String(payload.choice || '');
  if (ALLOWED_VOTE_CHOICES.indexOf(choice) === -1) {
    throw { status: 400, message: 'Invalid budget vote choice.' };
  }
  var minNum = null;
  var maxNum = null;
  if (choice === 'SUGGEST') {
    minNum = Number(payload.suggestedMin);
    maxNum = Number(payload.suggestedMax);
    if (
      payload.suggestedMin === null ||
      payload.suggestedMin === undefined ||
      payload.suggestedMax === null ||
      payload.suggestedMax === undefined ||
      !isFinite(minNum) ||
      !isFinite(maxNum) ||
      minNum < 0 ||
      maxNum < minNum
    ) {
      throw { status: 400, message: 'Invalid suggested budget range.' };
    }
  }

  var ctx = findParticipant_(ss, payload.eventId, payload.participantToken);
  if (ctx.game.status !== 'OPEN') {
    throw {
      status: 409,
      message: 'Budget voting is closed because the draw has completed.',
    };
  }
  var votes = readObjects_(ss, TABS.BUDGET_VOTES);
  var existing = votes.filter(function (v) {
    return (
      v.eventId === ctx.game.eventId &&
      v.participantId === ctx.participant.participantId
    );
  })[0];
  var now = new Date().toISOString();
  var record = {
    voteId: existing
      ? existing.voteId
      : 'VOTE-' + Utilities.getUuid().replace(/-/g, '').slice(0, 12),
    eventId: ctx.game.eventId,
    participantId: ctx.participant.participantId,
    choice: choice,
    suggestedMin: choice === 'SUGGEST' ? minNum : '',
    suggestedMax: choice === 'SUGGEST' ? maxNum : '',
    votedAt: now,
  };
  if (existing) {
    updateRowObject_(ss, TABS.BUDGET_VOTES, existing._rowIndex, record);
  } else {
    appendObject_(ss, TABS.BUDGET_VOTES, record);
  }
  addActivityLog_(
    ss,
    ctx.game.eventId,
    'PARTICIPANT',
    'BUDGET_VOTE',
    ctx.participant.fullName + ' voted ' + choice + '.'
  );
  return buildParticipantHub_(ss, ctx);
}

function handleMarkRevealDone_(ss, payload) {
  var ctx = findParticipant_(ss, payload.eventId, payload.participantToken);
  if (ctx.game.status !== 'DRAWN') {
    throw {
      status: 409,
      message: 'Cannot confirm reveal before the draw completes.',
    };
  }
  if (!parseBool_(ctx.participant.revealCompleted)) {
    ctx.participant.revealCompleted = true;
    ctx.participant.revealCompletedAt = new Date().toISOString();
    ctx.participant.joinedAt = formatIso_(ctx.participant.joinedAt);
    updateRowObject_(
      ss,
      TABS.PARTICIPANTS,
      ctx.participant._rowIndex,
      ctx.participant
    );
    addActivityLog_(
      ss,
      ctx.game.eventId,
      'PARTICIPANT',
      'REVEAL_DONE',
      ctx.participant.fullName + ' confirmed viewing their Secret Santa match.'
    );
  }
  return buildParticipantHub_(ss, ctx);
}

function authorizeHost_(ss, payload) {
  var id = String(payload.eventId || '').trim().toUpperCase();
  if (!id) throw { status: 404, message: 'Secret Santa event not found.' };
  var game = readObjects_(ss, TABS.GAMES).filter(function (g) {
    return String(g.eventId).toUpperCase() === id;
  })[0];
  if (!game) throw { status: 404, message: 'Secret Santa event not found.' };

  var tokenOk =
    Boolean(payload.hostToken) &&
    constantTimeEquals_(
      sha256Hex_(String(payload.hostToken)),
      String(game.hostTokenHash || '')
    );
  var emailOk =
    Boolean(payload.hostSessionEmail) &&
    Boolean(game.hostEmail) &&
    normalizeEmail_(payload.hostSessionEmail) === normalizeEmail_(game.hostEmail);

  if (!tokenOk && !emailOk) {
    throw {
      status: 403,
      message:
        'Host authorization required. Use your private host management link or sign in with the host email.',
    };
  }
  return game;
}

function buildHostDashboard_(ss, game) {
  var participants = readObjects_(ss, TABS.PARTICIPANTS).filter(function (p) {
    return p.eventId === game.eventId;
  });
  var votes = readObjects_(ss, TABS.BUDGET_VOTES).filter(function (v) {
    return v.eventId === game.eventId;
  });
  var assignments = readObjects_(ss, TABS.ASSIGNMENTS).filter(function (a) {
    return a.eventId === game.eventId;
  });
  var logs = readObjects_(ss, TABS.ACTIVITY_LOGS).filter(function (l) {
    return l.eventId === game.eventId;
  });

  var pMap = {};
  participants.forEach(function (p) {
    pMap[p.participantId] = p;
  });
  var vMap = {};
  votes.forEach(function (v) {
    vMap[v.participantId] = v;
  });

  var acceptCount = 0;
  var suggestCount = 0;
  var skipCount = 0;
  var suggestions = [];

  participants.forEach(function (p) {
    var v = vMap[p.participantId];
    if (!v) return;
    if (v.choice === 'ACCEPT') acceptCount++;
    else if (v.choice === 'SKIP') skipCount++;
    else if (v.choice === 'SUGGEST') {
      suggestCount++;
      if (
        v.suggestedMin !== '' &&
        v.suggestedMin !== null &&
        v.suggestedMin !== undefined &&
        v.suggestedMax !== '' &&
        v.suggestedMax !== null &&
        v.suggestedMax !== undefined
      ) {
        suggestions.push({
          participantName: String(p.fullName),
          suggestedMin: Number(v.suggestedMin),
          suggestedMax: Number(v.suggestedMax),
        });
      }
    }
  });

  var summary = toPublicSummary_(ss, game, participants.length);
  summary.hostEmail = game.hostEmail ? normalizeEmail_(game.hostEmail) : null;
  summary.hostAuthMethod = String(game.hostAuthMethod || 'guest');
  summary.hostParticipates = parseBool_(game.hostParticipates);
  summary.drawnAt = game.drawnAt ? formatIso_(game.drawnAt) : null;

  return {
    event: summary,
    participants: participants.map(function (p) {
      var v = vMap[p.participantId];
      return {
        participantId: String(p.participantId),
        fullName: String(p.fullName),
        isHost: parseBool_(p.isHost),
        revealCompleted: parseBool_(p.revealCompleted),
        revealCompletedAt: p.revealCompletedAt
          ? formatIso_(p.revealCompletedAt)
          : null,
        joinedAt: formatIso_(p.joinedAt),
        vote: v
          ? {
              choice: String(v.choice),
              suggestedMin:
                v.suggestedMin === '' || v.suggestedMin === null || v.suggestedMin === undefined
                  ? null
                  : Number(v.suggestedMin),
              suggestedMax:
                v.suggestedMax === '' || v.suggestedMax === null || v.suggestedMax === undefined
                  ? null
                  : Number(v.suggestedMax),
              votedAt: formatIso_(v.votedAt),
            }
          : null,
      };
    }),
    budgetSummary: {
      totalParticipants: participants.length,
      votedCount: acceptCount + suggestCount + skipCount,
      acceptCount: acceptCount,
      suggestCount: suggestCount,
      skipCount: skipCount,
      pendingCount: Math.max(
        0,
        participants.length - (acceptCount + suggestCount + skipCount)
      ),
      suggestions: suggestions,
    },
    assignments: assignments.map(function (a) {
      var g = pMap[a.giverId];
      var r = pMap[a.recipientId];
      return {
        giverId: String(a.giverId),
        giverName: g ? String(g.fullName) : 'Unknown',
        recipientId: String(a.recipientId),
        recipientName: r ? String(r.fullName) : 'Unknown',
        revealCompleted: g ? parseBool_(g.revealCompleted) : false,
        revealCompletedAt:
          g && g.revealCompletedAt ? formatIso_(g.revealCompletedAt) : null,
      };
    }),
    recentLogs: logs
      .slice(-25)
      .reverse()
      .map(function (l) {
        return {
          logId: String(l.logId),
          actorType: String(l.actorType),
          action: String(l.action),
          detail: String(l.detail),
          createdAt: formatIso_(l.createdAt),
        };
      }),
  };
}

function handleGetHostDashboard_(ss, payload) {
  var game = authorizeHost_(ss, payload);
  return buildHostDashboard_(ss, game);
}

function handleFinalizeBudget_(ss, payload) {
  var minBudget = Number(payload.finalMinBudget);
  var maxBudget = Number(payload.finalMaxBudget);
  if (
    !isFinite(minBudget) ||
    !isFinite(maxBudget) ||
    minBudget < 0 ||
    maxBudget < minBudget
  ) {
    throw { status: 400, message: 'Invalid final budget range.' };
  }

  var game = authorizeHost_(ss, payload);
  if (game.status !== 'OPEN') {
    throw {
      status: 409,
      message: 'Budget cannot be modified after the draw has completed.',
    };
  }
  game.exchangeDate = formatYmd_(game.exchangeDate, ss);
  game.createdAt = formatIso_(game.createdAt);
  game.finalMinBudget = minBudget;
  game.finalMaxBudget = maxBudget;
  game.budgetFinalized = true;
  game.updatedAt = new Date().toISOString();
  updateRowObject_(ss, TABS.GAMES, game._rowIndex, game);
  addActivityLog_(
    ss,
    game.eventId,
    'HOST',
    'BUDGET_FINALIZED',
    'Final budget set to ' +
      game.currency +
      ' ' +
      minBudget +
      '-' +
      maxBudget +
      '.'
  );
  return buildHostDashboard_(ss, game);
}

function handleSetHostParticipation_(ss, payload) {
  var game = authorizeHost_(ss, payload);
  var participate = Boolean(payload.participate);
  var participants = readObjects_(ss, TABS.PARTICIPANTS).filter(function (p) {
    return p.eventId === game.eventId;
  });
  var existingHost = participants.filter(function (p) {
    return parseBool_(p.isHost);
  })[0];

  var now = new Date().toISOString();
  game.exchangeDate = formatYmd_(game.exchangeDate, ss);
  game.createdAt = formatIso_(game.createdAt);

  if (game.status !== 'OPEN') {
    if (participate && parseBool_(game.hostParticipates) && existingHost) {
      var postDrawToken = randomToken_('ptok');
      existingHost.participantTokenHash = sha256Hex_(postDrawToken);
      existingHost.joinedAt = formatIso_(existingHost.joinedAt);
      if (existingHost.revealCompletedAt) {
        existingHost.revealCompletedAt = formatIso_(existingHost.revealCompletedAt);
      }
      updateRowObject_(ss, TABS.PARTICIPANTS, existingHost._rowIndex, existingHost);
      return {
        dashboard: buildHostDashboard_(ss, game),
        hostParticipantToken: postDrawToken,
      };
    }
    throw {
      status: 409,
      message: 'Host participation cannot be changed after the draw has completed.',
    };
  }

  if (participate) {
    var hostNorm = validateParticipantName_(game.hostName, 'Host name');
    if (existingHost) {
      var refreshedToken = randomToken_('ptok');
      existingHost.participantTokenHash = sha256Hex_(refreshedToken);
      existingHost.joinedAt = formatIso_(existingHost.joinedAt);
      updateRowObject_(ss, TABS.PARTICIPANTS, existingHost._rowIndex, existingHost);
      game.hostParticipates = true;
      game.updatedAt = now;
      updateRowObject_(ss, TABS.GAMES, game._rowIndex, game);
      return {
        dashboard: buildHostDashboard_(ss, game),
        hostParticipantToken: refreshedToken,
      };
    }

    var duplicate = participants.filter(function (p) {
      return String(p.normalizedName || '').trim().toLowerCase() === hostNorm.normalized;
    })[0];
    if (duplicate) {
      throw {
        status: 409,
        message:
          'A participant named "' +
          duplicate.fullName +
          '" has already joined. Duplicate participant names are not allowed.',
      };
    }

    var token = randomToken_('ptok');
    appendObject_(ss, TABS.PARTICIPANTS, {
      participantId: 'PAR-' + Utilities.getUuid().replace(/-/g, '').slice(0, 12),
      eventId: game.eventId,
      fullName: hostNorm.display,
      normalizedName: hostNorm.normalized,
      isHost: true,
      participantTokenHash: sha256Hex_(token),
      revealCompleted: false,
      revealCompletedAt: '',
      joinedAt: now,
    });
    game.hostParticipates = true;
    game.updatedAt = now;
    updateRowObject_(ss, TABS.GAMES, game._rowIndex, game);
    incrementAnalytics_(ss, 'participantsJoined', null);
    addActivityLog_(
      ss,
      game.eventId,
      'HOST',
      'HOST_PARTICIPATION',
      hostNorm.display + ' joined the Secret Santa draw as host participant.'
    );
    return {
      dashboard: buildHostDashboard_(ss, game),
      hostParticipantToken: token,
    };
  }

  if (existingHost) {
    var hostPid = existingHost.participantId;
    deleteRowsWhere_(ss, TABS.PARTICIPANTS, function (r) {
      return r.eventId === game.eventId && r.participantId === hostPid;
    });
    deleteRowsWhere_(ss, TABS.BUDGET_VOTES, function (r) {
      return r.eventId === game.eventId && r.participantId === hostPid;
    });
    addActivityLog_(
      ss,
      game.eventId,
      'HOST',
      'HOST_PARTICIPATION',
      String(game.hostName) + ' switched to organise-only mode.'
    );
  }

  game.hostParticipates = false;
  game.updatedAt = now;
  updateRowObject_(ss, TABS.GAMES, game._rowIndex, game);
  return {
    dashboard: buildHostDashboard_(ss, game),
    hostParticipantToken: null,
  };
}

function generateDerangement_(ids) {
  var n = ids.length;
  var i, j, tmp;

  // Unbiased Fisher-Yates rejection sampling across all !N derangements
  for (var attempt = 0; attempt < 64; attempt++) {
    var shuffled = ids.slice();
    for (i = n - 1; i > 0; i--) {
      j = Math.floor(Math.random() * (i + 1));
      tmp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = tmp;
    }
    var hasSelfMatch = false;
    for (i = 0; i < n; i++) {
      if (ids[i] === shuffled[i]) {
        hasSelfMatch = true;
        break;
      }
    }
    if (!hasSelfMatch) {
      return ids.map(function (giverId, idx) {
        return { giverId: giverId, recipientId: shuffled[idx] };
      });
    }
  }

  // Deterministic O(N) Sattolo single-cycle fallback
  var cycle = ids.slice();
  for (i = n - 1; i > 0; i--) {
    j = Math.floor(Math.random() * i);
    tmp = cycle[i];
    cycle[i] = cycle[j];
    cycle[j] = tmp;
  }
  return ids.map(function (giverId, idx) {
    return { giverId: giverId, recipientId: cycle[idx] };
  });
}

function assertValidDerangement_(ids, pairs) {
  if (pairs.length !== ids.length) {
    throw { status: 500, message: 'Assignment count does not match participant count.' };
  }
  var idMap = {};
  var givers = {};
  var recipients = {};
  var i;
  for (i = 0; i < ids.length; i++) {
    idMap[ids[i]] = true;
  }
  for (i = 0; i < pairs.length; i++) {
    var p = pairs[i];
    if (!idMap[p.giverId] || !idMap[p.recipientId]) {
      throw { status: 500, message: 'Assignment references unknown participant.' };
    }
    if (p.giverId === p.recipientId) {
      throw { status: 500, message: 'Invalid draw: self-assignment detected.' };
    }
    if (givers[p.giverId] || recipients[p.recipientId]) {
      throw { status: 500, message: 'Invalid draw: duplicate assignment detected.' };
    }
    givers[p.giverId] = true;
    recipients[p.recipientId] = true;
  }
  if (
    Object.keys(givers).length !== ids.length ||
    Object.keys(recipients).length !== ids.length
  ) {
    throw { status: 500, message: 'Invalid draw: incomplete participant coverage.' };
  }
}

function handleStartDraw_(ss, payload) {
  var game = authorizeHost_(ss, payload);
  if (game.status !== 'OPEN') {
    throw {
      status: 409,
      message: 'Secret Santa draw has already been completed and locked.',
    };
  }
  var participants = readObjects_(ss, TABS.PARTICIPANTS).filter(function (p) {
    return p.eventId === game.eventId;
  });
  if (participants.length < 3) {
    throw {
      status: 400,
      message: 'At least 3 participants are required before starting the draw.',
    };
  }

  var ids = participants.map(function (p) {
    return String(p.participantId);
  });
  var pairs = generateDerangement_(ids);
  assertValidDerangement_(ids, pairs);

  var now = new Date().toISOString();
  if (!parseBool_(game.budgetFinalized)) {
    game.finalMinBudget = Number(game.suggestedMinBudget);
    game.finalMaxBudget = Number(game.suggestedMaxBudget);
    game.budgetFinalized = true;
  }

  // Write all assignments atomically in a single range batch
  var asnSheet = ss.getSheetByName(TABS.ASSIGNMENTS);
  var assignmentRows = pairs.map(function (pair) {
    return [
      sanitizeCellForSheet_('ASN-' + Utilities.getUuid().replace(/-/g, '').slice(0, 12)),
      sanitizeCellForSheet_(game.eventId),
      sanitizeCellForSheet_(pair.giverId),
      sanitizeCellForSheet_(pair.recipientId),
      sanitizeCellForSheet_(now),
    ];
  });
  var startRow = asnSheet.getLastRow() + 1;
  asnSheet.getRange(startRow, 1, assignmentRows.length, 5).setValues(assignmentRows);

  game.exchangeDate = formatYmd_(game.exchangeDate, ss);
  game.createdAt = formatIso_(game.createdAt);
  game.status = 'DRAWN';
  game.drawnAt = now;
  game.updatedAt = now;
  updateRowObject_(ss, TABS.GAMES, game._rowIndex, game);
  incrementAnalytics_(ss, 'drawsCompleted', null);
  addActivityLog_(
    ss,
    game.eventId,
    'HOST',
    'DRAW_COMPLETED',
    'Atomic draw completed for ' + participants.length + ' participants.'
  );

  return buildHostDashboard_(ss, game);
}

function handleDeleteEvent_(ss, payload) {
  var game = authorizeHost_(ss, payload);
  var id = game.eventId;
  deleteRowsWhere_(ss, TABS.GAMES, function (r) { return r.eventId === id; });
  deleteRowsWhere_(ss, TABS.PARTICIPANTS, function (r) { return r.eventId === id; });
  deleteRowsWhere_(ss, TABS.BUDGET_VOTES, function (r) { return r.eventId === id; });
  deleteRowsWhere_(ss, TABS.ASSIGNMENTS, function (r) { return r.eventId === id; });
  deleteRowsWhere_(ss, TABS.ACTIVITY_LOGS, function (r) { return r.eventId === id; });
  return { ok: true };
}

function handleGetOwnerAnalytics_(ss) {
  var rows = readObjects_(ss, TABS.ANALYTICS);
  var games = readObjects_(ss, TABS.GAMES);
  var participants = readObjects_(ss, TABS.PARTICIPANTS);
  var globalUnique = {};
  var totalVisitors = 0;
  var totalEventsCreated = 0;
  var totalParticipantsJoined = 0;
  var totalDrawsCompleted = 0;
  var monthlyMap = {};

  var daily = rows
    .map(function (r) {
      var dateKey = formatYmd_(r.periodKey, ss);
      var mKey = formatMonthKey_(r.monthKey, ss) || dateKey.slice(0, 7);
      var hashes = [];
      try {
        hashes = JSON.parse(r.uniqueVisitorHashesJson || '[]');
      } catch (ignore) {
        hashes = [];
      }
      hashes.forEach(function (h) {
        globalUnique[h] = true;
      });
      var visitors = Number(r.visitors || 0);
      var eventsCreated = Number(r.eventsCreated || 0);
      var participantsJoined = Number(r.participantsJoined || 0);
      var drawsCompleted = Number(r.drawsCompleted || 0);

      totalVisitors += visitors;
      totalEventsCreated += eventsCreated;
      totalParticipantsJoined += participantsJoined;
      totalDrawsCompleted += drawsCompleted;

      if (!monthlyMap[mKey]) {
        monthlyMap[mKey] = {
          visitors: 0,
          hashes: {},
          eventsCreated: 0,
          participantsJoined: 0,
          drawsCompleted: 0,
        };
      }
      var m = monthlyMap[mKey];
      m.visitors += visitors;
      m.eventsCreated += eventsCreated;
      m.participantsJoined += participantsJoined;
      m.drawsCompleted += drawsCompleted;
      hashes.forEach(function (h) {
        m.hashes[h] = true;
      });

      return {
        date: dateKey,
        visitors: visitors,
        uniqueVisitors: hashes.length,
        eventsCreated: eventsCreated,
        participantsJoined: participantsJoined,
        drawsCompleted: drawsCompleted,
      };
    })
    .sort(function (a, b) {
      return String(b.date).localeCompare(String(a.date));
    });

  var monthly = Object.keys(monthlyMap)
    .sort()
    .reverse()
    .map(function (k) {
      var m = monthlyMap[k];
      return {
        month: k,
        visitors: m.visitors,
        uniqueVisitors: Object.keys(m.hashes).length,
        eventsCreated: m.eventsCreated,
        participantsJoined: m.participantsJoined,
        drawsCompleted: m.drawsCompleted,
      };
    });

  var drawnGamesCount = games.filter(function (g) {
    return g.status === 'DRAWN';
  }).length;

  return {
    totals: {
      visitors: totalVisitors,
      uniqueVisitors: Object.keys(globalUnique).length,
      eventsCreated: Math.max(totalEventsCreated, games.length),
      activeEvents: games.length,
      completedDraws: Math.max(totalDrawsCompleted, drawnGamesCount),
      participantsJoined: Math.max(totalParticipantsJoined, participants.length),
    },
    daily: daily,
    monthly: monthly,
  };
}
