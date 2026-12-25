"use strict";
// Pure helpers for the phone deal page. No DOM or storage access.
// Note: modern web guidance was not consulted (no tool access in this run).
(function () {
  const rules = (typeof module !== "undefined" && module.exports)
    ? require("./memo-rules.js")
    : globalThis.CardShowDealMemo;

  function pad(n) { return String(n).padStart(2, "0"); }
  function txt(v) { return v === null || v === undefined ? "" : String(v).trim(); }
  function isObj(v) { return v !== null && typeof v === "object"; }
  function obj(v) { return isObj(v) ? v : {}; }
  function list(v) { return Array.isArray(v) ? v : []; }
  function fmt(cents) { return rules.formatMoney(cents); }

  // Fresh state with today's date and time, local.
  function newDraft(now) {
    const d = new Date(now);
    const day = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
    const time = pad(d.getHours()) + ":" + pad(d.getMinutes());
    return {
      deal_id: "show-" + day,
      counterparty_alias: "",
      when: day + "T" + time,
      items: [{ card_id: "card-1", description: "", agreed_value: "" }],
      cash_amount: "",
      trade_credit: "",
      counteroffers: [],
      next_action: "",
      step: 1
    };
  }

  // Money for the deal file: number in dollars, or trimmed raw text if it does not parse.
  function moneyOut(raw) {
    const t = txt(raw);
    const c = rules.parseMoney(t);
    return c === null ? t : c / 100;
  }

  // Timestamp with seconds and local offset, or trimmed text if not a valid date-time.
  function capturedAt(when) {
    const t = txt(when);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t)) return t;
    const d = new Date(t);
    if (isNaN(d.getTime())) return t;
    const off = d.getTimezoneOffset();
    const sign = off <= 0 ? "+" : "-";
    const abs = Math.abs(off);
    return t + ":00" + sign + pad(Math.floor(abs / 60)) + ":" + pad(abs % 60);
  }

  // Builds the deal file object. Does not change the input.
  function toDeal(state) {
    const s = obj(state);
    return {
      deal_id: txt(s.deal_id),
      captured_at: capturedAt(s.when),
      counterparty_alias: txt(s.counterparty_alias),
      items: list(s.items).map(function (raw) {
        const it = obj(raw);
        return {
          card_id: txt(it.card_id),
          description: txt(it.description),
          agreed_value: moneyOut(it.agreed_value)
        };
      }),
      cash_amount: moneyOut(s.cash_amount),
      trade_credit: moneyOut(s.trade_credit),
      counteroffers: list(s.counteroffers).map(function (raw) {
        const o = obj(raw);
        const a = txt(o.accepted);
        return {
          kind: txt(o.kind),
          amount: moneyOut(o.amount),
          accepted: a === "yes" ? true : (a === "no" ? false : null)
        };
      }),
      next_action: txt(s.next_action)
    };
  }

  // Sum of card prices in cents, or null if any price is missing or there are no cards.
  function cardsCents(state) {
    const items = list(obj(state).items);
    if (items.length === 0) return null;
    let sum = 0;
    for (const raw of items) {
      const c = rules.parseMoney(txt(obj(raw).agreed_value));
      if (c === null) return null;
      sum += c;
    }
    return sum;
  }

  function cardsTotalText(state) {
    const c = cardsCents(state);
    return c === null ? "Cards total: enter every price" : "Cards total: " + fmt(c);
  }

  function payCheckText(state) {
    const s = obj(state);
    const y = cardsCents(s);
    const cash = rules.parseMoney(txt(s.cash_amount));
    const trade = rules.parseMoney(txt(s.trade_credit));
    if (y === null || cash === null || trade === null) {
      return "Enter cash and trade credit (0 if none).";
    }
    const x = cash + trade;
    const diff = Math.abs(x - y);
    return "Cash + trade: " + fmt(x) + ". Cards total: " + fmt(y) + ". " +
      (diff === 0 ? "That matches." : "Off by " + fmt(diff) + ".");
  }

  // Maps a rule text to plain words. Unmatched text is returned as is.
  function plainReason(reason) {
    const r = String(reason);
    let m;
    if (r === "deal_id is required") return "Step 1: give the deal a name.";
    if (r === "captured_at is required" || r === "captured_at must be ISO 8601") {
      return "Step 1: set when the deal happened.";
    }
    if (r === "counterparty_alias is required") {
      return "Step 1: say who you dealt with (a nickname is fine).";
    }
    if (r === "items must be a non-empty list") return "Step 2: add at least one card.";
    if ((m = /^items\[(\d+)\] must be an object$/.exec(r)) ||
        (m = /^items\[(\d+)\]\.card_id is required$/.exec(r))) {
      return "Card " + (Number(m[1]) + 1) + ": give it a label.";
    }
    if ((m = /^items\[(\d+)\]\.description is required$/.exec(r))) {
      return "Card " + (Number(m[1]) + 1) + ": say what the card is.";
    }
    if ((m = /^items\[(\d+)\]\.agreed_value must be non-negative money$/.exec(r))) {
      return "Card " + (Number(m[1]) + 1) + ": enter the agreed price, like 40 or 12.50.";
    }
    if (r === "item card_id values must be unique") {
      return "Two cards have the same label. Give each card its own label.";
    }
    if (r === "cash_amount must be non-negative money") {
      return "Step 3: enter the cash amount (0 if none).";
    }
    if (r === "trade_credit is required") return "Step 3: enter the trade credit (0 if none).";
    if (r === "cash_amount plus trade_credit must equal agreed_total") {
      return "Step 3: cash plus trade credit must equal the cards total.";
    }
    if ((m = /^counteroffers\[(\d+)\] must be an object$/.exec(r)) ||
        (m = /^counteroffers\[(\d+)\]\.kind is required$/.exec(r))) {
      return "Offer " + (Number(m[1]) + 1) + ": say what was offered.";
    }
    if ((m = /^counteroffers\[(\d+)\]\.amount must be non-negative money$/.exec(r))) {
      return "Offer " + (Number(m[1]) + 1) + ": enter the amount.";
    }
    if ((m = /^counteroffers\[(\d+)\]\.accepted must be boolean$/.exec(r))) {
      return "Offer " + (Number(m[1]) + 1) + ": say whether it was accepted.";
    }
    if (r === "next_action is required") return "Step 4: write what happens next.";
    return reason;
  }

  function shown(v) { return txt(v) || "(missing)"; }

  function moneyShown(v) {
    const c = rules.parseMoney(txt(v));
    return c === null ? "(missing)" : fmt(c);
  }

  function kindWords(kind) {
    const k = txt(kind);
    if (k === "TOTAL") return "Whole deal";
    if (k === "CARD") return "One card";
    if (k === "OTHER") return "Something else";
    return k;
  }

  // Plain-text memo from a buildMemo result.
  function memoText(memo) {
    const m = obj(memo);
    const lines = [];
    lines.push("Deal: " + shown(m.deal_id));
    lines.push("With: " + shown(m.counterparty_alias));
    lines.push("When: " + shown(m.captured_at));
    list(m.items).filter(isObj).forEach(function (it) {
      lines.push("\u2022 " + shown(it.description) + " \u2014 " + moneyShown(it.agreed_value));
    });
    const total = (m.agreed_total === null || m.agreed_total === undefined)
      ? "not checked yet"
      : moneyShown(m.agreed_total);
    lines.push("Cards total: " + total);
    lines.push("Cash: " + moneyShown(m.cash_amount));
    lines.push("Trade credit: " + moneyShown(m.trade_credit));
    list(m.counteroffers).filter(isObj).forEach(function (o) {
      const acc = o.accepted === true ? "accepted"
        : (o.accepted === false ? "not accepted" : "not sure");
      lines.push("Offer: " + kindWords(o.kind) + " " + moneyShown(o.amount) + ", " + acc);
    });
    lines.push("Next step: " + shown(m.next_action));
    lines.push("Status: " + (m.status === "READY" ? "Ready" : "Needs checking"));
    return lines.join("\n");
  }

  // Download name for the deal file.
  function fileName(dealName) {
    const name = txt(dealName);
    if (name === "") return "deal.source.json";
    return name.replace(/[^A-Za-z0-9._-]/g, "-") + ".source.json";
  }

  const api = { newDraft, toDeal, cardsTotalText, payCheckText, plainReason, memoText, fileName };

  if (typeof module !== "undefined" && module.exports) { module.exports = api; } else { globalThis.CardShowDealPage = api; }
})();
