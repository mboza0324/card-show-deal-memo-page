(function () { "use strict";
const R = window.CardShowDealMemo, H = window.CardShowDealPage;
// Modern Web Guidance: not consulted (no access in this run).
const KEY = "card-show-deal-memo:draft:v1";
const E = {
  progress: document.getElementById("progress"),
  deal: document.getElementById("deal-id"),
  who: document.getElementById("who"),
  when: document.getElementById("when"),
  cards: document.getElementById("cards"),
  addCard: document.getElementById("add-card"),
  cardsTotal: document.getElementById("cards-total"),
  cash: document.getElementById("cash"),
  trade: document.getElementById("trade"),
  payCheck: document.getElementById("pay-check"),
  offers: document.getElementById("offers"),
  addOffer: document.getElementById("add-offer"),
  next: document.getElementById("next-action"),
  status: document.getElementById("status"),
  reasons: document.getElementById("reasons"),
  memoText: document.getElementById("memo-text"),
  saveFile: document.getElementById("save-file"),
  copyMemo: document.getElementById("copy-memo"),
  newDeal: document.getElementById("new-deal"),
  notice: document.getElementById("notice"),
  back: document.getElementById("back"),
  nextBtn: document.getElementById("next"),
};
const STEPS = [
  document.getElementById("step-1"), document.getElementById("step-2"),
  document.getElementById("step-3"), document.getElementById("step-4"),
  document.getElementById("step-5"),
];
const KINDS = [["TOTAL", "Whole deal"], ["CARD", "One card"], ["OTHER", "Something else"]];
const ACCEPTED = [["", "Not sure"], ["yes", "Yes"], ["no", "No"]];
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const text = (v) => String(v ?? "");
const blankCard = () => ({ card_id: "", description: "", agreed_value: "" });

function clean(raw) {
  if (!isObj(raw) || !Array.isArray(raw.items) || !Array.isArray(raw.counteroffers)) return null;
  const s = H.newDraft(new Date());
  for (const k of ["deal_id", "counterparty_alias", "when", "cash_amount", "trade_credit", "next_action"]) s[k] = text(raw[k]);
  const st = Number(raw.step);
  s.step = Number.isInteger(st) && st >= 1 && st <= 5 ? st : 1;
  s.items = raw.items.filter(isObj).map((r) => ({ card_id: text(r.card_id), description: text(r.description), agreed_value: text(r.agreed_value) }));
  if (s.items.length === 0) s.items.push(blankCard());
  s.counteroffers = raw.counteroffers.filter(isObj).map((r) => ({ kind: text(r.kind), amount: text(r.amount), accepted: text(r.accepted) }));
  return s;
}

let state = null;
try { state = clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) { state = null; }
if (!state) state = H.newDraft(new Date());

function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
function totals() { E.cardsTotal.textContent = H.cardsTotalText(state); E.payCheck.textContent = H.payCheckText(state); }
function touch() { save(); totals(); }

function make(tag, cls, txt) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (txt !== undefined) n.textContent = txt;
  return n;
}
function labeled(parent, labelText, ctl) {
  const l = make("label", "", labelText);
  l.htmlFor = ctl.id;
  parent.append(l, ctl);
}
function textInput(parent, label, id, obj, key, mode) {
  const inp = make("input");
  inp.id = id; inp.type = "text"; inp.value = obj[key];
  if (mode) inp.inputMode = mode;
  inp.addEventListener("input", () => { obj[key] = inp.value; touch(); });
  labeled(parent, label, inp);
  return inp;
}
function selectInput(parent, label, id, options, obj, key) {
  const sel = make("select");
  sel.id = id;
  for (const [v, t] of options) { const o = make("option", "", t); o.value = v; sel.appendChild(o); }
  if (!options.some(([v]) => v === obj[key])) obj[key] = options[0][0];
  sel.value = obj[key];
  sel.addEventListener("change", () => { obj[key] = sel.value; touch(); });
  labeled(parent, label, sel);
}
function removeBtn(label, fn) {
  const b = make("button", "remove", label);
  b.type = "button";
  b.addEventListener("click", fn);
  return b;
}

function renderCards() {
  E.cards.textContent = "";
  const descs = [];
  state.items.forEach((it, i) => {
    const row = make("div", "row");
    row.appendChild(make("div", "row-title", "Card " + (i + 1)));
    textInput(row, "Card label", "card-" + i + "-id", it, "card_id");
    descs.push(textInput(row, "What it is", "card-" + i + "-desc", it, "description"));
    textInput(row, "Agreed price", "card-" + i + "-price", it, "agreed_value", "decimal");
    row.appendChild(removeBtn("Remove card " + (i + 1), () => {
      if (state.items.length === 1) state.items = [blankCard()];
      else state.items.splice(i, 1);
      renderCards(); touch();
    }));
    E.cards.appendChild(row);
  });
  return descs;
}

function renderOffers() {
  E.offers.textContent = "";
  state.counteroffers.forEach((o, i) => {
    const row = make("div", "row");
    row.appendChild(make("div", "row-title", "Offer " + (i + 1)));
    selectInput(row, "What was offered", "offer-" + i + "-kind", KINDS, o, "kind");
    textInput(row, "Amount", "offer-" + i + "-amount", o, "amount", "decimal");
    selectInput(row, "Was it accepted?", "offer-" + i + "-accepted", ACCEPTED, o, "accepted");
    row.appendChild(removeBtn("Remove offer " + (i + 1), () => {
      state.counteroffers.splice(i, 1);
      renderOffers(); touch();
    }));
    E.offers.appendChild(row);
  });
  save();
}

function bind(el, key) { el.addEventListener("input", () => { state[key] = el.value; touch(); }); }
bind(E.deal, "deal_id"); bind(E.who, "counterparty_alias"); bind(E.when, "when");
bind(E.cash, "cash_amount"); bind(E.trade, "trade_credit"); bind(E.next, "next_action");

E.addCard.addEventListener("click", () => {
  state.items.push({ card_id: "card-" + (state.items.length + 1), description: "", agreed_value: "" });
  const descs = renderCards();
  touch();
  descs[descs.length - 1].focus();
});
E.addOffer.addEventListener("click", () => {
  state.counteroffers.push({ kind: "TOTAL", amount: "", accepted: "" });
  renderOffers(); touch();
});

function setStatus(msg, cls) { E.status.textContent = msg; E.status.className = cls; }
function addReason(txt) { E.reasons.appendChild(make("li", "", txt)); }

function check() {
  E.reasons.textContent = "";
  try {
    const memo = R.buildMemo(H.toDeal(state));
    if (memo.status === "READY") {
      setStatus("Ready. Every term is filled in and the money matches.", "ok");
    } else {
      setStatus("Check these before you shake hands:", "warn");
      for (const r of memo.review_reasons) addReason(H.plainReason(r));
    }
    E.memoText.textContent = H.memoText(memo);
  } catch (e) {
    E.reasons.textContent = "";
    setStatus("Check these before you shake hands:", "warn");
    addReason("This deal could not be checked. Start a new deal.");
    E.memoText.textContent = "";
  }
}

function show(n) {
  state.step = n;
  STEPS.forEach((s, i) => { s.hidden = i + 1 !== n; });
  E.progress.textContent = "Step " + n + " of 5";
  E.back.hidden = n === 1;
  E.nextBtn.hidden = n === 5;
  save();
  window.scrollTo(0, 0);
  if (n === 5) check();
}
E.back.addEventListener("click", () => show(state.step - 1));
E.nextBtn.addEventListener("click", () => show(state.step + 1));

E.saveFile.addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(H.toDeal(state), null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = make("a");
  a.href = url;
  a.download = H.fileName(state.deal_id);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  E.notice.textContent = "Deal file saved. Keep it private.";
});

E.copyMemo.addEventListener("click", async () => {
  const t = E.memoText.textContent;
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(t);
    } else {
      const ta = make("textarea");
      ta.value = t;
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      if (!ok) throw new Error("copy failed");
    }
    E.notice.textContent = "Memo copied.";
  } catch (e) {
    E.notice.textContent = "Could not copy. Select the memo text and copy it yourself.";
  }
});

function renderAll() {
  E.deal.value = state.deal_id;
  E.who.value = state.counterparty_alias;
  E.when.value = state.when;
  E.cash.value = state.cash_amount;
  E.trade.value = state.trade_credit;
  E.next.value = state.next_action;
  renderCards();
  renderOffers();
  totals();
}

E.newDeal.addEventListener("click", () => {
  if (!window.confirm("Clear this deal and start a new one?")) return;
  state = H.newDraft(new Date());
  save();
  renderAll();
  show(1);
});

try { renderAll(); } catch (e) { state = H.newDraft(new Date()); save(); renderAll(); }
show(state.step);
})();
