const foodKeywords = ["sugar", "fat", "sodium", "salt", "calorie", "protein"];
const skincareBad = ["paraben", "sulfate", "alcohol", "fragrance", "silicone"];
const skincareGood = ["vitamin e", "aloe", "niacinamide", "ceramide", "hyaluronic", "shea butter"];

function normalizeAllergies(value) {
  if (!value || typeof value !== 'string') return [];
  return value
    .split(',')
    .map(item => item.trim().toLowerCase())
    .filter(Boolean);
}

function normalizeIngredientText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function extractIngredientList(text) {
  const source = String(text || '').replace(/\r/g, '\n');
  const marker = /(?:^|\n)\s*ingredients?(?:\s+list)?\s*(?::|-)?\s*/im.exec(source);
  if (!marker) return '';

  let list = source.slice(marker.index + marker[0].length);
  const stop = /(?:\n\s*(?:contains\b|may contain\b|allergen (?:information|note)\b)|\b(?:contains\s*:|may contain\b|allergen (?:information|note)\b|nutrition facts\b|nutrition information\b|serving size\b|directions\b|storage instructions\b|distributed by\b|manufactured by\b))/i.exec(list);
  if (stop) list = list.slice(0, stop.index);

  return list
    .replace(/^[\s:;,.\-\[\]()]+/, '')
    .replace(/[\s;,.:\-\[\]()]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseNutritionAmount(value) {
  const match = String(value || '').match(/^\s*[:=]?\s*(?:(?:\(\s*(?:g|mg|kcal|kj|ml)\s*\)|(?:g|mg|kcal|kj|ml)\b)\s*[:=]?\s*)?([0-9]+(?:[.,][0-9]+)?)/i);
  if (!match) return null;

  const number = match[1];
  const normalized = /^\d{1,3}(?:,\d{3})+$/.test(number)
    ? number.replace(/,/g, '')
    : number.replace(',', '.');
  return parseFloat(normalized);
}

function extractNutritionValue(text, labelPattern, options) {
  const lines = String(text || '').split(/\r?\n/);

  for (let index = 0; index < lines.length; index += 1) {
    const label = labelPattern.exec(lines[index]);
    if (!label) continue;

    if (options && options.energy && /\bkj\b/i.test(lines[index]) && !/\bkcal\b/i.test(lines[index])) {
      continue;
    }

    const sameLineValue = parseNutritionAmount(lines[index].slice(label.index + label[0].length));
    if (sameLineValue != null) return sameLineValue;

    const nextLineValue = parseNutritionAmount(lines[index + 1]);
    if (nextLineValue != null) return nextLineValue;
  }

  return null;
}

function splitIngredientList(value) {
  const ingredients = [];
  let start = 0;
  let depth = 0;
  const text = String(value || '');

  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1;
    else if (text[i] === ')') depth = Math.max(0, depth - 1);
    else if (text[i] === ',' && depth === 0) {
      ingredients.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }

  if (text.slice(start).trim()) ingredients.push(text.slice(start).trim());
  return ingredients.filter(Boolean);
}

function containsIngredientPhrase(text, phrase) {
  const normalizedText = normalizeIngredientText(text);
  const normalizedPhrase = normalizeIngredientText(phrase);
  return Boolean(normalizedPhrase) && ` ${normalizedText} `.includes(` ${normalizedPhrase} `);
}

const allergenGroups = {
  milk: ['milk', 'dairy', 'casein', 'whey', 'lactose', 'milk powder', 'cream', 'butter', 'cheese', 'buttermilk'],
  egg: ['egg', 'eggs', 'albumin', 'ovalbumin', 'egg white', 'egg yolk'],
  peanut: ['peanut', 'peanuts', 'groundnut', 'groundnuts'],
  tree_nut: ['tree nut', 'tree nuts', 'almond', 'almonds', 'cashew', 'cashews', 'walnut', 'walnuts', 'pecan', 'pecans', 'pistachio', 'pistachios', 'hazelnut', 'hazelnuts', 'macadamia', 'brazil nut'],
  wheat: ['wheat', 'semolina', 'durum', 'spelt'],
  gluten: ['gluten', 'wheat', 'barley', 'rye', 'malt'],
  soy: ['soy', 'soya', 'soybean', 'soybeans', 'soy sauce', 'tofu', 'miso', 'tempeh', 'edamame'],
  sesame: ['sesame', 'tahini'],
  fish: ['fish', 'anchovy', 'anchovies'],
  shellfish: ['shellfish', 'shrimp', 'prawn', 'crab', 'lobster', 'crayfish']
};

function getAllergyGroups(allergy) {
  const normalized = normalizeIngredientText(allergy);
  if (normalized === 'nut' || normalized === 'nuts') return ['peanut', 'tree_nut'];

  return Object.keys(allergenGroups).filter(group =>
    group === normalized || allergenGroups[group].some(alias => normalizeIngredientText(alias) === normalized)
  );
}

function extractAllergenStatements(text) {
  const source = String(text || '');
  const statementPattern = /(?:\bcontains\s*:|\bmay contain\b|^\s*contains\b|\ballergen (?:information|note)\s*:?\s*(?:contains\b)?)/gim;
  const statements = [];
  let match;

  while ((match = statementPattern.exec(source)) !== null) {
    let statement = match[0];
    const sameLineText = source.slice(statementPattern.lastIndex).match(/^[^\r\n]*/);
    if (sameLineText) statement += ` ${sameLineText[0]}`;
    if (!sameLineText || !sameLineText[0].trim()) {
      const nextLine = source.slice(statementPattern.lastIndex).match(/^[ \t]*\r?\n[ \t]*([^\r\n]+)/);
      if (nextLine) statement += ` ${nextLine[1]}`;
    }
    statements.push(statement);
  }

  return statements.join(' ');
}

function analyzeFoodIngredients(ingredientText, sourceText, profile, database) {
  const entries = Object.entries(database || {});
  const matches = [];
  const unknown = [];
  const components = splitIngredientList(ingredientText);

  components.forEach(component => {
    const normalizedComponent = normalizeIngredientText(component);
    if (!normalizedComponent) return;

    const found = entries
      .map(([name, details]) => {
        const aliases = [name].concat(details.aliases || []);
        const matchedAlias = aliases
          .filter(alias => containsIngredientPhrase(normalizedComponent, alias))
          .sort((a, b) => normalizeIngredientText(b).length - normalizeIngredientText(a).length)[0];
        return matchedAlias ? { name, details, matchedAlias } : null;
      })
      .filter(Boolean);

    if (!found.length) {
      unknown.push(component);
      return;
    }

    found.forEach(({ name, details, matchedAlias }) => {
      if (!matches.some(match => match.name === name)) {
        matches.push({
          name,
          matchedAlias,
          category: details.category,
          purpose: details.purpose,
          context: details.context,
          allergens: details.allergens || [],
          dietary: details.dietary || {}
        });
      }
    });
  });

  const warnings = [];
  const allergies = Array.isArray(profile && profile.allergies)
    ? profile.allergies
    : normalizeAllergies(profile && profile.allergies);
  const labelText = `${String(ingredientText || '')} ${extractAllergenStatements(sourceText)}`;

  allergies.forEach(allergy => {
    const groups = getAllergyGroups(allergy);
    const terms = groups.length
      ? groups.reduce((all, group) => all.concat(allergenGroups[group]), [])
      : [allergy];
    const labelMatch = terms.find(term => containsIngredientPhrase(labelText, term));
    const databaseMatch = matches.find(match =>
      match.allergens.some(allergen => groups.includes(allergen))
    );

    if (labelMatch || databaseMatch) {
      const evidence = databaseMatch
        ? `${databaseMatch.name} is associated with ${allergy}.`
        : `The scanned label text includes "${labelMatch}".`;
      warnings.push({
        type: 'allergy',
        text: `Possible ${allergy} allergen match: ${evidence} Check the package label and manufacturer information.`
      });
    }
  });

  const diet = String(profile && profile.diet || '').toLowerCase();
  if (diet === 'vegan' || diet === 'vegetarian') {
    matches.forEach(match => {
      if (match.dietary[diet] === false) {
        warnings.push({
          type: 'diet',
          text: `${match.name} may not fit your ${diet} preference.`
        });
      }
    });
  }

  return { matches, unknown, warnings, components };
}

function extractNutrients(text) {
  const labelBoundary = '(?:^|[\\r\\n,]\\s*)[\\-*•]?\\s*';
  return {
    protein: extractNutritionValue(text, new RegExp(`${labelBoundary}protein\\b`, 'i')),
    sugar: extractNutritionValue(text, new RegExp(`${labelBoundary}total\\s+sugars?\\b`, 'i')) ??
      extractNutritionValue(text, new RegExp(`${labelBoundary}sugars?\\b`, 'i')),
    fat: extractNutritionValue(text, new RegExp(`${labelBoundary}total\\s+fat\\b`, 'i')) ??
      extractNutritionValue(text, new RegExp(`${labelBoundary}fat\\b`, 'i')),
    sodium: extractNutritionValue(text, new RegExp(`${labelBoundary}sodium\\b`, 'i')),
    calories: extractNutritionValue(text, new RegExp(`${labelBoundary}(?:energy|calories?)\\b`, 'i'), { energy: true })
  };
}

function extractNutritionBasis(text) {
  const source = String(text || '');
  const quantity = /\bper\s+([0-9]+(?:[.,][0-9]+)?)\s*(g|ml)\b/i.exec(source);
  if (quantity) return `per ${quantity[1].replace(',', '.')} ${quantity[2].toLowerCase()}`;
  if (/\bper\s+serving\b/i.test(source)) return 'per serving';
  return 'as listed on label';
}

function computeHealthScore(nutrients) {
  let score = 50;
  if (nutrients.protein >= 10) score += 15;
  else if (nutrients.protein >= 5) score += 8;
  else if (nutrients.protein != null) score -= 5;

  if (nutrients.sugar > 30) score -= 30;
  else if (nutrients.sugar > 20) score -= 18;
  else if (nutrients.sugar > 10) score -= 6;
  else if (nutrients.sugar != null) score += 4;

  if (nutrients.fat > 25) score -= 20;
  else if (nutrients.fat > 15) score -= 12;
  else if (nutrients.fat != null) score += 3;

  if (nutrients.sodium > 3000) score -= 18;
  else if (nutrients.sodium > 2000) score -= 10;
  else if (nutrients.sodium != null) score += 2;

  if (nutrients.calories > 600) score -= 10;
  else if (nutrients.calories < 80) score -= 4;
  else if (nutrients.calories != null) score += 2;

  return Math.max(0, Math.min(100, Math.round(score)));
}

function analyzeText(extractedText, category) {
  const text = String(extractedText).toLowerCase();
  let healthScore = 80;
  let reason = "Looks balanced.";
  const warnings = [];

  if (category === 'food') {
    const hasNutrient = foodKeywords.some((item) => text.includes(item));
    if (!hasNutrient) {
      reason = 'No nutrition info found, unable to verify healthiness.';
    } else {
      reason = 'Nutrition labels list nutrient names; their amounts determine the nutrition estimate.';
    }
  } else if (category === 'skincare' || category === 'skin') {
    skincareBad.forEach((item) => {
      if (text.includes(item)) {
        warnings.push(`${item} may irritate skin`);
        healthScore -= 20;
      }
    });

    skincareGood.forEach((item) => {
      if (text.includes(item)) {
        healthScore += 10;
      }
    });

    if (warnings.length > 0) {
      reason = 'Contains harsh chemicals: ' + warnings.join(', ');
    } else {
      reason = 'Safe skincare formula with gentle ingredients.';
    }
  }

  return { score: Math.max(0, Math.min(100, healthScore)), reason };
}

function getDetectedModeFromClassName(className) {
  const lower = String(className).toLowerCase();
  const skinTerms = ['lotion', 'cream', 'toothpaste', 'soap', 'bottle', 'cosmetic', 'skin', 'serum'];
  return skinTerms.some(term => lower.includes(term)) ? 'skin' : 'food';
}

if (typeof window !== 'undefined') {
  window.FoodIQ = window.FoodIQ || {};
  Object.assign(window.FoodIQ, {
    normalizeAllergies,
    normalizeIngredientText,
    extractIngredientList,
    extractAllergenStatements,
    extractNutritionValue,
    splitIngredientList,
    analyzeFoodIngredients,
    extractNutrients,
    extractNutritionBasis,
    computeHealthScore,
    analyzeText,
    getDetectedModeFromClassName
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    normalizeAllergies,
    normalizeIngredientText,
    extractIngredientList,
    extractAllergenStatements,
    extractNutritionValue,
    splitIngredientList,
    analyzeFoodIngredients,
    extractNutrients,
    extractNutritionBasis,
    computeHealthScore,
    analyzeText,
    getDetectedModeFromClassName
  };
}
