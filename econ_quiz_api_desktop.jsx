import { useState, useRef } from "react";

// ─────────────────────────────────────────────
//  TOPIC TAXONOMY  (Themes 1 & 2 only)
// ─────────────────────────────────────────────
const TAXONOMY = {
  "Theme 1: Markets & Market Failure": {
    icon: "📊",
    color: "#2dd4bf",
    subtopics: [
      "1.1 Nature of Economics",
      "1.2.1 Demand",
      "1.2.2 Elasticities of Demand",
      "1.2.3 Supply and Elasticity of Supply",
      "1.2.4 Price Determination and Surplus",
      "1.2.5 Indirect Taxes and Subsidies",
      "1.2.6 Price Mechanism",
      "1.2.7 Alternative Consumer Behaviour",
      "1.3.1 Externalities",
      "1.3.2 Public Goods",
      "1.3.3 Information Gaps",
      "1.4.1 Government Intervention",
      "1.4.2 Government Failure",
    ],
  },
  "Theme 2: UK Economy": {
    icon: "🏦",
    color: "#f59e0b",
    subtopics: [
      "2.1.1 Economic Growth and GDP",
      "2.1.2 Inflation",
      "2.1.3 Unemployment",
      "2.1.4 Balance of Payments",
      "2.2 Aggregate Demand",
      "2.3 Aggregate Supply",
      "2.4 National Income and Multiplier",
      "2.5 Economic Growth and Business Cycle",
      "2.6.1 Macroeconomic Objectives",
      "2.6.2 Monetary Policy",
      "2.6.3 Fiscal Policy",
      "2.6.4 Supply-side Policies",
      "2.6.5 Phillips Curve",
    ],
  },
};

const QUESTION_TYPES = [
  { id: "mcq", label: "Multiple Choice (1 mark)", marks: 1 },
  { id: "define", label: "Define (1-2 marks)", marks: 2 },
  { id: "explain", label: "Explain with chain (4 marks)", marks: 4 },
  { id: "analyse", label: "Analyse (6-10 marks)", marks: 8 },
  { id: "evaluate", label: "Evaluate (15-20 marks)", marks: 15 },
];

// ─────────────────────────────────────────────
//  JSON EXTRACTION (robust)
// ─────────────────────────────────────────────
function extractJSON(raw) {
  if (!raw || raw.trim().length === 0) throw new Error("Empty API response");
  let s = raw.replace(/```json\s*/gi, "").replace(/```/g, "").trim();
  try { return JSON.parse(s); } catch {}
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try { return JSON.parse(s.slice(start, end + 1)); } catch {}
  }
  throw new Error("Parse failed. Raw start: " + s.slice(0, 200));
}

// ─────────────────────────────────────────────
//  API CALL
// ─────────────────────────────────────────────
async function callClaude(systemText, userText) {
  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": "dummy",
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-6",
      max_tokens: 2048,
      system: systemText,
      messages: [{ role: "user", content: userText }],
    }),
  });

  if (!resp.ok) {
    let errText = "API " + resp.status;
    try {
      const e = await resp.json();
      errText += ": " + (e?.error?.message || JSON.stringify(e));
    } catch {}
    throw new Error(errText);
  }

  const data = await resp.json();
  if (!data.content || data.content.length === 0) {
    throw new Error("No content in response: " + JSON.stringify(data).slice(0, 200));
  }
  const raw = data.content.map((b) => b.text || "").join("");
  return extractJSON(raw);
}

