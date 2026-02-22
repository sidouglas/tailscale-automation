const puppeteer = require("puppeteer");
const { exec } = require("child_process");

// ===== CONFIG =====
const CONFIG = {
  email: "simon.douglas@streem.com.au",
  password: process.argv[2], // Load from CLI argument
  headless: true, // Set to true after testing
};

if (!CONFIG.password) {
  console.error("Usage: node tailscale.js <password>");
  process.exit(1);
}

(async () => {
  // 1. Launch Puppeteer's Chrome
  const browser = await puppeteer.launch({
    headless: CONFIG.headless,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });
  const page = await browser.newPage();

  // 2. Spawn `tailscale up` process to get the auth URL
  const { spawn } = require("child_process");
  console.log("Starting tailscale up...");
  // Use spawn to stream output instead of waiting for exit
  // Added --qr to suppress default browser opening on some platforms
  const tailscaleProcess = spawn(
    "tailscale",
    ["up", "--force-reauth", "--accept-routes", "--json", "--qr"],
    {
      env: { ...process.env, TS_NO_BROWSER: "1", BROWSER: "none" },
    },
  );

  let authUrlCaptured = false;

  tailscaleProcess.stdout.on("data", (data) => {
    const output = data.toString();
    // console.log("Tailscale Output Chunk:", output); // Debug log

    // Look for AuthURL in the JSON output
    // The output might be a single JSON object or multiple chunks
    // We use a regex to find AuthURL safely even if JSON is partial or malformed in chunks
    const match = output.match(/"AuthURL"\s*:\s*"([^"]+)"/);
    if (match && match[1]) {
      const authUrl = match[1];
      if (!authUrlCaptured) {
        console.log("Captured Auth URL:", authUrl);
        authUrlCaptured = true;
        handleLogin(authUrl);
      }
    }
  });

  tailscaleProcess.stderr.on("data", (data) => {
    // console.error("Tailscale Stderr:", data.toString());
  });

  tailscaleProcess.on("close", (code) => {
    console.log(`Tailscale process exited with code ${code}`);
    if (!authUrlCaptured && code !== 0) {
      console.error("Tailscale exited without providing AuthURL (or failed).");
      browser.close();
    }
  });

  async function handleLogin(url) {
    try {
      console.log("Navigating to auth URL...");
      await page.goto(url, { waitUntil: "networkidle2" });

      // --- SSO Automation (Google Example) ---

      // Check if we need to click "Sign in with Google" on Tailscale's page
      try {
        // Wait a bit for the page to settle
        await new Promise((r) => setTimeout(r, 2000));

        // Look for "Sign in with Google" button
        const googleButtonHandle = await page.evaluateHandle(() => {
          const buttons = Array.from(document.querySelectorAll("button"));
          return buttons.find((b) =>
            b.innerText.includes("Sign in with Google"),
          );
        });

        if (googleButtonHandle && googleButtonHandle.asElement()) {
          console.log("Clicking 'Sign in with Google'...");
          await googleButtonHandle.click();
          await page.waitForNavigation({ waitUntil: "networkidle2" });
        }
      } catch (e) {
        console.log(
          "Could not find/click Google button, assuming direct redirect or different flow.",
        );
      }

      // Enter email
      console.log("Waiting for email input...");
      try {
        await page.waitForSelector('input[type="email"]', { timeout: 15000 });
        await page.type('input[type="email"]', CONFIG.email);
        console.log("Email entered, waiting before submitting...");

        // Add delay to ensure UI is ready
        await new Promise((r) => setTimeout(r, 2000));

        console.log("Attempting to submit email...");

        // Try pressing Enter
        await page.keyboard.press("Enter");

        // Look for the "Next" button by text content using XPath
        try {
          // Wait a moment for Enter to potentially work
          await new Promise((r) => setTimeout(r, 1000));

          // In newer Puppeteer versions, $x is removed or moved. Use waitForSelector with specific text or evaluate
          const nextButtonHandle = await page.evaluateHandle(() => {
            const buttons = Array.from(document.querySelectorAll("button"));
            return buttons.find((b) => b.innerText.includes("Next"));
          });

          if (nextButtonHandle && nextButtonHandle.asElement()) {
            console.log("Found Next button by text, clicking it...");
            await nextButtonHandle.click();
          }
        } catch (e) {
            // Ignore execution context errors (navigation happened)
            if (!e.message.includes("Execution context was destroyed")) {
               console.log("Error trying to click Next button:", e);
            }
        }
      } catch (e) {
        console.log(
          "Email input not found (or already filled?), checking for password...",
        );
      }

      // Wait for password field
      console.log("Waiting for password input...");
      // Increase timeout and wait for email input to potentially disappear or password to appear
      try {
        await page.waitForSelector('input[type="password"]', {
          visible: true,
          timeout: 30000,
        });
      } catch (e) {
        console.log(
          "Password input not found by selector. Dumping HTML for debug...",
        );
        const html = await page.content();
        // console.log(html); // Too large, maybe check for specific elements

        // Try to click "Next" again?
        const nextButtonHandle = await page.evaluateHandle(() => {
          const buttons = Array.from(document.querySelectorAll("button"));
          return buttons.find((b) => b.innerText.includes("Next"));
        });

        if (nextButtonHandle && nextButtonHandle.asElement()) {
          console.log("Found Next button again, clicking it...");
          await nextButtonHandle.click();
          await page.waitForSelector('input[type="password"]', {
            visible: true,
            timeout: 10000,
          });
        } else {
          throw e;
        }
      }

      // Small delay to ensure animation/transition is done
      await new Promise((r) => setTimeout(r, 1000));

      await page.type('input[type="password"]', CONFIG.password);
      console.log("Password entered, clicking Next...");

      await page.keyboard.press("Enter");

      // Wait for Tailscale to authorize
      console.log("Waiting for final navigation (including potential 2FA)...");

      // Wait for success indication
      try {
        // Wait for success message or redirect
        // Increased timeout to 90s to account for 2FA manual entry
        await page.waitForFunction(
          () =>
            document.body.innerText.includes("Successful") ||
            document.body.innerText.includes("Authenticated"),
          { timeout: 90000 },
        );
        console.log("✅ Tailscale login successful!");
      } catch (e) {
        console.log("⚠️ Login finished, check status manually.");
      }
    } catch (err) {
      console.error("❌ Login failed:", err);
      await page.screenshot({ path: "error.png" });
    } finally {
      console.log("Closing browser...");
      await browser.close();
      
      // Ensure we exit the process, as the tailscale spawn might keep the event loop alive
      // if it hasn't exited yet.
      if (tailscaleProcess && !tailscaleProcess.killed) {
          console.log("Killing tailscale process listener...");
          tailscaleProcess.kill();
      }
      process.exit(0);
    }
  }
})();
