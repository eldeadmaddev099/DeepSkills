import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api': 'http://127.0.0.1:4173',
      '/mcp': 'http://127.0.0.1:4173',
      '/cdn': 'http://127.0.0.1:4173',
      '/llms.txt': 'http://127.0.0.1:4173',
      '/install.ps1': 'http://127.0.0.1:4173',
      '/install.sh': 'http://127.0.0.1:4173',
    },
  },
});
