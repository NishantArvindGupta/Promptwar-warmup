import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { runQuery, getQuery, allQuery } from './db.js';

dotenv.config();

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 5000;

// Security Middlewares
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "blob:"]
    }
  }
}));

app.use(cors({
  origin: ['http://localhost:5173', 'http://127.0.0.1:5173'], // Vite dev server urls
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  credentials: true
}));

app.use(express.json());

// Serve static public folder (for generated food category images)
app.use(express.static(join(__dirname, 'public')));

// Rate Limiting to prevent abuse
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 requests per windowMs
  message: { error: 'Too many requests from this IP, please try again after 15 minutes.' }
});
app.use('/api/', apiLimiter);

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', message: 'Cooking To-Do List backend is running.' });
});

// GET all saved meal plans
app.get('/api/plans', async (req, res) => {
  try {
    const plans = await allQuery('SELECT * FROM plans ORDER BY created_at DESC');
    res.json(plans);
  } catch (error) {
    console.error('Error fetching plans:', error);
    res.status(500).json({ error: 'Failed to retrieve saved meal plans.' });
  }
});

// GET details of a specific plan (including ingredients and substitutions)
app.get('/api/plans/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const plan = await getQuery('SELECT * FROM plans WHERE id = ?', [id]);
    if (!plan) {
      return res.status(404).json({ error: 'Meal plan not found.' });
    }
    
    // Parse instruction JSON strings
    plan.breakfast_instructions = JSON.parse(plan.breakfast_instructions || '[]');
    plan.lunch_instructions = JSON.parse(plan.lunch_instructions || '[]');
    plan.dinner_instructions = JSON.parse(plan.dinner_instructions || '[]');

    const groceries = await allQuery('SELECT * FROM groceries WHERE plan_id = ?', [id]);
    const substitutions = await allQuery('SELECT * FROM substitutions WHERE plan_id = ?', [id]);

    res.json({
      plan,
      groceries,
      substitutions
    });
  } catch (error) {
    console.error('Error fetching plan details:', error);
    res.status(500).json({ error: 'Failed to retrieve meal plan details.' });
  }
});

// PUT toggle grocery purchased status
app.put('/api/groceries/:id/toggle', async (req, res) => {
  const { id } = req.params;
  try {
    const item = await getQuery('SELECT is_purchased FROM groceries WHERE id = ?', [id]);
    if (!item) {
      return res.status(404).json({ error: 'Grocery item not found.' });
    }

    const newStatus = item.is_purchased === 1 ? 0 : 1;
    await runQuery('UPDATE groceries SET is_purchased = ? WHERE id = ?', [newStatus, id]);
    
    res.json({ success: true, is_purchased: newStatus });
  } catch (error) {
    console.error('Error toggling grocery item:', error);
    res.status(500).json({ error: 'Failed to update grocery list status.' });
  }
});

// DELETE meal plan
app.delete('/api/plans/:id', async (req, res) => {
  const { id } = req.params;
  try {
    // SQLite foreign key cascade delete will handle removing groceries and substitutions
    const result = await runQuery('DELETE FROM plans WHERE id = ?', [id]);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Meal plan not found.' });
    }
    res.json({ success: true, message: 'Meal plan deleted successfully.' });
  } catch (error) {
    console.error('Error deleting plan:', error);
    res.status(500).json({ error: 'Failed to delete meal plan.' });
  }
});

