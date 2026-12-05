// TEST ONLY: generate-quiz's prompt plus optional question figures (figures: true), pinned to ONE model
// per call (no fallback chain), so each model can be judged on its own before
// figures go into the real generate-quiz. Delete once that decision is made.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { FIGURE_PROMPT } from "../_shared/figurePrompt.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const t0 = Date.now();
  try {
    const { model, topics = "", content = "", numQuestions = 6, difficulty = "medium", language = "ar", figures = false } = await req.json();
    const OPENROUTER_API_KEY = Deno.env.get("OPENROUTER_API_KEY");
    const GOOGLE_API_KEY = Deno.env.get("GOOGLE_API_KEY");
    const n = Math.max(3, Math.min(20, Number(numQuestions) || 6));
    const lang = language === "en" ? "English" : "Arabic";
    const systemPrompt = `You are an expert quiz generator for teachers. Generate exactly ${n} multiple-choice questions in ${lang}. Each question has exactly 4 distinct plausible options and ONE correct answer. Difficulty: ${difficulty}. Set every question's "difficulty" field to "${difficulty}". ${topics ? `Teacher's request / focus: ${topics}.` : ""} BALANCED mode: stay close to the source but you may rephrase, use simple examples, and vary numbers slightly. You MUST respond with valid JSON only, matching this exact schema: {"title": string, "questions": [{"text": string, "options": [string, string, string, string], "correct_index": 0|1|2|3, "difficulty": "easy"|"medium"|"hard"${figures ? ', "figure"?: object' : ""}}]}. No markdown, no explanation, just JSON. Write math as plain readable text (x² - 4x + 3, √2, 3/4), never LaTeX or $ signs.${figures ? `\n\n${FIGURE_PROMPT}` : ""}`;
    const userMessage = content?.trim() ? `Source content:\n\n${String(content).slice(0, 25000)}` : `Topic(s): ${topics || "general knowledge"}`;

    let text: string | undefined, err = "";
    if (String(model).startsWith("gemini")) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GOOGLE_API_KEY}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: `${systemPrompt}\n\n${userMessage}` }] }], generationConfig: { responseMimeType: "application/json" } }),
      });
      if (r.ok) text = (await r.json())?.candidates?.[0]?.content?.parts?.[0]?.text; else err = `${r.status} ${(await r.text()).slice(0, 300)}`;
    } else {
      const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${OPENROUTER_API_KEY}`, "Content-Type": "application/json", "HTTP-Referer": "https://n7elha.com", "X-Title": "n7elha" },
        body: JSON.stringify({ model, messages: [{ role: "system", content: systemPrompt }, { role: "user", content: userMessage }], temperature: 0.7, response_format: { type: "json_object" } }),
      });
      if (r.ok) text = (await r.json())?.choices?.[0]?.message?.content; else err = `${r.status} ${(await r.text()).slice(0, 300)}`;
    }
    if (!text) return json({ model, error: err || "empty", ms: Date.now() - t0 });
    const clean = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    let parsed: unknown = null, parseError = "";
    try { parsed = JSON.parse(clean); } catch (e) { parseError = String(e); }
    return json({ model, ms: Date.now() - t0, parsed, parseError, raw: parsed ? undefined : text.slice(0, 2000) });
  } catch (e) {
    return json({ model: null, error: e instanceof Error ? e.message : String(e), ms: Date.now() - t0 }, 500);
  }
});