// ─────────────────────────────────────────────
//  QUESTION GENERATION
// ─────────────────────────────────────────────
async function generateQuestion(topics, qType, theme) {
  const themeCtx = theme === "both" ? "Themes 1 and 2" : theme;
  const topicList = topics.join(", ");

  const sys = [
    "You are an Edexcel AS Economics examiner.",
    "You MUST respond with ONLY a raw JSON object. No text before or after. No markdown fences.",
    "The JSON must have these exact keys:",
    '  question (string), context (string, short stimulus or empty), type (string),',
    '  marks (number), options (array of 4 strings for MCQ else empty array),',
    '  answer (string: letter for MCQ, model answer for others),',
    '  markScheme (string), chainOfAnalysis (string), examinerTip (string)',
  ].join("\n");

  const typeHint = {
    mcq: "Generate a multiple-choice question with 4 options A-D. Set answer to the correct letter.",
    define: "Generate a 1-2 mark definition or identification question.",
    explain: "Generate a 4-mark explain question requiring a chain of analysis.",
    analyse: "Generate a 6-10 mark analytical question with 2-3 developed chains.",
    evaluate: "Generate a 15-20 mark evaluative essay question with for/against points and a conclusion.",
  };

  const user = [
    "Theme: " + themeCtx,
    "Topics: " + topicList,
    "Question type: " + qType.label,
    "Marks: " + qType.marks,
    typeHint[qType.id],
    "",
    "CRITICAL: Return ONLY the JSON object. No other text whatsoever.",
  ].join("\n");

  try {
    return await callClaude(sys, user);
  } catch (e) {
    if (e.message.startsWith("API")) throw e;
    // Retry once
    return await callClaude(sys, user);
  }
}

// ─────────────────────────────────────────────
//  ANSWER MARKING
// ─────────────────────────────────────────────
async function markAnswer(question, userAnswer, qType) {
  const sys = [
    "You are an Edexcel AS Economics examiner marking a student answer.",
    "You MUST respond with ONLY a raw JSON object. No text before or after.",
    "JSON keys: marksAwarded (number), maxMarks (number), feedback (string),",
    "  improvements (string), grade (string: Excellent or Good or Partial or Needs work)",
  ].join("\n");

  const user = [
    "Question: " + question.question,
    "Mark Scheme: " + question.markScheme,
    "Chain: " + (question.chainOfAnalysis || ""),
    "Student Answer: " + userAnswer,
    "Max marks: " + qType.marks,
    "",
    "Return ONLY the JSON object.",
  ].join("\n");

  try {
    return await callClaude(sys, user);
  } catch (e) {
    if (e.message.startsWith("API")) throw e;
    return await callClaude(sys, user);
  }
}

// ─────────────────────────────────────────────
//  COLOUR HELPERS
// ─────────────────────────────────────────────
const gradeColor = {
  Excellent: "#22c55e",
  Good: "#84cc16",
  Partial: "#f59e0b",
  "Needs work": "#ef4444",
};

