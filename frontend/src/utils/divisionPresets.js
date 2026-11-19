/**
 * Division Presets and Helper Utilities
 * Supports Beauty Pageants, Hackathons, Talent Shows, Academic Olympiads, and Custom Competitions.
 */

export const DIVISION_PRESETS = [
  {
    id: 'pageant_dual',
    name: '👑 Dual Pageant',
    category_mode: 'both',
    description: 'Separate Male & Female divisions with independent rankings.',
    divisions: [
      { id: 'male', name: 'Male', icon: '👨', color: '#3b82f6', description: 'Mister / Male Division' },
      { id: 'female', name: 'Female', icon: '👩', color: '#ec4899', description: 'Miss / Female Division' }
    ]
  },
  {
    id: 'pageant_female',
    name: '👸 Female Only Pageant',
    category_mode: 'female_only',
    description: 'Exclusively female contestants (e.g. Miss Universe, Binibini).',
    divisions: [
      { id: 'female', name: 'Female', icon: '👩', color: '#ec4899', description: 'Miss / Female Division' }
    ]
  },
  {
    id: 'pageant_male',
    name: '🤴 Male Only Pageant',
    category_mode: 'male_only',
    description: 'Exclusively male contestants (e.g. Mister World, Manhunt).',
    divisions: [
      { id: 'male', name: 'Male', icon: '👨', color: '#3b82f6', description: 'Mister / Male Division' }
    ]
  },
  {
    id: 'hackathon',
    name: '💻 Hackathon & Tech Innovation',
    category_mode: 'custom',
    description: 'Software development, AI battles, and technology pitch competitions.',
    divisions: [
      { id: 'ai', name: 'AI & Machine Learning', icon: '🤖', color: '#8b5cf6', description: 'LLMs, Computer Vision & Agents' },
      { id: 'web_mobile', name: 'Web & Mobile Apps', icon: '📱', color: '#3b82f6', description: 'SaaS, Consumer & Dev Tools' },
      { id: 'social_impact', name: 'Social Impact & Climate', icon: '🌍', color: '#10b981', description: 'Sustainability & HealthTech' },
      { id: 'fintech', name: 'FinTech & Open Track', icon: '⚡', color: '#f59e0b', description: 'Payments, Web3 & Hardware' }
    ]
  },
  {
    id: 'talent',
    name: '🎭 Talent & Variety Festival',
    category_mode: 'custom',
    description: 'Cultural festivals, arts showcases, and performing arts contests.',
    divisions: [
      { id: 'dance', name: 'Dance Competition', icon: '💃', color: '#ec4899', description: 'Solo, Duo & Dance Troupes' },
      { id: 'singing', name: 'Singing Competition', icon: '🎤', color: '#6366f1', description: 'Vocal Solo, Duet & Chorale' },
      { id: 'skit', name: 'Comical Skit', icon: '🎭', color: '#f59e0b', description: 'Comedy, Theatre & Short Drama' }
    ]
  },
  {
    id: 'academic',
    name: '🏆 Academic / Olympiad',
    category_mode: 'custom',
    description: 'Quiz bees, debates, and academic olympiad tournaments.',
    divisions: [
      { id: 'junior', name: 'Junior Division', icon: '🧒', color: '#06b6d4', description: 'Elementary & Middle School' },
      { id: 'senior', name: 'Senior Division', icon: '🎓', color: '#8b5cf6', description: 'High School & Secondary' },
      { id: 'open', name: 'Open / Collegiate', icon: '🌟', color: '#eab308', description: 'University & Open Competitors' }
    ]
  }
];

/**
 * Returns the effective list of divisions for a branding configuration.
 * Falls back to default Male/Female or single gender if custom divisions aren't populated.
 */
export function getEffectiveDivisions(branding) {
  if (branding && Array.isArray(branding.divisions) && branding.divisions.length > 0) {
    return branding.divisions;
  }

  const mode = branding?.category_mode;
  if (mode === 'female_only') {
    return [{ id: 'female', name: 'Female', icon: '👩', color: '#ec4899', description: 'Female Division' }];
  }
  if (mode === 'male_only') {
    return [{ id: 'male', name: 'Male', icon: '👨', color: '#3b82f6', description: 'Male Division' }];
  }

  // Default is dual category Male & Female
  return [
    { id: 'male', name: 'Male', icon: '👨', color: '#3b82f6', description: 'Male Division' },
    { id: 'female', name: 'Female', icon: '👩', color: '#ec4899', description: 'Female Division' }
  ];
}

/**
 * Find matching division by ID or Name (case-insensitive)
 */
export function findDivision(idOrName, divisions = []) {
  if (!idOrName) return null;
  const target = String(idOrName).toLowerCase().trim();
  return divisions.find(d => 
    (d.id && d.id.toLowerCase() === target) || 
    (d.name && d.name.toLowerCase() === target)
  ) || null;
}

/**
 * Whether a contestant category belongs to the selected division filter ('All' matches everything).
 * Single-division events also include uncategorised contestants.
 */
export function matchesDivision(category, filter, divisions = []) {
  const cat = (category || '').toLowerCase();
  if (divisions.length === 1) {
    const only = divisions[0];
    return cat === (only.name || '').toLowerCase() || cat === (only.id || '').toLowerCase() || !category;
  }
  if (!filter || filter === 'All') return true;
  const target = filter.toLowerCase();
  if (cat === target) return true;
  return divisions.some((d) => {
    const id = (d.id || '').toLowerCase();
    const name = (d.name || '').toLowerCase();
    return (id === target || name === target) && (cat === id || cat === name);
  });
}

/**
 * Get display info (icon, label, color) for any contestant's category
 */
export function getCategoryBadge(category, divisions = []) {
  const match = findDivision(category, divisions);
  if (match) {
    return {
      icon: match.icon || '🏆',
      name: match.name,
      color: match.color || 'var(--accent-purple)',
      id: match.id
    };
  }

  // Basic fallback
  const catLower = (category || '').toLowerCase();
  if (catLower === 'male') {
    return { icon: '👨', name: 'Male', color: '#3b82f6', id: 'male' };
  }
  if (catLower === 'female') {
    return { icon: '👩', name: 'Female', color: '#ec4899', id: 'female' };
  }
  if (category) {
    return { icon: '🏆', name: category, color: '#8b5cf6', id: category };
  }
  return { icon: '🏆', name: 'Open', color: '#64748b', id: 'open' };
}
