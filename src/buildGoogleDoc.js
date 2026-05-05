// =============================================================================
// FILE: src/buildGoogleDoc.js
// NODE: n8n Code Node — "Build Google Doc Requests"
//
// HOW TO USE:
//   1. Add a Code node AFTER the "Rewrite Resume" AI node.
//   2. Paste this entire file into the Code node editor.
//   3. Set mode to "Run Once for Each Item".
//   4. The AI node's output text arrives as items[0].json.text (Basic LLM Chain)
//      or items[0].json.output (AI Agent) — adjust the variable `aiOutput`
//      below to match your node type.
//   5. Wire the output of this Code node into a Google Docs node set to
//      "Update" with operation "Batch Update". Pass:
//        - Document ID: your target doc ID
//        - Requests:   {{ $json.requests }}
//   6. Before this node, add a Google Docs "Create" node to make a blank doc
//      and capture its document ID. Pass {{ $json.documentId }} downstream.
//   7. Also wire the output into a Google Docs documentStyle update to set
//      page size and margins using {{ $json.documentStyle }}.
// =============================================================================

// ─── Parse the AI's JSON output safely ───────────────────────────────────────
// The AI node stores its text response in .text (Basic LLM Chain) or
// .output (AI Agent). Adjust this line if your node type differs.
const aiOutput = items[0].json.text || items[0].json.output || "";

let resume;

try {
  // Strip any accidental markdown fences the AI may have added
  const cleaned = aiOutput
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();

  resume = JSON.parse(cleaned);
} catch (parseErr) {
  // ── Fallback: if JSON is malformed, return a minimal plain-text doc ────────
  console.log(`[buildGoogleDoc] JSON parse failed: ${parseErr.message}`);
  console.log(`[buildGoogleDoc] Raw AI output: ${aiOutput.slice(0, 300)}`);

  const fallbackText =
    "Resume generation failed — AI returned malformed JSON.\n\n" +
    "Raw output (paste manually):\n\n" +
    aiOutput;

  return [
    {
      json: {
        requests: [
          {
            insertText: {
              location: { index: 1 },
              text: fallbackText,
            },
          },
        ],
        documentStyle: buildDocumentStyle(),
        error: true,
      },
    },
  ];
}

// =============================================================================
// HELPER FUNCTIONS
// Each helper returns one or more Google Docs batchUpdate request objects.
// All text is inserted at `index` — you must track the cursor position as
// you add content (each character inserted advances the index by 1).
// =============================================================================

// ─── Document style (page size + margins) ────────────────────────────────────
function buildDocumentStyle() {
  const INCH = 914400; // EMUs per inch (Google Docs unit)
  return {
    documentStyle: {
      pageSize: {
        // A4: 8.27 × 11.69 inches
        width:  { magnitude: 7772760, unit: "EMU" },
        height: { magnitude: 10692000, unit: "EMU" },
      },
      marginTop:    { magnitude: 0.75 * INCH, unit: "EMU" },
      marginBottom: { magnitude: 0.75 * INCH, unit: "EMU" },
      marginLeft:   { magnitude: 0.85 * INCH, unit: "EMU" },
      marginRight:  { magnitude: 0.85 * INCH, unit: "EMU" },
    },
    fields:
      "pageSize,marginTop,marginBottom,marginLeft,marginRight",
  };
}

