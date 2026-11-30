// TV app. Import order matters: setup defines window.FJ and the shared socket before the
// legacy game screens (kart.js, host.js) and the React shell use them.
import '@famjam/ui/app.css';
import '@famjam/ui/theme.css';
import './tv.css';
import './setup.ts';
import './kart.js';
import './host.js';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';

createRoot(document.getElementById('shell')!).render(<App />);
