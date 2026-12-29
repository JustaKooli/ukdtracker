// Clamp any normalized score between 0 and 100
function clamp(val, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(val)));
}

// Convert a raw stat into a 0-100 percentile using a linear z-score approximation
// (mean = 50th percentile, std = 15 points spread)
function toPercentile(value, mean, std) {
  const z = (value - mean) / std;
  return clamp(50 + z * 16.5);
}

// Sample-size confidence factor so 2 fluke games don't override 50 games
function confidenceWeight(matches) {
  if (matches >= 40) return 1.0;
  if (matches >= 20) return 0.8;
  if (matches >= 10) return 0.55;
  return 0.3;
}

// Harmonic mean for KovaaK's Pure Aim (penalizes weak categories so you can't one-trick)
function harmonicMean(values) {
  const valid = values.filter(v => v > 0);
  if (!valid.length) return 0;
  const sumReciprocals = valid.reduce((acc, v) => acc + 1 / v, 0);
  return clamp(valid.length / sumReciprocals);
}

function calculateProfile(data) {
  // 1. Valorant normalized pillars (approximate mid-ELO means/stds)
  const val = data.valorant;
  const valMechanics = clamp(
    0.40 * toPercentile(val.headshotPct, 19, 6) +
    0.30 * toPercentile(val.firstBloodPct, 10, 4) +
    0.30 * toPercentile(val.adr, 130, 25)
  );
  const valGameSense = clamp(
    0.55 * toPercentile(val.kastPct, 68, 7) +
    0.45 * toPercentile(val.clutchPct, 13, 5)
  );
  const valConsistency = clamp(val.acsConsistency);
  const valImpact = clamp(0.5 * toPercentile(val.adr, 130, 25) + 0.5 * toPercentile(val.kastPct, 68, 7));

  // 2. R6 Siege normalized pillars
  const r6 = data.siege;
  const r6Mechanics = clamp(
    0.40 * toPercentile(r6.headshotPct, 38, 10) +
    0.35 * toPercentile(r6.kd, 1.0, 0.25) +
    0.25 * toPercentile(r6.killsPerMatch, 4.5, 1.2)
  );
  const r6GameSense = clamp(
    0.50 * toPercentile(r6.winPct, 50, 7) +
    0.50 * toPercentile(r6.kostPct, 63, 8)
  );
  const r6Consistency = clamp(r6.matchConsistency);
  const r6Impact = clamp(0.5 * toPercentile(r6.kd, 1.0, 0.25) + 0.5 * toPercentile(r6.winPct, 50, 7));

  // 3. Confidence-weighted blend across Valorant + Siege
  const wVal = confidenceWeight(val.matches);
  const wR6 = confidenceWeight(r6.matches);
  const totalW = wVal + wR6;

  const pillars = {
    mechanics: clamp((valMechanics * wVal + r6Mechanics * wR6) / totalW),
    gameSense: clamp((valGameSense * wVal + r6GameSense * wR6) / totalW),
    consistency: clamp((valConsistency * wVal + r6Consistency * wR6) / totalW),
    impact: clamp((valImpact * wVal + r6Impact * wR6) / totalW)
  };

  // 4. Overall Cross-Game Level (0-100)
  const overallLevel = clamp(
    0.30 * pillars.mechanics +
    0.35 * pillars.gameSense +
    0.20 * pillars.consistency +
    0.15 * pillars.impact
  );

  // 5. KovaaK's Pure Aim Sector (kept separate from Overall Level)
  const kScores = Object.values(data.kovaaks.percentiles);
  const pureAim = harmonicMean(kScores);

  // 6. Diagnostic Gap (Pure Aim vs In-Game Mechanics)
  const gap = pureAim - pillars.mechanics;
  let gapLabel = "Balanced Transfer";
  let gapAdvice = "Your raw mouse control transfers cleanly into in-game fights.";
  if (gap >= 10) {
    gapLabel = "Mechanical Surplus";
    gapAdvice = "Raw aim is ahead of your in-game stats. Focus on peeking, movement, and positioning.";
  } else if (gap <= -10) {
    gapLabel = "High-IQ Carry";
    gapAdvice = "Game sense is carrying your fights. Grind your weakest KovaaK's subcategory to raise your ceiling.";
  }

  // 7. Player Archetype Badge
  let archetype = "All-Rounder";
  if (pillars.mechanics - pillars.gameSense >= 8) archetype = "Entry Fragger";
  else if (pillars.gameSense - pillars.mechanics >= 8) archetype = "Tactical IGL";
  else if (pillars.consistency >= 80) archetype = "Steady Anchor";

  return {
    overallLevel,
    archetype,
    pillars,
    pureAim,
    gap,
    gapLabel,
    gapAdvice,
    games: {
      valorant: { mechanics: valMechanics, gameSense: valGameSense, consistency: valConsistency, impact: valImpact },
      siege: { mechanics: r6Mechanics, gameSense: r6GameSense, consistency: r6Consistency, impact: r6Impact }
    }
  };
}
