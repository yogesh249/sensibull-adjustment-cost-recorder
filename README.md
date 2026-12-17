# Sensibull Adjustment Cost Recorder

A Chrome extension (Manifest V3) that records and tracks the cumulative cost of options position adjustments, per expiry, on Sensibull. Everything is stored locally in your browser. The extension makes no network requests.

Works on `app.sensibull.com`, `sensibull.com` and `web.sensibull.com`.

## Features

- **Record Adjustment** button injected into the Greeks section of the page
- Pick an expiry (auto-detected from the page, or typed manually), enter the cost, and mark it **Compulsory** or **Optional**
- **Adjustment History** table per expiry with date and time, cost, type and a delete button
- Summary pills showing the **total cost** and **number of adjustments** for the selected expiry
- **Rename** an expiry key (merges records if the new name already exists)
- Costs shown in Indian format (`en-IN`) with a rupee sign. Negative costs are red and positive costs are green.
- Data persists across page loads and SPA navigation

## Installation

1. Download and unzip `sensibull-adjustment-cost-recorder.zip`.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the unzipped `sensibull-adjustment-cost-recorder` folder.
5. Open (or refresh) a Sensibull page.

After any code change, click the reload icon on the extension card and refresh the Sensibull tab.

## Usage

### Record an adjustment

1. Open a position page on Sensibull. A blue **Record Adjustment** button appears in the Greeks section.
2. Click it. A modal opens.
3. Choose the **Expiry** from the dropdown. It is scanned live from the page, sorted by how often each expiry appears. If nothing is detected, or the expiry you want is missing, choose **Other (type manually)** and type it, for example `26 Dec`.
4. Enter the **Cost**. Use a negative number for money paid and a positive number for money received, for example `-1500` or `2000`.
5. Select the **Type**: Compulsory (blue) or Optional (green).
6. Click **Save**, or press **Enter** in the cost field.

Press **Esc**, click **Cancel**, or click outside the card to close the modal without saving.

### View history

The **Adjustment History** table appears below the button once at least one record exists.

- Use the expiry dropdown in the header to switch between expiries.
- Rows are sorted newest first. The `#` column counts from 1 (oldest) upward, so row 1 is the oldest adjustment, shown at the bottom.
- Click **x** on a row to delete that record. Deleting the last record for an expiry removes the expiry entirely.

### Rename an expiry

Select the expiry in the history header and click **Rename**. Enter the new name in the prompt. If the new name already exists, the records are merged. There is no warning about the merge.

## Data storage

- Stored in `chrome.storage.local` under the key `adj_cost_records_v1`.
- Structure: an object keyed by expiry string (for example `"15 Dec"`), each value an array of records:

```json
{
  "15 Dec": [
    { "id": 1765987200000, "datetime": "2026-12-17T16:00:00.000Z", "cost": -1500, "type": "Compulsory" }
  ]
}
```

- Storage errors (for example, quota exceeded) are not reported to the user.

## Files

| File | Purpose |
|---|---|
| `manifest.json` | MV3 manifest: `storage` permission, three Sensibull host patterns, one content script at `document_idle` |
| `content.js` | Main script: storage, expiry detection, UI injection, modal, table, toast, SPA handling |
| `styles.css` | Styles for all injected elements |
| `debug.js` | Developer-only DevTools console snippet. It is not loaded by the manifest. |

## How it works

- The script finds the Greeks section (a leaf element reading "Greeks", then the nearest ancestor containing Delta, Theta, Gamma and Vega, with a fallback to the smallest block containing all five of Delta, Theta, Gamma, Vega and Decay) and injects its UI there.
- A `MutationObserver` re-injects the UI if the SPA removes it. A 500 ms poll detects URL changes and re-injects after an 800 ms delay.

## Troubleshooting

- **Button doesn't appear:** the Greeks section may not have loaded, or Sensibull's markup changed. Paste `debug.js` into the DevTools console to see which anchor candidates are found and whether the extension root was injected.
- **Expiry dropdown is empty:** use **Other (type manually)**.
- **Changes not showing after an update:** reload the extension at `chrome://extensions`, then refresh the Sensibull tab.

## Known limitations

- Renaming into an existing expiry merges records silently.
- The 800 ms re-injection delay after URL changes is tuned to Sensibull's current render timing and may need adjusting if the site changes.
- Detected expiries come from whatever is on the live page and can differ from the expiries already in your history.
