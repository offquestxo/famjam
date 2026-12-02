import '@famjam/ui/app.css';
import '@fontsource-variable/fredoka';
import { artUrl } from '@famjam/ui/react';

// Landing-page logo (owner, Phase 9): the `logo` slot, file assets/logo_lockup_h.png. Until the file
// exists the text wordmark stays.
const url = artUrl('logo');
const h1 = document.querySelector<HTMLElement>('h1.logo');
if (url && h1) {
  const img = document.createElement('img');
  img.src = url; img.alt = 'Good Company & Ette'; img.className = 'logo-img';
  h1.replaceChildren(img);
}
