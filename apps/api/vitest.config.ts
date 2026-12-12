import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          ENVIRONMENT: "test",
          SFU_APP_ID: "test-sfu-app",
          SFU_APP_SECRET: "test-sfu-secret-never-leak",
          TURN_KEY_ID: "test-turn-key",
          TURN_KEY_API_TOKEN: "test-turn-secret-never-leak",
          JWT_SECRET: "test-jwt-secret-32-bytes-minimum!!",
          ROOM_TOKEN_SECRET: "test-room-secret-32-bytes-minimum!",
        },
      },
    }),
  ],
});
