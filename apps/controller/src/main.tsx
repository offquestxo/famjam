// Phone app. Import order matters: setup defines window.FJ and the shared socket before the
// legacy game screen (play.js) and the React shell use them.
import '@famjam/ui/app.css';
import '@famjam/ui/theme.css';
import './phone.css';
import './setup.ts';
import './play.js';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';

createRoot(document.getElementById('shell')!).render(<App />);
