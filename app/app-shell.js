import fs from 'node:fs';
import path from 'node:path';
import AppShell from '../components/AppShell.js';

export function readAppHtml() {
  return fs.readFileSync(path.join(process.cwd(), 'src/legacy/app.html'), 'utf8');
}

export function AppShellPage() {
  return <AppShell html={readAppHtml()} />;
}
