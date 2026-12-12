import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' så att dist/ fungerar från vilken mapp som helst (GitHub Pages, python -m http.server).
export default defineConfig({ plugins: [react()], base: './' });
