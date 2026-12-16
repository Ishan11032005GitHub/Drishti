#!/usr/bin/env node
/* Generates the 8 AI astrologer portraits (fictional people) with your Gemini API key.
   Usage:  GEMINI_API_KEY=... node scripts/generate-faces.js            (all 8)
           GEMINI_API_KEY=... node scripts/generate-faces.js meera tara  (only these)
   Optional: FACE_MODEL (default gemini-2.5-flash-image). If the `sharp` package is installed
   (npm i --no-save sharp) images are saved as 768px WebP; otherwise the original PNG is saved.
   Review every portrait before committing: they must look natural and must not resemble a real person. */
const fs = require("fs");
const path = require("path");

const KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.FACE_MODEL || "gemini-2.5-flash-image";
const DIR = path.join(__dirname, "..", "faces");
const { style, people } = JSON.parse(fs.readFileSync(path.join(DIR, "prompts.json"), "utf8"));

async function generate(id) {
  const prompt = `${people[id]} ${style}`;
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "1:1" } }
    })
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message || `HTTP ${res.status}`);
  const part = (json.candidates?.[0]?.content?.parts || []).find((p) => p.inlineData?.data);
  if (!part) throw new Error("No image returned (the model may have declined the prompt).");
  const png = Buffer.from(part.inlineData.data, "base64");
  let sharp = null;
  try { sharp = require("sharp"); } catch { /* optional */ }
  for (const ext of [".webp", ".jpg", ".png"]) fs.rmSync(path.join(DIR, id + ext), { force: true });
  if (sharp) {
    await sharp(png).resize(768, 768, { fit: "cover", position: "attention" }).webp({ quality: 82 }).toFile(path.join(DIR, `${id}.webp`));
    return `${id}.webp`;
  }
  fs.writeFileSync(path.join(DIR, `${id}.png`), png);
  return `${id}.png (install sharp for smaller WebP files)`;
}

(async () => {
  if (!KEY) { console.error("Set GEMINI_API_KEY first."); process.exit(1); }
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(people);
  for (const id of ids) {
    if (!people[id]) { console.error(`Unknown astrologer "${id}". Options: ${Object.keys(people).join(", ")}`); continue; }
    process.stdout.write(`Generating ${id}… `);
    try { console.log("saved faces/" + (await generate(id))); }
    catch (error) { console.log("failed: " + error.message); }
  }
  console.log("\nOpen the faces folder and check each portrait before committing. Re-run with a name to redo one.");
})();
