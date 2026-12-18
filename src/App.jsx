import { useEffect, useRef } from 'react';
import appHtml from './legacy/app.html?raw';

let legacyStarted = false;

export default function App() {
  const hostRef = useRef(null);

  useEffect(() => {
    if (legacyStarted) return;
    legacyStarted = true;
    import('./legacy/app.js').catch((error) => {
      legacyStarted = false;
      console.error('Could not start the Roll Call app.', error);
    });
  }, []);

  return <div ref={hostRef} dangerouslySetInnerHTML={{ __html: appHtml }} />;
}
