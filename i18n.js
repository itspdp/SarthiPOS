// SarthiPOS Bilingual Dictionary (English & Everyday Shopkeeper Hindi)
// Feel free to edit any Hindi or English phrase below — keys stay the same.

export const DICT = {
  en: {
    // --- Brand & Auth ---
    appTagline: "Simple POS & Inventory for Local Shops",
    configWarningTitle: "Firebase Setup Pending",
    configWarningBody: "Open firebase.js and paste your Firebase project keys to enable login and cloud sync.",
    loginTab: "Login",
    signupTab: "Create Store",
    emailLabel: "Email Address",
    passwordLabel: "Password",
    shopNameLabel: "Shop Name",
    shopNamePlaceholder: "e.g. Sharma Kirana Store",
    selectShopType: "Choose Your Shop Type",
    loginBtn: "Sign In",
    signupBtn: "Create My Store",
    orDivider: "or",
    googleSignInBtn: "Continue with Google",
    googleSetupTitle: "Complete Your Store Setup",
    googleSetupSub: "Pick your shop name and type to load ready-made categories.",
    startStoreBtn: "Start My Store",
    pleaseWait: "Please wait...",
    logout: "Logout",

    // --- Navigation ---
    navHome: "Home",
    navPos: "POS",
    navManage: "Manage",
    navSettings: "Settings",
    navAdmin: "Admin",

    // --- Home: Daily / Monthly Report & KPIs ---
    reportDayMode: "Day",
    reportMonthMode: "Month",
    dayReportTitle: "Daily Report",
    monthReportTitle: "Monthly Report",
    downloadReportPdf: "Report PDF",
    dailyReportTitle: "Daily Sales Report",
    monthlyReportTitle: "Monthly Sales Report",
    reportGeneratedAt: "Generated",
    reportBillsSection: "Bills Summary",
    reportLowStockSection: "Low / Out of Stock Items",
    reportAllStockOk: "All inventory items are adequately stocked.",
    reportColBill: "Bill No.",
    reportColTime: "Date / Time",
    reportColCustomer: "Customer",
    reportColMode: "Mode",
    reportColMrp: "MRP",
    reportColDisc: "Disc",
    reportColNet: "Net",
    reportTotalsLabel: "Period Totals",
    reportPageLabel: "Page",
    reportOfLabel: "of",
    totalSales: "Total Sales",
    billsAndUnits: "Bills & Units",
    paymentSplitTitle: "Payment Split",
    stockAlertsTitle: "Stock Alerts",
    estProfitLabel: "Est. Profit",
    avgBillLabel: "Avg",
    stockValueLabel: "Stock Cost",
    outShort: "Out",
    lowShort: "Low",
    billsWord: "Bills",
    unitsWord: "units",
    itemsWord: "items",
    cash: "Cash",
    upi: "UPI",
    card: "Card",
    udhaar: "Udhaar",
    udhaarPendingTag: "UDHAAR • DUE",
    udhaarPaidTag: "Settled",
    editedTag: "Edited",

    // --- Home: Inventory & Sales Log ---
    liveInventory: "Inventory",
    searchItemsPlaceholder: "Search item name...",
    allGroups: "All Groups",
    allSubgroups: "All Subgroups",
    lowStockOnly: "Low Stock Only",
    inStock: "In Stock",
    outOfStock: "Out of Stock",
    restockBtn: "+ Stock",
    salesLogTitle: "Bills Log",
    noSalesYet: "No bills recorded for this period yet.",
    noItemsYet: "No items found. Add your first item from Manage.",
    viewBill: "Bill / PDF",
    editBillBtn: "Edit",
    markPaidBtn: "Mark Paid",
    voidSale: "Void",

    // --- Udhaar Settlement Modal ---
    settleModalTitle: "Settle Udhaar Bill",
    settleModalSub: "Select how the customer paid this pending bill:",
    confirmSettleBtn: "Confirm Payment",
    toastUdhaarSettled: "Udhaar bill marked as paid!",

    // --- POS & Smart Cart ---
    posCatalog: "Tap Items to Add",
    addMiscBtn: "+ Misc / Service",
    miscModalTitle: "Add Custom / Misc Item",
    miscNameLabel: "Item or Service Name",
    miscNamePlaceholder: "e.g. Fitting Charge, Loose Item",
    miscPriceLabel: "Price (₹)",
    miscQtyLabel: "Qty",
    miscAddConfirm: "Add to Bill",
    miscBadge: "Misc",
    cartTitle: "Current Bill",
    cartEmpty: "Cart is empty. Tap any item or + Misc to start billing.",
    editingBillBanner: "Editing Bill",
    updateBillBtn: "Update Bill",
    cancelEditBtn: "Cancel Edit",
    customerNamePlaceholder: "Customer Name (optional)",
    customerPhonePlaceholder: "WhatsApp No. (10 digits, optional)",
    paymentMode: "Payment Mode",
    grandTotal: "Grand Total",
    completeSaleBtn: "Complete Sale",
    viewCart: "View Bill",
    udhaarPosNote: "Test-mode safety: After saving an Udhaar bill, please download or share its PDF immediately as backup.",
    udhaarModalWarn: "UDHAAR / CREDIT BILL (TEST PHASE): Please download or share this PDF right now so you always have a safe offline copy.",

    // --- Pricing, Discounts & Warnings ---
    priceLabel: "Listing Price / MRP (₹)",
    costPriceLabel: "Purchase / Cost Price (₹, optional)",
    minPriceLabel: "Min Selling Price (₹, optional)",
    autoDiscLabel: "Auto Discount per Item (optional)",
    autoDiscNone: "None",
    autoDiscPercent: "Percent (%)",
    autoDiscAmount: "Flat (₹ / unit)",
    autoDiscValLabel: "Discount Value",
    autoNetPreview: "Auto Net Price",
    minPriceWarnInline: "Below Min Price!",
    costPriceWarnInline: "Below Cost Price (Loss)!",
    minPriceBadge: "Min",
    costPriceBadge: "Cost",
    offWord: "off",
    itemDiscLabel: "Disc",
    overriddenByBillDisc: "Cancelled — overall bill discount active (uncheck below to stack)",
    billDiscountTitle: "Overall Bill Discount",
    cancelItemDiscountsLabel: "Single discount only (cancel item discounts when bill discount is applied)",
    markedTotalLabel: "Marked Total (MRP)",
    totalDiscountLabel: "Total Discount",
    belowMinCartWarn: "Below Min",
    belowMinNet: "Net",
    belowMinBannerTitle: "Minimum price alert!",
    belowMinBannerSuffix: "item(s) priced below minimum selling price.",
    doubleDiscCartWarn: "Double discount applied (Item + Overall Bill)",
    doubleDiscBannerTitle: "Double discount warning!",
    doubleDiscBannerSuffix: "item(s) have both item & overall bill discount.",
    confirmBelowMinSale: "Warning: Some items are below their Minimum Selling Price (after discount).",
    confirmDoubleDiscSale: "Warning: Double discount (Item + Overall Bill discount) is applied on some items.",
    confirmProceedAnyway: "Do you still want to save this bill?",

    // --- Manage Tab ---
    manageItemsTitle: "Manage Items",
    addNewItemBtn: "Add Item",
    groupsManagerTitle: "Groups & Subgroups",
    newGroupPlaceholder: "New Group Name (e.g. Dairy)",
    addGroupBtn: "Add Group",
    newSubgroupPlaceholder: "Add subgroup...",
    exportInventoryCsv: "Inventory CSV",
    exportSalesCsv: "Period Sales CSV",
    editItemTitle: "Edit Item",
    addItemTitle: "Add New Item",
    itemNameLabel: "Item Name",
    groupLabel: "Group",
    subgroupLabel: "Subgroup",
    unitLabel: "Unit",
    sizeTagLabel: "Size / Variant (optional)",
    stockLabel: "Current Stock",
    minStockLabel: "Low Stock Alert At",
    saveBtn: "Save",
    cancelBtn: "Cancel",
    deleteBtn: "Delete",
    restockModalTitle: "Quick Restock",
    addQtyLabel: "Quantity to Add",
    addStockConfirm: "Add Stock",

    // --- Post-Sale Bill Modal & WhatsApp ---
    invoiceReadyTitle: "Bill Ready",
    modalWaPhoneLabel: "Customer WhatsApp No. (10 digits)",
    modalWaPhonePlaceholder: "Enter 10-digit WhatsApp number",
    shareWhatsappBtn: "Share PDF on WhatsApp",
    sendWaTextBtn: "Send Text on WhatsApp",
    downloadPdfBtn: "Download PDF",
    printBillBtn: "Print",
    closeBtn: "Close",
    askWaPhonePrompt: "Please enter the customer's 10-digit WhatsApp number above first.",

    // --- Settings Tab (Profile, Store Type, Modules, Invoice) ---
    settingsTitle: "Store & Invoice Settings",
    settingsSub: "Manage store identity, shop modules, POS discount buttons, and PDF bill layout.",
    storeProfileCardTitle: "Store Type & Quick Setup",
    storeTypeLockedNote: "Store type can only be switched when inventory is empty (0 items). You can still import a Shop Module below.",
    changeStoreTypeBtn: "Apply Selected Store Type",
    toastStoreTypeChanged: "Store type and starter groups updated!",
    modulesCardTitle: "Shop-Type Modules (.json)",
    modulesCardSub: "Import ready-made category & starter item packs, or export your store as a reusable module.",
    uploadModuleBtn: "Upload Module (.json)",
    exportModuleBtn: "Export My Store as Module",
    onlineModulesTitle: "Available Online Modules",
    installModuleBtn: "Install",
    modulePreviewTitle: "Module Ready to Import",
    moduleMergeBtn: "Merge (Keep Existing)",
    moduleReplaceBtn: "Replace Groups (Empty Store)",
    toastModuleImported: "Shop module imported successfully!",
    toastModuleExported: "Store module JSON downloaded!",
    toastModuleInvalid: "Invalid module file. Please upload a valid SarthiPOS .json module.",
    customizeInvoiceTitle: "Invoice PDF & POS Preferences",
    invShopName: "Store Name (shown on Home & Invoice)",
    invTagline: "Tagline / Subtitle",
    invAddress: "Shop Address",
    invPhone: "Phone Number",
    invGstin: "GSTIN / Reg No.",
    invUpi: "UPI ID",
    invPrefix: "Invoice Prefix",
    invNextNo: "Next Bill Number",
    invDiscPresets: "Quick Preset Discount % Buttons (comma separated)",
    invDiscPresetsHint: "Used on POS item & bill discount pills (e.g. 0, 5, 10, 15, 20)",
    invFooter: "Footer / Thank You Note",
    showOnInvoice: "Show / Hide on Invoice",
    toggleTagline: "Tagline",
    toggleAddress: "Address",
    togglePhone: "Phone Number",
    toggleGstin: "GSTIN",
    toggleUpi: "UPI ID",
    toggleCustomer: "Customer Details",
    togglePayment: "Payment Mode",
    toggleDiscounts: "MRP & Discounts",
    toggleFooter: "Footer Note",
    saveInvoiceSettings: "Save Settings",
    testPdfBtn: "Test Preview PDF",
    livePreviewTitle: "Live Invoice Preview",

    // --- Invoice Body Labels ---
    invBillNo: "Bill No.",
    invDate: "Date",
    invCustomer: "Customer",
    invItemCol: "Item",
    invQtyCol: "Qty",
    invMrpCol: "MRP",
    invRateCol: "Rate",
    invDiscCol: "Disc.",
    invAmtCol: "Amount",
    invMarkedTotal: "Marked Price Total (MRP)",
    invItemDiscRow: "Item Discount",
    invBillDiscRow: "Bill Discount",
    invTotalLabel: "Total Payable",
    invYouSaved: "You Saved",
    invPaidVia: "Paid via",
    invPayUpi: "UPI ID",

    // --- Superadmin Portal ---
    adminPortalTitle: "Superadmin Portal",
    adminPortalSub: "Read-only oversight across all registered stores.",
    adminRefreshBtn: "Refresh",
    adminSearchPlaceholder: "Search shop name, email, or type...",
    adminOpenUidPlaceholder: "Open legacy shop by User UID...",
    adminOpenUidBtn: "Open UID",
    adminTotalShops: "Registered Shops",
    adminNoShopsFound: "No shops indexed yet. Shops appear automatically when owners log in or sign up.",
    adminViewStoreBtn: "Inspect Store",
    adminBackToList: "All Shops",
    adminTabBills: "Reports & Bills",
    adminTabInventory: "Inventory",
    adminTabDetails: "Shop Details",
    adminReadOnlyBadge: "Read-Only View",
    adminLoadingStore: "Loading store data...",
    adminStoreNotFound: "No store data found for that UID.",
    adminPermissionDenied: "Superadmin rules not published yet. Update firestore.rules with your UID.",

    // --- Help Dialogs (? Button on Every Tab) ---
    helpTitleHome: "How to Use Home & Reports",
    helpBodyHome: [
      "Switch between Day and Month at the top to view daily or full-month sales, profit, and payment totals.",
      "The Payment Split card lists Cash, UPI, Card, and pending Udhaar line by line.",
      "Tap Stock Alerts (or Low Stock Only) to quickly see items that need restocking, then tap + Stock.",
      "In the Bills Log below, you can view/share any PDF bill, Edit a previous bill, Mark Udhaar as Paid, or Void a bill.",
      "Tap Udhaar Khata to track all pending credit by customer, record partial payments, or send WhatsApp reminders. Tap Report PDF or Sales CSV anytime."
    ],
    helpTitlePos: "How to Make Bills (POS)",
    helpBodyPos: [
      "Tap any item card to add it to the bill. Tap the quantity number inside the cart to type decimals (e.g. 0.5 kg).",
      "Use + Misc / Service to add one-time charges (like fitting, delivery, or loose items) without adding them to inventory.",
      "Discounts default to Single Discount mode. Unchecking it lets you stack discounts, with an automatic warning.",
      "If any item drops below its Minimum Selling Price after discount, SarthiPOS alerts you before saving.",
      "Selecting Udhaar lets you optionally record an Advance / Partial Payment right on the bill (Cash/UPI/Card) — only the remaining balance stays in Udhaar Khata."
    ],
    helpTitleManage: "How to Manage Stock & Groups",
    helpBodyManage: [
      "Tap Add Item to add products with MRP, optional Purchase Cost (for profit tracking), Min Selling Price, and Auto Discount.",
      "Tap the pencil icon on any item card to update price, stock, or delete the item.",
      "Scroll down to Groups & Subgroups to organize items cleanly for faster POS search.",
      "Use Inventory CSV and Period Sales CSV anytime for offline Excel backups."
    ],
    helpTitleSettings: "How to Use Settings & Modules",
    helpBodySettings: [
      "Changing Store Name here updates both the main app header and your PDF invoices automatically.",
      "If your store has 0 items, you can switch Store Type here to load different starter categories.",
      "Use Shop-Type Modules to import ready-made category & item packs (.json) or export your store as a reusable pack.",
      "Customize Quick Preset Discount % buttons, WhatsApp app preference (Ask / WhatsApp / WA Business), shop details, and invoice toggles."
    ],
    helpTitleAdmin: "Superadmin Portal Guide",
    helpBodyAdmin: [
      "View every registered shop's daily/monthly sales, payment breakdown, bills, and inventory in read-only mode.",
      "If an older shop isn't listed yet, ask the owner to log in once or paste their Firebase UID in Open UID.",
      "Click Inspect Store to download that shop's Report PDF, Sales CSV, Inventory CSV, Export Store Module (.json), or view customer bills."
    ],

    // --- Toasts & Confirms ---
    toastSaleDone: "Bill saved successfully!",
    toastBillUpdated: "Bill updated & stock adjusted!",
    toastItemSaved: "Item saved!",
    toastItemDeleted: "Item deleted",
    toastStockUpdated: "Stock updated!",
    toastGroupAdded: "Group added!",
    toastGroupExists: "This group already exists.",
    toastKeepOneGroup: "Keep at least one group.",
    toastSubgroupAdded: "Subgroup added!",
    toastInvoiceSaved: "Settings saved!",
    toastSaleVoided: "Bill voided & stock restored",
    toastReportDownloaded: "Report PDF downloaded!",
    toastPdfDesktopFallback: "PDF downloaded! Attach it in the opened WhatsApp chat.",
    toastPdfLibMissing: "PDF tool is still loading or offline. Use Print instead.",
    toastPdfError: "Could not generate PDF. Try Print instead.",
    toastActionError: "Something went wrong. Please try again.",
    toastGoogleNotEnabled: "Enable Google Sign-In in Firebase Console -> Authentication -> Sign-in method first.",
    confirmVoid: "Void this bill? Stock will be added back and report totals updated.",
    confirmDeleteItem: "Delete this item from inventory?",
    confirmDeleteGroup: "Remove this group from the list?",
    outOfStockAlert: "Out of stock! Restock before billing.",
    qtyExceedsStock: "Cannot add more than available stock.",
    // --- Display Popup (Theme + Font Size) ---
    displaySettingsTitle: "Display Settings",
    themeLabel: "Theme",
    themeLight: "Light",
    themeDark: "Dark",
    fontSizeLabel: "Text Size",
    fontSmall: "Small",
    fontMedium: "Medium",
    fontLarge: "Large",

    // --- Navigation & Back Button ---
    backBtn: "Back",
    pressBackAgainExit: "Press Back again to exit",

    // --- 3-Way WhatsApp Selector ---
    waAppPrefLabel: "WhatsApp App for Sending Bills",
    waPrefAsk: "Ask Every Time",
    waPrefStandard: "WhatsApp",
    waPrefBusiness: "WA Business",

    // --- Admin Module Export ---
    adminExportModuleBtn: "Export Store Module (.json)",
    // --- Top-Right Help? Support Popover ---
    helpTopBtn: "Help?",
    supportCardTitle: "Need Help?",
    supportCardSub: "Reach us directly or read the step-by-step guide.",
    supportCallBtn: "Call",
    supportWhatsappBtn: "WhatsApp",
    supportEmailBtn: "Email",
    supportGuideBtn: "View Guide",

    // --- Smart Invoice Number Format ---
    invNoModeLabel: "Invoice Number Format",
    invModeSmart: "Smart (Initials-DDMMYYYY-HHMMSS)",
    invModeSeq: "Sequential (Prefix + Number)",
    invInitialsHint: "Leave blank to auto-use Shop Initials (Smart: GP-18122026-193014 • Sequential: GP-1001)",

    // --- Rich Sales CSV ---
    exportSalesCsvShort: "Sales CSV",
    toastSalesCsvDownloaded: "Detailed Sales CSV downloaded!",

    // --- Delete Group Modal & Orphaned Items ---
    delGroupModalTitle: "Delete Group",
    delGroupHasItemsDesc: "This group currently has items linked to it. Choose how to handle them:",
    delGroupAndItemsBtn: "Delete Group & All Its Items",
    delGroupMoveItemsBtn: "Move Items to Another Group & Delete",
    delGroupTargetLabel: "Move items into:",
    orphanItemsBanner: "Orphaned items found from deleted group(s)",
    deleteOrphanItemsBtn: "Delete Orphaned Items",
    restoreOrphanGroupsBtn: "Restore Group(s)",
    toastOrphanCleaned: "Orphaned items removed!",
    toastOrphanRestored: "Deleted group(s) restored to Manage!",
    toastGroupAndItemsDeleted: "Group and its items deleted!",
    toastGroupMovedDeleted: "Items moved and group removed!",

    // --- Clear All Inventory & Reset Store (Written Confirmation) ---
    clearInventoryBtn: "Clear All Inventory",
    dangerZoneTitle: "Danger Zone — Reset Store",
    dangerZoneSub: "Permanently wipe inventory, bills, and reports. Download CSV/Module backups first.",
    resetStoreBtn: "Clear All Data (Reset)",
    clearInvWarnTitle: "Clear All Inventory?",
    clearInvWarnBody: "This will permanently delete ALL items in your inventory. Your past bills and reports will remain safe. This cannot be undone.",
    resetStoreWarnTitle: "Clear All Store Data (Full Reset)?",
    resetStoreWarnBody: "This will permanently delete ALL Inventory items, ALL Bills/Sales, and ALL Daily Reports, and reset groups back to defaults. Your login account stays intact.",
    typeToConfirmLabel: "Type the exact phrase below to confirm:",
    confirmDangerBtn: "Permanently Delete",
    toastInventoryCleared: "All inventory items cleared!",
    toastStoreResetDone: "Store data reset completely!",
    // --- v10: Custom Unit, More Menu, Collapsible Settings, Pre-made Modules on Signup ---
    moreMenuTitle: "Menu & Display",
    addNewUnitBtn: "+ Unit",
    newUnitPlaceholder: "e.g. dozen, tray, meter",
    addUnitConfirm: "Add",
    toastUnitAdded: "New unit added!",
    toastUnitExists: "This unit is already in the list.",
    moduleBadgeTag: "Module",
    invPrefixAutoHint: "Leave blank to auto-use Shop Initials (Smart: GP-18122026-193014 • Sequential: GP-1001)",
    // --- v11: Backup Nudge, Clock Warning, Khata, Partial Pay, Thermal Print, Barcode, GST Teaser ---
    walkInCustomer: "Walk-in",
    groupsWord: "Groups",
    subgroupsWord: "Subgroups",
    allBillsReportsWord: "ALL Bills & Daily Reports",
    pdfFooterBrand: "Generated by SarthiPOS",
    pdfReportFooter: "SarthiPOS Report",
    sampleItemA: "Sample Item A",
    sampleItemB: "Sample Item B",
    sampleCustomer: "Rahul Verma",

    backupBannerTitle: "CSV Backup Reminder",
    backupBannerBody: "It has been 3+ days since your last CSV backup. Export a quick copy to stay safe.",
    backupSalesQuickBtn: "Sales CSV",
    backupInvQuickBtn: "Inventory CSV",
    dismissBtn: "Later",

    clockWarnTitle: "Check Device Date & Time",
    clockWarnBody: "Your device clock looks off. Please verify date/time so bill numbers and daily reports stay accurate.",

    khataBtn: "Udhaar Khata",
    khataModalTitle: "Customer Udhaar Khata",
    khataTotalDueLabel: "Total Pending Udhaar",
    khataEmpty: "No pending Udhaar bills! All accounts are clear.",
    khataBillsPending: "pending bill(s)",
    khataSendReminderBtn: "WhatsApp Reminder",
    khataPayBtn: "Pay / Part Pay",
    khataPaidSoFar: "Paid",
    khataBalanceDue: "Balance Due",
    khataCollectedToday: "Udhaar Collected",

    settleAmountLabel: "Payment Received Now (₹)",
    settleFullBtn: "Full Due",
    settlePartialNote: "Enter full amount to close Udhaar, or a smaller amount for partial payment.",
    toastPartialPaymentSaved: "Partial payment recorded!",
    toastAlreadySettled: "This bill is already settled.",
    toastAlreadyVoided: "This bill was already voided.",
    toastInvalidPayAmount: "Enter a valid amount up to the balance due.",

    refreshTodayPricesBtn: "Refresh to Today's Prices",
    toastPricesRefreshed: "Bill prices refreshed to current catalog!",
    editLockedHistoricalNote: "Original bill prices preserved. Tap Refresh Prices only if you want today's rates.",

    paperSizeLabel: "Invoice Paper / Print Size",
    paperSizeA5: "A5 Standard PDF / Print",
    paperSize80mm: "80mm Thermal Roll",
    paperSize58mm: "58mm Thermal Roll",

    skuLabel: "Barcode / SKU (optional)",
    skuPlaceholder: "Scan or type barcode",
    scanBarcodeBtn: "Scan",
    scannerModalTitle: "Scan Barcode",
    scannerHint: "Point camera steadily at the product barcode.",
    scannerUnsupported: "Camera barcode scanning is not supported on this browser. You can still type/scan with a USB scanner in Search.",
    scannerCamDenied: "Camera permission denied or unavailable.",
    toastBarcodeAdded: "Added via barcode:",
    toastBarcodeNotFound: "No item found for barcode:",

    gstTeaserTitle: "GST Tax Slabs & CGST / SGST Breakdown",
    gstTeaserBadge: "Coming Soon",
    gstTeaserDesc: "Configure item-wise GST % (0%, 5%, 12%, 18%, 28%), HSN codes, and automatic CGST/SGST tax invoices in an upcoming update.",

    confirmApplyModuleType: "Installing this pre-made module will add its starter items and lock Store Type switching until inventory is cleared. Continue?",
    toastShopNameRequired: "Please enter a Store Name before saving.",
    toastShareGestureRetry: "PDF is ready! Tap 'Share PDF on WhatsApp' once more to open the share menu.",
    typeEnglishHint: "(Type in English)",
    refreshPeriodBtn: "Refresh",
    // --- v12: POS Partial Payment, Chip Scroll/Wrap, Offline Sequential, Duplicate SKU ---
    posPartialLabel: "Advance / Partial Payment Received (₹, optional)",
    posPartialPlaceholder: "0 (full Udhaar)",
    posPartialModeLabel: "Received Via",
    posBalanceDueLabel: "Balance Udhaar Due",
    posPartialFullNotice: "Full amount received — bill will be saved as Paid.",
    posPartialEditLockedNote: "This bill already has recorded installment payments. Manage further payments via Udhaar Khata / Mark Paid.",
    toastPartialExceedsTotal: "Advance payment cannot exceed the Grand Total.",
    toastSeqOfflineError: "Sequential bill numbers require an internet connection. Reconnect or switch to Smart format in Settings for offline billing.",
    toastOfflineTxError: "This action needs an internet connection. Please reconnect and try again.",
    toastDuplicateSkuWarn: "Note: Another item already uses this barcode/SKU.",
    wrapChipsTitle: "Show all groups / Single row",
    partialUdhaarStatus: "PARTIAL UDHAAR",
    dueShortWord: "Due",





  },

  hi: {
    // --- ब्रांड और लॉगिन ---
    appTagline: "दुकान के लिए आसान बिलिंग और स्टॉक ऐप",
    configWarningTitle: "Firebase सेटअप बाकी है",
    configWarningBody: "लॉगिन और क्लाउड सिंक चालू करने के लिए firebase.js में अपनी Firebase डिटेल्स डालें।",
    loginTab: "लॉगिन",
    signupTab: "नई दुकान बनाएं",
    emailLabel: "ईमेल आईडी",
    passwordLabel: "पासवर्ड",
    shopNameLabel: "दुकान का नाम",
    shopNamePlaceholder: "जैसे: शर्मा किराना स्टोर",
    selectShopType: "दुकान का प्रकार चुनें",
    loginBtn: "लॉगिन करें",
    signupBtn: "मेरी दुकान शुरू करें",
    orDivider: "या",
    googleSignInBtn: "Google से लॉगिन करें",
    googleSetupTitle: "अपनी दुकान सेट करें",
    googleSetupSub: "दुकान का नाम और प्रकार चुनें ताकि कैटेगरी अपने आप बन जाएं।",
    startStoreBtn: "दुकान शुरू करें",
    pleaseWait: "थोड़ा रुकिए...",
    logout: "लॉगआउट",

    // --- नेविगेशन ---
    navHome: "होम",
    navPos: "बिलिंग",
    navManage: "स्टॉक",
    navSettings: "सेटिंग्स",
    navAdmin: "एडमिन",

    // --- होम: दिन / महीना रिपोर्ट और कार्ड्स ---
    reportDayMode: "दिन",
    reportMonthMode: "महीना",
    dayReportTitle: "दिन की रिपोर्ट",
    monthReportTitle: "महीने की रिपोर्ट",
    downloadReportPdf: "रिपोर्ट PDF",
    dailyReportTitle: "दिन की बिक्री रिपोर्ट",
    monthlyReportTitle: "महीने की बिक्री रिपोर्ट",
    reportGeneratedAt: "समय",
    reportBillsSection: "बिल की लिस्ट",
    reportLowStockSection: "कम / खत्म स्टॉक वाला सामान",
    reportAllStockOk: "सारा सामान पर्याप्त स्टॉक में है।",
    reportColBill: "बिल नं.",
    reportColTime: "तारीख / समय",
    reportColCustomer: "ग्राहक",
    reportColMode: "पेमेंट",
    reportColMrp: "MRP",
    reportColDisc: "छूट",
    reportColNet: "कुल",
    reportTotalsLabel: "कुल जोड़",
    reportPageLabel: "पेज",
    reportOfLabel: "/",
    totalSales: "कुल बिक्री",
    billsAndUnits: "बिल और मात्रा",
    paymentSplitTitle: "पेमेंट का हिसाब",
    stockAlertsTitle: "स्टॉक अलर्ट",
    estProfitLabel: "अनुमानित मुनाफा",
    avgBillLabel: "औसत",
    stockValueLabel: "स्टॉक लागत",
    outShort: "खत्म",
    lowShort: "कम",
    billsWord: "बिल",
    unitsWord: "यूनिट",
    itemsWord: "आइटम",
    cash: "कैश",
    upi: "UPI",
    card: "कार्ड",
    udhaar: "उधार",
    udhaarPendingTag: "उधार • बाकी",
    udhaarPaidTag: "जमा हो गया",
    editedTag: "बदला गया",

    // --- होम: स्टॉक और बिल लिस्ट ---
    liveInventory: "दुकान का स्टॉक",
    searchItemsPlaceholder: "सामान का नाम लिखें...",
    allGroups: "सभी ग्रुप",
    allSubgroups: "सभी सब-ग्रुप",
    lowStockOnly: "सिर्फ कम स्टॉक",
    inStock: "स्टॉक में",
    outOfStock: "स्टॉक खत्म",
    restockBtn: "+ स्टॉक",
    salesLogTitle: "बने हुए बिल",
    noSalesYet: "इस तारीख/महीने में अभी कोई बिल नहीं बना है।",
    noItemsYet: "कोई सामान नहीं मिला। 'स्टॉक' टैब से नया सामान जोड़ें।",
    viewBill: "बिल / PDF",
    editBillBtn: "बदलें",
    markPaidBtn: "जमा करें",
    voidSale: "हटाएं",

    // --- उधार जमा मॉडल ---
    settleModalTitle: "उधार का पैसा जमा करें",
    settleModalSub: "ग्राहक ने बाकी पैसा किस तरीके से दिया?",
    confirmSettleBtn: "पेमेंट जमा करें",
    toastUdhaarSettled: "उधार का पैसा जमा हो गया!",

    // --- POS और बिलिंग ---
    posCatalog: "बिल में जोड़ने के लिए सामान चुनें",
    addMiscBtn: "+ खुला / सर्विस",
    miscModalTitle: "खुला सामान या सर्विस जोड़ें",
    miscNameLabel: "सामान या काम का नाम",
    miscNamePlaceholder: "जैसे: फिटिंग चार्ज, खुला सामान",
    miscPriceLabel: "रेट (₹)",
    miscQtyLabel: "मात्रा",
    miscAddConfirm: "बिल में जोड़ें",
    miscBadge: "खुला",
    cartTitle: "अभी का बिल",
    cartEmpty: "बिल खाली है। शुरू करने के लिए सामान पर टैप करें या '+ खुला / सर्विस' दबाएं।",
    editingBillBanner: "पुराना बिल बदल रहे हैं",
    updateBillBtn: "बिल अपडेट करें",
    cancelEditBtn: "बदलाव छोड़ें",
    customerNamePlaceholder: "ग्राहक का नाम (ज़रूरी नहीं)",
    customerPhonePlaceholder: "व्हाट्सएप नंबर (10 अंक)",
    paymentMode: "पेमेंट का तरीका",
    grandTotal: "कुल बिल",
    completeSaleBtn: "बिल सेव करें",
    viewCart: "बिल देखें",
    udhaarPosNote: "टेस्टिंग नोट: उधार बिल सेव करने के बाद उसका PDF तुरंत डाउनलोड या व्हाट्सएप कर लें ताकि हिसाब सुरक्षित रहे।",
    udhaarModalWarn: "उधार बिल (टेस्ट फेज़): कृपया इस उधार बिल का PDF अभी डाउनलोड कर लें या ग्राहक को व्हाट्सएप भेज दें ताकि रिकॉर्ड सुरक्षित रहे।",

    // --- रेट, छूट और चेतावनी ---
    priceLabel: "MRP / बिक्री रेट (₹)",
    costPriceLabel: "खरीद रेट / लागत (₹, वैकल्पिक)",
    minPriceLabel: "सबसे कम बिक्री रेट (Min Price, ₹)",
    autoDiscLabel: "हर बार अपने आप छूट (वैकल्पिक)",
    autoDiscNone: "कोई नहीं",
    autoDiscPercent: "प्रतिशत (%)",
    autoDiscAmount: "फिक्स (₹ प्रति यूनिट)",
    autoDiscValLabel: "छूट कितनी दें",
    autoNetPreview: "छूट के बाद रेट",
    minPriceWarnInline: "मिनिमम रेट से कम है!",
    costPriceWarnInline: "खरीद रेट से कम है (नुकसान)!",
    minPriceBadge: "मिन",
    costPriceBadge: "खरीद",
    offWord: "छूट",
    itemDiscLabel: "छूट",
    overriddenByBillDisc: "पूरे बिल की छूट लागू है (आइटम छूट बंद — दोनों लगाने के लिए नीचे अनचेक करें)",
    billDiscountTitle: "पूरे बिल पर छूट",
    cancelItemDiscountsLabel: "एक बार में एक ही छूट (पूरे बिल पर छूट देने पर आइटम छूट हटेगी)",
    markedTotalLabel: "कुल MRP",
    totalDiscountLabel: "कुल छूट",
    belowMinCartWarn: "मिनिमम रेट से कम",
    belowMinNet: "नेट रेट",
    belowMinBannerTitle: "कम रेट की चेतावनी!",
    belowMinBannerSuffix: "सामान मिनिमम रेट से कम पर जा रहा है।",
    doubleDiscCartWarn: "दो छूट एक साथ लग रही हैं (आइटम + पूरा बिल)",
    doubleDiscBannerTitle: "डबल छूट की चेतावनी!",
    doubleDiscBannerSuffix: "सामान पर आइटम और पूरे बिल दोनों की छूट लग रही है।",
    confirmBelowMinSale: "चेतावनी: छूट के बाद कुछ सामान का रेट मिनिमम बिक्री रेट से कम हो गया है।",
    confirmDoubleDiscSale: "चेतावनी: कुछ सामान पर डबल छूट (आइटम + पूरे बिल की छूट) लग रही है।",
    confirmProceedAnyway: "क्या आप फिर भी यह बिल सेव करना चाहते हैं?",

    // --- स्टॉक मैनेज टैब ---
    manageItemsTitle: "सामान और स्टॉक मैनेज करें",
    addNewItemBtn: "नया सामान जोड़ें",
    groupsManagerTitle: "ग्रुप और सब-ग्रुप",
    newGroupPlaceholder: "नया ग्रुप नाम (जैसे: डेयरी)",
    addGroupBtn: "ग्रुप जोड़ें",
    newSubgroupPlaceholder: "नया सब-ग्रुप लिखें...",
    exportInventoryCsv: "स्टॉक Excel (CSV)",
    exportSalesCsv: "बिक्री Excel (CSV)",
    editItemTitle: "सामान बदलें",
    addItemTitle: "नया सामान जोड़ें",
    itemNameLabel: "सामान का नाम",
    groupLabel: "ग्रुप",
    subgroupLabel: "सब-ग्रुप",
    unitLabel: "यूनिट",
    sizeTagLabel: "साइज़ / टाइप (वैकल्पिक)",
    stockLabel: "अभी कितना स्टॉक है",
    minStockLabel: "कम स्टॉक अलर्ट लिमिट",
    saveBtn: "सेव करें",
    cancelBtn: "रद्द करें",
    deleteBtn: "हटाएं",
    restockModalTitle: "नया स्टॉक जोड़ें",
    addQtyLabel: "कितना सामान और आया?",
    addStockConfirm: "स्टॉक जोड़ें",

    // --- बिल तैयार मॉडल और व्हाट्सएप ---
    invoiceReadyTitle: "बिल तैयार है",
    modalWaPhoneLabel: "ग्राहक का व्हाट्सएप नंबर (10 अंक)",
    modalWaPhonePlaceholder: "10 अंकों का व्हाट्सएप नंबर लिखें",
    shareWhatsappBtn: "PDF व्हाट्सएप भेजें",
    sendWaTextBtn: "टेक्स्ट बिल व्हाट्सएप भेजें",
    downloadPdfBtn: "PDF डाउनलोड करें",
    printBillBtn: "प्रिंट करें",
    closeBtn: "बंद करें",
    askWaPhonePrompt: "कृपया पहले ऊपर ग्राहक का 10 अंकों का व्हाट्सएप नंबर लिखें।",

    // --- सेटिंग्स टैब ---
    settingsTitle: "दुकान और बिल सेटिंग्स",
    settingsSub: "दुकान का नाम, दुकान का टाइप, शॉप मॉड्यूल, छूट बटन और बिल डिज़ाइन यहाँ से बदलें।",
    storeProfileCardTitle: "दुकान का प्रकार (Store Type)",
    storeTypeLockedNote: "दुकान का प्रकार तभी बदला जा सकता है जब स्टॉक खाली (0 सामान) हो। नीचे से शॉप मॉड्यूल कभी भी इम्पोर्ट कर सकते हैं।",
    changeStoreTypeBtn: "दुकान का प्रकार बदलें",
    toastStoreTypeChanged: "दुकान का प्रकार और कैटेगरी अपडेट हो गई!",
    modulesCardTitle: "दुकान के रेडीमेड मॉड्यूल (.json)",
    modulesCardSub: "बनी-बनाई कैटेगरी और सामान की फाइल लोड करें, या अपनी दुकान का मॉड्यूल एक्सपोर्ट करें।",
    uploadModuleBtn: "मॉड्यूल अपलोड करें (.json)",
    exportModuleBtn: "अपनी दुकान मॉड्यूल बनाएं",
    onlineModulesTitle: "ऑनलाइन रेडीमेड मॉड्यूल",
    installModuleBtn: "लोड करें",
    modulePreviewTitle: "मॉड्यूल लोड करने के लिए तैयार",
    moduleMergeBtn: "जोड़ें (पुराना डेटा सुरक्षित)",
    moduleReplaceBtn: "नया सेट करें (खाली दुकान)",
    toastModuleImported: "शॉप मॉड्यूल सफलतापूर्वक जुड़ गया!",
    toastModuleExported: "आपकी दुकान का मॉड्यूल डाउनलोड हो गया!",
    toastModuleInvalid: "यह सही मॉड्यूल फाइल नहीं है। कृपया SarthiPOS की .json फाइल चुनें।",
    customizeInvoiceTitle: "बिल (PDF) और छूट सेटिंग्स",
    invShopName: "दुकान का नाम (होम स्क्रीन और बिल दोनों पर दिखेगा)",
    invTagline: "दुकान की टैगलाइन",
    invAddress: "दुकान का पता",
    invPhone: "मोबाइल नंबर",
    invGstin: "GSTIN / रजिस्ट्रेशन नं.",
    invUpi: "UPI ID",
    invPrefix: "बिल नंबर प्रीफिक्स",
    invNextNo: "अगला बिल नंबर",
    invDiscPresets: "क्विक छूट % बटन (कॉमा से अलग लिखें)",
    invDiscPresetsHint: "बिलिंग में छूट के शॉर्टकट बटन (जैसे: 0, 5, 10, 15, 20)",
    invFooter: "बिल के नीचे का मैसेज",
    showOnInvoice: "बिल पर क्या-क्या दिखेगा",
    toggleTagline: "टैगलाइन",
    toggleAddress: "पता",
    togglePhone: "मोबाइल नंबर",
    toggleGstin: "GSTIN",
    toggleUpi: "UPI ID",
    toggleCustomer: "ग्राहक का नाम/नंबर",
    togglePayment: "पेमेंट का तरीका",
    toggleDiscounts: "MRP और छूट",
    toggleFooter: "नीचे का मैसेज",
    saveInvoiceSettings: "सेटिंग्स सेव करें",
    testPdfBtn: "टेस्ट PDF देखें",
    livePreviewTitle: "लाइव बिल प्रीव्यू",

    // --- बिल के अंदर की भाषा ---
    invBillNo: "बिल नं.",
    invDate: "तारीख",
    invCustomer: "ग्राहक",
    invItemCol: "सामान",
    invQtyCol: "मात्रा",
    invMrpCol: "MRP",
    invRateCol: "रेट",
    invDiscCol: "छूट",
    invAmtCol: "रकम",
    invMarkedTotal: "कुल MRP",
    invItemDiscRow: "आइटम छूट",
    invBillDiscRow: "बिल छूट",
    invTotalLabel: "कुल देय रकम",
    invYouSaved: "आपकी कुल बचत",
    invPaidVia: "पेमेंट",
    invPayUpi: "UPI ID",

    // --- सुपर एडमिन ---
    adminPortalTitle: "सुपर एडमिन पोर्टल",
    adminPortalSub: "सभी रजिस्टर्ड दुकानों का स्टॉक, बिक्री और बिल देखें (सिर्फ देखने के लिए)।",
    adminRefreshBtn: "रिफ्रेश",
    adminSearchPlaceholder: "दुकान का नाम, ईमेल या टाइप खोजें...",
    adminOpenUidPlaceholder: "पुराने स्टोर को UID से खोलें...",
    adminOpenUidBtn: "खोलें",
    adminTotalShops: "कुल रजिस्टर्ड दुकानें",
    adminNoShopsFound: "अभी कोई दुकान लिस्ट में नहीं है। दुकानदार लॉगिन करते ही यहाँ दिखने लगेंगे।",
    adminViewStoreBtn: "दुकान देखें",
    adminBackToList: "सभी दुकानें",
    adminTabBills: "रिपोर्ट और बिल",
    adminTabInventory: "स्टॉक लिस्ट",
    adminTabDetails: "दुकान की जानकारी",
    adminReadOnlyBadge: "सिर्फ देखने के लिए",
    adminLoadingStore: "दुकान का डेटा लोड हो रहा है...",
    adminStoreNotFound: "इस UID पर कोई दुकान नहीं मिली।",
    adminPermissionDenied: "सुपर एडमिन रूल्स अभी पब्लिश नहीं हैं। firestore.rules में अपना UID डालें।",

    // --- हर टैब का हेल्प (?) गाइड ---
    helpTitleHome: "होम और रिपोर्ट कैसे देखें",
    helpBodyHome: [
      "ऊपर 'दिन' या 'महीना' चुनकर किसी एक दिन या पूरे महीने की बिक्री, अनुमानित मुनाफा और पेमेंट का हिसाब देखें।",
      "'पेमेंट का हिसाब' कार्ड में कैश, UPI, कार्ड और बाकी उधार एक के नीचे एक साफ दिखता है।",
      "'स्टॉक अलर्ट' कार्ड पर टैप करके तुरंत कम या खत्म स्टॉक देखें और '+ स्टॉक' से नया माल जोड़ें।",
      "नीचे 'बने हुए बिल' में आप किसी भी पुराने बिल का PDF देख सकते हैं, बिल 'बदलें' कर सकते हैं, या उधार का पैसा 'जमा करें' कर सकते हैं।",
      "'उधार खाता' से सभी ग्राहकों का बाकी उधार देखें, किस्त (पार्ट पेमेंट) जमा करें और व्हाट्सएप रिमाइंडर भेजें। 'रिपोर्ट PDF' या 'सेल्स CSV' कभी भी डाउनलोड करें।"
    ],
    helpTitlePos: "बिलिंग (POS) कैसे करें",
    helpBodyPos: [
      "बिल में जोड़ने के लिए किसी भी सामान पर टैप करें। मात्रा के डिब्बे में आप 0.5, 1.25 जैसे दशमलव भी लिख सकते हैं।",
      "जो सामान स्टॉक में नहीं है (जैसे फिटिंग चार्ज या खुला सामान), उसे '+ खुला / सर्विस' बटन से सीधे बिल में जोड़ें।",
      "डिफ़ॉल्ट रूप से एक सामान पर एक ही छूट लगती है। दोनों छूट साथ लगाने पर ऐप आपको चेतावनी दिखाएगा।",
      "अगर छूट के बाद रेट मिनिमम प्राइस से कम होता है, तो बिल सेव करने से पहले चेतावनी आएगी।",
      "उधार चुनने पर आप बिल बनाते समय ही एडवांस / पार्ट पेमेंट (कैश/UPI/कार्ड) लिख सकते हैं — सिर्फ बाकी बची रकम उधार खाते में जुड़ती है।"
    ],
    helpTitleManage: "स्टॉक और ग्रुप कैसे मैनेज करें",
    helpBodyManage: [
      "'नया सामान जोड़ें' में MRP के साथ खरीद रेट (मुनाफा देखने के लिए), मिनिमम रेट और ऑटो छूट भी भर सकते हैं।",
      "किसी भी सामान के कार्ड पर पेंसिल आइकन दबाकर रेट, स्टॉक बदलें या सामान हटाएं।",
      "नीचे 'ग्रुप और सब-ग्रुप' से अपनी दुकान के हिसाब से कैटेगरी बनाएं या हटाएं।",
      "'स्टॉक Excel (CSV)' और 'बिक्री Excel (CSV)' से कभी भी बैकअप डाउनलोड करें।"
    ],
    helpTitleSettings: "सेटिंग्स और मॉड्यूल गाइड",
    helpBodySettings: [
      "यहाँ 'दुकान का नाम' बदलने पर होम स्क्रीन और PDF बिल दोनों जगह नाम अपने आप अपडेट हो जाएगा।",
      "अगर स्टॉक में 0 सामान है, तो आप 'दुकान का प्रकार' बदलकर नई कैटेगरी लोड कर सकते हैं।",
      "'रेडीमेड मॉड्यूल' से किसी भी नई दुकान की बनी-बनाई कैटेगरी और सामान की .json फाइल एक क्लिक में लोड करें।",
      "छूट के शॉर्टकट % बटन, WhatsApp ऐप पसंद (पूछें / WhatsApp / WA Business), पता, UPI ID और बिल सेटिंग बदलकर टेस्ट PDF जांच लें।"
    ],
    helpTitleAdmin: "सुपर एडमिन गाइड",
    helpBodyAdmin: [
      "यहाँ से आप सभी रजिस्टर्ड दुकानों की बिक्री, उधार, बिल और स्टॉक बिना किसी बदलाव के (Read-Only) देख सकते हैं।",
      "किसी पुरानी दुकान को खोलने के लिए उसका UID डालें या दुकानदार को एक बार लॉगिन करने दें।",
      "'दुकान देखें' खोलकर आप उस दुकान की रिपोर्ट PDF, CSV, स्टोर मॉड्यूल (.json) या कोई भी ग्राहक बिल डाउनलोड कर सकते हैं।"
    ],

    // --- टोस्ट और कन्फर्मेशन ---
    toastSaleDone: "बिल सेव हो गया!",
    toastBillUpdated: "बिल अपडेट हुआ और स्टॉक एडजस्ट हो गया!",
    toastItemSaved: "सामान सेव हो गया!",
    toastItemDeleted: "सामान हटा दिया गया",
    toastStockUpdated: "स्टॉक अपडेट हो गया!",
    toastGroupAdded: "नया ग्रुप जुड़ गया!",
    toastGroupExists: "यह ग्रुप पहले से बना हुआ है।",
    toastKeepOneGroup: "कम से कम एक ग्रुप रखना ज़रूरी है।",
    toastSubgroupAdded: "सब-ग्रुप जुड़ गया!",
    toastInvoiceSaved: "सेटिंग्स सेव हो गई!",
    toastSaleVoided: "बिल हटाया गया और स्टॉक वापस जुड़ गया",
    toastReportDownloaded: "रिपोर्ट PDF डाउनलोड हो गया!",
    toastPdfDesktopFallback: "PDF डाउनलोड हो गया! खुले व्हाट्सएप चैट में इसे अटैच कर दें।",
    toastPdfLibMissing: "PDF टूल लोड हो रहा है या इंटरनेट बंद है। प्रिंट का उपयोग करें।",
    toastPdfError: "PDF नहीं बन पाया। प्रिंट विकल्प इस्तेमाल करें।",
    toastActionError: "कुछ गड़बड़ हो गई। कृपया फिर से कोशिश करें।",
    toastGoogleNotEnabled: "पहले Firebase Console -> Authentication -> Sign-in method में Google को Enable करें।",
    confirmVoid: "क्या यह बिल हटाना है? स्टॉक वापस जुड़ जाएगा और रिपोर्ट अपडेट हो जाएगी।",
    confirmDeleteItem: "क्या इस सामान को स्टॉक लिस्ट से हटाना है?",
    confirmDeleteGroup: "क्या इस ग्रुप को हटाना है?",
    outOfStockAlert: "स्टॉक खत्म है! पहले नया स्टॉक जोड़ें।",
    qtyExceedsStock: "उपलब्ध स्टॉक से ज़्यादा नहीं जोड़ सकते।",
    // --- डिस्प्ले सेटिंग्स (थीम और फॉन्ट साइज़) ---
    displaySettingsTitle: "डिस्प्ले सेटिंग्स",
    themeLabel: "थीम",
    themeLight: "लाइट",
    themeDark: "डार्क",
    fontSizeLabel: "अक्षर का साइज़",
    fontSmall: "छोटा",
    fontMedium: "मीडियम",
    fontLarge: "बड़ा",

    // --- बैक बटन ---
    backBtn: "पीछे",
    pressBackAgainExit: "बाहर निकलने के लिए फिर से Back दबाएं",

    // --- व्हाट्सएप ऐप चुनें ---
    waAppPrefLabel: "बिल भेजने के लिए WhatsApp चुनें",
    waPrefAsk: "हर बार पूछें",
    waPrefStandard: "WhatsApp",
    waPrefBusiness: "WA Business",

    // --- एडमिन मॉड्यूल एक्सपोर्ट ---
    adminExportModuleBtn: "स्टोर मॉड्यूल एक्सपोर्ट (.json)",
    // --- ऊपर दाईं ओर Help? सपोर्ट कार्ड ---
    helpTopBtn: "मदद?",
    supportCardTitle: "मदद चाहिए?",
    supportCardSub: "सीधे हमसे संपर्क करें या ऐप की गाइड पढ़ें।",
    supportCallBtn: "कॉल करें",
    supportWhatsappBtn: "WhatsApp",
    supportEmailBtn: "ईमेल",
    supportGuideBtn: "गाइड देखें",

    // --- स्मार्ट बिल नंबर ---
    invNoModeLabel: "बिल नंबर का तरीका",
    invModeSmart: "स्मार्ट (Initials-DDMMYYYY-HHMMSS)",
    invModeSeq: "क्रम से (Prefix + नंबर)",
    invInitialsHint: "खाली छोड़ने पर दुकान के नाम के अक्षर अपने आप लगेंगे (स्मार्ट: GP-18122026-193014 • क्रम: GP-1001)",

    // --- बेहतर सेल्स CSV ---
    exportSalesCsvShort: "सेल्स CSV",
    toastSalesCsvDownloaded: "पूरी सेल्स रिपोर्ट CSV डाउनलोड हो गई!",

    // --- ग्रुप हटाना और पुराने छूटे सामान ---
    delGroupModalTitle: "ग्रुप हटाएं",
    delGroupHasItemsDesc: "इस ग्रुप के अंदर सामान जुड़े हुए हैं। आप क्या करना चाहते हैं?",
    delGroupAndItemsBtn: "ग्रुप और इसके सभी सामान हटाएं",
    delGroupMoveItemsBtn: "सामान दूसरे ग्रुप में भेजें और ग्रुप हटाएं",
    delGroupTargetLabel: "सामान किस ग्रुप में भेजें:",
    orphanItemsBanner: "हटाए गए ग्रुप के कुछ सामान अभी भी स्टॉक में हैं",
    deleteOrphanItemsBtn: "ये सामान हटाएं",
    restoreOrphanGroupsBtn: "ग्रुप वापस लाएं",
    toastOrphanCleaned: "हटाए गए ग्रुप के सभी सामान साफ हो गए!",
    toastOrphanRestored: "हटाए गए ग्रुप वापस जोड़ दिए गए!",
    toastGroupAndItemsDeleted: "ग्रुप और उसके सभी सामान हटा दिए गए!",
    toastGroupMovedDeleted: "सामान दूसरे ग्रुप में गए और पुराना ग्रुप हट गया!",

    // --- सारा स्टॉक साफ करें और पूरा डेटा रीसेट ---
    clearInventoryBtn: "सारा स्टॉक साफ करें",
    dangerZoneTitle: "डेंजर ज़ोन — पूरा डेटा रीसेट",
    dangerZoneSub: "स्टॉक, बिल और रिपोर्ट हमेशा के लिए मिटाएं। पहले CSV या मॉड्यूल बैकअप ज़रूर ले लें।",
    resetStoreBtn: "सारा डेटा मिटाएं (Reset)",
    clearInvWarnTitle: "क्या सारा स्टॉक मिटाना है?",
    clearInvWarnBody: "इससे आपकी दुकान की स्टॉक लिस्ट के सभी सामान हमेशा के लिए हट जाएंगे। पुराने बिल और रिपोर्ट सुरक्षित रहेंगे।",
    resetStoreWarnTitle: "क्या दुकान का सारा डेटा रीसेट करना है?",
    resetStoreWarnBody: "इससे सभी स्टॉक सामान, सभी बिल/बिक्री और सभी रिपोर्ट हमेशा के लिए मिट जाएंगी और ग्रुप नए सिरे से सेट हो जाएंगे। आपका लॉगिन बना रहेगा।",
    typeToConfirmLabel: "पक्का करने के लिए नीचे लिखा शब्द हूबहू टाइप करें:",
    confirmDangerBtn: "हमेशा के लिए मिटाएं",
    toastInventoryCleared: "सारा स्टॉक साफ हो गया!",
    toastStoreResetDone: "दुकान का सारा डेटा रीसेट हो गया!",
    // --- v10: नई यूनिट, मेन्यू, सेटिंग्स कार्ड, साइन-अप मॉड्यूल ---
    moreMenuTitle: "मेन्यू और डिस्प्ले",
    addNewUnitBtn: "+ यूनिट",
    newUnitPlaceholder: "जैसे: दर्जन, ट्रे, मीटर",
    addUnitConfirm: "जोड़ें",
    toastUnitAdded: "नई यूनिट जुड़ गई!",
    toastUnitExists: "यह यूनिट पहले से लिस्ट में है।",
    moduleBadgeTag: "मॉड्यूल",
    invPrefixAutoHint: "खाली छोड़ने पर दुकान के नाम के अक्षर अपने आप लगेंगे (स्मार्ट: GP-18122026-193014 • क्रम: GP-1001)",
    // --- v11: बैकअप अलर्ट, समय चेतावनी, उधार खाता, पार्ट पेमेंट, थर्मल प्रिंट, बारकोड, GST टीज़र ---
    walkInCustomer: "वॉक-इन ग्राहक",
    groupsWord: "ग्रुप",
    subgroupsWord: "सब-ग्रुप",
    allBillsReportsWord: "सभी बिल और रिपोर्ट",
    pdfFooterBrand: "SarthiPOS द्वारा तैयार",
    pdfReportFooter: "SarthiPOS रिपोर्ट",
    sampleItemA: "सैंपल सामान A",
    sampleItemB: "सैंपल सामान B",
    sampleCustomer: "राहुल वर्मा",

    backupBannerTitle: "CSV बैकअप रिमाइंडर",
    backupBannerBody: "पिछले 3 दिनों से आपने CSV बैकअप डाउनलोड नहीं किया है। डेटा सुरक्षित रखने के लिए अभी एक कॉपी सेव कर लें।",
    backupSalesQuickBtn: "सेल्स CSV",
    backupInvQuickBtn: "स्टॉक CSV",
    dismissBtn: "बाद में",

    clockWarnTitle: "फोन की तारीख और समय जांचें",
    clockWarnBody: "आपके डिवाइस की तारीख/समय गलत लग रही है। सही बिल नंबर और रिपोर्ट के लिए इसे ठीक कर लें।",

    khataBtn: "उधार खाता",
    khataModalTitle: "ग्राहक उधार खाता",
    khataTotalDueLabel: "कुल बाकी उधार",
    khataEmpty: "कोई उधार बाकी नहीं है! सभी खाते साफ हैं।",
    khataBillsPending: "बाकी बिल",
    khataSendReminderBtn: "व्हाट्सएप रिमाइंडर",
    khataPayBtn: "जमा / पार्ट पेमेंट",
    khataPaidSoFar: "जमा हुआ",
    khataBalanceDue: "बाकी रकम",
    khataCollectedToday: "उधार वसूली",

    settleAmountLabel: "अभी कितना पैसा मिला (₹)",
    settleFullBtn: "पूरा बाकी",
    settlePartialNote: "पूरा खाता बंद करने के लिए पूरी रकम डालें, या किस्त के लिए कम रकम लिखें।",
    toastPartialPaymentSaved: "पार्ट पेमेंट जमा हो गया!",
    toastAlreadySettled: "यह बिल पहले ही जमा हो चुका है।",
    toastAlreadyVoided: "यह बिल पहले ही हटाया जा चुका है।",
    toastInvalidPayAmount: "कृपया बाकी रकम तक की सही संख्या लिखें।",

    refreshTodayPricesBtn: "आज के रेट लगाएं",
    toastPricesRefreshed: "बिल में आज के नए रेट अपडेट हो गए!",
    editLockedHistoricalNote: "पुराने बिल के ही रेट सुरक्षित हैं। आज के नए रेट लगाने हों तभी ऊपर वाला बटन दबाएं।",

    paperSizeLabel: "बिल का पेपर / प्रिंट साइज़",
    paperSizeA5: "A5 स्टैंडर्ड PDF / प्रिंट",
    paperSize80mm: "80mm थर्मल प्रिंटर रोल",
    paperSize58mm: "58mm थर्मल प्रिंटर रोल",

    skuLabel: "बारकोड / SKU (वैकल्पिक)",
    skuPlaceholder: "बारकोड स्कैन करें या लिखें",
    scanBarcodeBtn: "स्कैन",
    scannerModalTitle: "बारकोड स्कैन करें",
    scannerHint: "कैमरा सामान के बारकोड के सामने स्थिर रखें।",
    scannerUnsupported: "इस ब्राउज़र में कैमरा बारकोड स्कैन उपलब्ध नहीं है। आप सर्च बॉक्स में USB स्कैनर या नंबर से खोज सकते हैं।",
    scannerCamDenied: "कैमरा अनुमति नहीं मिली या कैमरा उपलब्ध नहीं है।",
    toastBarcodeAdded: "बारकोड से जुड़ा:",
    toastBarcodeNotFound: "इस बारकोड का कोई सामान नहीं मिला:",

    gstTeaserTitle: "GST टैक्स स्लैब और CGST / SGST बिलिंग",
    gstTeaserBadge: "जल्द आ रहा है",
    gstTeaserDesc: "आने वाले अपडेट में हर सामान पर GST % (0%, 5%, 12%, 18%, 28%), HSN कोड और ऑटो CGST/SGST टैक्स बिल मिलेगा।",

    confirmApplyModuleType: "यह रेडीमेड मॉड्यूल लोड करने से इसके शुरुआती सामान जुड़ जाएंगे और स्टॉक खाली करने तक दुकान का प्रकार लॉक रहेगा। आगे बढ़ें?",
    toastShopNameRequired: "सेव करने से पहले कृपया दुकान का नाम लिखें।",
    toastShareGestureRetry: "PDF तैयार है! शेयर मेन्यू खोलने के लिए 'PDF व्हाट्सएप भेजें' पर एक बार फिर टैप करें।",
    typeEnglishHint: "(अंग्रेज़ी में टाइप करें)",
    refreshPeriodBtn: "रिफ्रेश",
    // --- v12: POS पार्ट पेमेंट, ग्रुप स्क्रॉल/रैप, ऑफलाइन चेतावनी, डुप्लीकेट बारकोड ---
    posPartialLabel: "अभी मिला एडवांस / पार्ट पेमेंट (₹, वैकल्पिक)",
    posPartialPlaceholder: "0 (पूरा उधार)",
    posPartialModeLabel: "पेमेंट किस माध्यम से मिला",
    posBalanceDueLabel: "बाकी उधार रकम",
    posPartialFullNotice: "पूरी रकम मिल गई है — यह बिल पेड (Paid) के रूप में सेव होगा।",
    posPartialEditLockedNote: "इस बिल पर पहले से किस्तें दर्ज हैं। आगे का पेमेंट 'उधार खाता' या 'जमा करें' से जोड़ें।",
    toastPartialExceedsTotal: "एडवांस रकम कुल बिल से ज़्यादा नहीं हो सकती।",
    toastSeqOfflineError: "क्रम (Sequential) बिल नंबर के लिए इंटरनेट ज़रूरी है। इंटरनेट जोड़ें या ऑफलाइन बिलिंग के लिए सेटिंग्स में Smart फॉर्मेट चुनें।",
    toastOfflineTxError: "इस काम के लिए इंटरनेट ज़रूरी है। कृपया इंटरनेट जोड़कर फिर से कोशिश करें।",
    toastDuplicateSkuWarn: "ध्यान दें: यह बारकोड/SKU पहले से दूसरे सामान पर लगा है।",
    wrapChipsTitle: "सभी ग्रुप दिखाएं / एक लाइन में",
    partialUdhaarStatus: "आंशिक उधार",
    dueShortWord: "बाकी",





  }
};