// ─────────────────────────────────────────────
//  MAIN COMPONENT
// ─────────────────────────────────────────────
export default function EconQuiz() {
  const [screen, setScreen] = useState("setup");
  const [selectedTheme, setSelectedTheme] = useState("both");
  const [selectedTopics, setSelectedTopics] = useState([]);
  const [selectedQType, setSelectedQType] = useState(QUESTION_TYPES[2]);
  const [sessionMode, setSessionMode] = useState(false);
  const [sessionCount, setSessionCount] = useState(5);

  const [question, setQuestion] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [userAnswer, setUserAnswer] = useState("");
  const [selectedMCQ, setSelectedMCQ] = useState("");
  const [marking, setMarking] = useState(false);
  const [markResult, setMarkResult] = useState(null);
  const [showModel, setShowModel] = useState(false);
  const [showChain, setShowChain] = useState(false);

  const [sessionResults, setSessionResults] = useState([]);
  const [currentQ, setCurrentQ] = useState(0);

  const availableSubtopics = () => {
    if (selectedTheme === "both") return Object.values(TAXONOMY).flatMap((t) => t.subtopics);
    return TAXONOMY[selectedTheme]?.subtopics || [];
  };

  const toggleTopic = (t) => {
    setSelectedTopics((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  };
  const selectAllTopics = () => setSelectedTopics(availableSubtopics());
  const clearTopics = () => setSelectedTopics([]);

  const loadQuestion = async () => {
    setLoading(true);
    setError(null);
    setQuestion(null);
    setUserAnswer("");
    setSelectedMCQ("");
    setMarkResult(null);
    setShowModel(false);
    setShowChain(false);
    try {
      const q = await generateQuestion(selectedTopics, selectedQType, selectedTheme);
      setQuestion(q);
    } catch (e) {
      setError(e?.message || String(e));
    } finally {
      setLoading(false);
    }
  };

  const startQuiz = async () => {
    if (selectedTopics.length === 0) return;
    setScreen("quiz");
    setCurrentQ(0);
    setSessionResults([]);
    await loadQuestion();
  };

  const submitAnswer = async () => {
    if (!question) return;
    const ans = selectedQType.id === "mcq" ? selectedMCQ : userAnswer.trim();
    if (!ans) return;

    if (selectedQType.id === "mcq") {
      const correct = ans === question.answer;
      const r = {
        marksAwarded: correct ? 1 : 0,
        maxMarks: 1,
        grade: correct ? "Excellent" : "Needs work",
        feedback: correct ? "Correct!" : "Incorrect. The answer was " + question.answer + ".",
        improvements: correct ? "" : question.markScheme,
      };
      setMarkResult(r);
      setSessionResults((prev) => [...prev, { q: question, result: r }]);
    } else {
      setMarking(true);
      try {
        const result = await markAnswer(question, ans, selectedQType);
        setMarkResult(result);
        setSessionResults((prev) => [...prev, { q: question, result }]);
      } catch (e) {
        setError("Marking failed: " + (e?.message || e));
      } finally {
        setMarking(false);
      }
    }
  };

  const nextQuestion = async () => {
    const next = currentQ + 1;
    if (sessionMode && next >= sessionCount) {
      setScreen("session");
      return;
    }
    setCurrentQ(next);
    await loadQuestion();
  };

  const totalMarks = sessionResults.reduce((s, r) => s + r.result.marksAwarded, 0);
  const totalPossible = sessionResults.reduce((s, r) => s + r.result.maxMarks, 0);
  const pct = totalPossible > 0 ? Math.round((totalMarks / totalPossible) * 100) : 0;

  // ─────────────────
  //  STYLES
  // ─────────────────
  const S = {
    root: { minHeight: "100vh", background: "#0a0a0f", color: "#e5e7eb", fontFamily: "'DM Sans', 'Segoe UI', sans-serif" },
    header: { borderBottom: "1px solid #1e1e2e", padding: "0 20px", background: "#0d0d1a" },
    headerInner: { maxWidth: "960px", margin: "0 auto", padding: "14px 0", display: "flex", justifyContent: "space-between", alignItems: "center" },
    badge: { fontSize: "10px", fontWeight: 700, letterSpacing: "2px", color: "#2dd4bf", textTransform: "uppercase", marginBottom: "2px" },
    title: { fontSize: "22px", fontWeight: 800, letterSpacing: "-0.5px", color: "#fff" },
    body: { maxWidth: "960px", margin: "0 auto", padding: "24px 20px 60px" },
    setupGrid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px" },
    card: { background: "#111120", border: "1px solid #1e1e2e", borderRadius: "14px", padding: "22px" },
    sectionTitle: { fontSize: "15px", fontWeight: 700, color: "#fff", marginBottom: "16px", marginTop: 0 },
    fieldGroup: { marginBottom: "18px" },
    label: { display: "block", fontSize: "11px", fontWeight: 600, letterSpacing: "1px", textTransform: "uppercase", color: "#666", marginBottom: "8px" },
    pillRow: { display: "flex", flexWrap: "wrap", gap: "6px" },
    pill: { padding: "6px 14px", borderRadius: "999px", border: "1px solid #2a2a3e", background: "transparent", color: "#888", fontSize: "12px", cursor: "pointer", fontFamily: "inherit" },
    pillActive: { background: "#2dd4bf20", borderColor: "#2dd4bf", color: "#2dd4bf" },
    qTypeBtn: { display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", borderRadius: "8px", border: "1px solid #1e1e2e", background: "transparent", color: "#888", fontSize: "13px", cursor: "pointer", fontFamily: "inherit" },
    qTypeBtnActive: { background: "#1a1a2e", borderColor: "#2dd4bf", color: "#e5e7eb" },
    qTypeMarks: { fontSize: "11px", fontWeight: 700, color: "#2dd4bf", background: "#2dd4bf15", padding: "2px 8px", borderRadius: "999px" },
    topicsContainer: { maxHeight: "340px", overflowY: "auto", paddingRight: "4px" },
    themeHeader: { fontSize: "11px", fontWeight: 700, letterSpacing: "0.8px", textTransform: "uppercase" },
    topicChip: { padding: "4px 10px", fontSize: "11px", borderRadius: "6px", border: "1px solid #333", background: "transparent", cursor: "pointer", fontFamily: "inherit" },
    btnPrimary: { padding: "11px 22px", borderRadius: "8px", border: "none", background: "linear-gradient(135deg, #2dd4bf, #0ea5e9)", color: "#0a0a0f", fontWeight: 700, fontSize: "13px", cursor: "pointer", fontFamily: "inherit" },
    btnSecondary: { padding: "10px 20px", borderRadius: "8px", border: "1px solid #2a2a3e", background: "transparent", color: "#aaa", fontWeight: 600, fontSize: "13px", cursor: "pointer", fontFamily: "inherit" },
    btnGhost: { padding: "8px 16px", borderRadius: "8px", border: "1px solid #2a2a3e", background: "transparent", color: "#888", fontSize: "12px", cursor: "pointer", fontFamily: "inherit" },
    btnMini: { padding: "4px 12px", borderRadius: "6px", border: "1px solid #2a2a3e", background: "transparent", color: "#888", fontSize: "11px", cursor: "pointer", fontFamily: "inherit" },
    quizLayout: { maxWidth: "700px", margin: "0 auto" },
    progressBar: { height: "4px", background: "#1a1a2e", borderRadius: "4px", marginBottom: "20px", position: "relative" },
    progressFill: { height: "100%", background: "linear-gradient(90deg, #2dd4bf, #0ea5e9)", borderRadius: "4px", transition: "width 0.3s ease" },
    progressLabel: { position: "absolute", right: 0, top: "8px", fontSize: "11px", color: "#555" },
    loader: { display: "flex", flexDirection: "column", alignItems: "center", padding: "60px 0" },
    errorBox: { background: "#2a0a0a", border: "1px solid #5a1a1a", borderRadius: "10px", padding: "20px", color: "#f87171", fontSize: "13px", lineHeight: "1.5", wordBreak: "break-word" },
    qCard: { background: "#111120", border: "1px solid #1e1e2e", borderRadius: "14px", padding: "22px" },
    qMeta: { display: "flex", justifyContent: "space-between", marginBottom: "14px" },
    qBadge: { fontSize: "10px", fontWeight: 700, letterSpacing: "1px", textTransform: "uppercase", color: "#2dd4bf", background: "#2dd4bf15", padding: "3px 10px", borderRadius: "999px" },
    qMarks: { fontSize: "12px", color: "#555" },
    stimulus: { background: "#0d1117", border: "1px solid #1e2d40", borderRadius: "8px", padding: "14px 16px", marginBottom: "14px" },
    stimulusLabel: { fontSize: "10px", fontWeight: 700, letterSpacing: "1px", textTransform: "uppercase", color: "#0ea5e9", marginBottom: "6px" },
    stimulusText: { fontSize: "13px", color: "#9ca3af", lineHeight: "1.6", margin: 0 },
    questionText: { fontSize: "16px", fontWeight: 600, color: "#f3f4f6", lineHeight: "1.6", margin: 0 },
    mcqOpt: { display: "flex", alignItems: "flex-start", gap: "12px", padding: "12px 16px", borderRadius: "8px", border: "1px solid #1e1e2e", background: "transparent", color: "#c4c4c4", fontSize: "14px", cursor: "pointer", fontFamily: "inherit", textAlign: "left" },
    mcqSelected: { borderColor: "#0ea5e9", background: "#0ea5e920", color: "#e0f2fe" },
    mcqCorrect: { borderColor: "#22c55e", background: "#22c55e20", color: "#bbf7d0" },
    mcqWrong: { borderColor: "#ef4444", background: "#ef444420", color: "#fecaca" },
    mcqLetter: { fontWeight: 800, fontSize: "13px", minWidth: "18px", color: "#2dd4bf" },
    textarea: { width: "100%", background: "#0a0a14", border: "1px solid #2a2a3e", borderRadius: "8px", color: "#e5e7eb", fontSize: "14px", padding: "12px 14px", fontFamily: "inherit", lineHeight: "1.6", marginTop: "14px", resize: "vertical", boxSizing: "border-box", outline: "none" },
    resultCard: { background: "#111120", border: "1px solid #1e1e2e", borderRadius: "14px", padding: "22px" },
    resultHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" },
    gradeBadge: { padding: "6px 16px", borderRadius: "999px", border: "1px solid", fontSize: "13px", fontWeight: 700 },
    scoreBig: { fontSize: "32px", fontWeight: 800, color: "#fff" },
    scoreOf: { fontSize: "18px", color: "#555" },
    feedbackText: { fontSize: "14px", color: "#c4c4c4", lineHeight: "1.6", margin: "0 0 12px" },
    improvementsBox: { background: "#1a1a0a", border: "1px solid #3a3a1a", borderRadius: "8px", padding: "14px 16px", marginBottom: "12px" },
    improvementsLabel: { fontSize: "11px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "1px", color: "#fbbf24", marginBottom: "6px" },
    improvementsText: { fontSize: "13px", color: "#d4d4aa", lineHeight: "1.6", margin: 0 },
    tipBox: { background: "#0d1a1a", border: "1px solid #1a3a3a", borderRadius: "8px", padding: "12px 16px", fontSize: "13px", color: "#99e6e6", lineHeight: "1.5" },
    tipLabel: { fontWeight: 700, color: "#2dd4bf" },
    modelBox: { background: "#0a0a14", border: "1px solid #1e1e2e", borderRadius: "8px", padding: "16px", marginTop: "12px" },
    modelLabel: { fontSize: "11px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "1px", color: "#888", marginBottom: "8px" },
    modelText: { fontSize: "13px", color: "#9ca3af", lineHeight: "1.7", margin: 0, whiteSpace: "pre-wrap" },
    sessionHero: { textAlign: "center", padding: "32px 0 24px" },
    sessionScore: { fontSize: "72px", fontWeight: 900, color: "#fff", lineHeight: 1 },
    sessionSubtitle: { fontSize: "14px", color: "#666", marginTop: "8px" },
    sessionGrade: { fontSize: "20px", fontWeight: 700, marginTop: "12px" },
    sessionItem: { display: "flex", alignItems: "center", gap: "14px", background: "#111120", border: "1px solid #1e1e2e", borderRadius: "8px", padding: "12px 16px" },
    sessionItemNum: { fontSize: "11px", fontWeight: 700, color: "#555", minWidth: "28px" },
    sessionItemQ: { flex: 1, fontSize: "13px", color: "#9ca3af" },
    sessionItemScore: { fontSize: "14px", fontWeight: 800, minWidth: "40px", textAlign: "right" },
  };

  // ─────────────────
  //  RENDER
  // ─────────────────
  return (
    <div style={S.root}>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>

      {/* HEADER */}
      <div style={S.header}>
        <div style={S.headerInner}>
          <div>
            <div style={S.badge}>EDEXCEL AS ECONOMICS</div>
            <div style={S.title}>Economics<span style={{ color: "#2dd4bf" }}>Quiz</span></div>
          </div>
          {screen !== "setup" && (
            <button style={S.btnGhost} onClick={() => setScreen("setup")}>
              ← Settings
            </button>
          )}
        </div>
      </div>

      <div style={S.body}>
        {/* ── SETUP ── */}
        {screen === "setup" && (
          <div style={S.setupGrid}>
            <div style={S.card}>
              <h2 style={S.sectionTitle}>Quiz Settings</h2>

              <div style={S.fieldGroup}>
                <label style={S.label}>Theme</label>
                <div style={S.pillRow}>
                  {["both", ...Object.keys(TAXONOMY)].map((t) => (
                    <button key={t} style={{ ...S.pill, ...(selectedTheme === t ? S.pillActive : {}) }}
                      onClick={() => { setSelectedTheme(t); setSelectedTopics([]); }}>
                      {t === "both" ? "🎯 Both Themes" : TAXONOMY[t].icon + " " + t.split(":")[0]}
                    </button>
                  ))}
                </div>
              </div>

              <div style={S.fieldGroup}>
                <label style={S.label}>Question Type</label>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {QUESTION_TYPES.map((qt) => (
                    <button key={qt.id}
                      style={{ ...S.qTypeBtn, ...(selectedQType.id === qt.id ? S.qTypeBtnActive : {}) }}
                      onClick={() => setSelectedQType(qt)}>
                      <span style={{ fontWeight: 500 }}>{qt.label}</span>
                      <span style={S.qTypeMarks}>{qt.marks}m</span>
                    </button>
                  ))}
                </div>
              </div>

              <div style={S.fieldGroup}>
                <label style={S.label}>Mode</label>
                <div style={S.pillRow}>
                  <button style={{ ...S.pill, ...(!sessionMode ? S.pillActive : {}) }} onClick={() => setSessionMode(false)}>Single</button>
                  <button style={{ ...S.pill, ...(sessionMode ? S.pillActive : {}) }} onClick={() => setSessionMode(true)}>Session</button>
                </div>
                {sessionMode && (
                  <div style={{ marginTop: "8px", display: "flex", alignItems: "center", gap: "12px" }}>
                    <label style={{ ...S.label, marginBottom: 0 }}>Questions:</label>
                    {[3, 5, 10].map((n) => (
                      <button key={n} style={{ ...S.pill, ...(sessionCount === n ? S.pillActive : {}), padding: "4px 14px" }}
                        onClick={() => setSessionCount(n)}>{n}</button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div style={S.card}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h2 style={S.sectionTitle}>Topics</h2>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button style={S.btnMini} onClick={selectAllTopics}>All</button>
                  <button style={S.btnMini} onClick={clearTopics}>Clear</button>
                </div>
              </div>
              <p style={{ fontSize: "12px", color: "#555", marginBottom: "14px", marginTop: "-10px" }}>
                Select at least one topic.
              </p>

              <div style={S.topicsContainer}>
                {Object.entries(TAXONOMY)
                  .filter(([theme]) => selectedTheme === "both" || theme === selectedTheme)
                  .map(([theme, data]) => (
                    <div key={theme} style={{ marginBottom: "16px" }}>
                      <div style={{ ...S.themeHeader, color: data.color }}>{data.icon} {theme}</div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "6px" }}>
                        {data.subtopics.map((st) => {
                          const active = selectedTopics.includes(st);
                          return (
                            <button key={st}
                              style={{ ...S.topicChip, background: active ? data.color + "25" : "transparent", borderColor: active ? data.color : "#333", color: active ? data.color : "#aaa" }}
                              onClick={() => toggleTopic(st)}>
                              {st}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
              </div>

              <button
                style={{ ...S.btnPrimary, opacity: selectedTopics.length === 0 ? 0.4 : 1, marginTop: "20px", width: "100%" }}
                disabled={selectedTopics.length === 0}
                onClick={startQuiz}>
                Start Quiz
              </button>
            </div>
          </div>
        )}

        {/* ── QUIZ ── */}
        {screen === "quiz" && (
          <div style={S.quizLayout}>
            {sessionMode && (
              <div style={S.progressBar}>
                <div style={{ ...S.progressFill, width: `${(currentQ / sessionCount) * 100}%` }} />
                <span style={S.progressLabel}>Q{currentQ + 1} / {sessionCount}</span>
              </div>
            )}

            {loading && (
              <div style={S.loader}>
                <div style={{ width: 36, height: 36, border: "3px solid #1e1e2e", borderTop: "3px solid #2dd4bf", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
                <p style={{ color: "#aaa", marginTop: "12px" }}>Generating question...</p>
              </div>
            )}

            {error && (
              <div style={S.errorBox}>
                <p style={{ margin: "0 0 12px", fontWeight: 600 }}>Error</p>
                <p style={{ margin: "0 0 12px" }}>{error}</p>
                <button style={S.btnPrimary} onClick={loadQuestion}>Retry</button>
              </div>
            )}

            {question && !loading && (
              <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                <div style={S.qCard}>
                  <div style={S.qMeta}>
                    <span style={S.qBadge}>{selectedQType.label}</span>
                    <span style={S.qMarks}>[{question.marks || selectedQType.marks} marks]</span>
                  </div>

                  {question.context && (
                    <div style={S.stimulus}>
                      <div style={S.stimulusLabel}>Extract</div>
                      <p style={S.stimulusText}>{question.context}</p>
                    </div>
                  )}

                  <p style={S.questionText}>{question.question}</p>

                  {selectedQType.id === "mcq" && question.options?.length > 0 && (
                    <div style={{ marginTop: "16px", display: "flex", flexDirection: "column", gap: "8px" }}>
                      {question.options.map((opt, i) => {
                        const letter = ["A", "B", "C", "D"][i];
                        const isSel = selectedMCQ === letter;
                        const isCorrect = markResult && letter === question.answer;
                        const isWrong = markResult && isSel && letter !== question.answer;
                        return (
                          <button key={letter} disabled={!!markResult}
                            style={{ ...S.mcqOpt, ...(isSel && !markResult ? S.mcqSelected : {}), ...(isCorrect ? S.mcqCorrect : {}), ...(isWrong ? S.mcqWrong : {}) }}
                            onClick={() => !markResult && setSelectedMCQ(letter)}>
                            <span style={S.mcqLetter}>{letter}</span>
                            <span>{opt.replace(/^[A-D]\s*/, "")}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {selectedQType.id !== "mcq" && !markResult && (
                    <textarea style={S.textarea} value={userAnswer} onChange={(e) => setUserAnswer(e.target.value)}
                      placeholder="Write your answer here..."
                      rows={selectedQType.marks >= 10 ? 12 : 6} />
                  )}

                  {!markResult && (
                    <button
                      style={{ ...S.btnPrimary, marginTop: "12px", opacity: (selectedQType.id === "mcq" ? selectedMCQ : userAnswer.trim().length > 5) ? 1 : 0.4 }}
                      disabled={marking || (selectedQType.id === "mcq" ? !selectedMCQ : userAnswer.trim().length < 5)}
                      onClick={submitAnswer}>
                      {marking ? "Marking..." : "Submit Answer"}
                    </button>
                  )}
                </div>

                {/* RESULT */}
                {markResult && (
                  <div style={S.resultCard}>
                    <div style={S.resultHeader}>
                      <div style={{ ...S.gradeBadge, background: (gradeColor[markResult.grade] || "#888") + "20", borderColor: gradeColor[markResult.grade] || "#888", color: gradeColor[markResult.grade] || "#888" }}>
                        {markResult.grade}
                      </div>
                      <div style={{ display: "flex", alignItems: "baseline", gap: "2px" }}>
                        <span style={S.scoreBig}>{markResult.marksAwarded}</span>
                        <span style={S.scoreOf}>/{markResult.maxMarks}</span>
                      </div>
                    </div>

                    <p style={S.feedbackText}>{markResult.feedback}</p>

                    {markResult.improvements && (
                      <div style={S.improvementsBox}>
                        <div style={S.improvementsLabel}>To improve</div>
                        <p style={S.improvementsText}>{markResult.improvements}</p>
                      </div>
                    )}

                    {question.examinerTip && (
                      <div style={S.tipBox}>
                        <span style={S.tipLabel}>Examiner Tip: </span>{question.examinerTip}
                      </div>
                    )}

                    <div style={{ display: "flex", gap: "8px", marginTop: "14px", flexWrap: "wrap" }}>
                      <button style={S.btnSecondary} onClick={() => setShowChain(!showChain)}>
                        {showChain ? "Hide" : "Show"} Chain of Analysis
                      </button>
                      <button style={S.btnSecondary} onClick={() => setShowModel(!showModel)}>
                        {showModel ? "Hide" : "Show"} Model Answer
                      </button>
                    </div>

                    {showChain && question.chainOfAnalysis && (
                      <div style={S.modelBox}>
                        <div style={S.modelLabel}>Chain of Analysis</div>
                        <p style={S.modelText}>{question.chainOfAnalysis}</p>
                      </div>
                    )}

                    {showModel && (
                      <div style={S.modelBox}>
                        <div style={S.modelLabel}>Mark Scheme</div>
                        <p style={S.modelText}>{question.markScheme}</p>
                        {question.answer && selectedQType.id !== "mcq" && (
                          <>
                            <div style={{ ...S.modelLabel, marginTop: "12px" }}>Model Answer</div>
                            <p style={S.modelText}>{question.answer}</p>
                          </>
                        )}
                      </div>
                    )}

                    <button style={{ ...S.btnPrimary, marginTop: "16px", width: "100%" }} onClick={nextQuestion}>
                      {sessionMode && currentQ + 1 >= sessionCount ? "View Results" : "Next Question"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── SESSION RESULTS ── */}
        {screen === "session" && (
          <div style={{ maxWidth: "600px", margin: "0 auto" }}>
            <div style={S.sessionHero}>
              <div style={S.sessionScore}>{pct}%</div>
              <div style={S.sessionSubtitle}>{totalMarks} / {totalPossible} marks</div>
              <div style={{ ...S.sessionGrade, color: pct >= 80 ? "#22c55e" : pct >= 60 ? "#84cc16" : pct >= 40 ? "#f59e0b" : "#ef4444" }}>
                {pct >= 80 ? "Outstanding" : pct >= 60 ? "Good" : pct >= 40 ? "Developing" : "Needs Revision"}
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {sessionResults.map((sr, i) => (
                <div key={i} style={S.sessionItem}>
                  <div style={S.sessionItemNum}>Q{i + 1}</div>
                  <div style={S.sessionItemQ}>{(sr.q.question || "").slice(0, 80)}...</div>
                  <div style={{ ...S.sessionItemScore, color: sr.result.marksAwarded === sr.result.maxMarks ? "#22c55e" : sr.result.marksAwarded > 0 ? "#f59e0b" : "#ef4444" }}>
                    {sr.result.marksAwarded}/{sr.result.maxMarks}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", gap: "12px", marginTop: "24px" }}>
              <button style={{ ...S.btnPrimary, flex: 1 }} onClick={startQuiz}>Retry</button>
              <button style={{ ...S.btnSecondary, flex: 1 }} onClick={() => setScreen("setup")}>Settings</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
