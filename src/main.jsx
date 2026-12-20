import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import './shadcn-theme.css';
import './app-theme.css';

const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL || 'https://vmtkhhotqbtgzcgkppqp.supabase.co';
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_KEY ||
  'sb_publishable_pXeuvBNtKqVS1MERoW1BvQ_6OFxOx9-';

window.ROLLCALL_CONFIG = { supabaseUrl, supabaseKey };

createRoot(document.getElementById('root')).render(<App />);
