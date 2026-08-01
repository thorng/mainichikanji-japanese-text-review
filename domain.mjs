export function normalizePacket(packet) {
  if (!packet || packet.schemaVersion !== 1) throw new Error("Unsupported Japanese-text review packet.");
  if (packet.publicationEligible !== false) throw new Error("Only non-publishable candidate packets may be rendered.");
  if (typeof packet.contentVersion !== "string" || !packet.contentVersion) throw new Error("Review packet is missing contentVersion.");
  if (typeof packet.packetFingerprint !== "string" || !packet.packetFingerprint) throw new Error("Review packet is missing packetFingerprint.");

  const vocabulary = indexBy(packet.vocabulary, "id");
  const sentences = indexBy(packet.sentenceCoverage, "id");
  const items = Array.isArray(packet.agentReviewQueue) ? packet.agentReviewQueue.map((queueItem) => {
    if (!queueItem || !["vocabulary", "sentence"].includes(queueItem.kind) || typeof queueItem.id !== "string" || typeof queueItem.entryID !== "string") {
      throw new Error("Review packet contains a malformed queue item.");
    }
    const evidence = queueItem.kind === "vocabulary" ? vocabulary.get(queueItem.id) : sentences.get(queueItem.id);
    return { ...queueItem, evidence: evidence ?? null, key: `${queueItem.kind}:${queueItem.id}` };
  }) : [];
  return { ...packet, items };
}

export function filterItems(items, query, kind, check) {
  const terms = query.trim().toLocaleLowerCase();
  return items.filter((item) => {
    if (kind !== "all" && item.kind !== kind) return false;
    if (check !== "all" && !item.checks?.includes(check)) return false;
    if (!terms) return true;
    return searchableText(item).toLocaleLowerCase().includes(terms);
  }).sort((left, right) => reviewPriority(left) - reviewPriority(right) || left.key.localeCompare(right.key));
}

export function decisionStorageKey(packetFingerprint) {
  return `mainichikanji:japanese-text-review:${packetFingerprint}`;
}

function indexBy(values, key) {
  return new Map(Array.isArray(values) ? values.filter((value) => value && typeof value[key] === "string").map((value) => [value[key], value]) : []);
}

function searchableText(item) {
  const evidence = item.evidence ?? {};
  const candidate = evidence.candidate?.spans?.[0] ?? {};
  return [item.id, item.surface, item.reason, item.kind, ...(item.checks ?? []), evidence.kana, evidence.surface, candidate.reading, candidate.meaning, ...(evidence.sourceGlosses ?? [])].filter(Boolean).join(" ");
}

function reviewPriority(item) {
  const checks = item.checks ?? [];
  if (checks.includes("pronunciation")) return 0;
  if (checks.includes("translation")) return 1;
  if (checks.includes("segmentation")) return 2;
  if (checks.includes("reading")) return 3;
  return 4;
}
