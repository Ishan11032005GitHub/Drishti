FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:24-bookworm-slim
ENV NODE_ENV=production PORT=8081
WORKDIR /app
RUN useradd --system --uid 10001 --create-home jeevaniti
COPY --from=dependencies /app/node_modules ./node_modules
COPY --chown=jeevaniti:jeevaniti package.json server.js index.html app.js prediction-evidence.js astrologer-intent.js birth-parser.js device-vault.js mode-bridge.js chat-format.js report.js match.html match.js knowledge.js consultation-policy.js styles.css jeevaniti-theme.css jeevaniti-ui.js  live-voice.js live-mic-worklet.js live-voice.css live-init.js video-call.js talking-face.js ./
COPY --chown=jeevaniti:jeevaniti src ./src
COPY --chown=jeevaniti:jeevaniti faces ./faces
COPY --chown=jeevaniti:jeevaniti migrations ./migrations
COPY --chown=jeevaniti:jeevaniti scripts ./scripts
USER jeevaniti
EXPOSE 8081
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8081)+'/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node","server.js"]
