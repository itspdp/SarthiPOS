# SarthiPOS — Smart Multi-Store POS & Inventory Web App

**Live Demo:** [https://itspdp.github.io/SarthiPOS/](https://itspdp.github.io/SarthiPOS/)

SarthiPOS is a lightweight, zero-framework, mobile-first Point-of-Sale (POS), Inventory, Udhaar Khata, and Vector PDF Billing web application built with **HTML5, CSS3 (Material 3 Expressive), Vanilla JavaScript (ES6+)**, and **Firebase (Auth + Firestore)**. Designed for local Indian retail shops with full **English & Hindi (हिन्दी)** bilingual support, offline-ready PWA caching, and free-tier Firestore efficiency.

---

## Quick Test Guide (Try Live in 2 Minutes)

Test the live app immediately at **[https://itspdp.github.io/SarthiPOS/](https://itspdp.github.io/SarthiPOS/)**:

1. **Create a Test Store**
   - Open [https://itspdp.github.io/SarthiPOS/](https://itspdp.github.io/SarthiPOS/) on your phone or desktop browser.
   - Switch between **English** and **हिन्दी** anytime using the language button, or change **Light/Dark Theme** and **Text Size (Small / Medium / Large)** via the palette / `⋮` menu.
   - Select **Create Store** (Email & Password) or **Continue with Google**.
   - Enter a test shop name (e.g., *Gupta General Store*) and pick either a **built-in shop preset** (*Kirana*, *Stationery*, *Readymade Clothes*, *Custom*) or a **pre-made module** (*Medical / Pharmacy*, *Mobile & Accessories*) to auto-load categories and starter items.

2. **Add or Restock Inventory (`Manage` / `Home`)**
   - If you picked a pre-made module, starter items load with `0` stock—tap **`+ Stock`** on **Home** to quickly add opening stock.
   - Open the **`Manage`** tab and tap **`Add Item`** to test MRP, optional Purchase Cost (for profit calculation), Minimum Selling Price, Auto-Discount, optional **Barcode / SKU** (with camera **Scan**), or **`+ Unit`** to add custom units (e.g., `dozen`, `tray`, `meter`).

3. **Create a Bill (`POS`)**
   - Tap any item card to add it to the cart (or tap **`Scan`** / use a USB scanner in the search bar).
   - Tap **`+ Misc / Service`** to bill one-time charges or loose items without adding them to inventory.
   - Test per-item or overall bill discounts (`%` or `₹`), single-discount vs. stacked-discount warnings, and Minimum Selling Price alerts.
   - Choose **Cash**, **UPI**, **Card**, or **Udhaar**, enter optional customer details, and tap **`Complete Sale`**.

4. **Share, Print & Export Invoices**
   - In the **Bill Ready** modal, preview the invoice and test **Download PDF** (crisp selectable-text Unicode vector PDF with Devanagari support), **Share PDF on WhatsApp**, **Send Text on WhatsApp**, or **Print**.
   - Switch between **A5 Standard**, **80mm Thermal Roll**, and **58mm Thermal Roll** in **Settings → Invoice PDF & POS Preferences**.

5. **Test Reports, Udhaar Khata & Backups (`Home`)**
   - Switch between **Day** and **Month** reports and tap **Report PDF** or **Sales CSV** (includes Bill Ledger + Item-Wise Breakdown).
   - Tap **Udhaar Khata** (or the **Udhaar** row inside Payment Split) to view customer-wise credit dues, record **Partial / Full Payments**, or send a one-tap **WhatsApp Reminder**.
   - Test **Edit** (preserves original historical prices unless you click *Refresh to Today's Prices*) and **Void** on any bill in the Bills Log.

6. **Explore Settings & Modules (`Settings`)**
   - Expand/collapse the settings cards to customize store details, Smart (`GP-DDMMYYYY-HHMMSS`) vs. Sequential (`GP-1001`) bill numbers, Quick Discount `%` presets, WhatsApp app preference (*Ask / WhatsApp / WA Business*), `.json` Shop Modules import/export, or Danger Zone reset.

---

## Core Features

| Category | Capabilities |
| :--- | :--- |
| **Billing & POS** | Tap-to-add catalog, decimal quantities (`0.5 kg`), `+ Misc / Service` items, per-item & overall bill discounts (`%`/`₹`), double-discount & below-minimum-price alerts, historical price lock when editing past bills. |
| **PDF & Thermal Print** | Pure-text vector PDFs via `pdfmake` with embedded Noto Sans & Noto Sans Devanagari fonts, **A5 Standard**, **80mm**, and **58mm** thermal receipt modes, plus one-tap WhatsApp PDF & Text sharing. |
| **Udhaar Khata** | Customer-grouped credit ledger, partial & full installment payments (Cash/UPI/Card), remaining balance shown on bills & receipts, and one-tap WhatsApp payment reminders with UPI ID. |
| **Inventory & Barcodes** | Groups & subgroups manager (with safe delete/move & orphan recovery), custom units, stock alerts, quick restock, optional SKU/barcode field, native camera `BarcodeDetector` scanner, and USB scanner support. |
| **Reports & Backups** | Day/Month KPI dashboard (Sales, Est. Profit, Bills/Units, Payment Split, Stock Alerts), Vector Report PDF, Excel-safe Inventory CSV & detailed Sales CSV, plus a gentle 3-day CSV backup reminder banner. |
| **Shop Modules (`.json`)** | Pre-made shop packs selectable at Sign-Up or Settings, custom `.json` upload (Merge or Replace), and one-click export of any store as a reusable module. |
| **Reliability & PWA** | Atomic Firestore `runTransaction()` for sequential numbering, voids, and Udhaar settlement; in-memory delta updates to save Firestore free-tier reads; device clock sanity warning; installable PWA with Service Worker offline cache. |
| **Multi-Store & Admin** | Strict per-store Firestore isolation plus an optional read-only **Superadmin Portal** to inspect stores, export reports/CSVs/modules, and view bills. |
| **Roadmap** | Item-wise GST tax slabs (`0%`–`28%`), HSN codes, and CGST/SGST tax invoice breakdowns (*Coming Soon — teased in Settings*). |

---

## Repository Structure

    SarthiPOS/
    ├── index.html                    # Single-page app shell, views, modals & popovers
    ├── styles.css                    # Material 3 Expressive theme (Light/Dark + Small/Med/Large text)
    ├── app.js                        # Core POS, inventory, Khata, transactions, barcode & admin logic
    ├── invoice.js                    # HTML, WhatsApp Text, A5 & 58mm/80mm Thermal Vector PDF engine
    ├── i18n.js                       # Full English & Hindi (हिन्दी) dictionary
    ├── presets.js                    # Built-in starter shop presets (Kirana, Stationery, Clothes, Custom)
    ├── firebase.js                   # Firebase project config & offline persistence initialization
    ├── firestore.rules               # Per-store security rules + single Superadmin read access
    ├── manifest.json                 # PWA web app manifest (Add to Home Screen)
    ├── sw.js                         # Service Worker (Network-First app shell + Cache-First fonts/PDF)
    └── modules/
        ├── index.json                # Online pre-made shop modules catalog
        ├── medical-store.json        # Sample Medical / Pharmacy module
        └── mobile-accessories.json   # Sample Mobile & Accessories module

---

## Complete Setup Guide (Self-Hosting on Firebase + GitHub Pages)

### Step 1: Clone or Fork the Repository

1. Fork this repository on GitHub (or download the files and push them to a new public repository such as `SarthiPOS`).
2. Keep all files in the repository root so relative imports (`./app.js`, `./modules/index.json`, `./sw.js`) resolve cleanly.

### Step 2: Create a Firebase Project

1. Go to the [Firebase Console](https://console.firebase.google.com/) and click **Add project**.
2. Enter a project name (e.g., `sarthipos`) and finish setup on the free **Spark Plan**.
3. Under **Project Settings → Your apps**, click the **Web (`</>`)** icon, register an app, and copy the `firebaseConfig` object.

### Step 3: Enable Firebase Authentication

1. In Firebase Console, open **Build → Authentication → Get started**.
2. Open the **Sign-in method** tab and enable:
   - **Email/Password**
   - **Google** (select a project support email and save)
3. Open **Authentication → Settings → Authorized domains** and add your GitHub Pages domain:

    <your-username>.github.io

*(For local testing, `localhost` and `127.0.0.1` are authorized by default.)*

### Step 4: Set Up Cloud Firestore & Security Rules

1. Open **Build → Firestore Database → Create database**.
2. Choose your closest region (e.g., `asia-south1 (Mumbai)`) and start in **Production mode**.
3. Open the **Rules** tab, paste the following rules (replace `PASTE_SUPERADMIN_UID_HERE` with your admin user's Firebase UID if you want Superadmin access), and click **Publish**:

    rules_version = '2';
    service cloud.firestore {
      match /databases/{database}/documents {
        function isSuperAdmin() {
          return request.auth != null && request.auth.uid == "PASTE_SUPERADMIN_UID_HERE";
        }

        // Store directory index (used by Superadmin Portal)
        match /stores/{userId} {
          allow read: if request.auth != null && (request.auth.uid == userId || isSuperAdmin());
          allow write: if request.auth != null && request.auth.uid == userId;

          // All store subcollections: meta, items, sales, dailyReports
          match /{document=**} {
            allow read: if request.auth != null && (request.auth.uid == userId || isSuperAdmin());
            allow write: if request.auth != null && request.auth.uid == userId;
          }
        }
      }
    }

*(No composite Firestore indexes are required—all date and Udhaar queries use single-field indexes automatically created by Firestore.)*

### Step 5: Configure `firebase.js`

Open `firebase.js` and replace the `firebaseConfig` values with your own Firebase Web App credentials:

    const firebaseConfig = {
      apiKey: "PASTE_YOUR_API_KEY",
      authDomain: "PASTE_YOUR_PROJECT.firebaseapp.com",
      projectId: "PASTE_YOUR_PROJECT_ID",
      storageBucket: "PASTE_YOUR_PROJECT.firebasestorage.app",
      messagingSenderId: "PASTE_YOUR_SENDER_ID",
      appId: "PASTE_YOUR_APP_ID"
    };

### Step 6: Configure Superadmin & Support Details in `app.js`

Open `app.js` near the top and update these two blocks:

    // Paste the ONE Superadmin User UID from Firebase Console -> Authentication -> Users
    // (Must match the exact UID in firestore.rules; leave placeholder to disable Admin tab)
    const SUPERADMIN_UID = "PASTE_SUPERADMIN_UID_HERE";

    // Help? Popover support contact details
    const SUPPORT_CONTACT = {
      phone: "+919999999999",
      whatsapp: "919999999999",
      email: "support@yourdomain.in",
      name: "SarthiPOS Support"
    };

Also update the static fallback `href` attributes on `#support-call-link` and `#support-email-link` in `index.html` if desired.

### Step 7: Deploy to GitHub Pages

1. Commit and push all files to your GitHub repository's `main` branch.
2. Go to **Repository Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, pick **`main`** and **`/ (root)`**, then click **Save**.
4. Wait 1–2 minutes for GitHub Pages to publish at `https://<your-username>.github.io/<repo-name>/`.
5. On Android Chrome or desktop Chrome/Edge, tap **Install App / Add to Home Screen** to use SarthiPOS as a standalone PWA.

---

## Running Locally for Development

Because SarthiPOS uses ES Modules (`type="module"`) and a Service Worker, do **not** open `index.html` directly via `file://`. Serve it over a local HTTP server:

    # Option 1: Python 3
    python3 -m http.server 8080

    # Option 2: Node.js (npx)
    npx serve .

Then visit `http://localhost:8080`.

---

## Adding Custom Pre-Made Shop Modules

Any module listed in `modules/index.json` automatically appears inside **Choose Your Shop Type** (on Sign-Up, Google Setup, and empty-store Settings) as well as in **Settings → Shop-Type Modules**.

1. Export any configured store from **Settings → Export My Store as Module** (or from Superadmin Inspector).
2. Save the `.json` file inside the `modules/` folder (e.g., `modules/hardware-store.json`).
3. Register it inside `modules/index.json`:

    {
      "modules": [
        {
          "id": "hardware-store",
          "file": "hardware-store.json",
          "icon": "hardware",
          "name": { "en": "Hardware & Tools", "hi": "हार्डवेयर और टूल्स" },
          "desc": { "en": "Fasteners, plumbing, paints & electricals", "hi": "नट-बोल्ट, प्लंबिंग, पेंट और बिजली सामान" },
          "itemCount": 25,
          "groupCount": 5
        }
      ]
    }

---

## Firestore Data Model

    stores/
    └── {uid}                         # Directory index doc (shopName, shopType, ownerEmail, moduleId)
        ├── meta/
        │   ├── profile               # Store name, type, units[], size options, customIcon
        │   ├── taxonomy              # { groups: { "Group": ["Sub1", "Sub2"] } }
        │   └── invoiceConfig         # Header info, invoiceNoMode, paperSize, toggles, nextInvoiceNo
        ├── items/{itemId}            # name, sku, group, subgroup, price, costPrice, minPrice, stock, unit
        ├── sales/{saleId}            # invoiceNo, date, items[], discounts, total, paymentMode, partialPayments[]
        └── dailyReports/{YYYY-MM-DD} # revenue, orders, cash, upi, card, udhaar, unitsSold, profit

---

## Troubleshooting

- **Google Sign-In fails on GitHub Pages:** Ensure `<your-username>.github.io` is added under **Firebase Console → Authentication → Settings → Authorized domains** and Google sign-in is enabled.
- **Superadmin tab is hidden or shows Permission Denied:** Verify that the exact Firebase User UID is pasted in both `app.js` (`SUPERADMIN_UID`) and `firestore.rules`, and that rules are published.
- **Old UI appears after pushing an update:** Because `sw.js` caches static assets for offline reliability, hard-refresh once (`Ctrl+Shift+R` or reload twice on mobile) after deploying a new version, or bump `CACHE_NAME` inside `sw.js`.
- **Camera Barcode Scanner says unsupported:** Native `BarcodeDetector` works on Chrome/Edge on Android and supported desktop browsers. On unsupported browsers, the POS Search box still supports instant **Enter-to-add** with any USB/Bluetooth barcode scanner.
