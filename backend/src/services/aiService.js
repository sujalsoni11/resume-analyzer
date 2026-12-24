/**
 * aiService.js - Google Gemini AI Integration Service
 * Generates comprehensive resume analysis using the Gemini 2.0 Flash model
 */

const { GoogleGenerativeAI } = require('@google/generative-ai');

// ─── Initialize Gemini Client ──────────────────────────────────────────────────
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// gemini-2.5-flash on v1beta — free-tier friendly (15 RPM, 1M tokens/day)
// generationConfig: responseMimeType forces clean JSON; thinkingBudget=0 disables
// internal chain-of-thought so all tokens go to the actual JSON output, preventing truncation.
const model = genAI.getGenerativeModel(
  {
    model: 'gemini-2.5-flash',
    generationConfig: {
      responseMimeType: 'application/json',
      maxOutputTokens: 8192,
      temperature: 0.3,
      thinkingConfig: {
        thinkingBudget: 0,
      },
    },
  },
  { apiVersion: 'v1beta' }
);

// ─── Helper: Sleep ─────────────────────────────────────────────────────────────
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ─── Helper: Call Gemini API with Retry ───────────────────────────────────────
/**
 * Send a prompt to the Gemini model and return the raw text response.
 * Retries up to 3 times with exponential backoff on 429 / 503 errors.
 * @param {string} prompt - The full prompt text to send
 * @returns {Promise<string>} Raw text response from Gemini
 */
const callGemini = async (prompt) => {
  const MAX_RETRIES = 3;
  const BASE_DELAY_MS = 5000; // 5s, 10s, 15s — shorter to avoid Vercel timeout

  let lastError;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const result = await model.generateContent(prompt);
      return result.response.text();
    } catch (error) {
      lastError = error;
      const msg = error.message || '';
      const isRateLimit = msg.includes('429') || msg.includes('Too Many Requests') || msg.includes('RESOURCE_EXHAUSTED');
      const isServerError = msg.includes('503') || msg.includes('Service Unavailable') || msg.includes('overloaded');

      if ((isRateLimit || isServerError) && attempt < MAX_RETRIES) {
        const delay = BASE_DELAY_MS * attempt; // 5s, 10s
        console.warn(`Gemini attempt ${attempt}/${MAX_RETRIES} failed (${isRateLimit ? 'rate limit' : 'server error'}). Retrying in ${delay / 1000}s...`);
        await sleep(delay);
        continue;
      }

      // Final attempt or non-retryable error — throw a clean user-facing message
      if (isRateLimit) {
        throw new Error('AI quota limit reached. The free-tier Gemini API allows 15 requests per minute. Please wait a minute and try again.');
      }
      if (isServerError) {
        throw new Error('Gemini is currently overloaded. Please try again in a few minutes.');
      }

      // Any other error — throw it directly so it surfaces correctly
      console.error('Gemini API call failed:', msg);
      throw new Error(`AI service error: ${msg}`);
    }
  }

  // Safety net — should never reach here but prevents returning undefined
  throw lastError || new Error('AI service failed after maximum retries.');
};


// ─── Helper: Parse JSON from Gemini Response ───────────────────────────────────
/**
 * Strip markdown code fences from a Gemini response and parse as JSON.
 * Gemini sometimes wraps JSON in ```json ... ``` blocks even when asked not to.
 * @param {string} text - Raw text from Gemini
 * @returns {Object} Parsed JSON object
 */
const parseJSON = (text) => {
  try {
    // Strategy 1: Strip markdown fences anywhere in the string, then parse
    let cleaned = text
      .replace(/```json\s*/gi, '')
      .replace(/```\s*/gi, '')
      .trim();

    // Strategy 2: Extract the outermost JSON object { ... }
    // Handles cases where Gemini adds preamble text or thinking output before/after the JSON
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      cleaned = cleaned.substring(firstBrace, lastBrace + 1);
    }

    return JSON.parse(cleaned);
  } catch (error) {
    console.error('JSON parse error. Raw response:', text.substring(0, 800));
    throw new Error('Failed to parse AI response as JSON. The AI returned an unexpected format.');
  }
};

// ─── Main Analysis Function ────────────────────────────────────────────────────
/**
 * Generate a full, comprehensive AI analysis of a resume for a specific job role.
 *
 * This function sends a single detailed prompt to Gemini and returns a structured
 * JSON object containing every aspect of the analysis needed by the frontend.
 *
 * @param {string} resumeText - The plain text content extracted from the resume PDF
 * @param {string} jobRole - The target job role (e.g. "Senior React Developer")
 * @returns {Promise<Object>} Full analysis object matching the Analysis model schema
 */
