'use client';

import { useEffect, useRef } from 'react';

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://vmtkhhotqbtgzcgkppqp.supabase.co';
const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_KEY ||
  'sb_publishable_pXeuvBNtKqVS1MERoW1BvQ_6OFxOx9-';

let started = false;

export default function AppShell({ html }) {
  const hostRef = useRef(null);

  useEffect(() => {
    if (started) return;
    started = true;
    window.ROLLCALL_CONFIG = { supabaseUrl, supabaseKey };
    import('../src/legacy/app.js').catch((error) => {
      started = false;
      console.error('Could not start the Roll Call app.', error);
    });
  }, []);

  return <div ref={hostRef} dangerouslySetInnerHTML={{ __html: html }} />;
}
