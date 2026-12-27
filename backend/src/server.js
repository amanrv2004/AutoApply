import { createApp } from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { env, isGeminiConfigured, isGmailConfigured } from './config/env.js';

const app = createApp();

// Export Express app directly for Vercel Serverless Functions
export default app;

async function start() {
  try {
    await connectDB();
  } catch (err) {
    console.error('[DB] Initial MongoDB connection failed:', err?.message || err);
    console.error(
      '[DB] Make sure MongoDB is running and MONGODB_URI in backend/.env is correct.'
    );
    process.exit(1);
  }

  const server = app.listen(env.port, () => {
    console.log(`[Server] AutoApply AI API listening on http://localhost:${env.port}`);
    console.log(`[Config] Gemini API: ${isGeminiConfigured() ? `configured (${env.geminiModel})` : 'NOT configured (add GEMINI_API_KEY)'}`);
    console.log(`[Config] Gmail OAuth: ${isGmailConfigured() ? 'configured' : 'NOT configured (add GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET)'}`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `[Server] Port ${env.port} is already in use (on macOS, AirPlay Receiver often uses port 5000). Set PORT=5001 in backend/.env and restart.`
      );
    } else {
      console.error('[Server] Server error:', err?.message || err);
    }
    process.exit(1);
  });

  const shutdown = async (signal) => {
    console.log(`\n[Server] Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

// Only bind a listening port when running as a standalone Node server (not on Vercel serverless)
if (!process.env.VERCEL) {
  start();
}
