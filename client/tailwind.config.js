/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#050D1A',
          900: '#0A192F',
          800: '#0F2942',
          700: '#173A5E',
          600: '#214E7A',
        },
        brand: {
          blue: '#1D4ED8',
          cyan: '#06B6D4',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        card: '0 4px 20px -2px rgba(10, 25, 47, 0.06), 0 2px 8px -2px rgba(10, 25, 47, 0.04)',
        elevated: '0 12px 32px -4px rgba(10, 25, 47, 0.12), 0 4px 12px -2px rgba(10, 25, 47, 0.06)',
      },
    },
  },
  plugins: [],
};