// POST generate a new meal plan using Gemini AI
app.post('/api/generate-plan', async (req, res) => {
  const { dayDescription, dietType, budgetLimit } = req.body;

  // Basic security input validation
  if (!dayDescription || typeof dayDescription !== 'string' || dayDescription.trim().length === 0) {
    return res.status(400).json({ error: 'Invalid day description.' });
  }
  if (!['vegetarian', 'non-vegetarian', 'mixed'].includes(dietType)) {
    return res.status(400).json({ error: 'Invalid diet type selected.' });
  }
  const parsedBudget = parseFloat(budgetLimit);
  if (isNaN(parsedBudget) || parsedBudget <= 0) {
    return res.status(400).json({ error: 'Invalid budget limit. Must be a positive number.' });
  }

  // Check if API key is present
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: 'GEMINI_API_KEY is not configured on the backend. Please add it to your .env file.'
    });
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    
    const systemPrompt = `You are a culinary planner assistant. Generate a highly personalized cooking and meal plan for a single day based on:
1. The user's day description (adjust preparation times and simplicity accordingly).
2. The user's diet type: ${dietType}. (Vegetarian means zero meat/fish, Non-Vegetarian means dishes containing meat/fish, Mixed/Blend is a combination).
3. The user's budget limit: $${parsedBudget}. Make sure to perform a feasibility study.

You must return your response in the exact JSON schema defined below. Do not include markdown formatting like backticks (e.g. \`\`\`json) in the response text itself, only return valid raw JSON.

JSON Schema:
{
  "breakfast": {
    "title": "Title of the breakfast dish",
    "instructions": ["Step 1", "Step 2", ...],
    "ingredients": [
      {
        "name": "ingredient name",
        "quantity": "quantity with units",
        "estimated_cost": 1.50,
        "category": "vegetable"
      }
    ]
  },
  "lunch": {
    "title": "Title of the lunch dish",
    "instructions": ["Step 1", "Step 2", ...],
    "ingredients": [
      {
        "name": "ingredient name",
        "quantity": "quantity with units",
        "estimated_cost": 2.50,
        "category": "meat"
      }
    ]
  },
  "dinner": {
    "title": "Title of the dinner dish",
    "instructions": ["Step 1", "Step 2", ...],
    "ingredients": [
      {
        "name": "ingredient name",
        "quantity": "quantity with units",
        "estimated_cost": 4.00,
        "category": "pantry"
      }
    ]
  },
  "substitutions": [
    {
      "original_item": "original ingredient name",
      "substituted_item": "substitution ingredient name",
      "reason": "short explanation for why this is a good substitution"
    }
  ],
  "budget_analysis": {
    "total_cost": 8.00,
    "is_feasible": true,
    "explanation": "Brief breakdown explaining why the plan fits the budget or what adjustments were made."
  }
}

Rules:
- Category must be exactly one of: "vegetable", "fruit", "meat", "dairy", "pantry".
- Be realistic with the estimated ingredient costs.
- Do not add markdown syntax to the response.`;

    const userPrompt = `Day Description: "${dayDescription}"\nDiet Preference: ${dietType}\nBudget Limit: $${parsedBudget}`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        { role: 'user', parts: [{ text: `${systemPrompt}\n\nUser Input:\n${userPrompt}` }] }
      ],
      config: {
        responseMimeType: 'application/json'
      }
    });

    const responseText = response.text;
    console.log("Raw Response received from Gemini");

    let mealPlan;
    try {
      mealPlan = JSON.parse(responseText);
    } catch (parseErr) {
      console.error('Failed to parse Gemini response text as JSON:', responseText);
      return res.status(500).json({ error: 'Failed to generate a valid structured meal plan. Please try again.' });
    }

    // Database operations to save the generated plan
    const { breakfast, lunch, dinner, substitutions, budget_analysis } = mealPlan;
    
    const insertPlanResult = await runQuery(
      `INSERT INTO plans (
        day_description, diet_type, budget_limit, 
        breakfast_title, breakfast_instructions,
        lunch_title, lunch_instructions,
        dinner_title, dinner_instructions,
        total_cost, is_feasible, feasibility_explanation
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        dayDescription,
        dietType,
        parsedBudget,
        breakfast.title,
        JSON.stringify(breakfast.instructions || []),
        lunch.title,
        JSON.stringify(lunch.instructions || []),
        dinner.title,
        JSON.stringify(dinner.instructions || []),
        budget_analysis.total_cost,
        budget_analysis.is_feasible ? 1 : 0,
        budget_analysis.explanation
      ]
    );

    const planId = insertPlanResult.id;

    // Consolidate identical grocery items from breakfast, lunch, and dinner to avoid duplication in shopping list
    const ingredientMap = new Map();

    const addIngredients = (ingredientsList) => {
      if (!Array.isArray(ingredientsList)) return;
      for (const ing of ingredientsList) {
        const key = ing.name.trim().toLowerCase();
        if (ingredientMap.has(key)) {
          const existing = ingredientMap.get(key);
          existing.quantity = `${existing.quantity} + ${ing.quantity}`;
          existing.estimated_cost += (ing.estimated_cost || 0);
        } else {
          ingredientMap.set(key, {
            name: ing.name.trim(),
            quantity: ing.quantity,
            estimated_cost: ing.estimated_cost || 0,
            category: (ing.category || 'pantry').toLowerCase()
          });
        }
      }
    };

    addIngredients(breakfast.ingredients);
    addIngredients(lunch.ingredients);
    addIngredients(dinner.ingredients);

    // Insert groceries into SQLite
    for (const ing of ingredientMap.values()) {
      let category = ing.category;
      if (!['vegetable', 'fruit', 'meat', 'dairy', 'pantry'].includes(category)) {
        category = 'pantry';
      }
      const imagePath = `/images/${category}.png`;

      await runQuery(
        `INSERT INTO groceries (plan_id, item_name, quantity, estimated_cost, image_path, is_purchased)
         VALUES (?, ?, ?, ?, ?, 0)`,
        [planId, ing.name, ing.quantity, ing.estimated_cost, imagePath]
      );
    }

    // Insert substitutions into SQLite
    if (Array.isArray(substitutions)) {
      for (const sub of substitutions) {
        await runQuery(
          `INSERT INTO substitutions (plan_id, original_item, substituted_item, reason)
           VALUES (?, ?, ?, ?)`,
          [planId, sub.original_item, sub.substituted_item, sub.reason]
        );
      }
    }

    // Retrieve full saved response structure
    const dbPlan = await getQuery('SELECT * FROM plans WHERE id = ?', [planId]);
    dbPlan.breakfast_instructions = JSON.parse(dbPlan.breakfast_instructions);
    dbPlan.lunch_instructions = JSON.parse(dbPlan.lunch_instructions);
    dbPlan.dinner_instructions = JSON.parse(dbPlan.dinner_instructions);

    const dbGroceries = await allQuery('SELECT * FROM groceries WHERE plan_id = ?', [planId]);
    const dbSubstitutions = await allQuery('SELECT * FROM substitutions WHERE plan_id = ?', [planId]);

    res.status(201).json({
      plan: dbPlan,
      groceries: dbGroceries,
      substitutions: dbSubstitutions
    });

  } catch (error) {
    console.error('Error generating meal plan:', error);
    res.status(500).json({ error: 'AI Generation failed. Check your API key or network connection.' });
  }
});

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
