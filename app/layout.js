import Script from 'next/script';
import '../src/styles.css';
import '../src/shadcn-theme.css';
import '../src/app-theme.css';

export const metadata = {
  title: 'Roll Call — Attendance Book',
  description:
    'A simple attendance book for your class members. Mark present, late, or absent, then download a PDF report for one day or a date range.',
  icons: { icon: '/icon.png' }
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#f7f2e8'
};

const themeInit = `(function () {
  try {
    var stored = localStorage.getItem('rollcall-theme-v1');
    if (stored !== 'dark' && stored !== 'light') {
      stored = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.dataset.theme = stored;
    document.documentElement.style.colorScheme = stored;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', stored === 'dark' ? '#1a1625' : '#f7f2e8');
  } catch (error) {}
})();`;

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Script
          id="theme-init"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: themeInit }}
        />
        {children}
      </body>
    </html>
  );
}
