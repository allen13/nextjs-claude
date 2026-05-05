/**
 * Side-effect import: loads .env.local before any test module reads
 * process.env. Imported as `import "./env"` from test files so Biome's
 * import organizer keeps it at the top of the file.
 */
import { config } from "dotenv";

config({ path: ".env.local" });
