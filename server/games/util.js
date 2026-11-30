function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
// n random items; repeats (in a new order) only if the pool is too small.
function sample(arr, n) {
  let out = [];
  while (out.length < n && arr.length) out = out.concat(shuffle(arr));
  return out.slice(0, n);
}
function norm(s) {
  return String(s || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\b(a|an|the)\b/g, ' ').replace(/\s+/g, ' ').trim();
}
const TIER_OF_AGE = { kid: 'easy', teen: 'medium', adult: 'hard' };
const TIER_LABEL = { easy: 'Kids', medium: 'Teens', hard: 'Adults' };
function sub(p) { return { id: p.id, name: p.name, emoji: p.emoji, color: p.color }; }
module.exports = { shuffle, sample, norm, TIER_OF_AGE, TIER_LABEL, sub };