// ─── buildParagraphRequest ────────────────────────────────────────────────────
// Inserts a paragraph of text with explicit formatting.
// Returns an array: [insertText request, updateParagraphStyle request, updateTextStyle request]
function buildParagraphRequest(index, text, opts = {}) {
  const {
    fontSize    = 10.5,
    bold        = false,
    italic      = false,
    color       = "#000000",
    alignment   = "START",   // START | CENTER | END | JUSTIFIED
    spaceAbove  = 0,
    spaceBelow  = 0,
    indentStart = 0,         // in points (1 pt = 12700 EMU)
  } = opts;

  const content = text + "\n";

  // Convert hex color "#rrggbb" → { red, green, blue } floats 0–1
  function hexToRgb(hex) {
    const h = hex.replace("#", "");
    return {
      red:   parseInt(h.slice(0, 2), 16) / 255,
      green: parseInt(h.slice(2, 4), 16) / 255,
      blue:  parseInt(h.slice(4, 6), 16) / 255,
    };
  }

  return [
    // 1. Insert the raw text
    {
      insertText: {
        location: { index },
        text: content,
      },
    },
    // 2. Paragraph-level style (alignment, spacing, indent)
    {
      updateParagraphStyle: {
        range: { startIndex: index, endIndex: index + content.length },
        paragraphStyle: {
          alignment,
          spaceAbove:  { magnitude: spaceAbove * 12700,  unit: "EMU" },
          spaceBelow:  { magnitude: spaceBelow * 12700,  unit: "EMU" },
          indentStart: { magnitude: indentStart * 12700, unit: "EMU" },
        },
        fields: "alignment,spaceAbove,spaceBelow,indentStart",
      },
    },
    // 3. Text-level style (font, size, bold, color)
    {
      updateTextStyle: {
        range: { startIndex: index, endIndex: index + content.length - 1 },
        textStyle: {
          bold,
          italic,
          fontSize:       { magnitude: fontSize, unit: "PT" },
          weightedFontFamily: { fontFamily: "Arial" },
          foregroundColor: { color: { rgbColor: hexToRgb(color) } },
        },
        fields: "bold,italic,fontSize,weightedFontFamily,foregroundColor",
      },
    },
  ];
}

// ─── buildHeadingRequest ──────────────────────────────────────────────────────
// Section heading: ALL CAPS, bold, 11pt, dark color, space above.
function buildHeadingRequest(index, text) {
  return buildParagraphRequest(index, text.toUpperCase(), {
    fontSize:   11,
    bold:       true,
    color:      "#1a1a1a",
    spaceAbove: 12,
    spaceBelow: 4,
    alignment:  "START",
  });
}

// ─── buildHorizontalRuleRequest ───────────────────────────────────────────────
// Approximates a horizontal rule by inserting an empty paragraph with a
// bottom border (Google Docs does not have a native HR insertion API call).
function buildHorizontalRuleRequest(index) {
  return [
    {
      insertText: {
        location: { index },
        text: "\n",
      },
    },
    {
      updateParagraphStyle: {
        range: { startIndex: index, endIndex: index + 1 },
        paragraphStyle: {
          borderBottom: {
            color: { color: { rgbColor: { red: 0.8, green: 0.8, blue: 0.8 } } },
            dashStyle: "SOLID",
            width: { magnitude: 0.75, unit: "PT" },
            padding: { magnitude: 0, unit: "PT" },
          },
          spaceBelow: { magnitude: 4 * 12700, unit: "EMU" },
        },
        fields: "borderBottom,spaceBelow",
      },
    },
  ];
}

// ─── buildBulletRequest ───────────────────────────────────────────────────────
// Bullet point: • character, 0.25in left indent, Arial 10.5pt.
function buildBulletRequest(index, text) {
  return buildParagraphRequest(index, `\u2022  ${text}`, {
    fontSize:    10.5,
    indentStart: 18, // ~0.25 inch in points
    spaceBelow:  2,
  });
}

