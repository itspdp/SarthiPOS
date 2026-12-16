# SarthiPOS — Multi-Store POS & Inventory App

Zero-build, 100% free-tier POS and Inventory Management web app running on **GitHub Pages** + **Firebase (Spark Plan)**.

## Files Included (Extract all 3 ZIPs into the same folder)
- **Part 1 (`SarthiPOS-Part1-Core-UI.zip`):** `index.html`, `styles.css`
- **Part 2 (`SarthiPOS-Part2-Config-Data.zip`):** `firebase.js`, `presets.js`, `i18n.js`
- **Part 3 (`SarthiPOS-Part3-Logic-Docs.zip`):** `invoice.js`, `app.js`, `firestore.rules`, `README.md`

## Quick Deployment Guide

### 1. Firebase Setup (Spark Free Plan)
1. Go to https://console.firebase.google.com/ and create a project (e.g., `sarthipos`).
2. **Authentication:** Build -> Authentication -> Get Started -> Enable **Email/Password**.
3. **Cloud Firestore:** Build -> Firestore Database -> Create Database -> Choose nearest region (e.g., `asia-south1`) -> Start in **Production mode**.
4. **Security Rules:** Copy the contents of `firestore.rules` into Firestore -> Rules -> **Publish**.
5. **Web Config:** Project Settings -> Your Apps -> Add Web App (`</>`) -> Copy `firebaseConfig` and paste it inside `firebase.js`.
6. **Authorize GitHub Pages Domain:** Authentication -> Settings -> Authorized domains -> Add `<your-username>.github.io`.

### 2. GitHub Pages Setup
1. Create a public GitHub repository (e.g., `sarthipos`).
2. Extract all 3 ZIP files into one folder and upload all files (`index.html`, `styles.css`, `firebase.js`, `presets.js`, `i18n.js`, `invoice.js`, `app.js`) to the root of the repository.
3. Go to Repository **Settings -> Pages -> Source: Deploy from a branch (`main`, `/ (root)`) -> Save**.
4. Open `https://<your-username>.github.io/sarthipos/`.
