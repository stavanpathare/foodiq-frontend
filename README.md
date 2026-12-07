# FoodIQ 2.0

**FoodIQ 2.0** is a web application that allows users to upload product labels and get instant health analysis. It works in **two modes**:  

1. **Food Mode 🥗** – Reads nutrition facts (calories, protein, sugar, fat, sodium) and explains recognized food ingredients. Users can review or correct the OCR ingredient list; saved allergy and dietary preferences produce possible-match warnings.  
2. **Skin-care Mode 💧** – Analyzes cosmetic or skincare ingredient lists and provides safety & benefits for the skin.  

The app is **mobile-friendly** and uses **OCR (Tesseract.js)** to read text from images.

---

## Features

- **Image Upload**: Users can upload photos of food or skincare labels.  
- **OCR Text Extraction**: Automatically reads text from the uploaded image.  
- **Food Analysis**:  
  - Detects calories, protein, sugar, fat, and sodium.  
  - Shows an approximate nutrition estimate based on detected amounts; it does not treat the mere presence of a nutrient name as a high amount.  
- **Food Ingredient Knowledge**:
  - Extracts a best-effort ingredient list from scanned label text.
  - Explains recognized ingredients using the local `food-ingredients.json` reference list.
  - Lets users correct the OCR text and flags possible matches to saved allergies or dietary preferences.
  - Unknown ingredients remain unclassified; warnings are not a guarantee of allergen safety.
- **Skin-care Analysis**:  
  - Detects beneficial, risky, and harmful ingredients.  
  - Provides safety advice and skin impact.  
- **Tab-style Mode Toggle**: Switch easily between Food and Skin-care modes.  
- **Mobile Responsive**: Works well on smartphones, tablets, and desktops.  

---

## Tech Stack

- **Frontend**: HTML, CSS, JavaScript  
- **OCR**: [Tesseract.js](https://github.com/naptha/tesseract.js)  
- **No backend required** (Phase 1 runs entirely in the browser)  

---

## Testing

- Install dependencies: `npm install`  
- Run automated unit tests: `npm test`  

---