const generateFullAnalysis = async (resumeText, jobRole) => {
  const prompt = `
You are an expert resume analyst, career coach, and ATS (Applicant Tracking System) specialist with 15+ years of experience in talent acquisition and recruitment across top tech companies.

Your task is to perform a COMPREHENSIVE, DETAILED, and HIGHLY ACCURATE analysis of the resume below for the target job role: "${jobRole}".

Be specific, actionable, and honest. Base ALL your analysis strictly on the actual content of the resume provided. Do NOT fabricate skills, experiences, or qualifications that are not present.

═══════════════════════════════════════════
RESUME TEXT:
═══════════════════════════════════════════
${resumeText}
═══════════════════════════════════════════

Analyze the above resume and return a JSON object with EXACTLY the following structure. Every field is required.

IMPORTANT RULES:
1. Respond with ONLY valid JSON — no markdown, no code fences, no preamble, no trailing text.
2. Be specific, realistic, and actionable based on the resume.
3. All scores must be integers between 0 and 100.
4. atsScore must reflect how well the resume would pass ATS filters for "${jobRole}".
5. overallRating must be exactly one of: "Poor", "Fair", "Good", "Excellent".
6. suggestions: exactly 4-5 high-impact items ordered by priority (High/Medium/Low).
7. interviewQuestions: 5-6 realistic questions (mix of Technical and Behavioral).
8. coverLetter: concise, professional 3-paragraph letter tailored to the resume and role.
9. careerRoadmap: 3 entries covering 6 months (e.g. "Month 1-2", "Month 3-4", "Month 5-6") with 2-3 actions each.
10. companySuggestions: 4-6 real companies matching the candidate's actual level (mix of Startup, Mid Tier, Top Tier). Provide valid careers URLs and company domains for logos. Keep reasons to 1 concise sentence.

JSON STRUCTURE TO RETURN:
{
  "atsScore": <integer 0-100>,
  "overallRating": <"Poor"|"Fair"|"Good"|"Excellent">,
  "summary": "<2-3 sentence professional assessment of strengths and gaps>",
  "skills": {
    "found": [<array of skills present in the resume>],
    "missing": [<array of key skills for ${jobRole} absent from the resume>],
    "recommended": [<array of competitive skills to learn next>]
  },
  "sections": {
    "experience": { "score": <0-100>, "feedback": "<concise feedback with 1 improvement point>" },
    "education": { "score": <0-100>, "feedback": "<concise feedback on relevance to role>" },
    "projects": { "score": <0-100>, "feedback": "<concise feedback on metrics and tech stack>" },
    "summary": { "score": <0-100>, "feedback": "<concise feedback on profile summary>" },
    "formatting": { "score": <0-100>, "feedback": "<concise feedback on ATS readability and structure>" }
  },
  "suggestions": [
    {
      "section": "<e.g. Experience, Projects, Skills, Summary, Formatting>",
      "issue": "<concise issue>",
      "improvement": "<specific action to fix>",
      "priority": "<High|Medium|Low>"
    }
  ],
  "keywords": {
    "present": [<array of relevant keywords in resume>],
    "missing": [<array of target keywords missing>]
  },
  "interviewQuestions": [
    {
      "question": "<interview question>",
      "category": "<Technical|Behavioral>",
      "difficulty": "<Easy|Medium|Hard>"
    }
  ],
  "coverLetter": "<Complete 3-paragraph professional cover letter for ${jobRole}.>",
  "careerRoadmap": [
    {
      "month": "<e.g. Month 1-2>",
      "goal": "<primary goal>",
      "actions": [<2-3 specific action items>]
    }
  ],
  "jobMatch": {
    "score": <0-100>,
    "reasoning": "<1-2 sentence match reasoning>"
  },
  "grammarScore": <integer 0-100>,
  "companySuggestions": [
    {
      "name": "<Company name>",
      "domain": "<company domain e.g. stripe.com>",
      "matchScore": <0-100>,
      "reason": "<1 concise sentence on fit>",
      "roles": ["<Role title>"],
      "applyUrl": "<careers page URL>",
      "tier": "<Top Tier|Mid Tier|Startup>"
    }
  ]
}
`;

  // Call the Gemini API with the comprehensive prompt
  const rawResponse = await callGemini(prompt);

  // Parse the JSON response
  const analysis = parseJSON(rawResponse);

  return analysis;
};

module.exports = { generateFullAnalysis, callGemini };
