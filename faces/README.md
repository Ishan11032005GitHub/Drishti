# Astrologer portraits

The video call shows a realistic portrait for each AI astrologer, styled like a live webcam frame.
These must be **AI-generated, fictional people**. Never use a photo of a real person, or an image taken from another product or website.
The picker can show an SVG while a portrait loads. Calls mount the photo renderer on the final video host and display its status on failure. Every face is shown with an "AI" label.

See the [streaming articulation model](../scripts/articulation/README.md) and [browser replay results](../tests/lip-replay/README.md) for Acharya Dev and Gauri.

## Generate all 8 with your Gemini key

```
npm i --no-save sharp          # optional: smaller 768px WebP files
GEMINI_API_KEY=your-key node scripts/generate-faces.js
GEMINI_API_KEY=your-key node scripts/generate-faces.js meera   # redo one
```

The prompts live in `prompts.json`: one shared webcam-call style plus one line per astrologer.
Check every portrait before you commit it. It should look natural, match the persona, and not resemble anyone real or famous.
To use another image tool instead, copy the prompt for each astrologer plus the shared style, and save the result as `faces/<id>.webp`, `.jpg` or `.png`.

| id | Astrologer |
|---|---|
| dev | Acharya Dev: calm, wise, late 60s |
| arjun | Arjun: thoughtful analyst, early 30s |
| kabir | Kabir: upbeat, mid-20s |
| vikram | Vikram: bold motivator, around 40 |
| sanskriti | Sanskriti: warm and caring, early 40s |
| meera | Meera: creative and gentle, late 20s |
| gauri | Gauri: clear and decisive, mid-40s |
| tara | Tara: young and curious, early 20s |
