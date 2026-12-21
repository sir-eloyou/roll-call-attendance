import { chromium } from "playwright-core";

const token = process.env.BROWSERLESS_TOKEN;
if (!token) {
  console.error("BROWSERLESS_TOKEN is not set. Set it in your environment and try again.");
  process.exit(1);
}

const pageUrl = process.argv[2] || "https://www.example.com/";
const endpoint = `wss://production-sfo.browserless.io?token=${encodeURIComponent(token)}`;

async function main() {
  const browser = await chromium.connectOverCDP(endpoint);
  try {
    const context = browser.contexts()[0];
    const page = await context.newPage();
    await page.goto(pageUrl);
    console.log(`Page title: ${await page.title()}`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
