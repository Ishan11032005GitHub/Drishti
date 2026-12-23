'use strict';
/* Branded image (JPEG, 1080×1350 for feeds) and a 12-second vertical video (MP4, 720×1280) for Shorts.
   Fonts ship with the code (Cardo + Inter, OFL) so the server renders the same everywhere. */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');

const FONTS = path.join(__dirname, 'fonts');
process.env.FONTCONFIG_FILE = process.env.FONTCONFIG_FILE || path.join(FONTS, 'fonts.conf');
const { short, english } = require('./content');

const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
function wrap(text, max) {
  const words = String(text || '').split(/\s+/), lines = []; let line = '';
  for (const w of words) { if ((line + ' ' + w).trim().length > max && line) { lines.push(line); line = w; } else line = (line + ' ' + w).trim(); }
  if (line) lines.push(line);
  return lines;
}
const pretty = day => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function svg(post, w, h) {
  const f = post.facts, c = post.copy, s = w / 1080, tall = h > 1500, top = tall ? 440 : 110, foot = tall ? 260 : 0;
  const head = wrap(c.headline, 18).slice(0, 2), ins = wrap(c.insight, 34).slice(0, 4);
  const rows = [
    ['Moon', `${short(f.moon.sign)} · ${english(f.moon.sign)}`],
    ['Nakshatra', `${f.moon.nakshatra} (pada ${f.moon.pada})`],
    ['Sun', `${short(f.sun)} · ${english(f.sun)}`],
    f.moon.nextSign ? ['Later today', `Moon enters ${short(f.moon.nextSign)}`] : null,
    f.retrograde.length ? ['Retrograde', f.retrograde.join(', ')] : null,
    f.changes[0] ? ['Changing sign', f.changes[0].replace(/ \(.*\)$/, '')] : null,
  ].filter(Boolean).slice(0, 5);
  const stars = Array.from({ length: 70 }, (_, i) => { const x = (i * 397) % w, y = (i * 211 + (i % 7) * 53) % h, r = ((i * 13) % 3) + 1; return `<circle cx="${x}" cy="${y}" r="${r * s}" fill="#f6e7c8" opacity="${0.15 + (i % 5) * 0.08}"/>`; }).join('');
  let y = top * s;
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs><radialGradient id="bg" cx="50%" cy="30%" r="80%"><stop offset="0" stop-color="#3a1a3f"/><stop offset=".55" stop-color="#1d1033"/><stop offset="1" stop-color="#0c0818"/></radialGradient>
  <linearGradient id="gold" x1="0" x2="1"><stop offset="0" stop-color="#f3d28a"/><stop offset="1" stop-color="#d79a3b"/></linearGradient></defs>
  <rect width="100%" height="100%" fill="url(#bg)"/>${stars}
  <circle cx="${w - 150 * s}" cy="${(top + 40) * s}" r="${70 * s}" fill="#f6e7c8" opacity=".9"/><circle cx="${w - 120 * s}" cy="${(top + 25) * s}" r="${70 * s}" fill="#2a1438"/>
  <text x="${80 * s}" y="${y}" font-family="Inter" font-weight="600" font-size="${30 * s}" letter-spacing="${5 * s}" fill="#d9b36a">TODAY'S GOCHAR</text>`];
  y += 52 * s;
  out.push(`<text x="${80 * s}" y="${y}" font-family="Inter" font-size="${32 * s}" fill="#e9dcc6">${esc(pretty(f.day))}</text>`);
  y += 110 * s;
  for (const l of head) { out.push(`<text x="${80 * s}" y="${y}" font-family="Cardo" font-weight="700" font-size="${86 * s}" fill="url(#gold)">${esc(l)}</text>`); y += 96 * s; }
  y += 20 * s;
  for (const l of ins) { out.push(`<text x="${80 * s}" y="${y}" font-family="Cardo" font-size="${44 * s}" fill="#f4ead9">${esc(l)}</text>`); y += 58 * s; }
  y += 50 * s;
  out.push(`<rect x="${80 * s}" y="${y}" width="${w - 160 * s}" height="${rows.length * 74 * s + 40 * s}" rx="${24 * s}" fill="#ffffff" fill-opacity=".06" stroke="#d9b36a" stroke-opacity=".35"/>`);
  y += 70 * s;
  for (const [k, v] of rows) { out.push(`<text x="${115 * s}" y="${y}" font-family="Inter" font-size="${30 * s}" fill="#c9b79c">${esc(k)}</text><text x="${430 * s}" y="${y}" font-family="Inter" font-weight="600" font-size="${32 * s}" fill="#fbf3e4">${esc(v.length > 30 ? v.slice(0, 29) + '…' : v)}</text>`); y += 74 * s; }
  out.push(`<text x="${80 * s}" y="${h - (120 + foot) * s}" font-family="Cardo" font-weight="700" font-size="${46 * s}" fill="#f3d28a">Jeevan Niti</text>
  <text x="${80 * s}" y="${h - (70 + foot) * s}" font-family="Inter" font-size="${28 * s}" fill="#e9dcc6">Ask Drishti free · jeevaniti.com</text>
  <text x="${w - 80 * s}" y="${h - (70 + foot) * s}" text-anchor="end" font-family="Inter" font-size="${20 * s}" fill="#8f7f6c">Sidereal (Lahiri) · New Delhi 6 am</text></svg>`);
  return out.join('\n');
}

async function renderImage(post, { w = 1080, h = 1350 } = {}) {
  const sharp = require('sharp');
  return sharp(Buffer.from(svg(post, w, h))).jpeg({ quality: 90, mozjpeg: true }).toBuffer();
}

async function renderVideo(post, { seconds = 12 } = {}) {
  const ffmpeg = require('ffmpeg-static');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jv-short-'));
  try {
    const still = path.join(dir, 'still.jpg'), out = path.join(dir, 'short.mp4');
    fs.writeFileSync(still, await renderImage(post, { w: 1080, h: 1920 }));
    // gentle zoom; silent track (YouTube and Instagram accept videos without audio)
    const frames = seconds * 30;
    // 720×1280, single-threaded: stays under ~170 MB so it fits a small server.
    await new Promise((resolve, reject) => execFile(ffmpeg, ['-y', '-loglevel', 'error', '-threads', '1', '-filter_threads', '1', '-i', still, '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
      '-filter_complex', `[0:v]scale=792:1408,zoompan=z='min(zoom+0.0004,1.05)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=720x1280:fps=30,format=yuv420p[v]`,
      '-map', '[v]', '-map', '1:a', '-t', String(seconds), '-c:v', 'libx264', '-threads', '1', '-preset', 'veryfast', '-x264-params', 'rc-lookahead=10', '-crf', '23', '-c:a', 'aac', '-b:a', '64k', '-shortest', '-movflags', '+faststart', out], { timeout: 180000 }, e => e ? reject(e) : resolve()));
    return fs.readFileSync(out);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

module.exports = { renderImage, renderVideo, svg };
