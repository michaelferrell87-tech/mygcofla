import type { NextConfig } from "next";

const config: NextConfig = {
  // PGlite is only for local runs and tests; keep it out of the server bundle's tracing surprises.
  serverExternalPackages: ["@electric-sql/pglite"],
};

export default config;