// ─── buildSkillRowRequest ─────────────────────────────────────────────────────
// Skills row: "Bold Label:  value1, value2, value3"
// Returns requests that style the label bold and the values normal.
function buildSkillRowRequest(index, label, values) {
  const labelText  = `${label}:  `;
  const valueText  = Array.isArray(values) ? values.join(", ") : String(values);
  const fullText   = labelText + valueText + "\n";

  function hexToRgb(hex) {
    const h = hex.replace("#", "");
    return {
      red:   parseInt(h.slice(0, 2), 16) / 255,
      green: parseInt(h.slice(2, 4), 16) / 255,
      blue:  parseInt(h.slice(4, 6), 16) / 255,
    };
  }

  return [
    { insertText: { location: { index }, text: fullText } },
    // Style label portion bold
    {
      updateTextStyle: {
        range: { startIndex: index, endIndex: index + labelText.length },
        textStyle: {
          bold: true,
          fontSize: { magnitude: 10.5, unit: "PT" },
          weightedFontFamily: { fontFamily: "Arial" },
        },
        fields: "bold,fontSize,weightedFontFamily",
      },
    },
    // Style value portion normal
    {
      updateTextStyle: {
        range: {
          startIndex: index + labelText.length,
          endIndex:   index + fullText.length - 1,
        },
        textStyle: {
          bold: false,
          fontSize: { magnitude: 10.5, unit: "PT" },
          weightedFontFamily: { fontFamily: "Arial" },
          foregroundColor: { color: { rgbColor: hexToRgb("#333333") } },
        },
        fields: "bold,fontSize,weightedFontFamily,foregroundColor",
      },
    },
  ];
}

// =============================================================================
// MAIN BUILDER
// =============================================================================

