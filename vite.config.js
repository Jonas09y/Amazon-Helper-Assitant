import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// GitHub Pages serves the site from /<repo-name>/
const REPO_BASE = '/Amazon-Helper-Assitant/';

export default defineConfig(({ command }) => ({
  base: command === 'build' ? REPO_BASE : '/',
  // Self-signed HTTPS in dev so the phone camera / scanner work over Wi-Fi
  plugins: command === 'serve' ? [basicSsl()] : [],
  optimizeDeps: {
    exclude: ['@imgly/background-removal'],
  },
  build: {
    chunkSizeWarningLimit: 4000,
  },
}));
