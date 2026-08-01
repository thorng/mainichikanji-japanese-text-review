import { decisionStorageKey, filterItems, normalizePacket } from "./domain.mjs";

const main = document.querySelector("main");
const status = document.querySelector("#quiet-status");

try {
  const packet = normalizePacket(await fetch("data/japanese-text-candidate-review.json", { cache: "no-store" }).then(readPacket));
  render(packet);
} catch (error) {
  main.innerHTML = `<section class="error-state"><h1>確認パケットを表示できません</h1><p>${escapeHtml(error.message)}</p><p>このページは助言専用です。パケットが正しく生成されたか確認してください。</p></section>`;
}

async function readPacket(response) {
  if (!response.ok) throw new Error(`Review packet request failed (${response.status}).`);
  return response.json();
}

function render(packet) {
  const storageKey = decisionStorageKey(packet.packetFingerprint);
  let decisions = readDecisions(storageKey);
  main.innerHTML = shell(packet);
  const query = main.querySelector("#query");
  const kind = main.querySelector("#kind");
  const check = main.querySelector("#check");
  const results = main.querySelector("#results");
  const count = main.querySelector("#result-count");
  const lens = main.querySelector("#review-lens");
  const draftState = main.querySelector("#draft-state");

  const draw = () => {
    const items = filterItems(packet.items, query.value, kind.value, check.value);
    results.replaceChildren(...items.map((item) => row(item, decisions)));
    count.textContent = `${items.length} 件を表示`;
    lens.textContent = items.length ? "Review lens: unresolved pronunciation, translation, and segmentation evidence appears first." : "Review lens: no candidate matches the current filters.";
    updateDraftState(draftState, decisions);
  };
  [query, kind, check].forEach((control) => {
    control.addEventListener("input", draw);
    control.addEventListener("change", draw);
  });
  results.addEventListener("change", (event) => {
    const choice = event.target.closest("input[data-decision]");
    if (!choice?.checked) return;
    const key = choice.dataset.key;
    const decision = choice.dataset.decision;
    decisions = { ...decisions, [key]: decision };
    localStorage.setItem(storageKey, JSON.stringify(decisions));
    status.textContent = "ローカル下書きを保存しました。公開データは変更されません。";
    updateDraftState(draftState, decisions);
    updateDraftMarker(choice.closest("details"), decision);
  });
  main.querySelector("#export").addEventListener("click", () => exportDraft(packet, decisions));
  draw();
}

function shell(packet) {
  const summary = packet.summary ?? {};
  return `<section class="intro" aria-labelledby="title">
    <p class="eyebrow">PUBLIC REVIEW CONSOLE</p>
    <h1 id="title">日本語テキスト確認</h1>
    <p class="advisory"><strong>Advisory only · not publishable.</strong> このページから決定は送信されず、学習コンテンツは変更されません。人によるハッシュ固定の承認と、項目別の昇格ワークフローが別途必要です。</p>
    <dl class="packet-meta"><div><dt>Content version</dt><dd>${escapeHtml(packet.contentVersion)}</dd></div><div><dt>Packet fingerprint</dt><dd>${escapeHtml(packet.packetFingerprint.slice(0, 12))}</dd></div><div><dt>Packet schema</dt><dd>v${packet.schemaVersion}</dd></div></dl>
  </section>
  <section class="ledger" aria-label="Review packet summary">
    ${ledgerRow("要確認", summary.agentReviewItems)}
    ${ledgerRow("Grouped ruby candidates", summary.groupedRubyCandidates)}
    ${ledgerRow("Corroborated vocabulary", summary.corroboratedVocabulary)}
    ${ledgerRow("Exact sentence coverage", `${summary.sentencesWithExactCoverage ?? 0} / ${summary.sentences ?? 0}`)}
  </section>
  <section class="controls" aria-label="Review filters">
    <label>検索<input id="query" type="search" placeholder="日本語、かな、意味、ID、理由を検索"></label>
    <label>種類<select id="kind"><option value="all">すべて</option><option value="vocabulary">語彙</option><option value="sentence">文</option></select></label>
    <label>確認項目<select id="check"><option value="all">すべて</option><option value="reading">読み</option><option value="translation">訳</option><option value="provenance">出典</option><option value="segmentation">分割</option><option value="pronunciation">発音</option></select></label>
  </section>
  <section class="queue" aria-labelledby="queue-title"><div class="queue-heading"><div><p class="eyebrow">REVIEW QUEUE</p><h2 id="queue-title">人またはAIの確認が必要な候補</h2></div><p id="result-count" aria-live="polite"></p></div><p id="review-lens" class="review-lens" lang="en"></p><div id="results"></div></section>
  <section class="draft" aria-labelledby="draft-title"><p class="eyebrow">LOCAL DRAFT</p><h2 id="draft-title">助言用の下書き</h2><p id="draft-state"></p><p>この書き出しは昇格許可や allowlist ではありません。</p><button id="export" type="button">Export advisory draft</button></section>`;
}

