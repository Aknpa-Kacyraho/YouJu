import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const gameLogicFiles = [
  "src/games/**/definition.ts",
  "src/games/**/rules/**/*.ts",
  "src/games/**/projection.ts",
];

const gameBoundary = {
  files: gameLogicFiles,
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            group: [
              "next/*",
              "react",
              "react-dom",
              "@prisma/*",
              "@/platform/*",
              "@/app/*",
            ],
            message:
              "游戏逻辑必须保持纯领域：不得依赖 Next/React/Prisma/platform/app。",
          },
        ],
      },
    ],
    "no-restricted-properties": [
      "error",
      {
        object: "Math",
        property: "random",
        message: "游戏随机必须使用注入的 seed/RNG，保证可复现。",
      },
      {
        object: "Date",
        property: "now",
        message: "游戏时间必须由平台注入，禁止直接读取系统时间。",
      },
    ],
  },
};

const platformBoundary = {
  files: ["src/platform/**/*.ts", "src/app/api/**/*.ts"],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            group: ["@/games/cipher/*", "@/games/archipelago/*"],
            message:
              "平台只能通过 games/registry 与 games/contract 访问具体游戏。",
          },
        ],
      },
    ],
  },
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  gameBoundary,
  platformBoundary,
  globalIgnores([
    ".next/**",
    ".tmp/**",
    ".worktrees/**",
    "releases/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "src/generated/**",
    "coverage/**",
    "apps/starfall-guild/**",
    "apps/starfall-server/**",
    "deploy/starfall/package/dist/**",
  ]),
]);

export default eslintConfig;
