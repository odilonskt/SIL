const nextJest = require("next/jest.js");

const createJestConfig = nextJest({ dir: "./" });

/** @type {import('jest').Config} */
const config = {
  testEnvironment: "jsdom",
  // shortcut: 2 workers (padrão = núcleos - 1, são 11 aqui) pra não esgotar a RAM do PC de dev;
  // em máquina grande use --maxWorkers=N.
  maxWorkers: 2,
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
  testPathIgnorePatterns: ["<rootDir>/.next/", "<rootDir>/node_modules/"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
  },
};

// next/jest ignora todo node_modules; next-intl/use-intl sao ESM puro e precisam de transform.
module.exports = async () => {
  const resolved = await createJestConfig(config)();
  resolved.transformIgnorePatterns = [
    "/node_modules/(?!(next-intl|use-intl|intl-messageformat|@formatjs)/)",
    "^.+\\.module\\.(css|sass|scss)$",
  ];
  return resolved;
};
