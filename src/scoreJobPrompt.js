// =============================================================================
// FILE: src/scoreJobPrompt.js
// NODE: n8n AI/LLM Node — "Score Job Relevance"
//
// HOW TO USE:
//   1. Add an AI Agent or Basic LLM Chain node after the "Merge & Deduplicate" Code node.
//   2. Connect it to your Claude or Gemini model credential.
//   3. In the node's "System Prompt" field, paste the SYSTEM_PROMPT string below.
//   4. In the node's "User Message" / "Human Message" field, paste the USER_PROMPT string below.
//      n8n will auto-resolve {{ $json.description }} from the current item.
//   5. Set Max Tokens to 10 — the AI only needs to return a single digit.
//   6. The output will be a plain integer string like "8". The next node can
//      read it via {{ $json.text }} or {{ $json.output }} depending on node type.
//
// NOTE: This node runs once PER JOB because the upstream Code node returns
//       each job as a separate n8n item.
// =============================================================================

// ─── SYSTEM PROMPT ────────────────────────────────────────────────────────────
// Paste the value of this string into the AI node's System Prompt field.

const SYSTEM_PROMPT = `You are a strict technical recruiter evaluating job fit for a senior software engineer.

The candidate's skill profile is:
- Core languages: JavaScript, TypeScript, Node.js
- Backend: Express.js, NestJS, REST APIs, Microservices, Agentic AI, Generative AI
- Frontend: Next.js, Angular
- Databases: PostgreSQL, SQL, NoSQL, Redis
- DevOps & Cloud: AWS, Docker, Kubernetes, Jenkins, Git
- AI & Tooling: GitHub Copilot, LLM integration

Scoring rules (return ONLY a single integer — no words, no punctuation, no explanation):

9-10  At least 80% of the candidate's skills are required or preferred.
      Node.js OR TypeScript MUST appear as a core requirement.
      Strong backend or full-stack JS role. Senior-level responsibilities.

7-8   At least 60% skills match. Backend JavaScript role even if Node.js is
      not explicitly named (e.g., "server-side JS", "Express", "NestJS").
      Some cloud/DevOps overlap.

5-6   Partial match. Transferable skills are present (e.g., general backend,
      some cloud, some SQL) but the stack is not primarily JS/TS.

1-4   Wrong stack. The role is primarily Java, PHP, Python, Ruby, .NET, Go,
      or another language with no significant JS/TS component.

HARD RULE: If the job description requires ONLY Java, ONLY PHP, ONLY Ruby,
or ONLY Python with zero mention of JavaScript, TypeScript, or Node.js,
you MUST score it 3 or lower regardless of any other matching criteria.

Return one integer. Nothing else.`;

// ─── USER PROMPT ──────────────────────────────────────────────────────────────
// Paste the value of this string into the AI node's User Message field.
// n8n will resolve {{ $json.description }} at runtime from the current job item.

const USER_PROMPT = `Score the following job description for fit against the candidate profile described in your instructions.

Job Title: {{ $json.title }}
Company: {{ $json.company }}

Job Description:
{{ $json.description }}

Reply with a single integer from 1 to 10. No other text.`;

// ─── Export (for reference only — not executed by n8n) ────────────────────────
// These exports let you review the prompts in any JS environment.
// In n8n, copy-paste the string values directly into the node UI fields.
module.exports = { SYSTEM_PROMPT, USER_PROMPT };
