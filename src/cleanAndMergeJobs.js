// =============================================================================
// FILE: src/cleanAndMergeJobs.js
// NODE: n8n Code Node — "Merge & Deduplicate Jobs"
//
// HOW TO USE:
//   1. In n8n, add a Code node after your JSearch and Adzuna HTTP Request nodes.
//   2. Set the Code node mode to "Run Once for All Items".
//   3. Before this node, add a "Merge" node (Merge mode: Combine → Combine By Position)
//      that merges JSearch output and Adzuna output into one item.
//      Wire it so items[0].json contains both jsearchResults and adzunaResults.
//   4. Paste this entire file into the Code node's editor.
//   5. The node outputs an array of up to 15 deduplicated, scored-ready job objects.
// =============================================================================

// ─── Entry Point ─────────────────────────────────────────────────────────────
// n8n Code nodes expect you to return an array of objects wrapped as:
//   return [ { json: { ... } } ]
// We collect all cleaned jobs and return them as individual items so downstream
// AI Score nodes can process one job per item.

const TWO_DAYS_MS = 48 * 60 * 60 * 1000; // 48 hours in milliseconds
const MAX_JOBS = 15;

// ─── Utility: Parse a date value to a JS Date object ─────────────────────────
// Handles both Unix timestamps (seconds) and ISO 8601 strings.
function parseDate(value) {
  if (!value) return null;

  // Unix timestamp (number or numeric string) — JSearch returns seconds
  if (!isNaN(Number(value))) {
    const ms = Number(value) * 1000;
    return new Date(ms);
  }

  // ISO string — Adzuna returns "2025-04-01T10:00:00Z"
  const parsed = new Date(value);
  return isNaN(parsed.getTime()) ? null : parsed;
}

// ─── Utility: Is the job within the last 48 hours? ───────────────────────────
function isRecent(dateValue) {
  const date = parseDate(dateValue);
  if (!date) return false; // unknown date → exclude to be safe
  return Date.now() - date.getTime() <= TWO_DAYS_MS;
}

// ─── Normalize JSearch result to common shape ─────────────────────────────────
// JSearch (via RapidAPI) returns jobs with these fields:
//   job_title, employer_name, job_description,
//   job_posted_at_timestamp, job_apply_link
function normalizeJSearch(job) {
  return {
    title:       (job.job_title        || "").trim(),
    company:     (job.employer_name    || "").trim(),
    description: (job.job_description  || "").trim(),
    datePosted:  job.job_posted_at_timestamp || null,
    applyUrl:    (job.job_apply_link   || "").trim(),
    source:      "JSearch",
  };
}

// ─── Normalize Adzuna result to common shape ──────────────────────────────────
// Adzuna returns jobs with these fields:
//   title, company.display_name, description, created, redirect_url
function normalizeAdzuna(job) {
  return {
    title:       (job.title                        || "").trim(),
    company:     (job.company?.display_name        || "").trim(),
    description: (job.description                  || "").trim(),
    datePosted:  job.created                       || null,
    applyUrl:    (job.redirect_url                 || "").trim(),
    source:      "Adzuna",
  };
}

// ─── Build a deduplication key from title + company ──────────────────────────
// Lowercased, whitespace-collapsed so "Sr. Node.js Dev" and "sr node js dev"
// at the same company collapse to one entry.
function dedupKey(job) {
  const t = job.title.toLowerCase().replace(/\s+/g, " ");
  const c = job.company.toLowerCase().replace(/\s+/g, " ");
  return `${t}|||${c}`;
}

// ─── Main function ────────────────────────────────────────────────────────────
function cleanAndMergeJobs(items) {
  // n8n passes data through items[0].json when the Merge node combines results
  const raw = items[0]?.json || {};

  const allJobs = [];

  // ── Process JSearch results ──────────────────────────────────────────────
  try {
    const jsearchRaw = raw.jsearchResults;

    if (!Array.isArray(jsearchRaw)) {
      throw new Error("jsearchResults is missing or not an array");
    }

    for (const job of jsearchRaw) {
      try {
        const normalized = normalizeJSearch(job);

        // Skip jobs with no title or company (unusable)
        if (!normalized.title || !normalized.company) continue;

        // Skip stale jobs
        if (!isRecent(normalized.datePosted)) continue;

        allJobs.push(normalized);
      } catch (jobErr) {
        // One bad job object won't crash the whole batch
        console.log(`[JSearch] Skipped malformed job entry: ${jobErr.message}`);
      }
    }

    console.log(`[JSearch] Accepted ${allJobs.length} recent jobs after normalization.`);
  } catch (err) {
    // Missing or broken JSearch source — continue with Adzuna only
    console.log(`[JSearch] Source skipped: ${err.message}`);
  }

  const jsearchCount = allJobs.length;

  // ── Process Adzuna results ────────────────────────────────────────────────
  try {
    const adzunaRaw = raw.adzunaResults;

    if (!Array.isArray(adzunaRaw)) {
      throw new Error("adzunaResults is missing or not an array");
    }

    for (const job of adzunaRaw) {
      try {
        const normalized = normalizeAdzuna(job);

        if (!normalized.title || !normalized.company) continue;
        if (!isRecent(normalized.datePosted)) continue;

        allJobs.push(normalized);
      } catch (jobErr) {
        console.log(`[Adzuna] Skipped malformed job entry: ${jobErr.message}`);
      }
    }

    console.log(
      `[Adzuna] Accepted ${allJobs.length - jsearchCount} recent jobs after normalization.`
    );
  } catch (err) {
    // Missing or broken Adzuna source — continue with JSearch only
    console.log(`[Adzuna] Source skipped: ${err.message}`);
  }

  // ── Deduplicate by (title + company) key ─────────────────────────────────
  const seen = new Set();
  const deduped = [];

  for (const job of allJobs) {
    const key = dedupKey(job);
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(job);
    }
  }

  console.log(
    `[Merge] ${allJobs.length} total → ${deduped.length} after deduplication.`
  );

  // ── Sort by datePosted descending (newest first) ──────────────────────────
  deduped.sort((a, b) => {
    const da = parseDate(a.datePosted);
    const db = parseDate(b.datePosted);
    const ta = da ? da.getTime() : 0;
    const tb = db ? db.getTime() : 0;
    return tb - ta; // descending
  });

  // ── Cap at MAX_JOBS and wrap for n8n output ───────────────────────────────
  const finalJobs = deduped.slice(0, MAX_JOBS);

  console.log(`[Output] Returning ${finalJobs.length} jobs to downstream nodes.`);

  // n8n Code node: return each job as a separate item so the AI Score node
  // runs once per job (not once for the whole array).
  return finalJobs.map((job) => ({ json: job }));
}

// ─── n8n Code Node Execution ──────────────────────────────────────────────────
// n8n automatically provides `items` in scope when running a Code node.
return cleanAndMergeJobs(items);