function row(item, decisions) {
  const evidence = item.evidence ?? {};
  const span = evidence.candidate?.spans?.[0] ?? {};
  const sentence = item.kind === "sentence";
  const draft = decisions[item.key];
  const summary = sentence ? evidence.surface ?? item.surface : span.surface ?? evidence.surface ?? item.surface;
  const reading = sentence ? "Conservative exact vocabulary coverage" : span.reading ?? evidence.kana ?? "Reading unavailable";
  const meaning = sentence ? sentenceMatches(evidence.matchedVocabulary) : span.meaning ?? "Meaning unavailable";
  const readingLanguage = sentence ? "en" : "ja";
  const meaningLanguage = sentence ? "ja" : "en";
  return element(`<details class="review-row"><summary><span class="surface" lang="ja">${escapeHtml(summary)}</span><span class="reading" lang="${readingLanguage}">${escapeHtml(reading)}</span><span class="meaning" lang="${meaningLanguage}">${escapeHtml(meaning)}</span><span class="state" lang="en">${escapeHtml(item.checks?.join(" · ") || "needs review")}</span>${draft ? `<span class="draft-mark" lang="en">local draft: ${escapeHtml(draft)}</span>` : ""}</summary><div class="evidence"><p class="reason" lang="en"><strong>Why review:</strong> ${escapeHtml(item.reason)}</p><dl><div><dt lang="en">Kind</dt><dd lang="en">${escapeHtml(item.kind)}</dd></div><div><dt lang="en">Candidate ID</dt><dd>${escapeHtml(item.id)}</dd></div><div><dt lang="en">Entry ID</dt><dd>${escapeHtml(item.entryID)}</dd></div><div><dt lang="en">Source review</dt><dd lang="en">${escapeHtml(evidence.sourceReview ?? evidence.disposition ?? "not available")}</dd></div>${evidence.sourceGlosses?.length ? `<div><dt lang="en">Source glosses</dt><dd lang="en">${escapeHtml(evidence.sourceGlosses.join("; "))}</dd></div>` : ""}</dl>${sentence ? `<p class="matches"><span lang="en">Exact matched vocabulary:</span> <span lang="ja">${escapeHtml(sentenceMatches(evidence.matchedVocabulary))}</span></p>` : ""}<fieldset class="draft-actions"><legend><span lang="en">Local advisory draft for</span> <span lang="ja">${escapeHtml(summary)}</span></legend>${decisionChoice(item, draft, "confirmed", "確認済み")}${decisionChoice(item, draft, "research", "要調査")}${decisionChoice(item, draft, "rejected", "却下候補")}</fieldset></div></details>`);
}

function decisionChoice(item, selected, value, label) {
  return `<label><input type="radio" name="${escapeHtml(item.key)}" data-key="${escapeHtml(item.key)}" data-decision="${value}"${selected === value ? " checked" : ""}>${label}</label>`;
}

function ledgerRow(label, value) { return `<div><dt>${label}</dt><dd>${escapeHtml(String(value ?? 0))}</dd></div>`; }
function sentenceMatches(matches) { return Array.isArray(matches) && matches.length ? matches.map((match) => `${match.surface} → ${match.kana}`).join(" · ") : "No exact vocabulary span"; }
function readDecisions(key) { try { return JSON.parse(localStorage.getItem(key)) ?? {}; } catch { return {}; } }
function updateDraftState(element, decisions) { element.textContent = Object.keys(decisions).length ? `このブラウザだけに ${Object.keys(decisions).length} 件の下書きを保存中` : "下書きはありません。決定はこのブラウザだけに保存されます。"; }
function updateDraftMarker(row, decision) {
  const summary = row?.querySelector("summary");
  if (!summary) return;
  let marker = summary.querySelector(".draft-mark");
  if (!marker) {
    marker = document.createElement("span");
    marker.className = "draft-mark";
    marker.lang = "en";
    summary.append(marker);
  }
  marker.textContent = `local draft: ${decision}`;
}
function exportDraft(packet, decisions) {
  const payload = { schemaVersion: 1, advisoryOnly: true, contentVersion: packet.contentVersion, packetFingerprint: packet.packetFingerprint, exportedAt: new Date().toISOString(), decisions, notice: "This is a browser-local advisory draft. It is not a promotion allowlist and cannot publish content." };
  const blob = new Blob([JSON.stringify(payload, null, 2) + "\n"], { type: "application/json" });
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `japanese-text-review-${packet.contentVersion}.json` });
  link.click();
  URL.revokeObjectURL(link.href);
  status.textContent = "助言用下書きを書き出しました。公開データは変更されません。";
}
function element(html) { const template = document.createElement("template"); template.innerHTML = html.trim(); return template.content.firstElementChild; }
function escapeHtml(value) { return String(value ?? "").replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character]); }
