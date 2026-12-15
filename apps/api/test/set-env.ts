// Runs in every test worker: load .env.test so nothing can touch the dev database.
import { config } from 'dotenv';
import { resolve } from 'path';

process.env.NODE_ENV = 'test';
config({ path: resolve(__dirname, '../.env.test'), override: true });
