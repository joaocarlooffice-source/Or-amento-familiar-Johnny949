/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'Plus Jakarta Sans', 'system-ui', 'sans-serif'],
      },
      colors: {
        brand: {
          50: '#ecfdf5', 100: '#d1fae5', 200: '#a7f3d0', 300: '#6ee7b7',
          400: '#34d399', 500: '#10b981', 600: '#059669', 700: '#047857',
        },
        // Cor de destaque do app — vem das variáveis --accent definidas em
        // index.css por data-accent. Gera bg-accent, hover:bg-accent-hover,
        // bg-accent-soft, border-accent, ring-accent etc. (o tom de texto
        // .text-accent é definido em index.css com --accent-text).
        accent: {
          DEFAULT: 'var(--accent)',
          hover: 'var(--accent-hover)',
          soft: 'var(--accent-soft)',
          ink: 'var(--accent-text)',
        },
      },
    },
  },
  plugins: [],
};