// ─── buildDocRequests ─────────────────────────────────────────────────────────
// Accepts the parsed resume JSON and returns the full batchUpdate requests[].
function buildDocRequests(r) {
  const requests = [];
  // Google Docs starts insertions at index 1 (index 0 is reserved).
  // We maintain a cursor that advances by the length of each inserted string.
  let cursor = 1;

  // Helper: push a batch of request objects and advance the cursor
  function push(reqArray, textLength) {
    for (const req of reqArray) requests.push(req);
    cursor += textLength;
  }

  // ── HEADER: Full Name ────────────────────────────────────────────────────
  const nameText = (r.name || "Your Name") + "\n";
  push(
    buildParagraphRequest(cursor, r.name || "Your Name", {
      fontSize:  22,
      bold:      true,
      alignment: "CENTER",
      spaceBelow: 4,
    }),
    nameText.length
  );

  // ── HEADER: Contact line ─────────────────────────────────────────────────
  const c = r.contact || {};
  const contactParts = [
    c.phone, c.email, c.linkedin, c.github, c.location,
  ].filter(Boolean);
  const contactLine = contactParts.join("  |  ") + "\n";
  push(
    buildParagraphRequest(cursor, contactParts.join("  |  "), {
      fontSize:  10,
      color:     "#444444",
      alignment: "CENTER",
      spaceBelow: 6,
    }),
    contactLine.length
  );

  // ── HEADER: Horizontal rule ──────────────────────────────────────────────
  push(buildHorizontalRuleRequest(cursor), 1);

  // ── SECTION 1: PROFESSIONAL SUMMARY ─────────────────────────────────────
  const summaryHeading = "Professional Summary\n";
  push(buildHeadingRequest(cursor, "Professional Summary"), summaryHeading.length);

  const summaryText = (r.summary || "") + "\n";
  push(
    buildParagraphRequest(cursor, r.summary || "", {
      fontSize:   10.5,
      spaceBelow: 6,
    }),
    summaryText.length
  );

  // ── SECTION 2: TECHNICAL SKILLS ──────────────────────────────────────────
  const skillsHeading = "Technical Skills\n";
  push(buildHeadingRequest(cursor, "Technical Skills"), skillsHeading.length);

  const skills = r.skills || {};
  const skillRows = [
    ["Languages",       skills.languages  || []],
    ["Backend",         skills.backend    || []],
    ["Frontend",        skills.frontend   || []],
    ["Databases",       skills.databases  || []],
    ["DevOps & Cloud",  skills.devops     || []],
    ["AI & Emerging",   skills.ai         || []],
  ];

  for (const [label, values] of skillRows) {
    if (!values.length) continue;
    const rowText = `${label}:  ${values.join(", ")}\n`;
    push(buildSkillRowRequest(cursor, label, values), rowText.length);
  }

  // ── SECTION 3: PROFESSIONAL EXPERIENCE ───────────────────────────────────
  const expHeading = "Professional Experience\n";
  push(buildHeadingRequest(cursor, "Professional Experience"), expHeading.length);

  for (const job of r.experience || []) {
    // Company + dates on same line: company bold left, dates right-aligned
    // Google Docs API doesn't support tab-stop right-align easily, so we
    // write "Company — Dates" on one line then apply styles per segment.
    const headerLine = `${job.company || ""}  —  ${job.title || ""}\n`;
    push(
      buildParagraphRequest(cursor, headerLine.trim(), {
        fontSize:   10.5,
        bold:       true,
        spaceAbove: 8,
        spaceBelow: 1,
      }),
      headerLine.length
    );

    if (job.dates) {
      const datesLine = job.dates + "\n";
      push(
        buildParagraphRequest(cursor, job.dates, {
          fontSize:  10,
          italic:    true,
          color:     "#555555",
          spaceBelow: 2,
        }),
        datesLine.length
      );
    }

    for (const bullet of job.bullets || []) {
      const bulletLine = `\u2022  ${bullet}\n`;
      push(buildBulletRequest(cursor, bullet), bulletLine.length);
    }
  }

  // ── SECTION 4: EDUCATION ─────────────────────────────────────────────────
  const eduHeading = "Education\n";
  push(buildHeadingRequest(cursor, "Education"), eduHeading.length);

  for (const edu of r.education || []) {
    const eduLine = `${edu.degree || ""}  —  ${edu.institution || ""}\n`;
    push(
      buildParagraphRequest(cursor, eduLine.trim(), {
        fontSize:   10.5,
        bold:       true,
        spaceAbove: 6,
        spaceBelow: 1,
      }),
      eduLine.length
    );
    if (edu.year) {
      const yearLine = edu.year + "\n";
      push(
        buildParagraphRequest(cursor, edu.year, {
          fontSize: 10,
          italic:   true,
          color:    "#555555",
        }),
        yearLine.length
      );
    }
  }

  // ── SECTION 5: PROJECTS ───────────────────────────────────────────────────
  if ((r.projects || []).length > 0) {
    const projHeading = "Projects\n";
    push(buildHeadingRequest(cursor, "Projects"), projHeading.length);

    for (const proj of r.projects || []) {
      const projName = (proj.name || "") + "\n";
      push(
        buildParagraphRequest(cursor, proj.name || "", {
          fontSize:   10.5,
          bold:       true,
          spaceAbove: 6,
          spaceBelow: 1,
        }),
        projName.length
      );

      if (proj.description) {
        const descLine = proj.description + "\n";
        push(
          buildParagraphRequest(cursor, proj.description, {
            fontSize:  10.5,
            spaceBelow: 1,
          }),
          descLine.length
        );
      }

      if (proj.techStack) {
        const techLine = `Tech: ${proj.techStack}\n`;
        push(
          buildParagraphRequest(cursor, `Tech: ${proj.techStack}`, {
            fontSize: 10,
            color:    "#555555",
            spaceBelow: 4,
          }),
          techLine.length
        );
      }
    }
  }

  return requests;
}

// =============================================================================
// n8n CODE NODE EXECUTION
// =============================================================================
// Build the requests array from the parsed resume and return it as a single
// item. Downstream Google Docs node reads {{ $json.requests }}.

const result = buildDocRequests(resume);

return [
  {
    json: {
      requests:      result,
      documentStyle: buildDocumentStyle(),
      // Pass resume metadata downstream for the email summary node
      jobTitle:    items[0].json.title    || "",
      company:     items[0].json.company  || "",
      applyUrl:    items[0].json.applyUrl || "",
      score:       items[0].json.score    || "",
      candidateName: resume.name          || "",
    },
  },
];

// ─── Export for local testing outside n8n ─────────────────────────────────────
// (n8n ignores module.exports — safe to keep)
module.exports = { buildDocRequests };
