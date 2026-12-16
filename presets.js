// Modular shop preset registry for SarthiPOS.
// To add a new shop type later (e.g. Medical Store, Hardware, Mobile Shop),
// simply append another entry to SHOP_PRESETS following the same shape.

export const SHOP_PRESETS = {
  kirana: {
    id: "kirana",
    icon: "storefront",
    name: { en: "Kirana Shop (FMCG)", hi: "किराना दुकान (FMCG)" },
    desc: { en: "Groceries, oil, snacks, dairy & home care", hi: "राशन, तेल, नमकीन, दूध और घर का सामान" },
    units: ["pcs", "pkt", "kg", "g", "L", "ml", "box"],
    hasSizeTag: false,
    sizeOptions: [],
    groups: {
      "Atta, Rice & Dal": ["Atta & Flour", "Rice", "Pulses / Dal"],
      "Oil & Spices": ["Cooking Oil", "Masala & Spices", "Salt & Sugar"],
      "Snacks & Drinks": ["Biscuits & Namkeen", "Cold Drinks", "Tea & Coffee"],
      "Dairy & Bakery": ["Milk & Curd", "Bread & Eggs"],
      "Personal & Home Care": ["Soaps & Shampoos", "Detergents & Cleaners"]
    }
  },
  autoparts: {
    id: "autoparts",
    icon: "build",
    name: { en: "Automobile Parts", hi: "ऑटो पार्ट्स दुकान" },
    desc: { en: "Oils, brakes, electricals, tyres & spares", hi: "इंजन ऑयल, ब्रेक, लाइट्स, टायर और स्पेयर पार्ट्स" },
    units: ["pcs", "set", "pair", "L", "ml", "kit"],
    hasSizeTag: false,
    sizeOptions: [],
    groups: {
      "Engine & Oils": ["Engine Oil", "Filters (Oil/Air)", "Spark Plugs", "Gaskets & Belts"],
      "Brakes & Clutch": ["Brake Pads & Shoes", "Clutch Plates", "Cables"],
      "Electrical & Lights": ["Batteries", "Bulbs & LEDs", "Horns & Switches"],
      "Body & Accessories": ["Mirrors & Indicators", "Seat Covers", "Nuts & Bolts"],
      "Tyres & Tubes": ["Tyres", "Tubes", "Puncture Kits"]
    }
  },
  clothes: {
    id: "clothes",
    icon: "checkroom",
    name: { en: "Readymade Clothes", hi: "रेडीमेड कपड़े की दुकान" },
    desc: { en: "Men's, women's, kids' & winter wear", hi: "मेंस, लेडीज़, बच्चों और सर्दी के कपड़े" },
    units: ["pcs", "set", "pair"],
    hasSizeTag: true,
    sizeOptions: ["XS", "S", "M", "L", "XL", "XXL", "3XL", "Free Size"],
    groups: {
      "Men's Wear": ["Shirts", "T-Shirts", "Jeans & Trousers", "Ethnic Wear"],
      "Women's Wear": ["Kurtis & Suits", "Sarees", "Tops & Jeans", "Dupattas"],
      "Kids' Wear": ["Boys Wear", "Girls Wear", "Infant Sets"],
      "Winter & Innerwear": ["Jackets & Sweaters", "Innerwear & Socks"]
    }
  },
  custom: {
    id: "custom",
    icon: "category",
    name: { en: "Other / Custom Shop", hi: "अन्य / कस्टम दुकान" },
    desc: { en: "Start clean and make your own groups", hi: "अपनी पसंद से ग्रुप और सामान बनाएं" },
    units: ["pcs", "box", "set", "kg", "pkt"],
    hasSizeTag: false,
    sizeOptions: [],
    groups: {
      "General": ["Regular Items", "Featured"]
    }
  }
};

export function getPreset(typeId) {
  return SHOP_PRESETS[typeId] || SHOP_PRESETS.custom;
}
