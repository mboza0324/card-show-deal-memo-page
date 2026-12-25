(function () {
  "use strict";

  function isPlainObject(v) {
    return typeof v === "object" && v !== null && !Array.isArray(v);
  }

  function requiredText(value) {
    if (typeof value !== "string") return null;
    const t = value.trim();
    return t === "" ? null : t;
  }

  // Returns whole cents (safe integer) or null.
  function parseMoney(value) {
    let s;
    if (typeof value === "number") {
      if (!Number.isFinite(value) || value < 0) return null;
      s = String(value);
    } else if (typeof value === "string") {
      s = value;
    } else {
      return null;
    }
    s = s.trim();
    if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(s)) return null;
    const dot = s.indexOf(".");
    const whole = dot === -1 ? s : s.slice(0, dot);
    const frac = dot === -1 ? "" : s.slice(dot + 1);
    const cents = Number(whole || "0") * 100 + Number((frac + "00").slice(0, 2));
    if (cents > 9999999999) return null;
    return cents;
  }

  function formatMoney(cents) {
    if (!Number.isSafeInteger(cents) || cents < 0) return "";
    const dollars = String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return "$" + dollars + "." + String(cents % 100).padStart(2, "0");
  }

  const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{3}|\d{6}))?)?(Z|z|[+-]\d{2}:\d{2})?$/;

  function isIsoDateTime(text) {
    if (typeof text !== "string") return false;
    const m = ISO_RE.exec(text.trim());
    if (!m) return false;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const hour = Number(m[4]);
    const minute = Number(m[5]);
    const second = m[6] === undefined ? 0 : Number(m[6]);
    if (year < 1 || month < 1 || month > 12) return false;
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (day < 1 || day > days[month - 1]) return false;
    if (hour > 23 || minute > 59 || second > 59) return false;
    const off = m[8];
    if (off && off.length === 6) {
      if (Number(off.slice(1, 3)) > 23 || Number(off.slice(4, 6)) > 59) return false;
    }
    return true;
  }

  // READY here always means READY in the Python tool.
  function buildMemo(deal) {
    if (!isPlainObject(deal)) {
      return {
        status: "REVIEW_REQUIRED",
        deal_id: null,
        captured_at: null,
        counterparty_alias: null,
        item_count: 0,
        items: [],
        agreed_total: null,
        cash_amount: null,
        trade_credit: null,
        balance_due: null,
        counteroffers: [],
        next_action: null,
        review_reasons: ["deal must be an object"],
        external_action: "NOT_PERFORMED",
      };
    }

    const reasons = [];
    const dealId = requiredText(deal.deal_id);
    const capturedAt = requiredText(deal.captured_at);
    const alias = requiredText(deal.counterparty_alias);
    const nextAction = requiredText(deal.next_action);
    const items = deal.items;
    const cashCents = parseMoney(deal.cash_amount);
    const tradeCents = parseMoney(deal.trade_credit);
    const rawOffers = deal.counteroffers === undefined ? [] : deal.counteroffers;

    if (dealId === null) reasons.push("deal_id is required");
    if (capturedAt === null) reasons.push("captured_at is required");
    else if (!isIsoDateTime(capturedAt)) reasons.push("captured_at must be ISO 8601");
    if (alias === null) reasons.push("counterparty_alias is required");

    const normalizedItems = [];
    let totalCents = null;
    if (!Array.isArray(items) || items.length === 0) {
      reasons.push("items must be a non-empty list");
    } else {
      const values = [];
      const cardIds = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (!isPlainObject(item)) {
          reasons.push(`items[${i}] must be an object`);
          normalizedItems.push(item === undefined ? null : item);
          continue;
        }
        const cardId = requiredText(item.card_id);
        const description = requiredText(item.description);
        const value = parseMoney(item.agreed_value);
        if (cardId === null) reasons.push(`items[${i}].card_id is required`);
        else cardIds.push(cardId);
        if (description === null) reasons.push(`items[${i}].description is required`);
        if (value === null) reasons.push(`items[${i}].agreed_value must be non-negative money`);
        else values.push(value);

        const orig = (key) => (item[key] === undefined ? null : item[key]);
        const normalized = { ...item };
        normalized.card_id = cardId !== null ? cardId : orig("card_id");
        normalized.description = description !== null ? description : orig("description");
        normalized.agreed_value = value !== null ? value / 100 : orig("agreed_value");
        normalizedItems.push(normalized);
      }
      if (new Set(cardIds).size !== cardIds.length) {
        reasons.push("item card_id values must be unique");
      }
      if (values.length === items.length) {
        totalCents = values.reduce((a, b) => a + b, 0);
      }
    }

    if (cashCents === null) reasons.push("cash_amount must be non-negative money");
    if (tradeCents === null) reasons.push("trade_credit is required");

    let counteroffers;
    if (!Array.isArray(rawOffers)) {
      reasons.push("counteroffers must be a list");
      counteroffers = [];
    } else {
      counteroffers = Array.from(rawOffers, (x) => (x === undefined ? null : x));
      for (let i = 0; i < rawOffers.length; i++) {
        const offer = rawOffers[i];
        if (!isPlainObject(offer)) {
          reasons.push(`counteroffers[${i}] must be an object`);
          continue;
        }
        if (requiredText(offer.kind) === null) {
          reasons.push(`counteroffers[${i}].kind is required`);
        }
        if (parseMoney(offer.amount) === null) {
          reasons.push(`counteroffers[${i}].amount must be non-negative money`);
        }
        if (typeof offer.accepted !== "boolean") {
          reasons.push(`counteroffers[${i}].accepted must be boolean`);
        }
      }
    }

    if (nextAction === null) reasons.push("next_action is required");

    let balanceCents = null;
    if (totalCents !== null && cashCents !== null && tradeCents !== null) {
      balanceCents = totalCents - cashCents - tradeCents;
      if (balanceCents !== 0) {
        reasons.push("cash_amount plus trade_credit must equal agreed_total");
      }
    }

    const ready = reasons.length === 0;
    const toMoney = (c) => (c === null ? null : c / 100);

    return {
      status: ready ? "READY" : "REVIEW_REQUIRED",
      deal_id: dealId,
      captured_at: capturedAt,
      counterparty_alias: alias,
      item_count: normalizedItems.length,
      items: normalizedItems,
      agreed_total: ready ? toMoney(totalCents) : null,
      cash_amount: toMoney(cashCents),
      trade_credit: toMoney(tradeCents),
      balance_due: ready ? toMoney(balanceCents) : null,
      counteroffers,
      next_action: nextAction,
      review_reasons: reasons,
      external_action: "NOT_PERFORMED",
    };
  }

  const api = { buildMemo, parseMoney, isIsoDateTime, formatMoney };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; } else { globalThis.CardShowDealMemo = api; }
})();
