// The TV device's memory: settings, family custom content and no-repeat lists. Kept in this
// browser's localStorage (until host accounts arrive in Phase 9) and handed to each new room.
const KEY = 'fj_memory';

export interface Memory { settings?: unknown; custom?: unknown[]; seen?: Record<string, string[]> }

export function loadMemory(): Memory {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; }
}
export function saveMemory(m: Memory) {
  try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* storage full or blocked */ }
}
