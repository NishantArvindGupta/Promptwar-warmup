import React, { useState, useEffect } from 'react';

function App() {
  const [activeTab, setActiveTab] = useState('planner');
  const [dayDescription, setDayDescription] = useState('');
  const [dietType, setDietType] = useState('mixed');
  const [budgetLimit, setBudgetLimit] = useState('15');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  const [activePlan, setActivePlan] = useState(null);
  const [historyList, setHistoryList] = useState([]);
  
  // Track cooking recipe step check statuses locally
  const [checkedSteps, setCheckedSteps] = useState({});

  // Load history list on startup
  useEffect(() => {
    fetchHistory();
  }, []);

  const fetchHistory = async () => {
    try {
      const res = await fetch('/api/plans');
      if (res.ok) {
        const data = await res.json();
        setHistoryList(data);
      }
    } catch (err) {
      console.error('Error fetching history:', err);
    }
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!dayDescription.trim()) {
      setError('Please describe your day to get a personalized meal plan.');
      return;
    }
    if (parseFloat(budgetLimit) <= 0 || isNaN(parseFloat(budgetLimit))) {
      setError('Please specify a positive budget limit.');
      return;
    }

    setLoading(true);
    setError('');
    setActivePlan(null);
    setCheckedSteps({});

    try {
      const res = await fetch('/api/generate-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dayDescription,
          dietType,
          budgetLimit
        })
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate meal plan. Please check your inputs or API key setup.');
      }

      setActivePlan(data);
      setActiveTab('active-plan');
      fetchHistory(); // refresh history list
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadPlanDetail = async (planId) => {
    setLoading(true);
    setError('');
    setCheckedSteps({});
    try {
      const res = await fetch(`/api/plans/${planId}`);
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Failed to retrieve meal plan details.');
      }
      const data = await res.json();
      setActivePlan(data);
      setActiveTab('active-plan');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (planId, e) => {
    e.stopPropagation(); // prevent loading plan details
    if (!confirm('Are you sure you want to delete this meal plan?')) return;

    try {
      const res = await fetch(`/api/plans/${planId}`, { method: 'DELETE' });
      if (res.ok) {
        if (activePlan && activePlan.plan.id === planId) {
          setActivePlan(null);
          setActiveTab('planner');
        }
        fetchHistory();
      } else {
        const errData = await res.json();
        alert(errData.error || 'Failed to delete meal plan.');
      }
    } catch (err) {
      console.error('Error deleting plan:', err);
    }
  };

  const toggleGroceryStatus = async (groceryId) => {
    try {
      const res = await fetch(`/api/groceries/${groceryId}/toggle`, { method: 'PUT' });
      if (res.ok) {
        const updated = await res.json();
        // Update local state
        setActivePlan(prev => {
          if (!prev) return null;
          const updatedGroceries = prev.groceries.map(item => {
            if (item.id === groceryId) {
              return { ...item, is_purchased: updated.is_purchased };
            }
            return item;
          });
          return { ...prev, groceries: updatedGroceries };
        });
      }
    } catch (err) {
      console.error('Error toggling grocery item:', err);
    }
  };

  const toggleRecipeStep = (mealKey, stepIndex) => {
    const stepKey = `${mealKey}-${stepIndex}`;
    setCheckedSteps(prev => ({
      ...prev,
      [stepKey]: !prev[stepKey]
    }));
  };

  const formatDate = (dateString) => {
    const options = { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' };
    return new Date(dateString).toLocaleDateString('en-US', options);
  };

  return (
    <div className="app-container">
      {/* Header */}
      <header className="app-header">
        <div className="brand">
          <span className="logo-icon">🍳</span>
          <h1>BitePlan</h1>
        </div>
        <nav className="nav-tabs">
          <button 
            className={`tab-btn ${activeTab === 'planner' ? 'active' : ''}`}
            onClick={() => setActiveTab('planner')}
          >
            New Planner
          </button>
          {activePlan && (
            <button 
              className={`tab-btn ${activeTab === 'active-plan' ? 'active' : ''}`}
              onClick={() => setActiveTab('active-plan')}
            >
              Current Plan
            </button>
          )}
          <button 
            className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('history');
              fetchHistory();
            }}
          >
            Saved Plans ({historyList.length})
          </button>
        </nav>
      </header>

      {/* Main UI body */}
      <main>
        {error && (
          <div className="error-banner">
            <span>⚠️</span>
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="loader-container">
            <div className="spinner"></div>
            <div className="loading-text">Crafting your personalized culinary day...</div>
          </div>
        ) : (
          <>
            {/* View 1: New Planner Form */}
            {activeTab === 'planner' && (
              <div className="glass-card planner-form-container">
                <h2 style={{ marginBottom: '1.5rem', fontWeight: 600 }}>Create Your Cooking Schedule</h2>
                <form onSubmit={handleGenerate}>
                  <div className="form-group">
                    <label className="form-label">How does your day look like?</label>
                    <textarea 
                      className="textarea-input"
                      value={dayDescription}
                      onChange={(e) => setDayDescription(e.target.value)}
                      placeholder="e.g. I work from home, have high meetings in the afternoon, want a simple quick lunch and a hearty dinner with my partner."
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label">Dietary Preference</label>
                    <div className="diet-selector">
                      <button
                        type="button"
                        className={`diet-pill ${dietType === 'vegetarian' ? 'active' : ''}`}
                        onClick={() => setDietType('vegetarian')}
                      >
                        <span className="diet-icon">🥦</span>
                        <span>Vegetarian</span>
                      </button>
                      <button
                        type="button"
                        className={`diet-pill ${dietType === 'non-vegetarian' ? 'active' : ''}`}
                        onClick={() => setDietType('non-vegetarian')}
                      >
                        <span className="diet-icon">🍗</span>
                        <span>Non-Veg</span>
                      </button>
                      <button
                        type="button"
                        className={`diet-pill ${dietType === 'mixed' ? 'active' : ''}`}
                        onClick={() => setDietType('mixed')}
                      >
                        <span className="diet-icon">🥗</span>
                        <span>Mixed Blend</span>
                      </button>
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Target Budget Limit ($)</label>
                    <div className="budget-input-wrapper">
                      <span className="currency-symbol">$</span>
                      <input 
                        type="number" 
                        step="0.01"
                        min="1"
                        className="text-input budget-input"
                        value={budgetLimit}
                        onChange={(e) => setBudgetLimit(e.target.value)}
                      />
                    </div>
                  </div>

                  <button type="submit" className="btn-primary">
                    <span>✨</span>
                    <span>Generate AI Cooking Plan</span>
                  </button>
                </form>
              </div>
            )}

            {/* View 2: Active Plan Dashboard */}
            {activeTab === 'active-plan' && activePlan && (
              <div className="dashboard-grid">
                {/* Left Side: Cooking steps checklist */}
                <div className="meals-section">
                  <h2 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.25rem' }}>Your Recipe To-Do List</h2>
                  <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem', fontSize: '0.9rem' }}>
                    Cross off preparation tasks as you progress throughout the day.
                  </p>

                  {/* Breakfast Card */}
                  <div className="glass-card meal-card">
                    <div className="meal-header">
                      <h3 className="meal-title">{activePlan.plan.breakfast_title}</h3>
                      <span className="meal-badge">Breakfast</span>
                    </div>
                    <ul className="recipe-steps">
                      {(activePlan.plan.breakfast_instructions || []).map((step, idx) => (
                        <li 
                          key={idx} 
                          className={`step-item ${checkedSteps[`breakfast-${idx}`] ? 'checked' : ''}`}
                          onClick={() => toggleRecipeStep('breakfast', idx)}
                          style={{ cursor: 'pointer' }}
                        >
                          <input 
                            type="checkbox" 
                            className="step-checkbox"
                            checked={!!checkedSteps[`breakfast-${idx}`]}
                            onChange={() => {}} // handled by click on li
                          />
                          <span className="step-text">{step}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Lunch Card */}
                  <div className="glass-card meal-card">
                    <div className="meal-header">
                      <h3 className="meal-title">{activePlan.plan.lunch_title}</h3>
                      <span className="meal-badge">Lunch</span>
                    </div>
                    <ul className="recipe-steps">
                      {(activePlan.plan.lunch_instructions || []).map((step, idx) => (
                        <li 
                          key={idx} 
                          className={`step-item ${checkedSteps[`lunch-${idx}`] ? 'checked' : ''}`}
                          onClick={() => toggleRecipeStep('lunch', idx)}
                          style={{ cursor: 'pointer' }}
                        >
                          <input 
                            type="checkbox" 
                            className="step-checkbox"
                            checked={!!checkedSteps[`lunch-${idx}`]}
                            onChange={() => {}}
                          />
                          <span className="step-text">{step}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Dinner Card */}
                  <div className="glass-card meal-card">
                    <div className="meal-header">
                      <h3 className="meal-title">{activePlan.plan.dinner_title}</h3>
                      <span className="meal-badge">Dinner</span>
                    </div>
                    <ul className="recipe-steps">
                      {(activePlan.plan.dinner_instructions || []).map((step, idx) => (
                        <li 
                          key={idx} 
                          className={`step-item ${checkedSteps[`dinner-${idx}`] ? 'checked' : ''}`}
                          onClick={() => toggleRecipeStep('dinner', idx)}
                          style={{ cursor: 'pointer' }}
                        >
                          <input 
                            type="checkbox" 
                            className="step-checkbox"
                            checked={!!checkedSteps[`dinner-${idx}`]}
                            onChange={() => {}}
                          />
                          <span className="step-text">{step}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Right Side: Groceries Checklist, Substitutions, and Budget Feasibility */}
                <div className="sidebar-section">
                  {/* Budget feasibility logic indicator */}
                  <div className="glass-card budget-status-card">
                    <h3 style={{ fontSize: '1.1rem', fontWeight: 600 }}>Budget Feasibility</h3>
                    <div className={`budget-meter-container ${activePlan.plan.is_feasible === 1 ? 'feasible' : 'unfeasible'}`}>
                      <div className="status-indicator">
                        <span className="indicator-dot"></span>
                        <span>{activePlan.plan.is_feasible === 1 ? 'Within Budget' : 'Exceeds Budget'}</span>
                      </div>
                      <div className="cost-comparison">
                        <span className="cost-total">${activePlan.plan.total_cost.toFixed(2)}</span>
                        <span className="cost-limit">Limit: ${activePlan.plan.budget_limit.toFixed(2)}</span>
                      </div>
                    </div>
                    <p className="budget-explanation">
                      {activePlan.plan.feasibility_explanation}
                    </p>
                  </div>

                  {/* Grocery List with Visual Images */}
                  <div className="glass-card">
                    <h3 style={{ fontSize: '1.1rem', fontWeight: 600 }}>Grocery Shopping List</h3>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginBottom: '0.5rem' }}>
                      Required ingredients for your day. Checked items sync to DB.
                    </p>
                    <div className="grocery-grid">
                      {activePlan.groceries.map((item) => (
                        <div 
                          key={item.id} 
                          className={`grocery-card ${item.is_purchased === 1 ? 'purchased' : ''}`}
                        >
                          <img 
                            src={item.image_path} 
                            alt={item.item_name} 
                            className="grocery-img"
                            onError={(e) => { e.target.src = '/images/pantry.png'; }}
                          />
                          <div className="grocery-details">
                            <span className="grocery-name">{item.item_name}</span>
                            <span className="grocery-qty">{item.quantity}</span>
                          </div>
                          <div className="grocery-price-wrapper">
                            <span className="grocery-cost">${item.estimated_cost.toFixed(2)}</span>
                            <input 
                              type="checkbox" 
                              className="grocery-checkbox"
                              checked={item.is_purchased === 1}
                              onChange={() => toggleGroceryStatus(item.id)}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Substitutions checklist */}
                  {activePlan.substitutions && activePlan.substitutions.length > 0 && (
                    <div className="glass-card">
                      <h3 style={{ fontSize: '1.1rem', fontWeight: 600 }}>Healthy Substitutions</h3>
                      <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginBottom: '0.5rem' }}>
                        Useful alternatives if you are missing anything.
                      </p>
                      <div className="substitutions-list">
                        {activePlan.substitutions.map((sub, idx) => (
                          <div key={idx} className="substitution-item">
                            <div className="sub-header">
                              <span className="sub-original">{sub.original_item}</span>
                              <span className="sub-arrow">➔</span>
                              <span className="sub-replacement">{sub.substituted_item}</span>
                            </div>
                            <div className="sub-reason">{sub.reason}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* View 3: History List */}
            {activeTab === 'history' && (
              <div className="glass-card">
                <h2 style={{ marginBottom: '1.5rem', fontWeight: 600 }}>Saved Meal Schedules</h2>
                {historyList.length === 0 ? (
                  <div className="welcome-card">
                    <p className="welcome-subtitle">You have no saved plans yet. Head to "New Planner" to generate your first plan!</p>
                  </div>
                ) : (
                  <div className="history-container">
                    {historyList.map((planItem) => (
                      <div 
                        key={planItem.id} 
                        className="history-card"
                        style={{ cursor: 'pointer' }}
                        onClick={() => loadPlanDetail(planItem.id)}
                      >
                        <div className="history-meta">
                          <span className="history-date">{formatDate(planItem.created_at)}</span>
                          <span className="history-desc">“{planItem.day_description}”</span>
                          <div className="history-tags">
                            <span className="tag diet-tag">{planItem.diet_type}</span>
                            <span className="tag budget-tag">Total: ${planItem.total_cost.toFixed(2)}</span>
                          </div>
                        </div>
                        <div className="history-actions">
                          <button 
                            className="btn-secondary"
                            onClick={(e) => {
                              e.stopPropagation();
                              loadPlanDetail(planItem.id);
                            }}
                          >
                            Load
                          </button>
                          <button 
                            className="btn-danger"
                            onClick={(e) => handleDelete(planItem.id, e)}
                          >
                            🗑️
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

export default App;
