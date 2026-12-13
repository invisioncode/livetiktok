import { spawn } from "node:child_process";

const isLan = process.argv.includes("--lan");
const hostMode = isLan ? "--lan" : "--localhost";

const env = {
  ...process.env,
  EXPO_PUBLIC_APP_ENV: "development",
  EXPO_PUBLIC_UI_PREVIEW: "true",
};

console.log(
  `Starting LiveTikTok Mobile UI Preview (${isLan ? "LAN mode" : "http://localhost:8081"}) with Demo Mode enabled...`,
);

const command = process.platform === "win32" ? "cmd.exe" : "npx";
const args =
  process.platform === "win32"
    ? ["/c", "npx", "expo", "start", "--web", hostMode]
    : ["expo", "start", "--web", hostMode];

const child = spawn(command, args, {
  env,
  stdio: "inherit",
});

child.on("exit", (code) => {
  process.exit(code ?? 0);
});
