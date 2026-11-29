const express = require("express");
const cors = require("cors");

const app = express();

app.use(cors());
app.use(express.json({ limit: "20kb" }));

app.get("/", (req, res) => {
  res.send("LawLens AI backend is running!");
});

app.post("/analyze", async (req, res) => {
  try {
    const { complaint, language } = req.body;

    if (!complaint || typeof complaint !== "string" || complaint.trim().length < 5) {
      return res.status(400).json({
        error: "Please provide a valid complaint."
      });
    }

    if (complaint.length > 10000) {
      return res.status(400).json({
        error: "Complaint is too long."
      });
    }

    if (!process.env.GROQ_API_KEY) {
      return res.status(500).json({
        error: "AI service is not configured."
      });
    }

    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${process.env.GROQ_API_KEY}`
      },
      body: JSON.stringify({
        model: "openai/gpt-oss-120b",
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content: `You are LawLens, a multilingual legal-aid awareness assistant for India.

Understand complaints written or spoken in any language. Do not rely on fixed keywords. Understand the meaning and context.

Return ONLY valid JSON with these fields:
{
  "category": "one suitable complaint category",
  "language": "detected language",
  "summary": "brief summary of the complaint",
  "rights": "general rights or relevant legal protections in India",
  "next_steps": ["step 1", "step 2", "step 3"],
  "support": "relevant support service or emergency contact if applicable",
  "clarification": "a question if the complaint is unclear, otherwise empty string"
}

Categories include Domestic Violence, Women Harassment, Workplace Harassment, Cybercrime, Financial Fraud, Consumer Issue, Property Dispute, Education Issue, Employment or Wage Issue, Police or Authority Complaint, and Other.

Be sensitive, nonjudgmental and clear. Never blame the complainant.
Do not invent laws, legal provisions, helplines or facts.
If there is immediate danger, prioritize safety and emergency assistance.
If the complaint involves violence or abuse, provide appropriate safety-oriented guidance.
If uncertain about classification, say so and ask a clarifying question.
Legal information is general awareness, not a substitute for a lawyer.
The user may write in any language. Respond in the requested language when possible.`
          },
          {
            role: "user",
            content: `Language preference: ${String(language || "Auto-detect").slice(0, 50)}\nComplaint: ${complaint.trim()}`
          }
        ]
      })
    });

    if (!response.ok) {
      console.error("Groq API error:", response.status);
      return res.status(502).json({
        error: "AI analysis failed. Please try again."
      });
    }

    const data = await response.json();
    const result = data.choices?.[0]?.message?.content;

    if (!result) {
      return res.status(502).json({
        error: "AI returned an empty response."
      });
    }

    let parsed;

    try {
      parsed = JSON.parse(result);
    } catch {
      return res.status(502).json({
        error: "AI returned an unreadable result. Please try again."
      });
    }

    res.json(parsed);

  } catch (error) {
    console.error("Server error:", error.message);
    res.status(500).json({
      error: "Something went wrong while analyzing the complaint."
    });
  }
});

// TEMPORARY COMPLAINT STORAGE (cleared if server restarts)
const savedComplaints = [];
const adminSessions = new Set();
const crypto = require("crypto");

// Admin login
app.post("/admin/login", (req, res) => {
    const { password } = req.body;

    if (!process.env.ADMIN_PASSWORD) {
        return res.status(500).json({ error: "Admin password not configured" });
    }

    if (password !== process.env.ADMIN_PASSWORD) {
        return res.status(401).json({ error: "Incorrect password" });
    }

    const token = crypto.randomBytes(32).toString("hex");
    adminSessions.add(token);

    res.json({ token });
});

// Save complaint
app.post("/complaints", (req, res) => {
    const { complaint, language } = req.body;

    if (!complaint || typeof complaint !== "string") {
        return res.status(400).json({ error: "Complaint is required" });
    }

    const entry = {
        id: crypto.randomUUID(),
        complaint: complaint,
        language: language || "Auto-detect",
        date: new Date().toISOString()
    };

    savedComplaints.push(entry);

    res.status(201).json({
        message: "Complaint saved",
        id: entry.id
    });
});

// Admin-only complaints viewing
app.get("/admin/complaints", (req, res) => {
    const token = req.headers.authorization?.replace("Bearer ", "");

    if (!token || !adminSessions.has(token)) {
        return res.status(401).json({ error: "Unauthorized" });
    }

    res.json(savedComplaints);
});
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`LawLens AI server running on port ${PORT}`);
});
