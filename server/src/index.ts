import { createApp } from './app.js';

async function main(): Promise<void> {
  const { app, ctx } = await createApp();

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down gracefully...`);
    try {
      await app.close();
      process.exit(0);
    } catch (err) {
      app.log.error(err);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await app.listen({
    port: ctx.config.port,
    host: ctx.config.host,
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
