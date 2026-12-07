import 'dotenv/config';
import { parseEnv, type AppConfig } from './env.schema';

function load(): AppConfig {
  try {
    return parseEnv(process.env);
  } catch (err) {
    // Fail fast with a readable message; nothing sensitive is printed.
    console.error(err instanceof Error ? err.message : err);
    console.error('\nCopy .env.example to .env and fill in the missing values.');
    process.exit(1);
  }
}

export const env: AppConfig = load();
