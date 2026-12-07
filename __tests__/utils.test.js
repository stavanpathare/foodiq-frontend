const {
  analyzeFoodIngredients,
  analyzeText,
  computeHealthScore,
  extractIngredientList,
  extractNutritionBasis,
  extractNutrients,
  normalizeAllergies,
  getDetectedModeFromClassName,
  splitIngredientList
} = require('../utils');
const foodIngredientReference = require('../food-ingredients.json');

const foodIngredients = {
  salt: {
    aliases: ['sodium chloride'],
    category: 'Seasoning',
    purpose: 'Adds flavor.',
    allergens: [],
    dietary: { vegan: true, vegetarian: true }
  },
  whey: {
    aliases: ['whey protein'],
    category: 'Dairy protein',
    purpose: 'A milk-derived protein.',
    allergens: ['milk'],
    dietary: { vegan: false, vegetarian: true }
  },
  gelatin: {
    aliases: ['gelatine'],
    category: 'Gelling agent',
    purpose: 'Creates a gel-like texture.',
    allergens: [],
    dietary: { vegan: false, vegetarian: false }
  }
};

describe('FoodIQ utility functions', () => {
  test('extracts nutrition values from text', () => {
    const text = 'Calories 220, Protein 12 g, Sugar 10g, Total Fat 8 g, Sodium 450 mg';
    expect(extractNutrients(text)).toEqual({
      calories: 220,
      protein: 12,
      sugar: 10,
      fat: 8,
      sodium: 450
    });
  });

  test('reads values when label units appear before the amounts', () => {
    const text = [
      'Nutrition Information',
      'Energy (kcal) 56',
      'Protein (g) 2.2',
      'Carbohydrate (g) 8.6',
      'Total Sugars (g) 6.7',
      'Added Sugars (g) 6.5',
      'Total Fat (g) 1.5',
      'Saturated Fat (g) 1.3',
      'Cholesterol (mg) 4.3',
      'Sodium (mg) 57.3'
    ].join('\n');

    expect(extractNutrients(text)).toEqual({
      calories: 56,
      protein: 2.2,
      sugar: 6.7,
      fat: 1.5,
      sodium: 57.3
    });
    expect(extractNutrients('Energy (kJ) 234').calories).toBeNull();
  });

  test('preserves the nutrition basis shown on the label', () => {
    expect(extractNutritionBasis('Per 100 ml')).toBe('per 100 ml');
    expect(extractNutritionBasis('Nutrition per serving')).toBe('per serving');
    expect(extractNutritionBasis('Nutrition Information')).toBe('as listed on label');
  });

  test('computes health score consistently', () => {
    const score = computeHealthScore({ calories: 220, protein: 12, sugar: 8, fat: 6, sodium: 1500 });
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  test('does not infer nutrient amounts from nutrient names alone', () => {
    const result = analyzeText('Contains sugar and protein.', 'food');
    expect(result.score).toBe(80);
    expect(result.reason).toContain('their amounts determine');
  });

  test('analyzes skincare text for ingredients', () => {
    const result = analyzeText('This lotion contains paraben and aloe.', 'skin');
    expect(result.score).toBeLessThan(80);
    expect(result.reason).toContain('paraben may irritate skin');
  });

  test('normalizes allergy input string', () => {
    expect(normalizeAllergies(' dairy, NUTS,  eggs ')).toEqual(['dairy', 'nuts', 'eggs']);
  });

  test('extracts the ingredient section without swallowing later label sections', () => {
    expect(extractIngredientList(
      'Ingredients: Whole wheat flour, sugar (cane sugar, molasses), salt. Contains: Wheat. Nutrition Facts'
    )).toBe('Whole wheat flour, sugar (cane sugar, molasses), salt');
    expect(extractIngredientList('Calories 100, Protein 3 g')).toBe('');
  });

  test('extracts ingredient lists with an unpunctuated heading and matches additive codes', () => {
    const label = [
      'Nutrition Information',
      'INGREDIENTS',
      "Cow's milk (55%), water, milk solids, sugar, coffee (0.2%), additives (440, 415), acidity regulators (330, 331), emulsifier (322), stabilizer (407) and iodized salt.",
      'Allergen Note: Contains Milk and Soy.'
    ].join('\n');
    const ingredientList = extractIngredientList(label);
    const analysis = analyzeFoodIngredients(
      ingredientList,
      label,
      { allergies: ['milk', 'soy'] },
      foodIngredientReference
    );

    expect(ingredientList).toContain('Cow\'s milk');
    expect(ingredientList).not.toContain('Allergen Note');
    expect(analysis.matches.map(match => match.name)).toEqual(expect.arrayContaining([
      'milk', 'water', 'sugar', 'coffee', 'pectin', 'xanthan gum',
      'citric acid', 'sodium citrate', 'lecithin', 'carrageenan', 'salt'
    ]));
    expect(analysis.warnings.map(warning => warning.text).join(' ')).toContain('soy allergen match');
  });

  test('splits top-level ingredients but preserves commas inside parentheses', () => {
    expect(splitIngredientList('sugar (cane sugar, molasses), salt')).toEqual([
      'sugar (cane sugar, molasses)',
      'salt'
    ]);
  });

  test('matches complete ingredient names and leaves unknown names unclassified', () => {
    const result = analyzeFoodIngredients(
      'sodium chloride, salted caramel, mystery ingredient',
      '',
      null,
      foodIngredients
    );

    expect(result.matches.map(match => match.name)).toEqual(['salt']);
    expect(result.unknown).toEqual(['salted caramel', 'mystery ingredient']);
  });

  test('shows warnings for the saved allergy and vegan preference', () => {
    const result = analyzeFoodIngredients(
      'whey protein, gelatin',
      'Ingredients: whey protein, gelatin',
      { allergies: ['dairy'], diet: 'Vegan' },
      foodIngredients
    );

    expect(result.warnings.map(warning => warning.type)).toEqual(['allergy', 'diet', 'diet']);
    expect(result.warnings[0].text).toContain('dairy allergen match');
    expect(result.warnings.some(warning => warning.text.includes('gelatin'))).toBe(true);
  });

  test('does not treat partial word matches as allergy evidence', () => {
    const result = analyzeFoodIngredients(
      'malted barley',
      'Ingredients: malted barley',
      { allergies: ['salt'] },
      foodIngredients
    );

    expect(result.warnings).toEqual([]);
  });

  test('uses ingredient text and allergen declarations, not unrelated OCR text, for allergy matches', () => {
    const unrelated = analyzeFoodIngredients(
      'malt',
      'Product description mentions whey flavor.',
      { allergies: ['dairy'] },
      foodIngredients
    );
    const declared = analyzeFoodIngredients(
      'sugar',
      'Ingredients: sugar. Contains: Milk.',
      { allergies: ['dairy'] },
      foodIngredients
    );

    expect(unrelated.warnings).toEqual([]);
    expect(declared.warnings[0].text).toContain('scanned label text includes "milk"');
  });

  test('detects skin-care mode from class name', () => {
    expect(getDetectedModeFromClassName('Moisturizing lotion bottle')).toBe('skin');
    expect(getDetectedModeFromClassName('Chocolate bar')).toBe('food');
  });
});
