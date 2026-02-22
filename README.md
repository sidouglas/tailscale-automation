# Tailscale Re-authentication Automation

This project automates the process of re-authenticating the Tailscale CLI using Puppeteer to handle the Google SSO login flow. It is designed to run in environments where API keys are not available and manual browser interaction is not desired or possible (e.g., CI/CD, headless servers).

## Features

- **Automated Login**: Uses Puppeteer to navigate the Tailscale auth URL and sign in with Google.
- **Browser Suppression**: Prevents `tailscale up` from opening the default system browser.
- **Robust Handling**:
  - Streams `tailscale` output to capture the Auth URL immediately.
  - Handles Google's login flow, including email and password entry.
  - Includes retry logic for UI elements.
  - extended timeouts (90s) to allow for manual 2FA if required.
- **Headless**: Runs a visible Chrome instance by default for debugging/2FA, but can be configured for headless mode.

## Prerequisites

- **Node.js**: v14 or higher.
- **Tailscale CLI**: Must be installed and available in the system PATH.
- **Google Account**: Credentials for the account used to authenticate Tailscale.

## Installation

1. Clone the repository (or navigate to the directory).
2. Install dependencies:

```bash
npm install
```

## Usage

Run the script with your Google account password as a command-line argument:

```bash
node tailscale.js "your-password-here"
```

### Configuration

The script uses a hardcoded email address in `tailscale.js`:
```javascript
const CONFIG = {
  email: "simon.douglas@streem.com.au",
  // ...
};
```
Modify this line to match your user account.

## How It Works

1. **Spawns Tailscale**: Runs `tailscale up --force-reauth --json --qr` in the background.
2. **Captures URL**: Listens to the process output for the authentication URL.
3. **Launches Browser**: Opens a Puppeteer-controlled Chrome instance.
4. **Navigates**: Goes to the auth URL and automates the Google sign-in process.
5. **Waits for Success**: Monitors the page for a successful login message before closing.

## Troubleshooting

- **Login Fails**: Check `error.png` in the project directory for a screenshot of the failure state.
- **Timeouts**: If 2FA takes longer than 90 seconds, increase the timeout in `tailscale.js`.
