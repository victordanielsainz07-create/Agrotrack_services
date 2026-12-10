/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        agro: { 50: '#f0faf3', 100: '#dcf3e3', 500: '#22a052', 600: '#178a43', 700: '#146c37', 800: '#145730', 900: '#0f3d23' },
      },
      fontFamily: { sans: ['Inter', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'] },
    },
  },
  plugins: [],
};