function safeGetStorage(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function safeSetStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors in strict private browsing
  }
}

let currentLang = safeGetStorage("sarthipos_lang", "en");

export function getLang() {
  return currentLang;
}

export function setLang(lang) {
  currentLang = lang === "hi" ? "hi" : "en";
  safeSetStorage("sarthipos_lang", currentLang);
  document.documentElement.lang = currentLang;
  applyTranslations();
}

export function t(key) {
  return DICT[currentLang]?.[key] ?? DICT.en[key] ?? key;
}

export function applyTranslations() {
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key) {
      const val = t(key);
      if (typeof val === "string") el.textContent = val;
    }
  });
  document.querySelectorAll("[data-i18n-title]").forEach((el) => {
    const key = el.getAttribute("data-i18n-title");
    if (key) {
      const val = t(key);
      if (typeof val === "string") el.title = val;
    }
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (key) {
      const val = t(key);
      if (typeof val === "string") el.placeholder = val;
    }
  });
  const toggleText = currentLang === "en" ? "हिं" : "EN";
  const topLabel = document.getElementById("lang-toggle-label");
  const authLabel = document.getElementById("auth-lang-label");
  const guideLabel = document.getElementById("guide-lang-label");
  if (topLabel) topLabel.textContent = toggleText;
  if (authLabel) authLabel.textContent = toggleText;
  if (guideLabel) guideLabel.textContent = toggleText;
}
